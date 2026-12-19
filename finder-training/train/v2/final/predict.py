"""Frozen v2: frame -> v1 -> crop-coordinate chain -> original-pixel refinement.

predict(film) returns <=17 dictionaries in vertical order, with original-image
fraction TL/TR/BR/BL corners, level and filled_in. Levels are estimates, not
anatomically verified identities. Pass already_cropped=True for known crops.
Switches disable stages for diagnostics. With chain=False public predict caps
v1 to its 17 highest scores and assigns provisional rank levels; run_pipeline
is the uncapped diagnostic interface used to measure unmodified v1.
"""
import sys
sys.dont_write_bytecode = True
from pathlib import Path
from functools import lru_cache
import copy
import numpy as np
import torch
from PIL import Image
from v2.common import v1
from v2.chain.select import select, LEVELS
from v2.corners.refine import as_image, refine
from v2.fulllength.frame import Frame, frame_from_pass, infer
HERE = Path(__file__).resolve().parent

@lru_cache(maxsize=2)
def load_model(device='cpu'):
    v1.configure(3)
    if device == 'auto':
        device = 'mps' if torch.backends.mps.is_available() else 'cpu'
    ck = torch.load(HERE/'best.pt', map_location='cpu', weights_only=True)
    net = v1.reference_module().Net()
    net.load_state_dict(ck['net'], strict=True)
    return net.to(device).eval(), dict(threshold=float(ck['thr']), device=device, epoch=int(ck['epoch']))

def refine_items(image, items, device='cpu'):
    if not items:
        return []
    q = np.asarray([p['corners'] for p in items]) * image.size
    refined = refine(image, q, weights=HERE/'corners.pt', device=device, threads=3) / image.size
    return [dict(p, corners=q.tolist(), centre=q.mean(0).tolist()) for p,q in zip(items,refined)]

def run_pipeline(film, *, framing=True, chain=True, corners=True,
                 already_cropped=False, device='cpu', first_pass=None,
                 refinement_first=False):
    """Diagnostic record, with uncapped v1 when chain=False; never reads labels.

    Refine-before-chain is solely a judge ablation, not the deployed ordering.
    cell and peak_index always refer to the network crop's candidate grid/list.
    """
    image = as_image(film)
    first = infer(image, load_model(device)) if first_pass is None else first_pass
    f = frame_from_pass(image.size, first, already_cropped=already_cropped) if framing else Frame((0,0,*image.size),image.size,'disabled')
    crop_pass = first if f.unchanged else infer(f.crop(image), load_model(device))
    if chain:
        peaks = crop_pass['peaks']
        if corners and refinement_first:
            mapped = refine_items(image, f.map_outlines(peaks), device)
            peaks = [dict(p, corners=f.unmap_points(p['corners']).tolist(), centre=f.unmap_points(p['centre']).tolist()) for p in mapped]
        items = f.map_outlines(select(peaks))
    else:
        items = f.map_outlines(crop_pass['outlines'])
    if corners and not (chain and refinement_first):
        items = refine_items(image,items,device)
    items = sorted(items,key=lambda p: np.mean(p['corners'],axis=0)[1])
    return dict(size=list(image.size), frame=list(f.box), frame_reason=f.reason, outlines=items)

def predict(film, *, framing=True, chain=True, corners=True,
            already_cropped=False, device='cpu'):
    """Film path/PIL/grayscale array in; <=17 fraction-coordinate outlines out."""
    items = run_pipeline(film, framing=framing, chain=chain, corners=corners,
                         already_cropped=already_cropped, device=device)['outlines']
    if not chain:
        items = sorted(sorted(items,key=lambda p:p['score'],reverse=True)[:17],
                       key=lambda p:np.mean(p['corners'],axis=0)[1])
        items = [dict(p,level=LEVELS[i],level_index=i,filled_in=False,
                      level_is_provisional=True) for i,p in enumerate(items)]
    return items
