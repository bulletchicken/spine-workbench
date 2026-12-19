"""Two-pass full-film framing with the frozen v1 finder, no new weights.

Public coordinates: Frame.box is ORIGINAL pixels (left, top, right, bottom).
Frame.map_outlines maps crop-fraction v1 candidates to original-film fractions.
Use find_frame(PIL_image) or predict(PIL_image); pass already_cropped=True
when source metadata guarantees the input is cropped for exact v1 behaviour.
All parameters are selected on learn only by experiment.py.
"""
import os
for _key in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','VECLIB_MAXIMUM_THREADS','MKL_NUM_THREADS'):
    os.environ[_key]='2'
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
import json
import numpy as np
import torch
from PIL import Image
from v2.common import v1

HERE=Path(__file__).resolve().parent

@dataclass(frozen=True)
class Frame:
    box: tuple
    size: tuple
    reason: str
    @property
    def unchanged(self):
        return self.box==(0,0,*self.size)
    def crop(self,image):
        return image.crop(self.box)
    def map_points(self,points):
        a=np.asarray(points,dtype=np.float64)
        x0,y0,x1,y1=self.box
        return (a*np.array([x1-x0,y1-y0])+[x0,y0])/self.size
    def unmap_points(self,points):
        x0,y0,x1,y1=self.box
        return (np.asarray(points,dtype=np.float64)*self.size-[x0,y0])/[x1-x0,y1-y0]
    def map_outlines(self,items):
        return [dict(p,corners=self.map_points(p['corners']).tolist(),
                     centre=self.map_points(p['centre']).tolist()) for p in items]

@lru_cache(maxsize=1)
def default_model():
    return v1.load_model(device='auto',threads=2)

def infer(image,model=None):
    model=default_model() if model is None else model
    net,info=model
    a=np.asarray(image.convert('L').resize((384,768),Image.Resampling.BILINEAR),dtype=np.float32)/255
    with torch.inference_mode():
        return v1.decode_outputs(net(torch.from_numpy(a)[None,None].to(info['device'])-.5),info['threshold'])[0]

def parameters():
    return json.loads((HERE/'parameters.json').read_text())

def frame_from_pass(size,first,*,already_cropped=False,params=None):
    p=parameters() if params is None else params
    whole=Frame((0,0,*size),tuple(size),'already cropped' if already_cropped else 'conservative bypass')
    if already_cropped:return whole
    q=np.asarray([i['corners'] for i in first['outlines']],dtype=float)
    if len(q):
        h=float(np.median(np.ptp(q[:,:,1],axis=1)))
        span=float(np.ptp(q[:,:,1]))
        if h>=p['gate_height'] and span>=p.get('gate_span',0.):return whole
    # Low-score peaks are localization proposals only; final detection remains .5.
    items=[i for i in first['peaks'] if i['score']>=p['proposal_threshold']]
    if len(items)<3:return Frame(whole.box,whole.size,'insufficient evidence')
    q=np.asarray([i['corners'] for i in items]); c=q.mean(axis=1)
    widths=np.ptp(q[:,:,0],axis=1); heights=np.ptp(q[:,:,1],axis=1)
    # Reject conspicuous lateral/broad false peaks without straightening scoliosis.
    medx=np.median(c[:,0]); medw=np.median(widths); medh=np.median(heights)
    keep=(abs(c[:,0]-medx)<max(.15,1.5*medw))&(widths<2*medw)&(heights<2*medh)
    q=q[keep]
    if len(q)<3:return Frame(whole.box,whole.size,'insufficient central evidence')
    lo=float(q[:,:,1].min());hi=float(q[:,:,1].max());span=hi-lo
    height=max(span*(1+2*p['margin']),np.median(np.ptp(q[:,:,1],axis=1))/p['target_height'])
    height=min(1.,height)
    cy=(lo+hi)/2
    y0=max(0.,min(1-height,cy-height/2));y1=y0+height
    # Match the learn-set film aspect, while containing every retained proposal.
    width=max(height*size[1]/size[0]/p['aspect'],float(np.ptp(q[:,:,0]))+2*p['xmargin'])
    width=min(1.,width);cx=float(np.median(q.mean(axis=1)[:,0]))
    x0=max(0.,min(1-width,cx-width/2));x1=x0+width
    box=(int(np.floor(x0*size[0])),int(np.floor(y0*size[1])),int(np.ceil(x1*size[0])),int(np.ceil(y1*size[1])))
    return Frame(box,tuple(size),'small-spine crop')

def find_frame(film,*,first_pass=None,model=None,already_cropped=False):
    """Film may be a PIL image or image path; returns an original-pixel Frame."""
    if not isinstance(film,Image.Image):
        with Image.open(film) as im:return find_frame(im,first_pass=first_pass,model=model,already_cropped=already_cropped)
    if already_cropped:return Frame((0,0,*film.size),film.size,'already cropped')
    first=infer(film,model) if first_pass is None else first_pass
    return frame_from_pass(film.size,first)

def predict(film,*,first_pass=None,model=None,already_cropped=False,params=None):
    """Return (original-fraction outlines, Frame); no count forcing or merging."""
    if not isinstance(film,Image.Image):
        with Image.open(film) as im:return predict(im,first_pass=first_pass,model=model,already_cropped=already_cropped,params=params)
    first=infer(film,model) if first_pass is None else first_pass
    frame=frame_from_pass(film.size,first,already_cropped=already_cropped,params=params)
    return (first['outlines'] if frame.unchanged else frame.map_outlines(infer(frame.crop(film),model)['outlines'])),frame
