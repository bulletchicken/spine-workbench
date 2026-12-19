"""Judge first; freeze; single sealed evaluation. All writes confined to final/."""
import sys
sys.dont_write_bytecode=True
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
import json, time, hashlib, subprocess, argparse, datetime
import numpy as np
from PIL import Image, ImageDraw
from v2.common import films, scoring, v1
from v2.final.predict import run_pipeline, load_model, HERE
from v2.fulllength import frame
from v2.fulllength.experiment import synthetic

def save(name,data):
    p=HERE/name;p.parent.mkdir(parents=True,exist_ok=True)
    tmp=p.with_suffix(p.suffix+'.tmp');tmp.write_text(json.dumps(data,indent=2,allow_nan=False)+'\n');tmp.replace(p)
def read(name): return json.loads((HERE/name).read_text())
def quads(record): return [p['corners'] for p in record['outlines']]
def metric(rows,labels): return scoring.score([quads(r) for r in rows],labels,sizes=[r['size'] for r in rows])
def show(name,s):
    print(name,'found',s['found'],'false',s['false'],'order',s['all_17_in_order'],'median',s['corner_error_median'],'quarter',s['all_corners_quarter_share'],flush=True)
def judge():
    refs=films.get_films('judge');labels=films.read_labels(refs);base=v1.load_cache('judge')
    variants={'v1':base,'frame':[],'chain':[],'corners_only':[],'frame_chain_corners':[],'refine_before_chain':[]}
    for i,(ref,r) in enumerate(zip(refs,base)):
        with Image.open(ref.path) as im:
            for name,kw in [('frame',dict(chain=False,corners=False)),('chain',dict(corners=False)),('corners_only',dict(chain=False)),('frame_chain_corners',{}),('refine_before_chain',dict(refinement_first=True))]:
                variants[name].append(dict(name=ref.name,**run_pipeline(im,first_pass=r,device='mps',**kw)))
        if (i+1)%24==0:print('judge predictions',i+1,flush=True)
    save('judge_predictions.json',variants)
    results={}
    for name,rows in variants.items():
        results[name]=metric(rows,labels);show(name,results[name])
    assert results['v1']['found']==1766 and results['v1']['false']==47
    assert results['frame']==results['v1']
    assert results['chain']['found']==1781 and results['chain']['all_17_in_order']==67
    expected=json.loads((HERE.parent/'corners/judge_result.json').read_text())['after']
    assert results['corners_only']['found']==expected['found']
    assert abs(results['corners_only']['corner_error_median']-expected['corner_error_median'])<1e-6
    save('judge_scores.json',results)
    # Scoring each film provides bootstrap-compatible detection/sequence counts.
    per={k:[metric([r],[lab]) for r,lab in zip(rows,labels)] for k,rows in variants.items()}
    save('judge_per_film.json',per)
    print('JUDGE REPRODUCTION CHECKS PASSED',flush=True)

def synthetic_judge():
    refs=films.get_films('judge');labs=films.read_labels(refs);results={}
    for scale in [.45,.6,.75]:
        base=json.loads((HERE.parent/f'fulllength/judge_synthetic_{scale}_first.json').read_text())
        variants={'v1':base,'frame':[],'frame_chain':[],'v2':[]};truth=[]
        for i,(ref,r,lab) in enumerate(zip(refs,base,labs)):
            im,a,b=synthetic(ref,scale);truth.append(lab*a+b)
            # One crop inference per film, shared by ablations.
            f=frame.frame_from_pass(im.size,r)
            second=r if f.unchanged else frame.infer(f.crop(im),load_model('mps'))
            from v2.chain.select import select
            from v2.final.predict import refine_items
            plain=f.map_outlines(second['outlines']);ch=f.map_outlines(select(second['peaks']))
            for name,items in [('frame',plain),('frame_chain',ch),('v2',refine_items(im,ch,'mps'))]:
                variants[name].append(dict(name=ref.name,size=r['size'],outlines=items,frame=list(f.box)))
            if (i+1)%36==0:print('synthetic',scale,i+1,flush=True)
        results[str(scale)]={}
        for name,rows in variants.items():
            results[str(scale)][name]=metric(rows,truth);show(f'synthetic {scale} {name}',results[str(scale)][name])
        old=json.loads((HERE.parent/'fulllength/judge_scores.json').read_text())[str(scale)]
        assert results[str(scale)]['frame']['found']==old['framed']['found']
        save(f'synthetic_{scale}_predictions.json',variants)
    save('synthetic_scores.json',results)
    print('SYNTHETIC REPRODUCTION CHECKS PASSED',flush=True)

