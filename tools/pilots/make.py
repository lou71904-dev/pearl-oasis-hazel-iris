"""Models the race pilots from scratch: smooth toy animals built from blended solids.

Each pilot is a list of parts. A part is a distance function, a colour, and optional painted areas with
their own distance functions, whose borders are cut into the mesh so they stay crisp. Shading in creases
is baked into the texture's vertical axis. Output matches the other pilots: body, head, armL, armR.
python3 make.py <out dir> [ids]
"""
import sys, numpy as np
from skimage.measure import marching_cubes
np.seterr(all='ignore')
V = lambda *a: np.array(a, float)
def ln(p): return np.sqrt((p*p).sum(-1))
# ---- solids. p is (...,3). -Z is forward, +X the pilot's right.
def ell(c, r):
    c, r = V(*c), V(*r)
    def f(p):
        q = (p-c)/r; k0 = ln(q); k1 = ln(q/r); return k0*(k0-1)/np.maximum(k1, 1e-6)
    return f
def cap(a, b, r1, r2=None):
    a, b = V(*a), V(*b); r2 = r1 if r2 is None else r2; ab = b-a
    def f(p):
        t = np.clip(((p-a)@ab)/(ab@ab), 0, 1); return ln(p-a-t[..., None]*ab)-(r1+(r2-r1)*t)
    return f
def tor(c, R, r, n=(0,1,0), sq=1.):
    c, n = V(*c), V(*n)/np.linalg.norm(n)
    def f(p):
        q = p-c; h = q@n; d = ln(q-h[..., None]*n)-R; return np.sqrt(d*d+(h/sq)**2)-r
    return f
def box(c, b, r=.01, ry=0., rx=0., rz=0.):
    c, b = V(*c), V(*b); M = rot(rx, ry, rz)
    def f(p):
        q = np.abs((p-c)@M)-b+r; return ln(np.maximum(q, 0))+np.minimum(q.max(-1), 0)-r
    return f
def rot(x=0, y=0, z=0):
    cx, sx, cy, sy, cz, sz = np.cos(x), np.sin(x), np.cos(y), np.sin(y), np.cos(z), np.sin(z)
    return np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])@np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])
def turn(f, c, x=0, y=0, z=0):
    M, c = rot(x, y, z), V(*c); return lambda p: f((p-c)@M+c)
def su(*fs, k=.03):
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            e = g(p); h = np.clip(.5+.5*(e-d)/k, 0, 1); d = e*(1-h)+d*h-k*h*(1-h)
        return d
    return f
def sub(a, b, k=.01):
    def f(p):
        d, e = a(p), -b(p); h = np.clip(.5-.5*(d-e)/k, 0, 1); return d*(1-h)+e*h+k*h*(1-h)
    return f
inter = lambda a, b: (lambda p: np.maximum(a(p), b(p)))
def sinter(a, b, k=.012): return lambda p: -su(lambda q: -a(q), lambda q: -b(q), k=k)(p)
shell = lambda f, t: (lambda p: np.abs(f(p))-t)
off = lambda f, t: (lambda p: f(p)-t)
both = lambda f: (lambda p: f(np.concatenate([np.abs(p[..., :1]), p[..., 1:]], -1)))   # mirror left and right
plane = lambda n, d: (lambda p: p@V(*n)-d)
uni = lambda *fs: (lambda p: np.min([f(p) for f in fs], 0))

PAL, PARTS = [], {}
def col(h):
    if h not in PAL: PAL.append(h)
    return PAL.index(h)
class Pilot:
    def __init__(s): s.parts = {'body': [], 'head': [], 'armL': [], 'armR': []}
    def add(s, where, f, color, paint=(), res=.0075, lo=None, hi=None, want=1.):
        s.parts[where].append((f, color, list(paint), res, lo, hi, want))

def surface(f, start, d):
    """Walks along a ray until it meets the skin."""
    p, d = V(*start), V(*d)/np.linalg.norm(V(*d))
    t = 0
    for _ in range(80):
        s = float(f(p[None]+d*t)[0]); t += s*.8
        if abs(s) < 1e-4: break
    return p+d*t
def normal(f, p):
    e = 1e-3; return (lambda g: g/np.linalg.norm(g))(np.array([f((p+V(*(e*np.eye(3)[i])))[None])[0]-f((p-V(*(e*np.eye(3)[i])))[None])[0] for i in range(3)]))

