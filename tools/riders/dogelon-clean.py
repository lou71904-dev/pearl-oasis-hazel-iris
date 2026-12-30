"""Remakes Dogelon's hair, blazer, shirt and paws as solid shapes, so they never crack when thinned for phones.
Each is measured from the original surface, thickened, filled and re-skinned. python3 dogelon-clean.py <folder>"""
import sys, json, os, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../pilots'))
from make import ell, cap, su, ln, V
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, map_coordinates, label
from skimage.measure import marching_cubes
from PIL import Image, ImageEnhance
D = sys.argv[1]+'/'; info = json.load(open(D+'w/list.json')); A = np.asarray(Image.open(D+'atlas.jpg')).astype(float); H, W = A.shape[:2]; rng = np.random.default_rng(1)
G = {}
for k, j, n in info['out']:
    p = np.fromfile(D+f'w/{k}_{j}_p.bin', 'f4').reshape(-1, 3); u = np.fromfile(D+f'w/{k}_{j}_u.bin', 'f4').reshape(-1, 2); i = np.fromfile(D+f'w/{k}_{j}_i.bin', 'u4').reshape(-1, 3)
    m = u[i].mean(1); G[k, n] = (p[i], A[np.clip((m[:, 1]*H).astype(int), 0, H-1), np.clip((m[:, 0]*W).astype(int), 0, W-1)])
light = lambda c: c.min(1) > 130
def cloud(tris, step=.0022):
    a = .5*ln(np.cross(tris[:, 1]-tris[:, 0], tris[:, 2]-tris[:, 0])); n = np.maximum(1, np.ceil(a/step**2)).astype(int); t = np.repeat(np.arange(len(tris)), n); r = rng.random((len(t), 2)); s = np.sqrt(r[:, :1]); w = np.concatenate([1-s, s*(1-r[:, 1:]), s*r[:, 1:]], 1)
    return np.concatenate([(tris[t]*w[..., None]).sum(1), tris.reshape(-1, 3)])
COL = dict(hair='#7a4426', coat='#263d6e', shirt='#d5e6f5', white='#fffdf8', fur='#f3cf58', dark='#1b2440'); NAMES = list(COL); parts = []
def solid(node, name, tris, colour, thick=.006, res=.0045, smooth=1.0, plugs=()):
    lo, hi = tris.reshape(-1, 3).min(0)-.03, tris.reshape(-1, 3).max(0)+.03; n = np.ceil((hi-lo)/res).astype(int); X = np.stack(np.meshgrid(*[lo[a]+np.arange(n[a])*res for a in range(3)], indexing='ij'), -1)
    d = cKDTree(cloud(tris)).query(X.reshape(-1, 3), distance_upper_bound=.05, workers=2)[0].reshape(n); f = np.minimum(d, .05)-thick
    for g in plugs: f = np.minimum(f, g(X))
    lab, _ = label(f > 0); out = lab[0, 0, 0]; f = np.where((f > 0) & (lab != out), -.004, f)   # anything sealed inside is solid
    f = gaussian_filter(np.clip(f, -.02, .02), smooth); v, t, _, _ = marching_cubes(f, 0); g = np.stack([map_coordinates(q, v.T, order=1) for q in np.gradient(f)], 1); g /= np.maximum(ln(g), 1e-9)[:, None]; v = v*res+lo
    parts.append([node, name, v, g, t, colour]); print(node, name, len(t), flush=True)
bc, cc = G['body', 'cloth']; hc = G['head', 'cloth'][0]; bb, cb = G['body', 'body']; mid = bb.mean(1)
solid('body', 'coat', np.concatenate([bc[~light(cc)], hc]), 'coat', .005, .0042, .8, [lambda p: np.maximum(cap((0, .02, .10), (0, .30, .085), .115, .085)(p), -(p[..., 2]-.03))])
solid('body', 'shirt', bc[light(cc)], 'shirt', .004, .004, .8, [lambda p: np.maximum(cap((0, .03, .085), (0, .30, .075), .10, .07)(p), -(p[..., 2]-.0))])
solid('body', 'chest', bb[(cb[:, 2] > 150) & (mid[:, 1] > .2)], 'white', .006, .0045, 1., [cap((0, .30, .06), (0, .42, .045), .06, .07)])
solid('body', 'tail', bb[(mid[:, 2] > .19)], 'fur', .006, .005, 1.2)
for s, k in ((1, 'armL'), (-1, 'armR')):
    c, q = G[k, 'cloth']; b, _ = G[k, 'body']; m = b.mean(1); L = light(q); sh = V(s*.175, .285, .075)
    solid(k, 'sleeve', c[~L], 'coat', .005, .0042, .9, [cap(sh, tuple(c[~L].reshape(-1, 3)[np.argsort(c[~L].reshape(-1, 3)[:, 1])[:400]].mean(0)*V(1, 1, 1)), .052, .034)])
    solid(k, 'cuff', c[L], 'shirt', .004, .004, .8)
    solid(k, 'paw', b[m[:, 2] < -.05], 'white', .0055, .0042, 1.1)
hair = G['head', 'hair'][0]
solid('head', 'hair', hair, 'hair', .0045, .0042, .75, [ell((0, .735, .055), (.115, .100, .105))])
trees = {n: cKDTree(np.concatenate([p[2] for p in parts if p[0] == n]+([G['head', 'body'][0].reshape(-1, 3)[::2]] if n == 'head' else []))) for n in ('body', 'head', 'armL', 'armR')}
for node, name, v, g, t, c in parts:
    o = np.zeros(len(v))
    for q, k in ((.012, .9), (.03, .8), (.07, .6)): o += np.clip(1-trees[node].query(v+g*q, workers=2)[0]/q, 0, 1)*k
    a = np.clip(1-o*(.62 if name == 'hair' else .5), .05, 1)
    if name == 'hair': a = np.clip(a*(.72+.38*np.clip((v[:, 1]-.45)/.35, 0, 1)), .05, 1)
    x = (NAMES.index(c)+.5)/len(NAMES); u = np.stack([np.full(len(a), 2/3+.004+x*.325), .004+(1-a)*.480], 1)
    for q, z, T in (('p', v, 'f4'), ('n', g, 'f4'), ('u', u, 'f4'), ('i', t, 'u4')): z.astype(T).tofile(D+f'w/s_{node}_{name}_{q}.bin')
json.dump(dict(solid=[[p[0], p[1]] for p in parts]), open(D+'w/solid.json', 'w'))
for src, dst in (('atlas.jpg', 'atlas2.jpg'), ('atlas-lite.jpg', 'atlas2-lite.jpg')):
    im = ImageEnhance.Color(Image.open(D+src).convert('RGB')).enhance(1.28); w, h = im.size; x0, h2 = int(w*2/3), h//2; r = np.linspace(0, 1, h2)[:, None, None]; b = np.array([[int(COL[n][i:i+2], 16) for i in (1, 3, 5)] for n in NAMES])[None]/255; g = b*(1-r)+(b*V(.36, .28, .42)+V(.012, .01, .03))*r
    im.paste(Image.fromarray((g*255).astype(np.uint8)).resize((w-x0, h2), Image.NEAREST), (x0, 0)); im.save(D+dst, quality=93, subsampling=0)
