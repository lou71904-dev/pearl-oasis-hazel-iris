"""Models the nine race rockets with the same solids as the pilots. Nose at -Z. python3 rockets.py <out dir> [ids]"""
import sys, json, numpy as np
from make import *
import make as M
from scipy.interpolate import PchipInterpolator
AX = [0, 2]
class Rocket:
    def __init__(s, id): s.id, s.parts, s.at = id, {k: [] for k in ('paint', 'metal', 'glow', 'glass')}, {}
    def add(s, mat, f, color, paint=(), res=.011, fine=False): s.parts[mat].append((f, color, list(paint), res, fine))
def hullf(prof, sx=1., sy=1., y0=0., facets=0):
    z, r = np.array(prof, float).T; I = PchipInterpolator(z, r); D = I.derivative(); a, b = z[0], z[-1]
    def f(p):
        x, y = p[..., 0]/sx, (p[..., 1]-y0)/sy; q = np.clip(p[..., 2], a, b); rho = np.sqrt(x*x+y*y)
        if facets:
            t = np.arctan2(y, x); w = 2*np.pi/facets; rho = rho*np.cos((t+w/2) % w-w/2)
        d = (rho-I(q))/np.sqrt(1+np.clip(D(q), -6, 6)**2)*min(sx, sy)
        return np.maximum(d, np.maximum(a-p[..., 2], p[..., 2]-b))
    f.r = lambda q: float(I(np.clip(q, a, b))); f.sx, f.sy, f.y0 = sx, sy, y0
    return f
def lathe(prof, c=(0, 0, 0), t=.0):
    """A ring or bell: closed outline of (radius, z) spun round the Z axis."""
    P = np.array(prof, float); c = V(*c); g = poly(P)
    return lambda p: g(np.stack([np.hypot(p[..., 0]-c[0], p[..., 1]-c[1]), p[..., 2]-c[2]], -1))-t
def poly(P):
    A, B = P, np.roll(P, -1, 0)
    def f(q):
        d = np.full(q.shape[:-1], 1e9); s = np.ones(q.shape[:-1])
        for a, b in zip(A, B):
            e, w = b-a, q-a; u = w-np.clip((w@e)/(e@e), 0, 1)[..., None]*e; d = np.minimum(d, (u*u).sum(-1))
            c1, c2, c3 = q[..., 1] >= a[1], q[..., 1] < b[1], e[0]*w[..., 1] > e[1]*w[..., 0]
            s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
        return s*np.sqrt(d)
    return f
def fin(outline, t=.022, roll=0., c=(0, 0, 0), r=.012, taper=.6, sweep=0.):
    """A flat blade. Outline is (distance out, z). roll 0 points right, 90 straight up."""
    g, a, c = poly(np.array(outline, float)), np.radians(roll), V(*c); u, n = V(np.cos(a), np.sin(a), 0), V(-np.sin(a), np.cos(a), 0); far = max(o[0] for o in outline)
    def f(p):
        q = p-c; o, h = q@u, q@n-sweep*np.clip(q@u, 0, 9)**2; th = t*(1-taper*np.clip(o/far, 0, 1)); d = np.stack([g(np.stack([o, q[..., 2]], -1))+r, np.abs(h)-th+r], -1)
        return np.minimum(d.max(-1), 0)+ln(np.maximum(d, 0))-r
    return f
band = lambda z, w: (lambda p: np.abs(p[..., 2]-z)-w)
fore = lambda z: (lambda p: p[..., 2]-z)
aft = lambda z: (lambda p: z-p[..., 2])
stripe = lambda x, w: (lambda p: np.abs(np.abs(p[..., 0])-x)-w)
def rivets(h, z, n, r=.0085, sink=.35):
    """A ring of rivets, made as one rivet repeated round the hull."""
    def f(p):
        t = np.arctan2((p[..., 1]-h.y0)/h.sy, p[..., 0]/h.sx); w = 2*np.pi/n; k = np.round(t/w)*w; R = h.r(z)
        c = np.stack([np.cos(k)*R*h.sx, h.y0+np.sin(k)*R*h.sy, np.full(k.shape, z)], -1); return ln(p-c)-r
    return f
SEAT = V(0, .28, .10)
def cockpit(K, h, rim, inside='#2a2126', glass=True, w=.262, l=.315, z=.075, trim='metal'):
    """Cuts the pilot's hole, lines it, pads the edge and puts up a windshield."""
    top = h.y0+h.r(z)*h.sy
    hole = lambda p: ell((0, top+.02, z), (w, .40, l))(p)
    def body(p): return sub(h, hole, .012)(p)
    K.hole = hole; K.top = top
    K.add(trim, inter(off(shell(off(h, .004), .020), .004), inter(off(hole, .034), lambda p: -hole(p))), rim, res=.010)
    if glass:
        ws = ell((0, top-.02, z-.02), (w*1.02, .30, l*1.02)); K.add('glass', inter(inter(shell(ws, .007), fore(z-.10)), lambda p: top-.01-p[..., 1]), '#9fd4ee', res=.012)
        K.add(trim, inter(inter(shell(ws, .013), band(z-.10, .010)), lambda p: top-.02-p[..., 1]), rim, res=.008)
    K.add('metal', both(cap((.10, top-.055, -.24+z), (.155, top-.03, -.20+z), .017)), '#2a2a30', res=.008)
    # Seat back.
    K.add('paint', turn(box((0, top-.02, z+l*.80), (.150, .17, .035), .03), (0, top, z+l*.8), 0, -.16), inside, res=.012)
    return body, [(lambda p: off(hole, .006)(p), inside)]
