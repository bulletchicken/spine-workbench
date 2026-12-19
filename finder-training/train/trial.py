# trial.py train --epochs N --out runs/<name>      train on the labelled real front films
# trial.py test --run runs/<name>                   score on the 128 test films, beside the current finder
#
# A trial: can a small network trained on 481 labelled front films find
# vertebrae better than the hand-built finder? It learns one thing per vertebra: where its centre is
# (a heat map) and where its four corners lie from there. No pretrained weights are used.
import argparse, csv, json, math, os, random, time
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # the finder-training folder
BASE = f'{ROOT}/real-films/aasce-2019/boostnet_labeldata'
H, W, S = 768, 384, 4          # working size and the stride of the output maps
HO, WO = H // S, W // S
DEV = torch.device('mps' if torch.backends.mps.is_available() else 'cpu')


def load_split(split):
    files = [r[0] for r in csv.reader(open(f'{BASE}/labels/{split}/filenames.csv'))]
    rows = [np.array(list(map(float, r)), dtype=np.float32) for r in csv.reader(open(f'{BASE}/labels/{split}/landmarks.csv'))]
    images, points, sizes = [], [], []
    for name, r in zip(files, rows):
        im = Image.open(f'{BASE}/data/{split}/{name}').convert('L')
        sizes.append(im.size)
        images.append(np.asarray(im.resize((W, H), Image.BILINEAR), dtype=np.float32) / 255.0)
        points.append(np.stack([r[:68], r[68:]], 1).reshape(17, 4, 2))   # fractions of width and height; TL, TR, BL, BR
    return files, torch.from_numpy(np.stack(images))[:, None], torch.from_numpy(np.stack(points)), sizes