HC = V(0, .20, -.005)                       # middle of the head, from the neck pivot
def face(P, skin, o):
    """Eyes, brows, nose and mouth, all placed on the skin itself."""
    ex, ey = o.get('eye', (.098, .185)); es = o.get('es', 1.)
    e = surface(skin, (ex, ey, -.6), (0, 0, 1)); n = normal(skin, e); yaw = np.arctan2(-n[0], -n[2]) if 0 else np.arctan2(n[0], -n[2])
    c = e-n*.012
    ball = turn(ell(c, (.040*es, .046*es, .024)), c, 0, -yaw*.9, o.get('slant', .12))
    dark = o.get('pupil', '#0a0a0e')
    iris = o.get('iris')
    if iris:
        P.add('head', both(off(ball, .004)), '#17131a', res=.005)
        ic = c+n*.011; ring = turn(ell(ic, (.0345*es, .041*es, .0215)), ic, 0, -yaw*.9, o.get('slant', .12))
        P.add('head', both(ring), iris, [(both(ell(ic+n*.02+V(-.003, 0, 0), (.0140*es, .0225*es, .03))), dark)], res=.004)
    else: P.add('head', both(ball), dark, res=.005)
    g = c+n*.030+V(-.013, .017, 0); P.add('head', lambda p, g=g: np.minimum(ln(p-g), ln(p-g*V(-1, 1, 1)-V(-.026*0, 0, 0)))-.0085, '#ffffff', res=.004)
    # Heavy upper lids give them their look: half shut, sure of themselves.
    lid = o.get('lid', .35)
    if lid:
        L = inter(off(ball, .013), turn(plane((0, -1, 0), -(c[1]+.046*es*(1-2*lid))), c, 0, 0, o.get('scowl', .28)))
        P.add('head', both(L), o['lidc'], res=.0045)
    if 'brow' in o:
        b = surface(skin, (ex*.98, ey+.083, -.6), (0, 0, 1)); m = normal(skin, b)
        P.add('head', both(turn(ell(b-m*.004, (.040, .015, .014)), b, 0, -np.arctan2(m[0], -m[2]), o.get('browt', .3))), o['brow'], res=.005)
    np_ = surface(skin, (0, o.get('ny', .128), -.7), (0, 0, 1)); nw = o.get('nw', 1.)
    nose = su(ell(np_+V(0, .004, .006), (.034*nw, .021*nw, .022)), ell(np_+V(0, -.012, .004), (.018*nw, .016*nw, .018)), k=.015)
    P.add('head', nose, o.get('nose', '#141216'), res=.0045)
    P.add('head', ell(np_+V(-.010, .014, -.012), (.007, .004, .004)), '#ffffff', res=.0035)
    # Mouth: a seam down from the nose, then a smile to each side.
    pts = []
    my, mw, md = o.get('my', .045), o.get('mw', .062), o.get('md', .018)
    for i in range(9):
        t = i/8; x = mw*t; y = np_[1]-my-md*np.sin(t*np.pi*.62)+.016*t*t*2.2*o.get('smile', 1.)
        pts.append(surface(skin, (x+.0005, y, -.7), (0, 0, 1)))
    top = surface(skin, (0, np_[1]-.02, -.7), (0, 0, 1))
    seg = [cap(top, pts[0], .0042)]+[cap(pts[i], pts[i+1], .0048*(1-.5*i/8)) for i in range(8)]
    P.add('head', both(uni(*seg)), o.get('mouth', '#1a1216'), res=.004)
    return np_

def ears(P, kind, fur, inner, tip=None, at=(.135, .345), size=1., tilt=.32):
    x, y = at; c = V(x, y, .02)
    if kind == 'point':
        H = .17*size
        shape = su(cap(c+V(0, -.05, 0), c+V(.03, H*.55, .004), .072*size, .042*size), cap(c+V(.02, H*.45, .002), c+V(.045, H, .008), .040*size, .010*size), k=.03)
        flat = lambda p: shape((p-c)*V(1, 1, 1.9)+c)/1.3
        hollow = lambda p: shape((p-c-V(.003, .012, -.055))*V(1.32, 1.18, 1.5)+c)
        paint = [(tip[0], tip[1])] if tip else []
        f = turn(flat, c, .08, -.25, -tilt*.3)
        P.add('head', both(sub(f, turn(hollow, c, .08, -.25, -tilt*.3), .008)), fur, [(both(turn(lambda p: hollow(p)-.004, c, .08, -.25, -tilt*.3)), inner)]+([(both(plane((0, -1, 0), -(y+H*.62))), tip)] if tip else []), res=.0055)
    elif kind == 'round':
        e = ell(c+V(.012, .03, 0), (.068*size, .068*size, .030)); h = ell(c+V(.012, .028, -.030), (.047*size, .047*size, .026))
        P.add('head', both(sub(turn(e, c, 0, -.35, 0), turn(h, c, 0, -.35, 0), .008)), fur, [(both(turn(off(h, .004), c, 0, -.35, 0)), inner)], res=.0055)
    elif kind == 'fold':
        a, b, d = c+V(-.02, .02, 0), c+V(.05, .055, -.005), c+V(.082, -.03, -.045)
        f = su(cap(a, b, .035, .036), cap(b, d, .036, .018), k=.03)
        P.add('head', both(lambda p: f((p-c)*V(1, 1, 1)+c)), fur, res=.006)