def engine(K, c, R, L=.26, bell='#5c5860', ring='#c9a24a', glow='#ffb45a', name=None):
    """Nozzle bell with cooling rings, a dark throat and a hot core."""
    c = V(*c); t = .020*R/.13
    K.add('metal', lathe([(R*.52, -L*.62), (R*.60, -L*.50), (R*.62, -L*.2), (R, L*.42), (R-t, L*.42), (R*.62-t, -L*.12), (R*.40, -L*.40), (R*.40, -L*.62)], c, .004), bell, [(lambda p: np.maximum(np.hypot(p[..., 0]-c[0], p[..., 1]-c[1])-(R*.62+(R*.38)*np.clip((p[..., 2]-c[2]+L*.2)/(L*.62), 0, 1))+t*.55, -(p[..., 2]-c[2]+L*.3)), '#2b1c1c')], res=.009)
    K.add('metal', uni(*[(lambda p, k=k: tor((c[0], c[1], c[2]-L*.2+L*.62*k), R*(.62+.38*k)+.004, .011*R/.13, (0, 0, 1))(p)) for k in (.0, .32, .64, .985)]), ring, res=.008, fine=True)
    K.add('metal', lathe([(0, -L*.95), (R*.62, -L*.95), (R*.72, -L*.86), (R*.72, -L*.60), (R*.55, -L*.52), (0, -L*.52)], c, .004), '#3a363c', res=.010)
    K.add('glow', lathe([(0, -L*.36), (R*.40, -L*.36), (R*.36, -L*.26), (0, -L*.20)], c), glow, res=.010)
    K.mouth = max(getattr(K, 'mouth', 0), R)
    if name: K.at[name] = [float(c[0]), float(c[1]), float(c[2]+L*.42)]
def porthole(K, h, z, ang, r=.075, rim='#c9a24a', glass='#58b8ee', both_=True):
    a = np.radians(ang); u = V(np.cos(a)*h.sx, np.sin(a)*h.sy, 0); c = u*h.r(z)+V(0, h.y0, z); n = V(np.cos(a)/h.sx, np.sin(a)/h.sy, 0); n /= np.linalg.norm(n)
    m = both if both_ else (lambda f: f)
    K.add('metal', m(tor(tuple(c), r, r*.24, tuple(n))), rim, res=.008); K.add('glow', m(lambda p: np.maximum(ln((p-c)-((p-c)@n)[..., None]*n)-r*.95, np.abs((p-c)@n)-.010)), glass, res=.010)
    K.add('metal', m(uni(*[ell(tuple(c+n*r*.18+(np.cos(k)*np.cross(n, V(0, 0, 1))+np.sin(k)*V(0, 0, 1))*r), (.008,)*3) for k in np.arange(8)/8*6.283])), rim, res=.007, fine=True)
def paw(c, r, side=True):
    c = V(*c); q = [((0, -.30), (.52, .42)), ((-.62, .20), (.20, .27)), ((-.23, .55), (.21, .28)), ((.23, .55), (.21, .28)), ((.62, .20), (.20, .27))]
    return lambda p: np.min([(np.sqrt((((p[..., 2]-c[2])/r-x)/a)**2+(((p[..., 1]-c[1])/r-y)/b)**2)-1)*min(a, b)*r for (x, y), (a, b) in q], 0)
def disc(c, r): c = V(*c); return lambda p: np.hypot(p[..., 2]-c[2], p[..., 1]-c[1])-r
def seat(K): K.at.update(riderSeat=[0, .28, .10], gripL=[-.12, .42, -.16], gripR=[.12, .42, -.16])