def block(i, o, stride=1):
    return nn.Sequential(nn.Conv2d(i, o, 3, stride, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True),
                         nn.Conv2d(o, o, 3, 1, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.e1, self.e2, self.e3 = block(1, 24, 2), block(24, 48, 2), block(48, 96, 2)
        self.e4, self.e5 = block(96, 160, 2), block(160, 224, 2)
        self.d4, self.d3, self.d2 = block(224 + 160, 160), block(160 + 96, 96), block(96 + 48, 64)
        head = lambda o: nn.Sequential(nn.Conv2d(64, 64, 3, 1, 1), nn.ReLU(inplace=True), nn.Conv2d(64, o, 1))
        self.heat, self.corners, self.sub = head(1), head(8), head(2)
        self.heat[-1].bias.data.fill_(-2.19)

    def forward(self, x):
        a = self.e1(x); b = self.e2(a); c = self.e3(b); d = self.e4(c); e = self.e5(d)
        up = lambda t, like: F.interpolate(t, size=like.shape[-2:], mode='bilinear', align_corners=False)
        u = self.d4(torch.cat([up(e, d), d], 1)); u = self.d3(torch.cat([up(u, c), c], 1)); u = self.d2(torch.cat([up(u, b), b], 1))
        return self.heat(u), self.corners(u), self.sub(u)


def augment(img, pts):
    """Random turn, zoom, shift, mirror and exposure. img B x 1 x H x W, pts B x 17 x 4 x 2 in fractions."""
    B, a = img.shape[0], W / H
    ang = (torch.rand(B) * 2 - 1) * math.radians(8)
    sc = 0.82 + torch.rand(B) * 0.40
    flip = torch.where(torch.rand(B) < 0.5, -1.0, 1.0)
    t = torch.stack([(torch.rand(B) * 2 - 1) * 0.10, (torch.rand(B) * 2 - 1) * 0.08], 1)
    cos, sin = torch.cos(ang), torch.sin(ang)
    M = torch.stack([torch.stack([sc * cos * flip, -sc * sin / a], 1), torch.stack([sc * a * sin * flip, sc * cos], 1)], 1)   # B x 2 x 2
    theta = torch.cat([M, t[:, :, None]], 2).to(img.device)
    grid = F.affine_grid(theta, list(img.shape), align_corners=False)
    out = F.grid_sample(img, grid, mode='bilinear', padding_mode='zeros', align_corners=False)
    n = pts * 2 - 1
    n = torch.einsum('bij,bkcj->bkci', torch.linalg.inv(M), n - t[:, None, None, :])
    pts = (n + 1) / 2
    swap = flip < 0
    pts[swap] = pts[swap][:, :, [1, 0, 3, 2]]
    gamma = torch.exp((torch.rand(B, 1, 1, 1, device=img.device) * 2 - 1) * 0.45)
    gain = 0.8 + torch.rand(B, 1, 1, 1, device=img.device) * 0.4
    lift = (torch.rand(B, 1, 1, 1, device=img.device) * 2 - 1) * 0.08
    out = (out.clamp(0, 1) ** gamma * gain + lift + torch.randn_like(out) * 0.015).clamp(0, 1)
    return out, pts


def targets(pts):
    """Heat map, and for each vertebra its cell, corner offsets and the centre's place inside the cell."""
    B = pts.shape[0]
    xy = pts * torch.tensor([WO, HO], dtype=torch.float32)
    ctr = xy.mean(2)
    h = ((xy[:, :, 2] - xy[:, :, 0]).norm(dim=-1) + (xy[:, :, 3] - xy[:, :, 1]).norm(dim=-1)) / 2
    w = ((xy[:, :, 1] - xy[:, :, 0]).norm(dim=-1) + (xy[:, :, 3] - xy[:, :, 2]).norm(dim=-1)) / 2
    sigma = (torch.minimum(h, w) / 5).clamp(min=1.0)
    ys = torch.arange(HO, dtype=torch.float32)[None, None, :, None] + 0.5
    xs = torch.arange(WO, dtype=torch.float32)[None, None, None, :] + 0.5
    g = torch.exp(-((xs - ctr[:, :, 0, None, None]) ** 2 + (ys - ctr[:, :, 1, None, None]) ** 2) / (2 * sigma[:, :, None, None] ** 2))
    cell = ctr.floor().long()
    ok = (cell[..., 0] >= 0) & (cell[..., 0] < WO) & (cell[..., 1] >= 0) & (cell[..., 1] < HO)
    g = g * ok[:, :, None, None]
    heat = g.max(1).values
    cx, cy = cell[..., 0].clamp(0, WO - 1), cell[..., 1].clamp(0, HO - 1)
    b = torch.arange(B)[:, None].expand(B, 17)
    heat[b[ok], cy[ok], cx[ok]] = 1.0
    return heat, cx, cy, ok, (xy - ctr[:, :, None]).reshape(B, 17, 8), ctr - cell.float()


def loss_fn(out, tgt):
    logit, corners, sub = out
    heat, cx, cy, ok, off, frac = [t.to(logit.device) for t in tgt]
    p = torch.sigmoid(logit[:, 0]).clamp(1e-4, 1 - 1e-4)
    pos = (heat == 1).float()
    focal = -(pos * (1 - p) ** 2 * torch.log(p) + (1 - pos) * (1 - heat) ** 4 * p ** 2 * torch.log(1 - p)).sum() / pos.sum().clamp(min=1)
    b = torch.arange(logit.shape[0], device=logit.device)[:, None].expand_as(cx)
    m = ok.float()[..., None]
    l_c = (F.smooth_l1_loss(corners[b, :, cy, cx], off, reduction='none') * m).sum() / (m.sum() * 8).clamp(min=1)
    l_s = (F.l1_loss(sub[b, :, cy, cx], frac, reduction='none') * m).sum() / (m.sum() * 2).clamp(min=1)
    return focal + 0.25 * l_c + l_s, focal.item(), l_c.item()


# ---- geometry shared by every score
def hull(pts):
    pts = sorted(set(map(tuple, pts)))
    if len(pts) < 3:
        return pts
    cr = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def area(p):
    return abs(sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))) / 2 if len(p) >= 3 else 0.0