def torso(P, main, shirt, o):
    """Seated body in a jacket. The legs are down inside the ship, so they are not modelled."""
    T = su(ell((0, .05, .085), (.190, .185, .150)), ell((0, .215, .075), (.165, .150, .118)), ell((0, .30, .07), (.13, .075, .09)), k=.07)
    P.T = T
    vee = inter(both(plane((.93, -.36, 0), -.052)), plane((0, 0, 1), .04))
    paint = [(vee, shirt)]
    if 'stripe' in o: paint = [(both(inter(plane((-1, 0, 0), -.085), plane((1, 0, 0), .120))), o['stripe'])]+paint
    if 'belt' in o: paint.append((inter(plane((0, 1, 0), .012), plane((0, -1, 0), .028)), o['belt']))
    paint += o.get('paint', [])
    P.add('body', T, main, paint, res=.008)
    # Lapels, a rolled collar, a seam and buttons.
    if o.get('lapel'):
        a = [surface(T, (x, y, -.6), (0, 0, 1)) for x, y in ((.088, .345), (.115, .27), (.050, .13))]
        lap = lambda p: np.min([cap(a[0], a[1], .020, .032)(p), cap(a[1], a[2], .032, .010)(p)], 0)
        P.add('body', both(inter(lap, off(T, .010))), o['lapel'], res=.006)
    if o.get('collar'):
        P.add('body', turn(tor((0, .352, .062), .098, .026, sq=1.5), (0, .352, .062), .22), o['collar'], res=.006)
    if o.get('buttons'):
        q = [surface(T, (.0, y, -.6), (0, 0, 1)) for y in (.20, .14, .08)]
        P.add('body', uni(*[ell(b, (.010, .010, .007)) for b in q]), o['buttons'], res=.0045)
    if o.get('epaulette'):
        P.add('body', both(turn(box((.165, .325, .075), (.052, .013, .040), .010), (.165, .325, .075), 0, 0, -.42)), o['epaulette'][0], res=.005)
        P.add('body', both(uni(*[cap((.205+.006*np.cos(i), .300, .048+i*.0105), (.216, .262, .046+i*.0115), .0062) for i in range(6)])), o['epaulette'][1], res=.0045)
    if o.get('zip'):
        q = [surface(T, (0, y, -.6), (0, 0, 1)) for y in np.linspace(.30, -.05, 9)]
        P.add('body', uni(*[cap(q[i], q[i+1], .0055) for i in range(8)]), o['zip'], res=.0045)
    if o.get('badge'):
        b = surface(T, (-.085, .20, -.6), (0, 0, 1)); m = normal(T, b)
        P.add('body', lambda p: np.maximum(ln(np.cross(p-b, m))-.026, np.abs((p-b)@m)-.006), o['badge'][0], [(lambda p: ln(np.cross(p-b, m))-.013, o['badge'][1])], res=.004)
    if 'tail' in o: P.add('body', o['tail'][0], o['tail'][1], o['tail'][2:] and [o['tail'][2]] or (), res=.009)

def arms(P, sleeve, cuff, hand, o):
    S, E, W, H = V(.183, .292, .078), V(.232, .175, -.045), V(.150, .188, -.170), V(.118, .200, -.225)
    for side, nm in ((1, 'armR'), (-1, 'armL')):
        m = V(side, 1, 1)
        s, e, w, h = S*m, E*m, W*m, H*m
        arm = su(ell(s+V(-.022*side, .0, .0), (.075, .078, .078)), cap(s, e, .064, .056), cap(e, w, .056, .046), k=.03)
        paint = []
        if 'band' in o:
            d = (e-s)/np.linalg.norm(e-s); k0 = s+(e-s)*.55
            paint.append((lambda p, d=d, k0=k0: np.abs((p-k0)@d)-.016, o['band']))
        P.add(nm, arm, sleeve, paint, res=.007)
        d = (w-e)/np.linalg.norm(w-e)
        P.add(nm, cap(w-d*.030, w+d*.004, .053, .055), cuff, res=.006)
        glove = su(ell(h, (.044, .040, .050)), cap(h+V(-.018*side, .020, .010), h+V(-.040*side, .034, -.020), .017, .014), ell(h+V(.004*side, -.004, -.034), (.038, .032, .030)), k=.02)
        P.add(nm, glove, hand, res=.006)

def goggles(P, skin, frame, glass, strap, y=.292, lift=.0):
    c = surface(skin, (.078, y, -.6), (0, 0, 1)); n = normal(skin, c); c = c+n*.017; yaw = np.arctan2(n[0], -n[2]); pit = .45
    r = turn(tor(tuple(c), .052, .0165, (0, 0, 1)), c, -pit, -yaw, 0); lens = turn(ell(tuple(c), (.050, .050, .022)), c, -pit, -yaw, 0)
    P.add('head', both(r), frame, res=.005); P.add('head', both(lens), glass, res=.005)
    P.add('head', lambda p: ln(p-c-V(-.032, .024, -.012)), '#ffffff', res=.004) if 0 else None
    P.add('head', cap(c*V(-.3, 1, 1)+V(0, .004, -.004), c*V(.3, 1, 1)+V(0, .004, -.004), .012), frame, res=.005)
    P.add('head', sinter(off(skin, .012), turn(lambda p: np.abs(p[..., 1]-y-.012)-.020, (0, y, 0), .24)), strap, [], res=.007)