def dogelon():
    K = Rocket('dogelon'); h = hullf([(-1.02, .012), (-.94, .085), (-.78, .200), (-.52, .335), (-.22, .412), (.10, .428), (.42, .392), (.70, .300), (.86, .235)], 1, .98, -.02)
    b, p = cockpit(K, h, '#c9a24a'); red, cream = '#e2321f', '#fbf3e4'
    K.add('paint', b, cream, [(fore(-.50), red), (inter(band(-.02, .30), lambda q: np.abs(q[..., 1]+.06)-.050), red), (inter(disc((0, -.055, -.02), .150), lambda q: .2-np.abs(q[..., 0])), red), (inter(disc((0, -.055, -.02), .126), lambda q: .2-np.abs(q[..., 0])), cream), (inter(paw((0, -.055, -.02), .094), lambda q: .2-np.abs(q[..., 0])), red), (aft(.62), red)]+p)
    for z in (-.50, .62): K.add('metal', inter(off(h, .013), band(z, .024)), '#d9b050', res=.010); K.add('metal', rivets(h, z+(.05 if z < 0 else -.05), 30), '#d8d0c0', res=.006, fine=True)
    K.add('metal', rivets(h, .30, 32), '#d8d0c0', res=.006, fine=True)
    K.add('metal', uni(cap((0, -.02, -1.00), (0, -.02, -1.22), .012, .005), ell((0, -.02, -1.235), (.026,)*3)), '#e8d9a8', res=.007)
    o = [(.18, .20), (.62, .72), (.66, .98), (.56, .96), (.40, .80), (.18, .78)]
    for a in (18, 162, -38, 218): K.add('paint', fin(o, .026, a, (0, -.02, 0)), red, [(lambda q, a=np.radians(a): .545-(q[..., 0]*np.cos(a)+(q[..., 1]+.02)*np.sin(a)), cream)])
    K.add('paint', fin([(.20, .30), (.56, .80), (.58, .98), (.47, .96), (.20, .76)], .026, 90, (0, -.02, 0)), red, [(lambda q: .455-q[..., 1], cream)])
    porthole(K, h, .47, 8, .058); engine(K, (0, -.02, .97), .200, .30)
    K.at.update(thrusterL=[-.08, -.02, 1.09], thrusterR=[.08, -.02, 1.09]); seat(K); return K
def steel():
    K = Rocket('elon'); h = hullf([(-1.12, .02), (-1.06, .12), (-.90, .245), (-.64, .345), (-.30, .388), (.15, .395), (.80, .392), (.86, .380)], 1, 1, -.01)
    b, p = cockpit(K, h, '#2b3644'); st, bk, bl = '#dfe5ec', '#23262e', '#2f86e8'
    K.add('metal', b, st, [(lambda q: q[..., 1]+.17+.05*np.clip(-q[..., 2]-.4, 0, 1), bk), (inter(band(-.05, 9), lambda q: np.abs(q[..., 1]+.135)-.014), bl)]+[(band(z, .0045), '#7f8894') for z in (-.78, -.46, .42, .62)]+p)
    for z in (-.82, -.42, .46, .66): K.add('metal', rivets(h, z, 36, .0065), '#c2cad4', res=.0055, fine=True)
    for s in (1, -1):
        K.add('metal', fin([(.30, -.86), (.52, -.72), (.53, -.50), (.30, -.46)], .022, 6 if s > 0 else 174, (0, -.03, 0)), st, [(lambda q: q[..., 1]+.03, bk)])
        K.add('metal', fin([(.30, .30), (.60, .56), (.62, .88), (.30, .90)], .026, 4 if s > 0 else 176, (0, -.03, 0)), st, [(lambda q: q[..., 1]+.03, bk), (lambda q: .56-np.abs(q[..., 0]), bl)])
    K.add('metal', fin([(.30, .44), (.60, .70), (.62, .88), (.30, .88)], .022, 90, (0, -.01, 0)), bk, [(lambda q: .545-q[..., 1], bl)])
    porthole(K, h, -.60, 20, .045, '#8a94a2', '#58b4f0'); K.add('glow', both(inter(off(h, .006), inter(band(.30, .16), lambda q: np.abs(q[..., 1]-.10)-.011))), '#7fd0ff', res=.009)
    for x, y in ((-.165, .075), (.165, .075), (0, -.19)): engine(K, (x, y, .95), .135, .24, '#8a8f98', '#c8ced6', '#9fd4ff')
    K.at.update(thrusterL=[-.165, .075, 1.05], thrusterR=[.165, .075, 1.05], thrusterL2=[0, -.19, 1.05]); seat(K); return K