def clip(subject, clipper):
    out = subject
    for i in range(len(clipper)):
        a, b = clipper[i], clipper[(i + 1) % len(clipper)]
        side = lambda p: (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        src, out = out, []
        for j in range(len(src)):
            p, q = src[j], src[(j + 1) % len(src)]
            dp, dq = side(p), side(q)
            if dp >= 0: out.append(p)
            if (dp >= 0) != (dq >= 0):
                t = dp / (dp - dq); out.append((p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])))
        if len(out) < 3:
            return []
    return out


def iou(a, b):
    ha, hb = hull(a), hull(b)
    if len(ha) < 3 or len(hb) < 3:
        return 0.0
    inter = area(clip(ha, hb)); union = area(ha) + area(hb) - inter
    return inter / union if union > 0 else 0.0


def match(placed, truth):
    """One-to-one, best overlap first, counting only overlaps of a half or more. Quads are TL, TR, BR, BL."""
    pairs = sorted(((iou(p, t), a, b) for a, p in enumerate(placed) for b, t in enumerate(truth)), reverse=True)
    ua, ub, m = set(), set(), {}
    for s, a, b in pairs:
        if s < 0.5: break
        if a in ua or b in ub: continue
        ua.add(a); ub.add(b); m[a] = b
    return m


def decode(out, thr, limit=30):
    """Peaks of the heat map as outlines. Returns, per film, a list of (score, quad TL TR BR BL in fractions)."""
    logit, corners, sub = out
    p = torch.sigmoid(logit)
    peak = (p == F.max_pool2d(p, 3, 1, 1)).float() * p
    res = []
    for b in range(p.shape[0]):
        flat = peak[b, 0].flatten()
        score, idx = flat.topk(limit)
        items = []
        for s, i in zip(score.tolist(), idx.tolist()):
            if s < thr: break
            cy, cx = divmod(i, WO)
            c = corners[b, :, cy, cx].reshape(4, 2).cpu() + torch.tensor([cx, cy], dtype=torch.float32) + sub[b, :, cy, cx].cpu()
            q = (c / torch.tensor([WO, HO], dtype=torch.float32)).tolist()
            quad = [q[0], q[1], q[3], q[2]]
            if all(iou(quad, k[1]) < 0.5 for k in items):
                items.append((s, quad))
        res.append(items)
    return res


def predict(net, images, thr):
    net.eval(); out = []
    with torch.no_grad():
        for i in range(0, len(images), 16):
            out += decode(net(images[i:i + 16].to(DEV) - 0.5), thr)
    return out


def tally(pred, pts, thr):
    """Found and placed counts at a threshold, on quads in fractions (overlap does not change under stretching)."""
    found = placed = 0
    for items, p in zip(pred, pts):
        quads = [q for s, q in items if s >= thr]
        truth = [[v[0], v[1], v[3], v[2]] for v in p.tolist()]
        found += len(match(quads, truth)); placed += len(quads)
    return found, placed


