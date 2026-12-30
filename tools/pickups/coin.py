"""Strikes the coin and draws the crate faces. coin.py <dir with rc0.png, rd0.png (colour and depth of Dogelon's head)> <out dir>
coin.webp  : left Dogelon, right paw, baked gold.  coin-n.webp : the same as normals.
crate.webp : R emblem, G its outline, B panel lines; left paw, right Dogelon."""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter as G, distance_transform_edt as edt, zoom
src, out = sys.argv[1:3]; N = 1024
yy, xx = np.mgrid[0:N, 0:N]; X, Y = (xx+.5)/N*2-1, (yy+.5)/N*2-1; R = np.hypot(X, Y); A = np.arctan2(Y, X)
st = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
def head(size, cx, cy):
    """Depth, line art and mask of the head, placed on an N x N plate."""
    d = np.asarray(Image.open(f'{src}/rd0.png').convert('RGBA')).astype(float); c = np.asarray(Image.open(f'{src}/rc0.png').convert('RGBA')).astype(float)
    m = (d[..., 3] > 128); z = (d[..., 0]+d[..., 1]/255)/255; z[~m] = 0; lum = c[..., :3].mean(2)/255; sat = c[..., :3].max(2)-c[..., :3].min(2)
    blue = (c[..., 2] > c[..., 0]+25); m2 = m.copy(); row = 622   # the chin ends here, the collar does not belong
    neck = m & ~blue; ry, rx = np.mgrid[0:768, 0:768]; m2 &= (ry < row) & ((ry < 520) | (np.abs(rx-384) < np.interp(ry, (520, 550, 575, 595, 610, 622), (240, 196, 150, 104, 62, 14))))
    s = size*N/768; put = lambda im, o: Image.fromarray(im).resize((int(768*s),)*2, o)
    P = lambda im: (lambda f: (f.paste(im, (int(cx*N-384*s), int(cy*N-300*s))), np.asarray(f))[1])(Image.new('F', (N, N)))
    m2 = m2 & ~(blue & (np.arange(768)[:, None] > 480))
    zz = np.where(m2, z, z[m2].min()); lo, hi = z[m2].min(), z[m2].max(); zz = (zz-lo)/(hi-lo)
    zz = np.clip(zz-.55*G(zz, 46)+.30, 0, 1)*m2      # keep the shapes, flatten the ball of the head
    return P(put(zz.astype(np.float32), Image.BICUBIC)), P(put(np.where(m2, lum, 1).astype(np.float32), Image.BICUBIC)), P(put(m2.astype(np.float32), Image.BICUBIC)), P(put(np.where(m2, sat/255, 0).astype(np.float32), Image.BICUBIC))
def paw(r=1., cx=0, cy=0):
    f = np.zeros((N, N)); el = lambda x, y, a, b, t=0: 1-np.sqrt((((X-cx)/r-x)*np.cos(t)+((Y-cy)/r-y)*np.sin(t))**2/a**2+(-((X-cx)/r-x)*np.sin(t)+((Y-cy)/r-y)*np.cos(t))**2/b**2)
    pad = np.maximum.reduce([el(0, .22, .33, .27), el(-.20, .33, .20, .17), el(.20, .33, .20, .17)]); toes = [el(-.46, -.10, .135, .19, -.35), el(-.17, -.36, .145, .205, -.12), el(.17, -.36, .145, .205, .12), el(.46, -.10, .135, .19, .35)]
    return np.maximum.reduce([pad]+toes)
def plate():
    h = .30*st(.985, .955, R)-.0; h = np.where(R < .86, .30-.17*st(.875, .845, R), h)             # raised rim, sunk field
    bead = np.cos(A*48); h += .055*st(-.2, .7, bead)*np.exp(-((R-.795)/.022)**2)                   # beads
    return h
