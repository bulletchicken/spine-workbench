"""Tiny learned endpoint head on peak metadata, no image access or torch at inference."""
from functools import lru_cache
from pathlib import Path
import numpy as np


def features(peaks):
    from .select import geometry
    c,w,h,norm = geometry([p['corners'] for p in peaks])
    s = np.clip([p['score'] for p in peaks], .001, .999)
    reliable = s >= .5
    if reliable.sum() < 3: reliable = s >= np.median(s)
    y = c[:,1]
    lo, hi = np.quantile(y[reliable], [.05,.95])
    spread = max(hi-lo,.1)
    above = ((y[:,None] > y[None,:]) * reliable[None,:]).sum(1)/17
    below = ((y[:,None] < y[None,:]) * reliable[None,:]).sum(1)/17
    median_w,median_h = np.median(w[reliable]),np.median(h[reliable])
    cols = [c[:,0], y, np.log(w), np.log(h), s, np.log(s/(1-s)),
            (y-lo)/spread,(hi-y)/spread,above,below,
            np.log(w/median_w),np.log(h/median_h),norm[:,0],norm[:,1]]
    # Closest reliable candidate above/below, then distance and relative size.
    for direction in (-1,1):
        dist=(y[None,:]-y[:,None])*direction
        valid=(dist>.008)&reliable[None,:]
        nearest=np.argmin(np.where(valid,dist,np.inf),axis=1)
        exists=valid.any(1)
        cols.extend([np.where(exists,np.clip(dist[np.arange(len(y)),nearest]/h,0,8),8),
                     np.where(exists,np.log(w[nearest]/w),0),
                     np.where(exists,s[nearest],0)])
    return np.stack(cols,axis=1)


@lru_cache(maxsize=4)
def weights(path):
    with np.load(path,allow_pickle=False) as z: return {k:z[k] for k in z.files}


def endpoint_cost(peaks, model):
    a=model
    x=np.clip((features(peaks)-a['mean'])/a['std'],-8,8)
    logits=np.tanh(x@a['w1'].T+a['b1'])@a['w2'].T+a['b2']
    logits-=logits.max(axis=0,keepdims=True)
    return -logits+np.log(np.exp(logits).sum(axis=0,keepdims=True))