def dependencies():
    rel=['final/evaluate.py','final/predict.py','final/best.pt','final/corners.pt','chain/select.py','chain/model.json','corners/refine.py','corners/dense.py','fulllength/frame.py','fulllength/parameters.json','common/v1.py','common/films.py','common/scoring.py','common/split.json']
    return {p:films.sha256(HERE.parent/p) for p in rel}
def freeze():
    assert not (HERE/'freeze.json').exists(),'Already frozen'
    judge=read('judge_scores.json');synth=read('synthetic_scores.json')
    assert judge['frame_chain_corners']['found']>=judge['chain']['found']
    save('freeze.json',dict(utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),dependencies=dependencies(),
         decision='v1 checkpoint; automatic frame then chain in crop coordinates then guarded corners in original pixels; no retraining',
         judge_sha256=films.sha256(HERE/'judge_scores.json'),synthetic_sha256=films.sha256(HERE/'synthetic_scores.json'),
         cohort_plan='112 published unseen, all128, trusted62, trusted34 excluding horizontally virtual crops; no test-based selection'))
    print('FROZEN before test access',flush=True)

def classic_quads(payload):
    assert 'failed' not in payload,payload
    result=[]
    for v in (payload.get('marks') or [{}])[0].get('vertebrae',[]):
        p=v['marks'].get('points') or {}
        if all(k in p and 'at' in p[k] for k in ['supL','supR','infR','infL']):result.append([p[k]['at'] for k in ['supL','supR','infR','infL']])
    return result