def vault():
    K = Rocket('saylor'); h = hullf([(-.98, .10), (-.95, .235), (-.82, .330), (-.52, .430), (-.10, .470), (.40, .466), (.72, .410), (.82, .370)], 1.0, .92, -.03)
    b, p = cockpit(K, h, '#5a4636'); cu, dk, og = '#b8693a', '#4a3a32', '#ff8f1f'
    K.add('paint', b, cu, [(fore(-.62), dk), (aft(.56), dk), (lambda q: np.abs(np.abs(np.arctan2(q[..., 1]+.03, q[..., 0])*3/np.pi+9.5) % 1-.5)*.4-.0045, '#6e3a20'), (band(-.20, .005), '#6e3a20'), (band(.24, .005), '#6e3a20'), (lambda q: np.maximum(np.maximum(np.abs(q[..., 2]+.40)-.075, 0), (np.abs((q[..., 2]*1.0+q[..., 1]*.8)*9 % 1-.5)-.25)*.05), og)]+p)
    for z, w in ((-.62, .042), (.56, .042), (-.31, .024)): K.add('metal', inter(off(h, .024), band(z, w)), '#8a7a68', res=.011); K.add('metal', rivets(hullf([(-.98, .13), (-.62, .425), (-.1, .495), (.56, .465), (.8, .4)], 1, .92, -.03), z, 22, .014), '#d8c8a8', res=.008, fine=True)
    K.add('metal', lathe([(.0, -1.10), (.12, -1.10), (.20, -1.05), (.26, -.95), (.26, -.90), (0, -.90)], (0, -.03, 0), .008), '#6a6058', [(lambda q: np.hypot(q[..., 0], q[..., 1]+.03)-.10, og)])
    # Vault wheel on each side.
    for s in (1, -1):
        c = V(s*.478, -.05, .06); n = (1, 0, 0)
        K.add('metal', lambda q, c=c, s=s: np.maximum(np.hypot(q[..., 1]-c[1], q[..., 2]-c[2])-.170, np.abs(q[..., 0]-c[0]+s*.012)-.020)-.006, '#8a7a68', [(lambda q, c=c: np.hypot(q[..., 1]-c[1], q[..., 2]-c[2])-.135, '#5a4c40')], res=.010)
        K.add('metal', uni(tor(tuple(c+V(s*.045, 0, 0)), .088, .013, n), *[cap(tuple(c+V(s*.045, 0, 0)), tuple(c+V(s*.045, np.sin(a)*.118, np.cos(a)*.118)), .010) for a in np.arange(6)/6*6.283], ell(tuple(c+V(s*.05, 0, 0)), (.022, .030, .030))), '#ffc45a', res=.008)
    for a in (28, 152, -28, 208): K.add('paint', fin([(.30, .30), (.60, .50), (.66, .62), (.66, .84), (.30, .84)], .045, a, (0, -.03, 0), .018, .2), dk, [(lambda q, a=np.radians(a): .60-(q[..., 0]*np.cos(a)+(q[..., 1]+.03)*np.sin(a)), og)])
    for x in (-.185, .185): engine(K, (x, .07, .93), .150, .26, '#6a5a50', '#d8944a', '#ffa04a')
    engine(K, (0, -.20, .92), .125, .24, '#6a5a50', '#d8944a', '#ffa04a')
    for s in (1, -1): K.add('metal', uni(cap((s*.33, .27, .50), (s*.36, .40, .62), .040), cap((s*.36, .40, .62), (s*.37, .42, .80), .042, .050)), '#6a5a50', [(aft(.74), '#c9661a')], res=.011)
    K.at.update(thrusterL=[-.185, .07, 1.04], thrusterR=[.185, .07, 1.04], thrusterL2=[0, -.20, 1.02]); seat(K); return K
def gem():
    K = Rocket('vitalik'); h = hullf([(-1.10, .012), (-.80, .165), (-.48, .325), (-.14, .402), (.22, .398), (.58, .310), (.82, .215)], 1.02, .98, -.02, 6)
    b, p = cockpit(K, h, '#f2dc9a', '#3a2a52'); lv, wh, pk = '#b79bf2', '#f8f3ff', '#ff9fd0'
    K.add('paint', b, wh, [(fore(-.56), lv), (lambda q: q[..., 1]+.12, lv), (inter(lambda q: np.abs(q[..., 1]+.105)-.013, band(.1, .72)), pk), (aft(.60), lv)]+p)
    for z in (-.56, .60): K.add('metal', inter(off(h, .012), band(z, .020)), '#f2cf7a', res=.010)
    def shard(c, d, L, r, k=6):
        c, d = V(*c), V(*d)/np.linalg.norm(d); u = np.cross(d, V(.3, 1, .2)); u /= np.linalg.norm(u); w = np.cross(d, u)
        def f(q):
            q = q-c; t = q@d; a, e = q@u, q@w; g = np.arctan2(e, a); s = 2*np.pi/k; rho = np.hypot(a, e)*np.cos((g+s/2) % s-s/2); R = r*np.minimum(1, np.minimum((t+.06)/(L*.18)+.55, (L-t)/(L*.42))); return np.maximum((rho-R)*.8, np.maximum(-t-.05, t-L))
        return f
    for s in (1, -1):
        for c, d, L, r, k, m in (((s*.30, -.04, .30), (s*.85, .10, .62), .46, .080, '#c7a6ff', 'paint'), ((s*.28, -.12, .42), (s*.72, -.42, .62), .36, .062, '#8fe6f4', 'glow'), ((s*.26, .10, .46), (s*.70, .48, .70), .34, .060, '#e6b2ff', 'paint'), ((s*.33, -.02, .16), (s*.90, .06, .30), .26, .050, '#8fe6f4', 'glow')): K.add(m, shard(c, d, L, r), k, res=.011)
    K.add('paint', shard((0, .22, .50), (0, .80, .62), .46, .075), '#c7a6ff', res=.011); K.add('glow', shard((0, .20, .64), (0, .55, .75), .30, .050), '#ff9fe0', res=.011)
    K.add('metal', uni(tor((0, -.02, -.80), .176, .013, (0, 0, 1)), ell((0, -.02, -1.11), (.022, .022, .05))), '#f2cf7a', res=.008)
    porthole(K, h, -.36, 30, .044, '#f2cf7a', '#ff86d4'); engine(K, (0, -.02, .92), .180, .28, '#8a78b0', '#f2cf7a', '#ffa8ec')
    K.at.update(thrusterL=[-.07, -.02, 1.03], thrusterR=[.07, -.02, 1.03]); seat(K); return K