def train(args):
    torch.manual_seed(7); random.seed(7); np.random.seed(7)
    os.makedirs(args.out, exist_ok=True)
    _, images, points, _ = load_split('training')
    order = torch.randperm(len(images), generator=torch.Generator().manual_seed(7))
    val, trn = order[:48], order[48:]
    net = Net().to(DEV)
    print(f'{sum(p.numel() for p in net.parameters()) / 1e6:.2f} M weights, on {DEV}; {len(trn)} films to learn from, {len(val)} held back', flush=True)
    steps = args.epochs * math.ceil(len(trn) / args.batch)
    opt = torch.optim.AdamW(net.parameters(), lr=args.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=args.lr, total_steps=steps, pct_start=0.08)
    best, t0, log = (-1, None), time.time(), open(f'{args.out}/log.txt', 'a')
    for epoch in range(1, args.epochs + 1):
        net.train(); tot = [0.0, 0.0, 0.0]; n = 0
        perm = trn[torch.randperm(len(trn))]
        for i in range(0, len(perm), args.batch):
            idx = perm[i:i + args.batch]
            img, pts = augment(images[idx].to(DEV), points[idx].clone())
            out = net(img - 0.5)
            loss, lf, lc = loss_fn(out, targets(pts))
            opt.zero_grad(set_to_none=True); loss.backward(); opt.step(); sched.step()
            tot[0] += loss.item(); tot[1] += lf; tot[2] += lc; n += 1
        line = f'epoch {epoch:3d}  loss {tot[0] / n:.3f} (heat {tot[1] / n:.3f}, corners {tot[2] / n:.3f})  {time.time() - t0:5.0f}s'
        if epoch % args.check == 0 or epoch == args.epochs:
            pred = predict(net, images[val], 0.05)
            scores = []
            for thr in (0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5):
                f, p = tally(pred, points[val], thr)
                prec, rec = f / max(p, 1), f / (len(val) * 17)
                scores.append((2 * prec * rec / max(prec + rec, 1e-9), thr, f, p))
            f1, thr, f, p = max(scores)
            line += f'  | held-back films: {f}/{len(val) * 17} found, {p} placed, at {thr}'
            if f1 > best[0]:
                best = (f1, thr)
                torch.save({'net': net.state_dict(), 'thr': thr, 'epoch': epoch}, f'{args.out}/best.pt')
        print(line, flush=True); log.write(line + '\n'); log.flush()
    print(f'done in {(time.time() - t0) / 60:.1f} min; best held-back score {best[0]:.3f} at threshold {best[1]}', flush=True)


def summarise(name, per_film, truths, sizes, keep=None):
    if keep is not None:
        per_film = [p for p, k in zip(per_film, keep) if k]; truths = [t for t, k in zip(truths, keep) if k]
    """per_film: for each film, a list of quads in pixels (TL TR BR BL), top to bottom."""
    T = dict(found=0, placed=0, truth=0); errs, rel = [], []; tight = [0, 0, 0]; right_place = 0; cobb_err = []; whole = 0

    def cobb(quads):
        quads = sorted(quads, key=lambda q: sum(p[1] for p in q))
        if len(quads) < 2: return 0.0
        line = lambda a, b: math.atan2((b[1] - a[1]) * (1 if b[0] >= a[0] else -1), abs(b[0] - a[0]))
        top = [line(q[0], q[1]) for q in quads]
        bot = [line(q[3], q[2]) for q in quads]
        return max(abs(math.degrees(top[i] - bot[j])) for i in range(len(quads)) for j in range(i, len(quads)))

    for quads, truth in zip(per_film, truths):
        quads = sorted(quads, key=lambda q: sum(p[1] for p in q))
        m = match(quads, truth)
        T['found'] += len(m); T['placed'] += len(quads); T['truth'] += len(truth); whole += len(m) >= 16
        for a, b in m.items():
            th = (math.dist(truth[b][0], truth[b][3]) + math.dist(truth[b][1], truth[b][2])) / 2
            same = [math.dist(quads[a][k], truth[b][k]) for k in range(4)]
            flip = [math.dist(quads[a][k], truth[b][[1, 0, 3, 2][k]]) for k in range(4)]
            d = same if sum(same) <= sum(flip) else flip
            errs += d; rel += [x / th for x in d]
            tight[0] += 1; tight[1] += max(d) <= 0.25 * th; tight[2] += max(d) <= 0.10 * th
            right_place += a == b
        cobb_err.append(abs(cobb(quads) - cobb(truth)))
    pct = lambda v, q: sorted(v)[min(len(v) - 1, int(q * (len(v) - 1)))] if v else float('nan')
    return {
        'finder': name,
        'vertebrae found': f"{T['found']}/{T['truth']} ({T['found'] / T['truth']:.1%})",
        'outlines placed that match nothing': T['placed'] - T['found'],
        'films with 16 or 17 of 17 found': f'{whole}/{len(truths)}',
        'corner error, median (share of vertebra height)': round(pct(rel, .5), 3),
        'corner error, 9 in 10 within': round(pct(rel, .9), 3),
        'corner error, median px': round(pct(errs, .5), 1),
        'all four corners within a quarter height': f"{tight[1]}/{tight[0]} ({tight[1] / max(tight[0], 1):.1%})",
        'all four corners within a tenth height': f"{tight[2]}/{tight[0]} ({tight[2] / max(tight[0], 1):.1%})",
        'largest Cobb angle from the outlines, mean error (deg)': round(sum(cobb_err) / len(cobb_err), 1),
        'largest Cobb angle, median error (deg)': round(pct(cobb_err, .5), 1),
    }