def lumps(ring, r, seed, jitter=.25):
    R = np.random.default_rng(seed); return [ell(q, (r*(1+jitter*(R.random()-.5)),)*3) for q in ring]

# =============================== the pilots ===============================
def husky():
    P = Pilot(); dark, light, w = '#56687e', '#ffffff', '#f6f8fb'
    skull = su(ell((0, .205, .0), (.225, .200, .205)), ell((0, .135, -.03), (.205, .125, .165)), ell((0, .115, -.165), (.098, .072, .098)), k=.06)
    fluff = both(uni(cap((.18, .11, .0), (.262, .055, .02), .040, .008), cap((.18, .15, .01), (.272, .125, .03), .036, .007)))
    H = su(skull, fluff, k=.03)
    mask = su(both(ell((.10, .085, -.17), (.155, .125, .20))), ell((0, .09, -.2), (.13, .12, .2)), both(ell((.075, .285, -.20), (.048, .040, .09))), k=.03)
    blaze = both(plane((.98, .18, 0), .052))
    P.add('head', H, dark, [(lambda p: np.maximum(mask(p), p[..., 2]-.02), w), (lambda p: np.maximum(np.maximum(ell((0, .12, -.18), (.055, .20, .2))(p), -mask(p)*0-1), p[..., 2]), w)], res=.007)
    face(P, skull, dict(iris='#6fc6ff', lidc=dark, lid=.30, scowl=.34, slant=.2, es=.98)); ears(P, 'point', dark, '#e9cfd2', at=(.125, .345), size=1.05)
    goggles(P, skull, '#c9d2da', '#1d3a5c', '#23314a', y=.318)
    torso(P, '#24324c', '#eef2f6', dict(stripe='#6fb4ee', zip='#c9d2da', collar='#eef2f6', badge=('#6fb4ee', '#ffffff'))); arms(P, '#24324c', '#6fb4ee', w, dict(band='#6fb4ee'))
    return P
def bulldog():
    P = Pilot(); tan, w = '#c98246', '#fbf3e8'
    skull = su(ell((0, .205, .01), (.225, .185, .20)), both(ell((.105, .085, -.095), (.108, .092, .110))), ell((0, .125, -.150), (.105, .070, .070)), ell((0, .045, -.105), (.115, .055, .085)), k=.045)
    mask = su(ell((0, .07, -.19), (.17, .10, .17)), ell((0, .22, -.21), (.040, .16, .12)), k=.03)
    P.add('head', skull, tan, [(lambda p: np.maximum(mask(p), p[..., 2]+.02), w)], res=.007)
    face(P, skull, dict(lidc=tan, lid=.42, scowl=.42, ny=.150, nw=1.25, my=.052, mw=.105, md=-.012, smile=-1.7, eye=(.105, .205), brow='#8a4f24', browt=.42)); ears(P, 'fold', '#9c5c2c', '#e2a98e', at=(.135, .325))
    a = surface(skull, (.052, .070, -.6), (0, 0, 1)); P.add('head', both(turn(ell(a+V(0, .014, .004), (.012, .022, .010)), a, 0, 0, .08)), '#fffdf4', res=.0045)
    for z, x in ((-.12, .3), (-.03, .3)): pass
    helm = inter(off(ell((0, .235, .015), (.245, .195, .225)), .0), plane((0, -1, 0), -.262)); P.add('head', helm, '#f08a24', [(lambda p: np.abs(p[..., 0])-.024, '#ffb45a')], res=.007)
    P.add('head', turn(lambda p: tor((0, .262, .0), .236, .018, sq=1.)(p*V(1, 1, 1.05)), (0, .262, 0), .06), '#c9661a', res=.006)
    c = V(0, .352, -.198); P.add('head', turn(cap(c, c+V(0, 0, -.030), .040, .044), c, .3), '#4a4038', res=.005); P.add('head', turn(ell(c+V(0, -.002, -.056), (.036, .036, .018)), c, .3), '#fff2c0', res=.005)
    torso(P, '#8a4a24', '#e8c9a0', dict(belt='#3a2a20', buttons='#f2c060', collar='#f08a24', paint=[(both(inter(plane((-1, 0, 0), -.060), inter(plane((1, 0, 0), .092), plane((0, 0, 1), .30)))), '#f08a24')])); arms(P, '#e8c9a0', '#8a4a24', '#5a4030', {})
    return P