def wasp():
    K = Rocket('cz'); h = hullf([(-1.36, .008), (-1.10, .070), (-.76, .185), (-.36, .325), (.06, .386), (.36, .352), (.62, .262), (.88, .180), (.96, .15)], 1, .92, -.02)
    b, p = cockpit(K, h, '#ffc91f', '#1c1a20', l=.305); yl, bk = '#ffc91f', '#1c1b21'
    K.add('paint', b, bk, [(band(z, w), yl) for z, w in ((-.98, .040), (-.80, .046), (-.60, .050), (.50, .036), (.64, .036), (.78, .036))]+[(inter(lambda q: np.abs(q[..., 1]+.07)-.022, band(-.02, .40)), yl)]+p)
    K.add('metal', uni(cap((0, -.02, -1.34), (0, -.02, -1.56), .016, .004)), '#ffe9a8', res=.007)
    for s in (1, -1):
        r = (lambda a: a) if s > 0 else (lambda a: 180-a)
        K.add('paint', fin([(.24, -.18), (.60, .34), (.64, .62), (.50, .56), (.24, .42)], .024, r(-6), (0, -.06, 0)), bk, [(lambda q: .53-np.abs(q[..., 0]), yl)])
        K.add('glass', fin([(.10, .06), (.52, .48), (.60, .78), (.44, .80), (.14, .50)], .010, r(40), (0, .08, 0), .006, .3), '#ffe9a0', res=.012)
        K.add('metal', cap((s*.13, .30, -.36), (s*.24, .52, -.60), .010, .006), '#ffc91f', res=.007); K.add('glow', lambda q, s=s: ln(q-V(s*.245, .53, -.61))-.024, '#ff5a2a', res=.007)
        e = hullf([(.02, .02), (.10, .085), (.30, .115), (.60, .100)], 1, 1, -.13); K.add('paint', lambda q, s=s, e=e: e(q-V(s*.40, 0, .18)), yl, [(band(.46, .030), bk), (band(.60, .030), bk)]); engine(K, (s*.40, -.13, .86), .105, .22, '#4a464e', '#ffc91f', '#ffb02a')
        K.add('paint', lambda q, s=s: inter(ell((s*.155, .10, -.62), (.055, .075, .13)), lambda q: ell((0, 0, 0), (9, 9, 9))(q)-0)(q), '#d8401a', res=.008)
    K.add('paint', fin([(.16, .42), (.44, .78), (.46, .96), (.36, .94), (.12, .84)], .020, 90, (0, -.02, 0)), yl, [(lambda q: .33-q[..., 1], bk)])
    engine(K, (0, -.02, 1.02), .125, .22, '#4a464e', '#ffc91f', '#ffb02a')
    K.at.update(thrusterL=[-.40, -.13, .95], thrusterR=[.40, -.13, .95], thrusterL2=[0, -.02, 1.11]); seat(K); return K
def bubble():
    K = Rocket('coinbase'); h = hullf([(-.90, .02), (-.86, .150), (-.70, .305), (-.42, .435), (-.06, .488), (.28, .455), (.58, .345), (.80, .235)], 1.02, .92, -.03)
    b, p = cockpit(K, h, '#ffffff', '#1c3a72'); bl, wh, rd = '#3f86f4', '#f8fbff', '#ff5a48'
    K.add('paint', b, bl, [(fore(-.54), wh), (fore(-.72), rd), (lambda q: q[..., 1]+.22, wh), (inter(band(.18, 9), lambda q: np.abs(q[..., 1]+.205)-.016), rd), (aft(.60), wh)]+p)
    K.add('metal', inter(off(h, .014), band(-.54, .022)), '#e8eef6', res=.010); K.add('metal', rivets(h, -.44, 30, .009), '#e8eef6', res=.006, fine=True)
    for z, a, r in ((-.22, 4, .080), (.05, -2, .092), (.33, 2, .078)): porthole(K, h, z, a, r, '#e8eef6', '#5cc0f4')
    # A ring round the tail instead of fins.
    K.add('paint', lathe([(.500, .56), (.545, .60), (.550, .92), (.520, .95), (.500, .90)], (0, -.03, 0), .012), rd, [(aft(.84), wh)], res=.012)
    for a in (45, 135, 225, 315): K.add('paint', fin([(.20, .52), (.52, .62), (.52, .86), (.20, .78)], .022, a, (0, -.03, 0)), wh)
    K.add('metal', uni(cap((0, .42, .46), (0, .62, .56), .012, .008)), '#e8eef6', res=.007); K.add('glow', lambda q: ln(q-V(0, .635, .565))-.032, '#ff6a5a', res=.008)
    for x in (-.12, .12): engine(K, (x, -.03, .90), .110, .22, '#8a98ac', '#e8eef6', '#9fdcff')
    K.at.update(thrusterL=[-.12, -.03, .99], thrusterR=[.12, -.03, .99]); seat(K); return K
