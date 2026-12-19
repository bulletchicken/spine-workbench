"""Reproducible learn-only tuning, frozen judge scoring, label-free real audit."""
import sys,os
sys.dont_write_bytecode=True
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
import argparse,json,hashlib,time,itertools
import numpy as np
from PIL import Image,ImageDraw
from v2.common import films,v1,scoring
from v2.fulllength import frame
HERE=Path(__file__).resolve().parent

def save(name,data):
    (HERE/name).write_text(json.dumps(data,indent=2,allow_nan=False)+'\n')

def synthetic(ref,scale):
    """Shrink equally in x/y, place on native-size constant grayscale canvas."""
    with Image.open(ref.path) as src:im=src.convert('L')
    w,h=im.size;sw,sh=round(w*scale),round(h*scale)
    b=hashlib.sha256(('fulllength-v1:'+ref.name).encode()).digest()
    x=round((w-sw)*(.3+.4*b[0]/255));y=round((h-sh)*(.35+.3*b[1]/255))
    out=Image.new('L',im.size,(0,16,40)[b[2]%3]);out.paste(im.resize((sw,sh),Image.Resampling.BILINEAR),(x,y))
    return out,np.array([sw/w,sh/h]),np.array([x/w,y/h])

def get_synth(refs,scales,model,cache_name):
    path=HERE/cache_name
    if path.exists():
        cached=json.loads(path.read_text())
        assert [x['name'] for x in cached]==[r.name for r in refs for s in scales]
        assert [x['scale'] for x in cached]==[s for r in refs for s in scales]
        return cached
    rows=[]
    for idx,ref in enumerate(refs):
        for scale in scales:
            im,a,b=synthetic(ref,scale);first=frame.infer(im,model)
            rows.append(dict(name=ref.name,scale=scale,size=im.size,transform=[a.tolist(),b.tolist()],**first))
        if (idx+1)%24==0:print('first passes',idx+1,len(refs),flush=True)
    save(cache_name,rows);return rows

def evaluate(refs,scales,rows,params,model):
    labels=films.read_labels(refs);truth=[];sizes=[];base=[];new=[];frames=[];cropped=0
    for j,(ref,label) in enumerate(zip(refs,labels)):
        for k,scale in enumerate(scales):
            row=rows[j*len(scales)+k];a,b=map(np.asarray,row['transform']);truth.append(label*a+b);sizes.append(row['size'])
            base.append([p['corners'] for p in row['outlines']])
            f=frame.frame_from_pass(row['size'],row,params=params)
            if f.unchanged:out=row['outlines']
            else:
                im,_,_=synthetic(ref,scale);out=f.map_outlines(frame.infer(f.crop(im),model)['outlines']);cropped+=1
            new.append([p['corners'] for p in out]);frames.append(dict(name=ref.name,scale=scale,box=f.box,reason=f.reason,outlines=out))
    return dict(baseline=scoring.score(base,truth,sizes=sizes),framed=scoring.score(new,truth,sizes=sizes),cropped=cropped),frames

def tune(model):
    # Deterministic fixed 48-film learn subset; every learn image informs bypass bound.
    allrefs=films.get_films('learn');refs=[allrefs[i] for i in np.linspace(0,len(allrefs)-1,48,dtype=int)];scales=[.45,.60]
    learn=v1.load_cache('learn');hs=[float(np.median(np.ptp(np.asarray([i['corners'] for i in r['outlines']])[:,:,1],axis=1))) for r in learn]
    base=frame.parameters();base.update(gate_height=min(hs)-1e-5,target_height=float(np.median(hs)),aspect=float(np.median([r['size'][1]/r['size'][0] for r in learn])))
    rows=get_synth(refs,scales,model,'learn_synthetic_first.json');results=[]
    base['gate_span']=min(float(np.ptp(np.asarray([i['corners'] for i in r['outlines']])[:,:,1])) for r in learn)-1e-5
    base['target_height']=1.0 # bbox-only: tiny first-pass box heights are poorly calibrated
    for threshold,margin in itertools.product([.15,.25,.4],[.04,.08,.14]):
        p=dict(base,proposal_threshold=threshold,margin=margin)
        scores,_=evaluate(refs,scales,rows,p,model);results.append(dict(parameters=p,scores=scores))
        print('tune',threshold,margin,'found',scores['framed']['found'],'false',scores['framed']['false'],'f1',round(scores['framed']['f1'],5),flush=True)
    best=max(results,key=lambda r:r['scores']['framed']['f1'])
    save('tuning.json',dict(selection='maximum pooled learn synthetic F1; fixed 48 evenly spaced learn films, scales .45/.60',results=results))
    save('parameters.json',best['parameters']);print('selected',best,flush=True)

def judge(model):
    refs=films.get_films('judge');p=frame.parameters();baseline=v1.load_cache('judge');labels=films.read_labels(refs)
    changed=[r['name'] for r in baseline if not frame.frame_from_pass(r['size'],r,params=p).unchanged]
    pred=[]
    for ref,r in zip(refs,baseline):
        if r['name'] in changed:
            with Image.open(ref.path) as im:out,f=frame.predict(im,first_pass=r,model=model)
        else:out=r['outlines']
        pred.append([x['corners'] for x in out])
    unchanged_score=scoring.score(pred,labels,sizes=[r['size'] for r in baseline]);original=scoring.score([[x['corners'] for x in r['outlines']] for r in baseline],labels,sizes=[r['size'] for r in baseline])
    save('cropped_judge.json',dict(changed=changed,baseline=original,automatic=unchanged_score,explicit_cropped_exact=True))
    print('cropped judge automatic changed',len(changed),flush=True);scoring.print_table(unchanged_score,title='Cropped judge automatic framing')
    output={}
    for scale in [.45,.60,.75]:
        rows=get_synth(refs,[scale],model,f'judge_synthetic_{scale}_first.json')
        scores,frames=evaluate(refs,[scale],rows,p,model);output[str(scale)]=scores
        save(f'judge_synthetic_{scale}_framed.json',frames)
        scoring.print_table(scores['baseline'],title=f'Judge scale {scale} whole film');scoring.print_table(scores['framed'],title=f'Judge scale {scale} framed')
    save('judge_scores.json',output)
    assert unchanged_score==original,'Automatic cropped-film scores changed; report as failed guardrail'