def unicorn():
    P = Pilot(); w, lil, pk = '#fbf7ff', '#c9a6f4', '#ffb8d8'
    skull = su(ell((0, .20, .0), (.228, .195, .200)), ell((0, .12, -.03), (.200, .115, .160)), ell((0, .118, -.150), (.082, .055, .075)), k=.06)
    P.add('head', skull, w, [(lambda p: np.maximum(both(ell((.150, .115, -.20), (.045, .030, .09)))(p), p[..., 2]), pk), (lambda p: np.maximum(ell((0, .33, .10), (.21, .17, .21))(p), -p[..., 2]-.13), lil)], res=.007)
    face(P, skull, dict(iris='#a86bff', lidc=w, lid=.16, scowl=-.12, slant=.22, es=1.12, ny=.142, nw=.72, nose='#f08ab0', my=.034, mw=.050, eye=(.103, .200)))
    lash = surface(skull, (.150, .238, -.6), (0, 0, 1)); P.add('head', both(uni(cap(lash, lash+V(.030, .018, -.004), .006, .002), cap(lash+V(.006, -.014, 0), lash+V(.038, -.004, 0), .006, .002))), '#4a3a5e', res=.004)
    ears(P, 'point', w, pk, at=(.128, .345), size=.92)
    b = V(0, .365, -.115); ax = V(0, .92, -.39)
    def horn(p):
        q = p-b; h = q@ax; d = q-h[..., None]*ax; a = np.arctan2(d[..., 0], d@np.cross(ax, V(1, 0, 0))); return (ln(d)-.034*(1-np.clip(h/.215, 0, 1))-.0035*np.cos(a-h*95))*.7+np.maximum(0, h-.215)+np.maximum(0, -h-.02)
    P.add('head', horn, '#ffd97a', res=.0045)
    P.add('head', su(*[ell(q, r) for q, r in (((0, .385, .02), (.060, .055, .085)), ((-.055, .378, -.060), (.055, .040, .075)), ((.045, .390, -.045), (.050, .040, .060)), ((0, .345, .150), (.075, .075, .085)), ((.02, .25, .205), (.070, .085, .060)), ((-.03, .15, .215), (.062, .085, .050)), ((.03, .05, .195), (.050, .080, .045)))], k=.035), lil, [(lambda p: np.sin(p[..., 0]*60+p[..., 1]*26)*.004-.0012, '#9fe6f0')], res=.007)
    torso(P, '#b08cf0', '#ffffff', dict(lapel='#8f6ae0', buttons='#ffd97a', collar='#ffffff', badge=('#ffd97a', '#ffffff'))); arms(P, '#b08cf0', '#ffffff', w, dict(band='#ffb8d8'))
    return P
def panther():
    P = Pilot(); k_, m = '#26242c', '#3b3844'
    skull = su(ell((0, .205, .0), (.222, .185, .198)), ell((0, .125, -.03), (.200, .110, .155)), both(ell((.042, .108, -.155), (.062, .052, .068))), ell((0, .062, -.13), (.070, .042, .062)), k=.05)
    P.add('head', skull, k_, [(lambda p: np.maximum(su(both(ell((.045, .10, -.19), (.075, .055, .08))), ell((0, .06, -.17), (.07, .05, .08)), k=.02)(p), p[..., 2]), m)], res=.007)
    face(P, skull, dict(iris='#ffd21e', lidc=k_, lid=.40, scowl=.46, slant=.30, ny=.142, nw=1.0, nose='#0c0b0f', my=.040, mw=.066, mouth='#0a090c', brow='#4a4654', browt=.46))
    ears(P, 'round', k_, '#6a5a66', at=(.142, .332), size=.98)
    w = [surface(skull, (.072+.012*i, .108-.014*i, -.6), (0, 0, 1)) for i in range(2)]; P.add('head', both(uni(*[cap(q, q+V(.105, .016-.020*i, .020), 0.0048, .0026) for i, q in enumerate(w)])), '#f2ecd8', res=.0036)
    P.add('head', turn(tor((0, .025, .025), .135, .016, sq=1.6), (0, .025, .025), .15), '#ffc81e', res=.006); P.add('head', ell((0, -.002, -.118), (.022, .024, .012)), '#ffe27a', res=.0045)
    torso(P, '#1c1b21', '#ffc81e', dict(lapel='#2e2c35', zip='#ffc81e', stripe='#ffc81e', belt='#ffc81e')); arms(P, '#1c1b21', '#ffc81e', k_, dict(band='#ffc81e'))
    return P
def polar():
    P = Pilot(); w = '#fafcff'
    skull = su(ell((0, .20, .01), (.222, .190, .205)), ell((0, .125, -.02), (.212, .120, .165)), ell((0, .112, -.165), (.090, .066, .098)), k=.06)
    P.add('head', skull, w, [(lambda p: np.maximum(both(ell((.158, .105, -.18), (.036, .024, .09)))(p), p[..., 2]), '#ffd0d4')], res=.007)
    face(P, skull, dict(lidc=w, lid=.10, scowl=-.2, slant=0, es=.86, nw=1.12, my=.044, mw=.056, eye=(.088, .195), brow='#d3dfee', browt=.05)); ears(P, 'round', w, '#c4d6ec', at=(.150, .318), size=.92)
    helm = sinter(ell((0, .225, .02), (.247, .209, .232)), plane((0, -.93, .36), -.300), .02); P.add('head', helm, '#2f6fe0', [(lambda p: np.abs(p[..., 0])-.030, '#f4f8ff')], res=.0065)
    goggles(P, off(skull, .014), '#dfe8f2', '#7fd0ff', '#1b3f86', y=.300)
    P.add('body', su(turn(tor((0, .350, .060), .112, .038, sq=1.3), (0, .35, .06), .18), ell((.105, .30, -.055), (.050, .044, .034)), k=.02), '#ff5a48', res=.0065)
    P.add('body', su(cap((.112, .29, -.066), (.150, .165, -.098), .030, .038), k=.01), '#ff5a48', [(lambda p: np.abs(p[..., 1]-.195)-.012, '#ffffff')], res=.006)
    torso(P, '#3f7fee', '#dfeaff', dict(zip='#dfe8f2', belt='#1b3f86', badge=('#ffffff', '#ff5a48'))); arms(P, '#3f7fee', '#ffffff', w, dict(band='#ffffff'))
    return P