def deep():
    K = Rocket('kraken'); h = hullf([(-1.02, .10), (-.98, .190), (-.82, .300), (-.50, .405), (-.10, .445), (.34, .420), (.66, .310), (.90, .200)], 1, .95, -.02)
    b, p = cockpit(K, h, '#d0a050', '#241834'); pu, tl, br = '#6a3fc0', '#2fd0b8', '#d0a050'
    K.add('paint', b, pu, [(lambda q: q[..., 1]+.16, '#46288a'), (inter(band(.1, 9), lambda q: np.abs(q[..., 1]+.145)-.015), tl)]+p)
    for z in (-.80, -.34, .44, .72): K.add('metal', inter(off(h, .016), band(z, .022)), br, res=.010); K.add('metal', rivets(hullf([(-1., .13), (-.80, .328), (-.34, .445), (.0, .462), (.44, .408), (.72, .295)], 1, .95, -.02), z, 26, .010), '#f0d090', res=.0065, fine=True)
    c = V(0, -.02, -1.0); K.add('metal', tor(tuple(c), .175, .034, (0, 0, 1)), br, res=.010); K.add('glow', ell(tuple(c+V(0, 0, .02)), (.165, .165, .085)), '#6af0dc', res=.012)
    for z, a in ((-.56, 6), (-.12, -4), (.20, -4)): porthole(K, h, z, a, .068, br, '#38d8c0')
    R_ = np.random.default_rng(2)
    for i, a in enumerate((-20, 20, 62, 118, 160, 200, 270)):    # curling arms for fins
        t = np.radians(a); u = V(np.cos(t), np.sin(t), 0); s = 1 if np.cos(t) >= -.01 else -1; pts = [V(0, -.02, .50)+u*.30, V(0, -.02, .70)+u*.46, V(0, -.02, .92)+u*.56, V(0, -.02, 1.08)+u*.52, V(0, -.02, 1.12)+u*.42]
        r = [.078, .066, .050, .034, .018]
        K.add('paint', su(*[cap(pts[k], pts[k+1], r[k], r[k+1]) for k in range(4)], k=.02), pu, [(lambda q, u=u: .012+((V(0, -.02, 0)+u*.51-q)@u)-.030*0-.055, tl)] if 0 else [], res=.011)
        K.add('glow', uni(*[ell(tuple(pts[k]*(1-f)+pts[k+1]*f+u*(r[k]*(1-f)+r[k+1]*f)*.92), (.016-.003*k,)*3) for k in (0, 1, 2) for f in (.25, .75)]), '#7ff0dc', res=.007, fine=True)
    K.add('metal', lathe([(.255, .82), (.285, .84), (.290, 1.00), (.262, 1.02)], (0, -.02, 0), .008), br, res=.010); engine(K, (0, -.02, .98), .185, .26, '#5a4a70', br, '#38d8c0')
    K.at.update(thrusterL=[-.075, -.02, 1.09], thrusterR=[.075, -.02, 1.09]); seat(K); return K