def test(args):
    files, images, points, sizes = load_split('test')
    ck = torch.load(f'{args.run}/best.pt', map_location=DEV)
    net = Net().to(DEV); net.load_state_dict(ck['net'])
    t0 = time.time(); pred = predict(net, images, ck['thr']); took = time.time() - t0
    truths, model, classic = [], [], []
    for i, ((w, h), p) in enumerate(zip(sizes, points)):
        px = lambda q: [[c[0] * w, c[1] * h] for c in q]
        truths.append([px([v[0], v[1], v[3], v[2]]) for v in p.tolist()])
        model.append([px(q) for s, q in pred[i]])
        res = json.load(open(f'{ROOT}/preview/audit/pass-{i}.json'))
        quads = []
        for v in (res.get('marks') or [{}])[0].get('vertebrae', []):
            pt = v['marks'].get('points') or {}
            if all(n in pt and 'at' in pt[n] for n in ('supL', 'supR', 'infR', 'infL')):
                quads.append([pt[n]['at'] for n in ('supL', 'supR', 'infR', 'infL')])
        classic.append(quads)
    import re
    number = lambda n: (re.match(r'sunhl-1th-\d+-\w+-\d+-(\d+) [A-Z]', n) or [None, None])[1]
    seen = {number(r[0]) for r in csv.reader(open(f'{BASE}/labels/training/filenames.csv'))} - {None}
    fresh = [number(f) is not None and number(f) not in seen for f in files]
    print(f'test films: {len(files)}; from children with no film in training: {sum(fresh)}; from children also in training: {sum(number(f) in seen for f in files)}; unnamed: {sum(number(f) is None for f in files)}')
    for title, keep in (('ALL 128 TEST FILMS', None), ('ONLY CHILDREN THE NETWORK NEVER SAW', fresh)):
        a, b = summarise('hand-built finder (no training)', classic, truths, sizes, keep), summarise(f"trained network (epoch {ck['epoch']}, threshold {ck['thr']})", model, truths, sizes, keep)
        print('\n' + title)
        for k in a:
            print(f'{k:58s} | {str(a[k]):34s} | {b[k]}')
    print(f'network time for 128 films on {DEV}: {took:.1f}s')
    json.dump({'classic': a, 'model': b, 'outlines': [[(s, q) for s, q in items] for items in pred]}, open(f'{args.run}/test.json', 'w'))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest='cmd', required=True)
    a = sub.add_parser('train'); a.add_argument('--epochs', type=int, default=120); a.add_argument('--batch', type=int, default=8)
    a.add_argument('--lr', type=float, default=2e-3); a.add_argument('--check', type=int, default=5); a.add_argument('--out', default='runs/trial-1')
    a = sub.add_parser('test'); a.add_argument('--run', default='runs/trial-1')
    args = ap.parse_args()
    train(args) if args.cmd == 'train' else test(args)