def otter():
    P = Pilot(); br, cr = '#7a5036', '#f0d9b8'
    skull = su(ell((0, .190, .0), (.222, .180, .195)), ell((0, .125, -.035), (.208, .110, .165)), both(ell((.050, .108, -.160), (.070, .056, .066))), k=.055)
    mask = su(ell((0, .07, -.19), (.17, .095, .18)), both(ell((.05, .105, -.21), (.085, .06, .09))), k=.03)
    P.add('head', skull, br, [(lambda p: np.maximum(mask(p), p[..., 2]+.0), cr)], res=.007)
    np_ = face(P, skull, dict(lidc=br, lid=.28, scowl=.10, slant=.08, es=.92, ny=.148, nw=1.2, my=.036, mw=.060, eye=(.092, .205), brow='#5c3a26', browt=.18)); ears(P, 'round', br, '#5c3a26', at=(.178, .262), size=.62)
    P.add('head', both(uni(*[ell(surface(skull, (x, y, -.6), (0, 0, 1)), (.0055,)*3) for x, y in ((.052, .118), (.070, .104), (.054, .096))])), '#5c3a26', res=.0036)
    q = surface(skull, (.080, .105, -.6), (0, 0, 1)); P.add('head', both(uni(*[cap(q+V(0, -.010*i, 0), q+V(.100, .018-.022*i, .012), 0.0046, .0026) for i in range(3)])), '#fff6e6', res=.0036)
    P.add('head', uni(ell((0, .372, -.03), (.030, .040, .05)), cap((0, .37, -.04), (.03, .425, -.055), .020, .006), cap((0, .37, -.02), (-.028, .420, -.02), .018, .005)), br, res=.006)
    goggles(P, skull, '#c79a4a', '#2fd0b8', '#5a2f8e', y=.300)
    P.add('body', turn(tor((0, .352, .055), .165, .040, sq=1.15), (0, .352, .055), .12), '#c79a4a', res=.007)
    P.add('body', uni(*[ell(V(.170*np.sin(a), .392-.022*np.cos(a), .055-.170*np.cos(a)), (.013,)*3) for a in np.arange(12)/12*6.283]), '#ffe0a0', res=.005)
    torso(P, '#6a3fb0', '#2fd0b8', dict(belt='#c79a4a', stripe='#2fd0b8', badge=('#c79a4a', '#2fd0b8'))); arms(P, '#6a3fb0', '#c79a4a', br, dict(band='#2fd0b8'))
    return P
def fox():
    P = Pilot(); o_, w, bk = '#ee7a2a', '#fff8ef', '#2c211f'
    skull = su(ell((0, .200, .0), (.218, .185, .195)), ell((0, .128, -.03), (.198, .108, .155)), cap((0, .115, -.13), (0, .112, -.225), .070, .038), k=.06)
    H = su(skull, both(uni(cap((.165, .125, -.01), (.268, .085, .02), .050, .007), cap((.160, .09, .0), (.240, .025, .02), .042, .007))), k=.035)
    mask = su(both(ell((.115, .072, -.13), (.150, .072, .20))), ell((0, .075, -.22), (.10, .045, .16)), k=.02)
    P.add('head', H, o_, [(mask, w)], res=.007)
    face(P, skull, dict(iris='#5fd06a', lidc=o_, lid=.32, scowl=.30, slant=.30, ny=.118, nw=.85, my=.030, mw=.060, eye=(.090, .205), brow=w, browt=.38)); ears(P, 'point', o_, w, tip=bk, at=(.128, .335), size=1.22)
    cap_ = su(inter(ell((0, .315, .035), (.150, .105, .150)), plane((0, -1, 0), -.318)), cap((0, .375, .03), (.015, .455, .085), .085, .030), k=.05)
    P.add('head', cap_, '#4f9a34', [(lambda p: np.abs(p[..., 1]-.350)-.014, '#2f6420')], res=.0065)
    P.add('head', turn(lambda p: ell((0, .322, -.02), (.185, .014, .235))(p), (0, .322, 0), .10), '#4f9a34', res=.006)
    fb = V(-.115, .345, .03); P.add('head', turn(lambda p: ell(tuple(fb+V(-.02, .075, .05)), (.010, .105, .030))(p), fb, -.55, 0, .30), '#ff4a3a', [(lambda p: np.abs(p[..., 0]+.140+(p[..., 1]-.4)*.3)-.003, '#ffd23a')], res=.0045)
    P.add('body', turn(lambda p: ell((0, .02, .30), (.085, .085, .16))(p), (0, .02, .2), -.5), o_, [(lambda p: ell((0, .16, .46), (.11, .12, .11))(p), w)], res=.009)
    torso(P, '#5f8f3a', '#f1e2c0', dict(belt='#6a4326', collar='#d23a2c', buttons='#ffd23a', lapel='#3f6a26')); arms(P, '#f1e2c0', '#6a4326', bk, {})
    return P