def test():
    frozen=read('freeze.json');assert frozen['dependencies']==dependencies(),'Frozen dependency changed'
    assert not (HERE/'test_started.json').exists(),'Sealed evaluation already started; do not silently rerun'
    save('test_started.json',dict(utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),freeze_sha256=films.sha256(HERE/'freeze.json')))
    refs=films.get_films('test');rows={'hand':[],'v1':[],'v2':[]}
    for i,ref in enumerate(refs):
        with Image.open(ref.path) as im:
            first=frame.infer(im,load_model('mps'))
            rows['v1'].append(dict(name=ref.name,size=list(im.size),**first))
            rows['v2'].append(dict(name=ref.name,**run_pipeline(im,first_pass=first,device='mps',already_cropped=True)))
            cache=films.TRAIN.parent/f'preview/audit/pass-{ref.index}.json'
            payload=json.loads(cache.read_text());qs=np.asarray(classic_quads(payload)).reshape(-1,4,2)/im.size
            rows['hand'].append(dict(name=ref.name,size=list(im.size),outlines=[dict(corners=q.tolist()) for q in qs],source_sha256=films.sha256(cache)))
        if (i+1)%24==0:print('test predictions',i+1,flush=True)
    save('test_predictions.json',rows)
    trusted=json.loads((HERE.parent/'crops98/crops.json').read_text())['films']
    trust={r['name']:r for r in trusted if r['trusted']}
    assert len(trust)==62
    save('label_mapping_provenance.json',dict(crops_sha256=films.sha256(HERE.parent/'crops98/crops.json'),trusted=62))
    held=[r for r in films.get_films('heldback') if r.name in trust]
    hr={k:[] for k in ['hand','v1','v1_framed','v2']}
    for i,ref in enumerate(held):
        mapping=trust[ref.name]
        assert films.sha256(ref.path)==mapping['image_sha256']
        labelpath=films.TRAIN.parent/'real-films/aasce-2019-98-labels/files'/(ref.path.stem+'_corner.pts')
        assert films.sha256(labelpath)==mapping['labels_sha256']
        raw=np.loadtxt(labelpath).reshape(17,4,2)[:,[0,1,3,2]]
        c=mapping['crop']
        expected=raw*[(c['right']-c['left'])/384,(c['bottom']-c['top'])/704]+[c['left'],c['top']]
        assert np.allclose(expected.reshape(68,2),mapping['points'],atol=.0001)
        assert mapping['margin']>=.035 and mapping['review']!='not yet reviewed'
        with Image.open(ref.path) as im:
            first=frame.infer(im,load_model('mps'))
            hr['v1'].append(dict(name=ref.name,size=list(im.size),**first))
            # Obtain second pass once and share it between baseline framing and v2.
            f=frame.frame_from_pass(im.size,first)
            second=first if f.unchanged else frame.infer(f.crop(im),load_model('mps'))
            from v2.chain.select import select
            from v2.final.predict import refine_items
            hr['v1_framed'].append(dict(name=ref.name,size=list(im.size),frame=list(f.box),outlines=f.map_outlines(second['outlines'])))
            items=refine_items(im,f.map_outlines(select(second['peaks'])),'mps')
            hr['v2'].append(dict(name=ref.name,size=list(im.size),frame=list(f.box),outlines=sorted(items,key=lambda p:np.mean(p['corners'],axis=0)[1])))
            cache=HERE/'hand98'/f'{ref.name}.json';cache.parent.mkdir(exist_ok=True)
            r=subprocess.run([str(films.TRAIN.parent/'preview/spine-after'),'pass',f'front={ref.path}'],cwd=HERE,capture_output=True,text=True,timeout=180)
            if r.returncode!=0:
                save(f'hand98/{ref.name}.error.json',dict(returncode=r.returncode,stderr=r.stderr));raise RuntimeError(f'Hand-built finder failed {ref.name}')
            payload=json.loads(r.stdout);save(f'hand98/{ref.name}.json',payload)
            qs=np.asarray(classic_quads(payload)).reshape(-1,4,2)/im.size
            hr['hand'].append(dict(name=ref.name,size=list(im.size),outlines=[dict(corners=q.tolist()) for q in qs]))
        save('heldback_predictions.json',hr)
        if (i+1)%8==0:print('heldback predictions',i+1,'of',len(held),flush=True)
    # All model outputs are now fixed; labels are read only for scoring.
    labs=films.read_labels(refs,allow_evaluation=True)
    hl=[np.array(trust[r.name]['points']).reshape(17,4,2)/trust[r.name]['size'] for r in held]
    unseen={r.name for r in films.get_films('test_unseen')}
    physical=[i for i,r in enumerate(held) if trust[r.name]['crop']['left']>=0 and trust[r.name]['crop']['right']<=trust[r.name]['size'][0]]
    assert len(physical)==34
    cohorts={'test_unseen112':(rows,labs,[i for i,r in enumerate(refs) if r.name in unseen]),'test_all128':(rows,labs,list(range(128))),
             'heldback_trusted62':(hr,hl,list(range(62))),'heldback_nonvirtual34':(hr,hl,physical)}
    results={}
    for cohort,(pred,truth,keep) in cohorts.items():
        results[cohort]={}
        for name,rr in pred.items():
            s=metric([rr[i] for i in keep],[truth[i] for i in keep]);results[cohort][name]=s;show(cohort+' '+name,s)
        save('test_scores.json',results)
    assert results['test_unseen112']['v1']['found']==1738 and results['test_unseen112']['v1']['false']==140
    save('test_completed.json',dict(utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),scores_sha256=films.sha256(HERE/'test_scores.json'),trusted_names=[r.name for r in held],nonvirtual_names=[held[i].name for i in physical]))
    # Predetermined examples, not a search for appealing results.
    looks=[]
    for i in np.linspace(0,127,8,dtype=int):looks.append((refs[i],rows,labs[i],int(i),'test'))
    for i in np.linspace(0,61,4,dtype=int):looks.append((held[i],hr,hl[i],int(i),'full'))
    for n,(ref,pred,lab,i,tag) in enumerate(looks):
        with Image.open(ref.path) as src:im=src.convert('RGB');im.thumbnail((360,850))
        w,h=im.size;canvas=Image.new('RGB',(w*3,h+75),'#151515');d=ImageDraw.Draw(canvas)
        for col,key in enumerate(['hand','v1','v2']):
            panel=im.copy();draw=ImageDraw.Draw(panel)
            for q in lab:
                pts=[tuple(x) for x in q*[w,h]];draw.line(pts+[pts[0]],fill='#ffcc55',width=2)
            for p in pred[key][i]['outlines']:
                pts=[tuple(x) for x in np.array(p['corners'])*[w,h]];draw.line(pts+[pts[0]],fill='#33ffff',width=1)
                if 'level' in p:draw.text(pts[1],p['level']+('*' if p.get('filled_in') else ''),fill='white')
            canvas.paste(panel,(col*w,0));d.text((col*w+4,h+4),key,fill='white')
        d.text((4,h+25),ref.name,fill='white');d.text((4,h+43),'Gold: labels / cyan: predictions; * filled',fill='white')
        dest=f'looks/{n:02d}_{tag}.jpg';(HERE/'looks').mkdir(exist_ok=True);canvas.save(HERE/dest,quality=90)
    save('looks/selection.json',[dict(name=r.name,source=tag,index=i) for r,p,l,i,tag in looks])
    print('SEALED EVALUATION COMPLETE; baseline parity 1738/1904, 140 false; 12 overlays',flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('command',choices=['judge','synthetic_judge','freeze','test']);args=p.parse_args();v1.configure(3);globals()[args.command]()