def chain_metric(items,size):
    # Fractions must become physical pixels before measuring slopes/heights.
    if len(items)<3:return dict(count=len(items),smooth=False,gap_ratio=None,bend=None,lateral_step=None)
    q=np.asarray([x['corners'] for x in items])*size;c=q.mean(axis=1);idx=np.argsort(c[:,1]);c=c[idx];q=q[idx]
    d=np.diff(c,axis=0);dy=d[:,1];h=np.median((np.linalg.norm(q[:,0]-q[:,3],axis=1)+np.linalg.norm(q[:,1]-q[:,2],axis=1))/2)
    gap=float(dy.max()/max(np.median(dy),1e-8));slope=d[:,0]/np.maximum(dy,1e-8);bend=float(np.max(abs(np.diff(np.arctan(slope)))));lateral=float(np.max(abs(d[:,0]))/max(h,1e-8))
    smooth=bool(dy.min()>.25*h and gap<2.5 and bend<.8 and lateral<1.5)
    return dict(count=len(items),smooth=smooth,gap_ratio=gap,bend=bend,lateral_step=lateral)

def audit_metrics(rows):
    measures=[chain_metric(r['outlines'],r['size']) for r in rows];counts=np.array([m['count'] for m in measures])
    return dict(films=len(rows),mean_count=float(counts.mean()),median_count=float(np.median(counts)),min_count=int(counts.min()),max_count=int(counts.max()),exactly_17=int(sum(counts==17)),at_least_17=int(sum(counts>=17)),fewer_than_10=int(sum(counts<10)),smooth_chain=sum(m['smooth'] for m in measures),per_film=measures)

def real(model):
    refs=films.get_films('heldback');base=json.loads((HERE/'real_baseline.json').read_text());result=[]
    assert [r.name for r in refs]==[r['name'] for r in base]
    for ref,r in zip(refs,base):
        with Image.open(ref.path) as im:out,f=frame.predict(im,first_pass=r,model=model)
        result.append(dict(name=ref.name,size=r['size'],outlines=out,frame=f.box,reason=f.reason))
    save('real_framed.json',result);scores=dict(baseline=audit_metrics(base),framed=audit_metrics(result),cropped=sum(r['reason']=='small-spine crop' for r in result));save('real_scores.json',scores)
    print('real audit',json.dumps({k:{a:b for a,b in v.items() if a!='per_film'} if isinstance(v,dict) else v for k,v in scores.items()}),flush=True)
    chosen=list(np.linspace(0,97,15,dtype=int));chosen+=sorted(set(np.argsort([len(r['outlines']) for r in result])[:3])-set(chosen))
    save('looks/selection.json',[dict(index=int(i),name=refs[i].name) for i in chosen])
    for idx in chosen:
        with Image.open(refs[idx].path) as raw:
            im=raw.convert('RGB');im.thumbnail((460,1040));w,h=im.size
            canv=Image.new('RGB',(2*w,h+48),'#181818');d=ImageDraw.Draw(canv)
            for col,records in enumerate((base,result)):
                panel=im.copy();draw=ImageDraw.Draw(panel)
                items=records[idx]['outlines'];centres=[]
                for item in sorted(items,key=lambda x:np.mean(x['corners'],axis=0)[1]):
                    q=np.array(item['corners'])*[w,h];draw.line([tuple(v) for v in q]+[tuple(q[0])],fill='lime',width=2);centres.append(tuple(q.mean(axis=0)))
                if len(centres)>1:draw.line(centres,fill='#ffaa44',width=1)
                if col:
                    box=np.array(result[idx]['frame'])/[refs_size for refs_size in (result[idx]['size']*2)]*[w,h,w,h];draw.rectangle(tuple(box),outline='cyan',width=2)
                canv.paste(panel,(col*w,0));d.text((col*w+5,h+5),('whole' if col==0 else 'framed')+f' n={len(items)}',fill='white')
            d.text((5,h+25),f'{idx}: {refs[idx].name}',fill='white');canv.save(HERE/f'looks/{idx:03d}_comparison.jpg',quality=90)
    # Contact sheets are for review, not model input.
    for start in range(0,len(chosen),5):
        sheet=Image.new('RGB',(1500,720),'#222222')
        for j,idx in enumerate(chosen[start:start+5]):
            im=Image.open(HERE/f'looks/{idx:03d}_comparison.jpg');im.thumbnail((300,720));sheet.paste(im,(j*300,0))
        sheet.save(HERE/f'looks/contact_{start//5+1}.jpg',quality=93)

def main():
    ap=argparse.ArgumentParser();ap.add_argument('command',choices=['tune','judge','real']);ap.add_argument('--device',default='auto');a=ap.parse_args();model=v1.load_model(device=a.device,threads=2);print('device',model[1]['device'],flush=True);globals()[a.command](model)
if __name__=='__main__':main()