def shade(h, line=None, field=None):
    """Height to normals and to a baked gold colour."""
    k = 34.; gy, gx = np.gradient(G(h, .9)*k); n = np.stack([-gx*N/1024, -gy*N/1024, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    L = np.array([-.45, -.62, .64]); d = np.clip((n*L).sum(-1), 0, 1); H = np.array([-.25, -.36, .9]); sp = np.clip((n*(H/np.linalg.norm(H))).sum(-1), 0, 1)**40
    cav = np.clip((G(h, 14)-h)*7, 0, .75)+np.clip((G(h, 4)-h)*9, 0, .6)
    t = np.clip(-.06+d*1.12-cav*.60-(0 if field is None else .27*G(field, 1.5)), 0, 1); ramp = np.array([(110, 46, 6), (196, 104, 10), (246, 172, 22), (255, 214, 70), (255, 243, 176)], float); p = np.array([0, .30, .56, .80, 1.])
    c = np.stack([np.interp(t, p, ramp[:, i]) for i in range(3)], -1)+sp[..., None]*np.array([90, 90, 90])
    if line is not None: c = c*(1-line[..., None])+np.array([92, 36, 6])*line[..., None]
    return np.clip(c, 0, 255).astype(np.uint8), n
z, lum, m, sat = head(.88, .5, .515); mm = G(m, 1.2)
face = plate(); z = np.clip(z, 0, 1); rel = .10+.62*z; rel += .045*st(.45, .9, G(lum, 1.5))*(z > .1)*mm                    # muzzle, brows and ears stand proud
dark = st(.42, .22, G(lum, 1.))*mm*(sat < .22)*(yy > N*.36); face = np.where(mm > .02, np.maximum(face, face*(1-mm)+(.10+rel)*mm-.10*G(dark, 1.4)), face)
a, na = shade(face, G(dark, .8)*.86, (R < .86)*(1-mm))
pw = paw(.78, 0, .02); back = plate()+.17*st(0, .16, pw)*np.minimum(1, .8+.2*np.sqrt(np.clip(pw, 0, 1)))
for i in range(24):                                                                              # a ring of little rays round the paw
    t = i/24*2*np.pi; u = (X*np.cos(t)+Y*np.sin(t)); v = np.abs(-X*np.sin(t)+Y*np.cos(t)); back += .05*st(.014, .004, v)*st(.60, .62, u)*st(.735, .715, u)
b, nb = shade(back, None, (R < .86)*(1-st(0, .05, pw)))
S = 384; tile = lambda *t: np.concatenate([np.asarray(Image.fromarray(x).resize((S, S), Image.LANCZOS)) for x in t], 1)
Image.fromarray(tile(a, b)).save(f'{out}/coin.webp', quality=90, method=6)
enc = lambda n: ((n*np.array([1, -1, 1])*.5+.5)*255).astype(np.uint8); Image.fromarray(tile(enc(na), enc(nb))).save(f'{out}/coin-n.webp', quality=88, method=6); Image.fromarray(np.concatenate([a, b], 1)).save(f'{src}/coin-big.png')
# ---- the crate's two faces, as masks
def crate(emb):
    d = np.where(emb > .5, 0, edt(emb <= .5))/N*2; line = st(.075, .062, d); q = np.maximum(np.abs(X), np.abs(Y))
    grid = np.maximum(st(.014, .004, np.abs(q-.80)), st(.012, .003, np.abs(np.abs(X)+np.abs(Y)-1.22))*(q < .80)); hexa = np.maximum(grid, st(.02, .0, np.abs(((R*9) % 1)-.5)/9)*.35*(q < .8)*(R > .62))
    return np.stack([np.clip(emb, 0, 1), line, hexa], -1)
z, lum, m, sat = head(.84, .5, .53); e2 = np.clip(G(m, 1.)*(1-.92*np.clip(G(st(.45, .25, lum)*(sat < .22)*m, .8), 0, 1)*(yy > N*.36)), 0, 1); e2 *= 1-.55*(sat > .12)*(lum < .5)*(m > .5)*(yy < N*.46)
c = np.concatenate([(crate(st(0, .05, paw(.92, 0, .05)))*255).astype(np.uint8), (np.dstack([e2, crate(m)[..., 1:]])*255).astype(np.uint8)], 1)
Image.fromarray(c).resize((512, 256), Image.LANCZOS).save(f'{out}/crate.webp', quality=88, method=6)

# ---- flat pictures: the counter in the race, and the menu tile
big = np.concatenate([a, b], 1); disc = Image.fromarray(np.dstack([a, (st(1.0, .985, R)*255).astype(np.uint8)]))
def turned(size, squash, thick):
    w, h = int(size*squash), size; f = disc.resize((w, h), Image.LANCZOS); im = Image.new('RGBA', (size, size)); x0 = (size-w-thick)//2
    ring = Image.new('RGBA', (w, h)); ImageDraw.Draw(ring).ellipse((0, 0, w-1, h-1), fill=(168, 88, 8, 255))
    for i in range(thick, 0, -1): im.alpha_composite(ring if i % 6 > 1 else Image.eval(ring, lambda v: min(255, int(v*1.25)) if v < 255 else v), (x0+i, 0))
    im.alpha_composite(f, (x0, 0)); return im
def outlined(im, w, col=(22, 10, 48, 255)):
    n = im.width+w*2; big = Image.new('RGBA', (n, n)); big.paste(im, (w, w)); al = np.asarray(big)[..., 3] > 100; d = edt(~al); o = np.zeros((n, n, 4), np.uint8); o[...] = col; o[..., 3] = (np.clip(w+.5-d, 0, 1)*255).astype(np.uint8); o = Image.fromarray(o); o.alpha_composite(big); return o
import os
pub = os.path.dirname(os.path.abspath(out)); outlined(turned(512, .94, 18), 22).resize((128, 128), Image.LANCZOS).save(f'{pub}/sprites/coin.png'); outlined(turned(480, .86, 44), 14).save(f'{pub}/hud-l3c/art-coin.webp', quality=88, method=6)