def lion():
    P = Pilot(); g, m, w = '#e8ae4c', '#a9602a', '#fdf0d8'
    skull = su(ell((0, .195, -.02), (.208, .180, .185)), ell((0, .125, -.05), (.188, .108, .150)), both(ell((.042, .108, -.175), (.064, .052, .064))), k=.05)
    P.add('head', skull, g, [(lambda p: np.maximum(su(both(ell((.045, .102, -.21), (.078, .056, .08))), ell((0, .06, -.19), (.08, .05, .09)), k=.02)(p), p[..., 2]), w)], res=.007)
    ring = [(.232*np.sin(a), .175+.215*np.cos(a), .035+.012*np.sin(a*3)) for a in np.linspace(0, 2*np.pi, 17)[:-1]]
    back = [(.170*np.sin(a), .165+.165*np.cos(a), .125) for a in np.linspace(0, 2*np.pi, 11)[:-1]]
    tips = [V(*q)*V(1.18, 1, 1)+V(0, (q[1]-.175)*.16, .02) for q in ring]
    P.add('head', su(ell((0, .17, .09), (.225, .215, .125)), *lumps(ring, .070, 3), *lumps(back, .085, 5), *[cap(ring[i], tips[i], .050, .014) for i in range(16)], k=.028), m, res=.0095)
    face(P, skull, dict(iris='#c98a1e', lidc=g, lid=.30, scowl=.22, slant=.10, ny=.146, nw=1.25, nose='#5a3222', my=.044, mw=.070, eye=(.092, .205), brow='#8a4a1e', browt=.26)); ears(P, 'round', g, w, at=(.168, .325), size=.78)
    # Admiral's cap.
    P.add('head', su(ell((0, .428, .03), (.215, .050, .200)), ell((0, .385, .02), (.165, .055, .160)), k=.04), '#fbfcff', res=.007)
    P.add('head', inter(lambda p: ln((p-V(0, 0, .015))[..., [0, 2]])-.172, lambda p: np.abs(p[..., 1]-.372)-.022), '#1b2f66', [(lambda p: np.abs(p[..., 1]-.360)-.005, '#ffcf4a')], res=.006)
    P.add('head', inter(turn(ell((0, .350, -.135), (.150, .016, .095)), (0, .35, -.1), -.30), plane((0, 0, 1), -.075)), '#14161f', res=.005)
    c = V(0, .392, -.165); P.add('head', uni(ell(c, (.024, .024, .010)), *[turn(ell(c+V(0, .026, 0), (.0075, .018, .007)), c, 0, 0, a) for a in np.arange(5)/5*6.283]), '#ffcf4a', res=.004)
    torso(P, '#22397a', '#ffffff', dict(lapel='#ffcf4a', buttons='#ffcf4a', collar='#ffffff', belt='#ffcf4a', epaulette=('#ffcf4a', '#ffe08a'), badge=('#ffcf4a', '#d23a2c'))); arms(P, '#22397a', '#ffcf4a', '#ffffff', {})
    return P
WHO = dict(elon=husky, saylor=bulldog, vitalik=unicorn, cz=panther, coinbase=polar, kraken=otter, robinhood=fox, cryptocom=lion)

# =============================== meshing ===============================
def mesh(f, res):
    # Coarse pass to find where it is, fine pass inside that box only.
    g = np.arange(-.62, .75, .03); X = np.stack(np.meshgrid(g, g, g, indexing='ij'), -1); d = f(X)
    near = np.argwhere(d < .035)
    if not len(near): return None
    lo, hi = g[near.min(0)]-.032, g[near.max(0)]+.032
    n = np.ceil((hi-lo)/res).astype(int)+1
    ax = [lo[i]+np.arange(n[i])*res for i in range(3)]
    D = np.empty(n)
    for s in range(0, n[0], 24): D[s:s+24] = f(np.stack(np.meshgrid(ax[0][s:s+24], ax[1], ax[2], indexing='ij'), -1))
    if D.min() > 0: return None
    v, t, _, _ = marching_cubes(D, 0); v = v*res+lo
    for _ in range(2):   # settle every point onto the true surface
        v -= grad(f, v)*f(v)[:, None]*.9
    return v, t
def grad(f, v, e=1.5e-3):
    g = np.stack([f(v+V(*(e*np.eye(3)[i])))-f(v-V(*(e*np.eye(3)[i]))) for i in range(3)], -1); return g/np.maximum(ln(g), 1e-9)[:, None]
