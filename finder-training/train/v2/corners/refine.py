"""Full-film corner refinement. Public quads are original PIXELS, TL TR BR BL.

refine(film, outlines) accepts a path, PIL image, or full-resolution grayscale
array (uint8 or float [0,1]); returns an N x 4 x 2 numpy array in original
pixels, in unchanged input order. No labels or detection are used at inference.
"""
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image
import torch
from torch import nn

HERE = Path(__file__).resolve().parent
PATCH = 128
EXTENT = 1.7


class Refiner(nn.Module):
    def __init__(self):
        super().__init__()
        layers = []
        previous = 1
        for channels in (16, 24, 40, 64):
            layers += [nn.Conv2d(previous, channels, 3, stride=2, padding=1),
                       nn.GroupNorm(4, channels), nn.SiLU(),
                       nn.Conv2d(channels, channels, 3, padding=1),
                       nn.GroupNorm(4, channels), nn.SiLU()]
            previous = channels
        self.features = nn.Sequential(*layers)
        self.head = nn.Sequential(nn.Linear(64 * 8 * 8 + 8, 128), nn.SiLU(),
                                  nn.Dropout(0.15), nn.Linear(128, 8))
        nn.init.zeros_(self.head[-1].weight)
        nn.init.zeros_(self.head[-1].bias)

    def forward(self, image, initial):
        mean = image.mean((2, 3), keepdim=True)
        std = image.std((2, 3), keepdim=True).clamp_min(0.04)
        z = self.features(((image - mean) / std).clamp(-4, 4)).flatten(1)
        return self.head(torch.cat([z, initial.flatten(1)], dim=1)).reshape(-1, 4, 2).tanh() * 0.2


def frame(quad):
    q = np.asarray(quad, dtype=np.float64)
    direction = (q[1] - q[0] + q[2] - q[3]) / 2
    width = max(np.linalg.norm(direction), 4.0)
    u = direction / max(np.linalg.norm(direction), 1e-8)
    if np.linalg.norm(u) < 0.5:
        u = np.array([1., 0.])
    # columns are patch x and y unit directions
    axes = np.stack([u, [-u[1], u[0]]], axis=1)
    return q.mean(0), axes, width * EXTENT


def as_image(film):
    if isinstance(film, (str, Path)):
        with Image.open(film) as src:
            return src.convert('L')
    if isinstance(film, Image.Image):
        return film.convert('L')
    a = np.asarray(film)
    if a.ndim != 2:
        raise ValueError('Expected a full-resolution 2D grayscale film')
    if np.issubdtype(a.dtype, np.floating):
        if not np.isfinite(a).all() or a.min() < 0 or a.max() > 1:
            raise ValueError('Float film must be finite and in [0,1]')
        a = np.rint(a * 255).astype(np.uint8)
    return Image.fromarray(a).convert('L')


def crop(image, quad, target=None):
    centre, axes, extent = frame(quad)
    origin = centre - axes @ np.array([extent / 2, extent / 2])
    matrix = axes * (extent / PATCH)
    affine = (matrix[0, 0], matrix[0, 1], origin[0],
              matrix[1, 0], matrix[1, 1], origin[1])
    patch = np.asarray(image.transform((PATCH, PATCH), Image.Transform.AFFINE,
                      affine, Image.Resampling.BILINEAR), dtype=np.uint8)
    initial = ((np.asarray(quad) - centre) @ axes / extent).astype(np.float32)
    truth = None if target is None else ((target - centre) @ axes / extent).astype(np.float32)
    return patch, initial, truth, (centre, axes, extent)


def guarded_update(quad, delta, geometry, blend=1.0):
    centre, axes, extent = geometry
    q = np.asarray(quad, dtype=np.float64)
    displacement = np.asarray(delta, dtype=np.float64) @ axes.T * extent
    height = (np.linalg.norm(q[0] - q[3]) + np.linalg.norm(q[1] - q[2])) / 2
    # A per-corner displacement cap is inference-only; it is NOT a promise
    # that true-label IoU cannot decrease (labels are unavailable here).
    lengths = np.linalg.norm(displacement, axis=1)
    displacement *= np.minimum(1., 0.25 * height / np.maximum(lengths, 1e-8))[:, None]
    return q + blend * displacement


@lru_cache(maxsize=4)
def load_model(weights=str(HERE / 'best.pt'), device='cpu'):
    checkpoint = torch.load(weights, map_location='cpu', weights_only=True)
    net = make_model(checkpoint.get('architecture', 'regressor')).to(device)
    net.load_state_dict(checkpoint['net'], strict=True)
    net.eval()
    return net, float(checkpoint['blend'])


def make_model(architecture):
    if architecture == 'dense':
        from v2.corners.dense import DenseRefiner
        return DenseRefiner()
    if architecture == 'regressor':
        return Refiner()
    raise ValueError(f'Unknown architecture: {architecture}')


def refine(film, outlines, *, weights=None, device='cpu', threads=3):
    """Return refined pixel quads; accepts zero outlines and keeps their order.

    For common/v1 fraction quads, multiply by original (width,height) first,
    then divide the result by that same size if fractions are needed.
    Model loading is cached. CPU timing excludes the one-time load.
    """
    if not 1 <= threads <= 3:
        raise ValueError('threads must be 1..3')
    torch.set_num_threads(threads)
    q = np.asarray(outlines, dtype=np.float64)
    if q.size == 0:
        return np.empty((0, 4, 2), dtype=np.float64)
    if q.ndim != 3 or q.shape[1:] != (4, 2) or not np.isfinite(q).all():
        raise ValueError('outlines must be finite N x 4 x 2 pixel quads')
    if device == 'auto':
        device = 'mps' if torch.backends.mps.is_available() else 'cpu'
    net, blend = load_model(str(Path(weights).resolve()) if weights else str(HERE / 'best.pt'), device)
    image = as_image(film)
    crops = [crop(image, quad) for quad in q]
    x = torch.from_numpy(np.stack([r[0] for r in crops]).copy()).unsqueeze(1).to(device).float() / 255
    initial = torch.from_numpy(np.stack([r[1] for r in crops])).to(device)
    with torch.inference_mode():
        deltas = net(x, initial).cpu().numpy()
    return np.stack([guarded_update(a, d, r[3], blend) for a, d, r in zip(q, deltas, crops)])