def arrow():
    K = Rocket('robinhood'); h = hullf([(-.86, .16), (-.62, .262), (-.26, .366), (.10, .392), (.44, .345), (.74, .235), (.92, .170)], 1, .94, -.02)
    b, p = cockpit(K, h, '#8a5a2c', '#3a2a1c'); gr, dg, wo, cr = '#58a836', '#2f6420', '#a8713c', '#f6ecd2'
    grain = lambda q: (np.abs((np.arctan2(q[..., 1]+.02, q[..., 0])*7/np.pi+q[..., 2]*.0+9.5) % 1-.5)-.5)*.0+.0+1
    K.add('paint', b, wo, [(lambda q: (np.abs((np.arctan2(q[..., 1]+.02, q[..., 0])*6/np.pi+20) % 1-.5)*-1+.485)*.12, '#7a4c24'), (inter(band(-.02, .70), lambda q: .10-q[..., 1]*0-np.abs(q[..., 1]+.05)-.0), gr), (inter(band(-.02, .70), lambda q: np.abs(np.abs(q[..., 1]+.05)-.100)-.010), cr), (aft(.60), dg)]+p)
    # Broad arrowhead with a bevelled edge.
    head = inter(poly_x := (lambda q: poly(np.array([(0, -1.42), (.36, -.80), (.22, -.76), (.17, -.62), (0, -.60)]))(np.stack([np.abs(q[..., 0]), q[..., 2]], -1))), lambda q: np.abs(q[..., 1]+.02)-.020-.62*np.clip(-poly(np.array([(0, -1.42), (.36, -.80), (.22, -.76), (.17, -.62), (0, -.60)]))(np.stack([np.abs(q[..., 0]), q[..., 2]], -1)), 0, .22))
    K.add('metal', head, '#dfe6e0', [(lambda q: np.abs(q[..., 0])-.030, '#ffd23a')], res=.010)
    for z in (-.72, -.56, .60): K.add('metal', inter(off(h, .016), band(z, .020)), '#ffd23a', res=.010)
    for a in (0, 180, 58, 122, -58, 238):   # fletching: feathers in rows
        for i in range(4):
            z = .38+i*.135; K.add('paint', fin([(.18, z), (.48-.02*i, z+.26), (.50-.02*i, z+.34), (.40-.02*i, z+.35), (.18, z+.20)], .013, a, (0, -.02, 0), .007), (gr, cr, gr, '#e23a2a')[i], res=.010)
    K.add('paint', turn(lambda q: ell((.0, .53, .52), (.012, .17, .055))(q), (0, .4, .5), -.5), '#e23a2a', [(lambda q: np.abs((q[..., 2]-.50)*.88-(q[..., 1]-.40)*.48)-.006, '#ffd23a')], res=.008)
    engine(K, (0, -.02, 1.02), .165, .26, '#6a6458', '#ffd23a', '#d8ff7a'); K.at.update(thrusterL=[-.07, -.02, 1.13], thrusterR=[.07, -.02, 1.13]); seat(K); return K
def flagship():
    K = Rocket('cryptocom'); h = hullf([(-1.24, .012), (-1.04, .095), (-.74, .220), (-.36, .335), (.04, .390), (.40, .372), (.72, .285), (.90, .215)], 1.05, .94, -.02)
    b, p = cockpit(K, h, '#ffcf4a', '#14203f'); nv, wh, gd = '#1f3a80', '#f8fafc', '#ffcf4a'
    K.add('paint', b, nv, [(lambda q: q[..., 1]+.05-.10*np.clip(-q[..., 2]-.5, 0, 1), wh), (lambda q: np.abs(q[..., 1]+.05-.10*np.clip(-q[..., 2]-.5, 0, 1))-.013, gd), (fore(-1.02), gd)]+p)
    for z in (-.62, .58): K.add('metal', inter(off(h, .012), band(z, .015)), gd, res=.009)
    for s in (1, -1):
        r = (lambda a: a) if s > 0 else (lambda a: 180-a)
        K.add('paint', fin([(.24, -.30), (.58, .30), (.70, .74), (.62, .90), (.52, .70), (.24, .62)], .026, r(-5), (0, -.07, 0), sweep=.12*s), nv, [(lambda q: .575-np.abs(q[..., 0]), wh), (lambda q: np.abs(np.abs(q[..., 0])-.575)-.011, gd)])
        K.add('paint', fin([(.10, .46), (.40, .84), (.42, 1.02), (.33, 1.00), (.10, .86)], .020, r(62), (0, .08, 0)), wh, [(lambda q, s=s: .30-(np.abs(q[..., 0])*.47+(q[..., 1]-.08)*.88), nv)])
        st = [(np.hypot(0, 0)+(.105 if i % 2 == 0 else .044)*np.sin(i*np.pi/5), (.105 if i % 2 == 0 else .044)*np.cos(i*np.pi/5)) for i in range(10)]; g = poly(np.array(st)[::-1])
        K.add('metal', lambda q, s=s, g=g: np.maximum(g(np.stack([q[..., 2]+.40, q[..., 1]-.055], -1)), np.maximum(off(h, .014)(q), -s*q[..., 0])), gd, res=.0075)
    K.add('metal', uni(cap((0, .38, .44), (0, .68, .52), .010, .007)), gd, res=.007); K.add('paint', lambda q: np.maximum(np.maximum(np.abs(q[..., 0]-.018*np.sin((q[..., 2]-.5)*22))-.007, np.abs(q[..., 1]-.61)-.055), np.abs(q[..., 2]-.615)-.105), '#d8392c', [(lambda q: np.abs(q[..., 1]-.61)-.016, wh)], res=.007)
    porthole(K, h, -.10, 14, .046, gd, '#ffc85a'); porthole(K, h, .16, 14, .046, gd, '#ffc85a'); porthole(K, h, .40, 14, .046, gd, '#ffc85a')
    for x, y in ((-.115, .085), (.115, .085), (-.115, -.125), (.115, -.125)): engine(K, (x, y, .98), .100, .22, '#6a7288', gd, '#ffd88a')
    K.at.update(thrusterL=[-.115, .085, 1.07], thrusterR=[.115, .085, 1.07], thrusterL2=[-.115, -.125, 1.07], thrusterR2=[.115, -.125, 1.07]); seat(K); return K