def cut(v, t, c, g, inside):
    """Splits triangles along g = 0 and gives the inside its own colour."""
    d = g(v); d = np.where(np.abs(d) < 1e-6, 1e-6, d); s = d[t] < 0; k = s.sum(1)
    out, col_ = [t[k == 0], t[k == 3]], [c[k == 0], np.full((k == 3).sum(), inside)]
    V2, base = [v], len(v)
    for want in (1, 2):
        T, C = t[k == want], c[k == want]
        if not len(T): continue
        lone = (s[k == want] == (want == 1)).argmax(1); r = np.arange(len(T)); a, b, e = T[r, lone], T[r, (lone+1) % 3], T[r, (lone+2) % 3]
        u = (d[a]/(d[a]-d[b]))[:, None]; w = (d[a]/(d[a]-d[e]))[:, None]
        ab, ae = v[a]+(v[b]-v[a])*u, v[a]+(v[e]-v[a])*w; i1 = base+r; i2 = i1+len(T); V2 += [ab, ae]; base += 2*len(T)
        tip, rest = np.stack([a, i1, i2], 1), np.concatenate([np.stack([i1, b, e], 1), np.stack([i1, e, i2], 1)])
        ins = np.full(len(T), inside)
        out += [tip, rest]; col_ += [ins if want == 1 else C, np.tile(C if want == 1 else ins, 2)]
    return np.concatenate(V2), np.concatenate(out), np.concatenate(col_)
def bake(P, who, out):
    piv = dict(body=V(0, 0, 0), head=V(0, .383, .038), armL=V(-.183, .292, .078), armR=V(.183, .292, .078))
    world = [(lambda p, f=f, q=(V(0, .383, .038) if w == 'head' else V(0, 0, 0)): f(p-q)) for w, l in P.parts.items() for f, *_ in l]
    res = {}
    for w, l in P.parts.items():
        q = piv['head'] if w == 'head' else V(0, 0, 0); Vs, Ns, Us, Ts, Ps, n0 = [], [], [], [], [], 0
        for pi, (f, c, paint, r, *_r) in enumerate(l):
            got = mesh(f, r)
            if got is None: print(who, w, pi, 'empty'); continue
            v, t = got; cc = np.full(len(t), col(c))
            for g, pc in paint: v, t, cc = cut(v, t, cc, g, col(pc))
            # Neighbours worked out the same cut point separately. Join them so the skin stays in one piece.
            _, first, same = np.unique(np.round(v*2e4).astype(np.int64)@np.array([1, 1 << 20, 1 << 40]), return_index=True, return_inverse=True); v = v[first]; t = same.reshape(-1)[t]
            ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2]); t, cc = t[ok], cc[ok]
            # One copy of a vertex per colour, so a swatch never bleeds into its neighbour.
            key = t*4096+cc[:, None]; uq, inv = np.unique(key, return_inverse=True); vi, ci = uq//4096, uq % 4096; t = inv.reshape(-1, 3); v = v[vi]
            nrm = grad(f, v); at = v+q
            occ = np.zeros(len(v))
            for h, k in ((.018, 1.), (.045, .9), (.09, .6)):
                dd = np.min([g(at+nrm*h) for g in world], 0); occ += np.clip(1-dd/h, 0, 1)*k
            sh = np.clip(1-occ*.42, .12, 1)*(.86+.14*np.clip(nrm[:, 1]*.6+.6, 0, 1))
            Vs.append(at-piv[w]); Ns.append(nrm); Us.append(np.stack([ci, sh], 1)); Ts.append(t+n0); Ps.append(np.full(len(t), pi)); n0 += len(v)
        res[w+'_v'], res[w+'_n'], res[w+'_u'], res[w+'_t'], res[w+'_p'] = (np.concatenate(a) for a in (Vs, Ns, Us, Ts, Ps)); print(who, w, len(res[w+'_t']), flush=True)
    return res
if __name__ == '__main__':
    out = sys.argv[1]; ids = sys.argv[2:] or list(WHO)
    for i in ids:
        PAL.clear(); r = bake(WHO[i](), i, out); r['pal'] = np.array([[int(h[k:k+2], 16) for k in (1, 3, 5)] for h in PAL], np.uint8)
        import json
        from PIL import Image
        # A strip per colour, dark at the foot. Shadows lean toward blue-violet, the way skylight fills them.
        sh = np.linspace(1, 0, 128)[:, None, None]; base = (r['pal']/255.)[None]; deep = base*V(.30, .24, .42)+V(.012, .010, .03)
        im = np.clip(deep*(1-sh)+base*sh, 0, 1); Image.fromarray((np.repeat(im, 16, 1)*255).astype(np.uint8)).save(f'{out}/{i}.jpg', quality=95, subsampling=0)
        head, blob, at = {}, [], 0
        for k, a in r.items():
            a = np.ascontiguousarray(a, np.uint8 if k == 'pal' else np.uint32 if k[-1] in 'tp' else np.float32); b = a.tobytes(); b += bytes(-len(b) % 4)
            head[k] = [at, a.size]; blob.append(b); at += len(b)
        open(f'{out}/{i}.bin', 'wb').write(b''.join(blob)); json.dump(head, open(f'{out}/{i}.json', 'w'))