ALL = dict(dogelon=dogelon, elon=steel, saylor=vault, vitalik=gem, cz=wasp, coinbase=bubble, kraken=deep, robinhood=arrow, cryptocom=flagship)
def write(K, out):
    M.PAL.clear(); world = [f for m in ('paint', 'metal') for f, *_ in K.parts[m]]; head, blob, at = {}, [], 0
    def save(k, a, T):
        nonlocal at
        a = np.ascontiguousarray(a, T); b = a.tobytes(); b += bytes(-len(b) % 4); head[k] = [at, a.size]; blob.append(b); at += len(b)
    g = np.arange(-1.7, 1.3, .045); lo, hi = np.full(3, 9.), np.full(3, -9.)
    for m, l in K.parts.items():
        Vs, Ns, Us, Ts, Ps, n0 = [], [], [], [], [], 0
        for i, (f, c, paint, r, fine) in enumerate(l):
            got = grid(f, r)
            if got is None: print(K.id, m, i, 'EMPTY'); continue
            v, t = got; cc = np.full(len(t), col(c))
            for a, pc in paint: v, t, cc = cut(v, t, cc, a, col(pc))
            _, first, same = np.unique(np.round(v*2e4).astype(np.int64)@np.array([1, 1 << 20, 1 << 40]), return_index=True, return_inverse=True); v = v[first]; t = same.reshape(-1)[t]
            ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2]); t, cc = t[ok], cc[ok]
            uq, inv = np.unique(t*4096+cc[:, None], return_inverse=True); vi, ci = uq//4096, uq % 4096; t = inv.reshape(-1, 3); v = v[vi]; nrm = grad(f, v); occ = np.zeros(len(v))
            if m in ('paint', 'metal'):
                for q, k in ((.025, .8), (.07, .9), (.15, .7)): occ += np.clip(1-np.min([w(v+nrm*q) for w in world], 0)/q, 0, 1)*k
            sh = np.clip(1-occ*.42, .10, 1)*(.88+.12*np.clip(nrm[:, 1]*.6+.6, 0, 1)); lo, hi = np.minimum(lo, v.min(0)), np.maximum(hi, v.max(0))
            Vs.append(v); Ns.append(nrm); Us.append(np.stack([ci, sh], 1)); Ts.append(t+n0); Ps.append(np.full(len(t), i*2+fine)); n0 += len(v)
        if Vs:
            for k, a, T in (('v', Vs, np.float32), ('n', Ns, np.float32), ('u', Us, np.float32), ('t', Ts, np.uint32), ('p', Ps, np.uint32)): save(f'{m}_{k}', np.concatenate(a), T)
    pal = np.array([[int(h[k:k+2], 16) for k in (1, 3, 5)] for h in M.PAL], np.uint8); save('pal', pal, np.uint8)
    from PIL import Image
    sh = np.linspace(1, 0, 128)[:, None, None]; base = (pal/255.)[None]; im = np.clip((base*V(.30, .24, .42)+V(.012, .010, .03))*(1-sh)+base*sh, 0, 1)
    Image.fromarray((np.repeat(im, 16, 1)*255).astype(np.uint8)).save(f'{out}/{K.id}.jpg', quality=95, subsampling=0)
    head['meta'] = dict(at=K.at, mouth=K.mouth, lo=[round(float(x), 3) for x in lo], hi=[round(float(x), 3) for x in hi])
    open(f'{out}/{K.id}.bin', 'wb').write(b''.join(blob)); json.dump(head, open(f'{out}/{K.id}.json', 'w')); print(K.id, head['meta']['lo'], head['meta']['hi'], sum(len(x) for x in blob)//1000, 'KB raw', flush=True)
def grid(f, res):
    g = [np.arange(a, b, .032) for a, b in ((-.85, .86), (-.75, .95), (-1.65, 1.25))]; d = f(np.stack(np.meshgrid(*g, indexing='ij'), -1)); near = np.argwhere(d < .036)
    if not len(near): return None
    lo = np.array([g[i][near[:, i].min()] for i in range(3)])-.034; hi = np.array([g[i][near[:, i].max()] for i in range(3)])+.034; n = np.ceil((hi-lo)/res).astype(int)+1; ax = [lo[i]+np.arange(n[i])*res for i in range(3)]; D = np.empty(n)
    for s in range(0, n[0], 24): D[s:s+24] = f(np.stack(np.meshgrid(ax[0][s:s+24], ax[1], ax[2], indexing='ij'), -1))
    if D.min() > 0: return None
    v, t, _, _ = marching_cubes(D, 0); v = v*res+lo
    for _ in range(2): v = v-np.clip(grad(f, v)*f(v)[:, None]*.9, -res, res)
    return v, t
if __name__ == '__main__':
    for i in sys.argv[2:] or list(ALL): write(ALL[i](), sys.argv[1])
