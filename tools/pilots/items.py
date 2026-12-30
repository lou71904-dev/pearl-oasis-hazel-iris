"""The race items, themed to the game. Forward is -Z. python3 items.py <out dir> [ids]"""
import sys
from rockets import *
import rockets as RK
RED, CREAM, GOLD, DARK = '#ea2f22', '#fdf4e4', '#ffc93c', '#2a2630'
def K_(id): k = Rocket(id); k.mouth = .1; return k
def move(f, d): d = V(*d); return lambda p: f(p-d)
def spin(f, a):  # turn round the up axis
    c, s = np.cos(a), np.sin(a); return lambda p: f(np.stack([p[..., 0]*c-p[..., 2]*s, p[..., 1], p[..., 0]*s+p[..., 2]*c], -1))
def tilt(f, a):  # nose up
    c, s = np.cos(a), np.sin(a); return lambda p: f(np.stack([p[..., 0], p[..., 1]*c-p[..., 2]*s, p[..., 1]*s+p[..., 2]*c], -1))
def missile(k, w=lambda f: f, body=RED, nose=CREAM, trim=GOLD, small=False):
    h = hullf([(-.62, .015), (-.52, .125), (-.34, .215), (-.05, .245), (.25, .225), (.44, .165)])
    k.add('paint', w(h), body, [(w(fore(-.36)), nose), (w(lambda q: np.maximum(paw((0, .0, .0), .115)(q), .1-np.abs(q[..., 0]))), CREAM), (w(aft(.30)), nose)], res=.012)
    k.add('metal', w(inter(off(h, .012), band(-.36, .020))), trim, res=.011)
    for a in (45, 135, 225, 315): k.add('paint', w(fin([(.12, .12), (.36, .34), (.38, .56), (.30, .55), (.12, .44)], .028, a)), body, res=.012)
    k.add('metal', w(lathe([(.09, .40), (.12, .42), (.155, .56), (.135, .56), (.10, .46), (.09, .46)], t=.006)), '#6a6670', res=.010); k.add('glow', w(ell((0, 0, .50), (.105, .105, .07))), '#ffb02a', res=.011)
def rocket(): k = K_('rocket'); missile(k); return k
def eyes(k, w, y, z, x=.10, r=.085, look=.02, lid=None):
    for s in (1, -1):
        k.add('paint', w(ell((s*x, y, z), (r, r*1.25, r*.7))), '#ffffff', res=.008); k.add('paint', w(ell((s*(x-look), y-.005, z-r*.42), (r*.52, r*.75, r*.42))), '#17141c', res=.007); k.add('glow', w(ell((s*(x-look)+.018, y+.035, z-r*.80), (.016, .020, .010))), '#ffffff', res=.006)
        if lid: k.add('paint', w(turn(box((s*x, y+r*1.12, z-r*.30), (r*1.15, r*.26, r*.62), .02), (s*x, y+r, z), 0, 0, s*.42)), lid, res=.008)
def hound():
    k = K_('hound'); I_ = lambda f: f; h = hullf([(-.56, .10), (-.50, .205), (-.30, .285), (0, .290), (.28, .235), (.46, .165)]); bl, wh = '#2f7bff', '#f4f9ff'
    k.add('paint', h, bl, [(lambda q: ell((0, -.13, -.50), (.21, .19, .26))(q), wh), (aft(.32), wh)], res=.012)
    k.add('paint', su(ell((0, -.075, -.60), (.115, .085, .14)), ell((0, -.13, -.55), (.09, .06, .10)), k=.03), wh, res=.009); k.add('paint', ell((0, -.045, -.735), (.048, .038, .035)), '#17141c', res=.007)
    eyes(k, I_, .085, -.485, .105, .078, .022, '#1c4fc0')
    for s in (1, -1): k.add('paint', su(cap((s*.17, .22, -.28), (s*.245, .44, -.20), .085, .022), ell((s*.18, .22, -.26), (.09, .07, .07)), k=.04), bl, [(lambda q, s=s: ell((s*.215, .33, -.31), (.036, .10, .06))(q), '#ffb8c8')], res=.010)
    for a in (0, 180, 90): k.add('paint', fin([(.16, .10), (.44, .34), (.46, .58), (.36, .57), (.16, .44)], .030, a), wh, [(lambda q, a=np.radians(a): .36-(q[..., 0]*np.cos(a)+q[..., 1]*np.sin(a)), bl)])
    k.add('metal', tor((0, 0, -.10), .292, .022, (0, 0, 1)), GOLD, res=.010); k.add('metal', lathe([(.09, .42), (.125, .44), (.165, .60), (.145, .60), (.10, .48), (.09, .48)], t=.006), '#6a6670', res=.010); k.add('glow', ell((0, 0, .53), (.115, .115, .07)), '#8fe8ff', res=.011)
    return k
def bone_(w=lambda f: f):
    return w(su(cap((-.30, 0, 0), (.30, 0, 0), .085), *[ell((sx*.36, 0, sz*.105), (.125, .105, .125)) for sx in (1, -1) for sz in (1, -1)], k=.055))
def bone(): k = K_('bone'); k.add('paint', bone_(), '#fff3d2', [(lambda q: np.abs(np.abs(q[..., 0])-.16)-.030, GOLD)], res=.011); return k
def ball(k, w=lambda f: f, r=.30):
    k.add('paint', w(ell((0, 0, 0), (r, r, r))), RED, [(w(lambda q: np.abs(q[..., 1]+.03)-.018), '#8e1410'), (w(lambda q: np.maximum(np.hypot(q[..., 0], q[..., 1]+.12)-.0, 1)), CREAM)], res=.012)
    import itertools
    G = (1+5**.5)/2
    for v in [V(a, b*G, 0) for a in (1, -1) for b in (1, -1)]+[V(0, a, b*G) for a in (1, -1) for b in (1, -1)]+[V(b*G, 0, a) for a in (1, -1) for b in (1, -1)]:
        n = v/np.linalg.norm(v)
        if n[2] < -.45 or n[1] > .9: continue
        k.add('paint', w(cap(tuple(n*r*.92), tuple(n*r*1.20), .062, .034)), DARK, res=.011)
    eyes(k, w, .055, -r*.86, .095, .078, .026, '#8e1410'); k.add('paint', w(turn(tor((0, -.115, -r*.90), .062, .014, (0, .25, 1)), (0, 0, 0), 0)), '#5a0a08', res=.007)
    k.add('metal', w(cap((0, r*.90, 0), (0, r*1.16, 0), .085, .078)), '#c8a860', res=.010); k.add('paint', w(uni(cap((0, r*1.15, 0), (.05, r*1.42, .03), .018), cap((.05, r*1.42, .03), (.13, r*1.55, .02), .016))), '#e8dcc0', res=.008); k.add('glow', w(ell((.14, r*1.58, .02), (.052, .060, .052))), '#ffd23a', res=.008)
def mine(): k = K_('mine'); ball(k); return k
def mine3():
    k = K_('mine3'); k.id = 'mine3'
    for d, a in (((-.33, 0, -.05), .35), ((.33, 0, -.05), -.35), ((0, .10, .46), 0)): ball(k, lambda f, d=d, a=a: move(spin(f, a), d))
    return k
def laser():
    k = K_('laser')
    for d, a in (((-.36, .02, .10), .22), ((.36, .02, .10), -.22), ((0, .30, .30), 0)): missile(k, lambda f, d=d, a=a: move(spin(f, a), d))
    return k
def magnet():
    k = K_('magnet')
    def shoe(p, a=0, b=9):
        x, z, y = p[..., 0], p[..., 2], p[..., 1]; t = np.where(z > 0, np.hypot(x, z)-.27, np.abs(x)-.27); d = np.stack([np.abs(t)-.085, np.abs(y)-.085], -1); q = np.minimum(d.max(-1), 0)+ln(np.maximum(d, 0))-.025
        return np.maximum(np.maximum(q, -(z+a)-0 if a else -9+z*0), 0*z-9) if False else q
    k.add('paint', inter(shoe, lambda p: -.30-p[..., 2]), RED, [(lambda p: np.maximum(np.abs(p[..., 1])-.022, -.05-p[..., 2]), '#ff9a3a')], res=.011)
    k.add('metal', inter(off(shoe, .008), lambda p: np.maximum(p[..., 2]+.29, -.50-p[..., 2])), '#eef2f6', res=.011)
    k.add('metal', both(inter(off(shoe, .016), band(-.29, .016))), '#8a9098', res=.010)
    k.add('metal', lambda p: np.maximum(np.hypot(p[..., 0], p[..., 2]-.355)-.115, np.abs(p[..., 1])-.135)-.008, GOLD, res=.010)
    k.add('paint', lambda p: np.maximum(paw((0, 0, 0), .080)(np.stack([p[..., 0]*0, -(p[..., 2]-.355), p[..., 0]], -1)), np.abs(p[..., 1])-.152), CREAM, res=.008)
    return k
def rockf(r, seed=3):
    R = np.random.default_rng(seed); n = R.normal(size=(16, 3)); n /= ln(n)[:, None]; h = R.uniform(.80, .98, 16)*r
    return lambda p: np.maximum((p@n.T-h).max(-1), ln(p)-r)*.9
def flare():
    k = K_('meteor'); f = rockf(.40); cr = lambda p: np.abs(np.sin(p[..., 0]*9+np.sin(p[..., 1]*11))+np.sin(p[..., 2]*10+p[..., 1]*7)*.8)*.05-.010
    k.add('paint', f, '#5a3a34', [(cr, '#ff7a1a'), (lambda p: cr(p)+.006, '#ffd84a')], res=.013); k.add('glow', inter(off(f, .004), cr), '#ff8a1a', res=.012); return k
def boost():
    k = K_('boost'); h = hullf([(-.46, .19), (-.42, .235), (-.36, .25), (.36, .25), (.42, .235), (.46, .19)]); w = lambda f: (lambda p: f(np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)))
    k.add('paint', w(h), RED, [(w(band(0, .15)), CREAM), (w(band(0, .15)), CREAM)], res=.012)
    k.add('paint', inter(lambda p: np.maximum(np.min([ (np.sqrt(((p[..., 0]-x)/a)**2+((p[..., 1]-y)/b)**2)-1)*min(a, b) for (x, y), (a, b) in [((0, -.04), (.062, .052)), ((-.075, .03), (.026, .034)), ((-.028, .075), (.026, .034)), ((.028, .075), (.026, .034)), ((.075, .03), (.026, .034))]], 0), p[..., 2]), off(w(h), .008)), RED, res=.008)
    for y in (.36, -.36, .15, -.15): k.add('metal', inter(off(w(h), .016), w(band(y, .022))), GOLD, res=.011)
    k.add('metal', uni(cap((0, .44, 0), (0, .56, 0), .10, .085), cap((-.12, .60, 0), (.12, .60, 0), .030), cap((0, .56, 0), (0, .60, 0), .04)), '#8a8f98', res=.010)
    for s in (1, -1): k.add('glow', cap((s*.33, -.22, -.02), (s*.33, .22, -.02), .034), '#ffb02a', res=.010); k.add('metal', uni(cap((s*.24, .22, 0), (s*.33, .24, -.02), .030), cap((s*.24, -.22, 0), (s*.33, -.24, -.02), .030)), '#8a8f98', res=.010)
    return k
def shield():
    k = K_('shield'); dome = inter(ell((0, -.18, 0), (.50, .60, .50)), lambda p: -.18-p[..., 1]); k.add('glass', inter(shell(dome, .010), lambda p: -.15-p[..., 1]), '#9fe8ff', res=.014)
    k.add('metal', lambda p: np.maximum(np.hypot(p[..., 0], p[..., 2])-.54, np.abs(p[..., 1]+.25)-.075)-.012, '#dfe6ee', [(lambda p: np.abs(p[..., 1]+.25)-.030, '#2fb8e8')], res=.012); k.add('paint', lambda p: np.maximum(np.hypot(p[..., 0], p[..., 2])-.48, np.abs(p[..., 1]+.19)-.05), '#c8542c', res=.012)
    k.add('metal', uni(*[inter(tor((0, -.18, 0), .505, .015, (np.cos(a), 0, np.sin(a))), lambda p: -.18-p[..., 1]) for a in ()] or [ell((0, .425, 0), (.05, .04, .05))]), GOLD, res=.010)
    k.add('paint', su(cap((0, -.16, .02), (.02, .06, .02), .035, .026), k=.01), '#8a5a34', res=.009); k.add('paint', su(ell((0, .14, 0), (.17, .13, .16)), ell((.10, .06, -.06), (.11, .09, .10)), ell((-.11, .07, .04), (.12, .09, .11)), k=.04), '#4fb83a', res=.011)
    k.add('paint', su(cap((-.20, -.15, -.22), (-.20, -.06, -.22), .055), ell((-.20, .0, -.22), (.065, .06, .065)), k=.02), '#f4f6fa', [(lambda p: ell((-.20, .0, -.28), (.05, .038, .06))(p), '#2a3a5a')], res=.008); return k
def emp():
    k = K_('emp'); k.add('glow', ell((0, .03, 0), (.27, .27, .27)), '#49b8ff', res=.012); b = np.array([(.05, .22), (-.13, -.02), (-.02, -.02), (-.06, -.20), (.13, .05), (.02, .05), (.10, .22)]); g = poly(b[::-1])
    k.add('glow', lambda p: np.maximum(g(np.stack([p[..., 0], p[..., 1]-.03], -1)), np.abs(p[..., 2]+.25)-.045)-.010, '#fff4a0', res=.009)
    for y in (-.30, .36): k.add('metal', lathe([(0, y-.07), (.20, y-.07), (.25, y-.02), (.25, y+.02), (.20, y+.07), (0, y+.07)], t=.008) and (lambda p, y=y: np.maximum(np.hypot(p[..., 0], p[..., 2])-.24, np.abs(p[..., 1]-y)-.055)-.012), '#4a4470', [(lambda p, y=y: np.abs(p[..., 1]-y)-.018, GOLD)], res=.011)
    for a in (.8, 2.34, 3.94, 5.48): x, z = np.cos(a)*.29, np.sin(a)*.29; k.add('metal', su(cap((x*.8, -.28, z*.8), (x*1.05, -.05, z*1.05), .032), cap((x*1.05, -.05, z*1.05), (x*1.05, .11, z*1.05), .032), cap((x*1.05, .11, z*1.05), (x*.8, .34, z*.8), .032), k=.02), '#8a84b8', res=.010)
    return k
def star():
    k = K_('star'); st = np.array([((.46 if i % 2 == 0 else .25)*np.sin(i*np.pi/5), (.46 if i % 2 == 0 else .25)*np.cos(i*np.pi/5)) for i in range(10)])[::-1]; g = poly(st)
    f = lambda p: np.maximum(g(p[..., :2])+.055+.9*np.clip(np.abs(p[..., 2])-.045, 0, 1), np.abs(p[..., 2])-.16)-.05; k.add('metal', f, GOLD, res=.012)
    k.add('paint', inter(off(f, .006), lambda p: np.maximum(g(p[..., :2])+.13, p[..., 2])), '#ffe27a', res=.011)
    for s in (1, -1): k.add('paint', ell((s*.085, .035, -.175), (.036, .070, .035)), '#2a1c10', res=.007); k.add('glow', ell((s*.085+.012, .062, -.206), (.012, .016, .008)), '#ffffff', res=.006); k.add('paint', ell((s*.165, -.045, -.150), (.040, .026, .030)), '#ff9a5a', res=.008); k.add('paint', turn(cap((s*.10, .37, 0), (s*.15, .50, 0), .060, .020), (0, 0, 0), 0), '#f0a828', res=.009)
    k.add('paint', ell((0, -.03, -.20), (.030, .022, .022)), '#2a1c10', res=.007); k.add('paint', both(inter(tor((.032, -.052, -.185), .032, .009, (0, 0, 1)), lambda p: p[..., 1]+.052)), '#2a1c10', res=.0055); return k
def slick():
    k = K_('slick'); bk = lambda p: inter(lambda q: np.abs(np.hypot(q[..., 0], q[..., 2])-(.23+.10*q[..., 1]))-.022, lambda q: np.abs(q[..., 1])-.24)(p)
    w = lambda f: move(turn(f, (0, 0, 0), 0, 0, 0.75), (.14, .16, .05)); k.add('metal', w(bk), '#9aa4b2', res=.010); k.add('metal', w(uni(tor((0, .24, 0), .255, .022, (0, 1, 0)), tor((0, .02, 0), .240, .016, (0, 1, 0)))), GOLD, res=.009)
    k.add('paint', w(lambda q: np.maximum(np.hypot(q[..., 0], q[..., 2])-.23, np.abs(q[..., 1]-.0)-.19)), '#a63a1c', res=.012)
    k.add('paint', su(ell((-.16, -.17, 0), (.46, .055, .36)), ell((.22, -.18, -.08), (.28, .045, .24)), cap((-.10, .20, .05), (-.24, -.12, 0), .11, .13), ell((-.36, -.16, -.16), (.16, .05, .14)), k=.09), '#b8441f', res=.013)
    for c, r in (((-.30, -.10, -.18), .055), ((-.02, -.12, -.24), .040), ((.24, -.13, -.16), .045)): k.add('paint', ell(c, (r, r*.8, r)), '#d8643a', res=.009)
    return k
def bark():
    k = K_('bark'); H = lathe([(.055, .30), (.075, .10), (.14, -.12), (.33, -.38), (.36, -.38), (.36, -.34), (.17, -.08), (.11, .12), (.09, .32)], t=.012); k.add('paint', H, '#ffb02a', [(fore(-.30), RED), (band(.10, .03), CREAM)], res=.011)
    k.add('metal', cap((0, 0, .28), (0, 0, .42), .10, .085), '#4a4450', res=.010); k.add('metal', uni(cap((0, -.08, .16), (0, -.30, .22), .042), cap((0, -.30, .22), (0, -.32, .10), .03)), '#4a4450', res=.010)
    for r, z in ((.24, -.52), (.36, -.68), (.48, -.84)): k.add('glow', tor((0, 0, z), r, .030, (0, 0, 1)), '#ffd84a', res=.010)
    return k
def warp():
    k = K_('warp'); k.add('metal', tor((0, 0, 0), .40, .062, (0, 0, 1)), '#6a4ae0', res=.012); k.add('metal', uni(*[ell((np.cos(a)*.40, np.sin(a)*.40, 0), (.085, .085, .085)) for a in np.arange(6)/6*6.283]), GOLD, res=.011)
    k.add('glow', lambda p: np.maximum(np.hypot(p[..., 0], p[..., 1])-.36, np.abs(p[..., 2]-.02+.18*np.exp(-np.hypot(p[..., 0], p[..., 1])*7))-.022), '#6a3aff', [(lambda p: np.sin(np.arctan2(p[..., 1], p[..., 0])*3+np.hypot(p[..., 0], p[..., 1])*22)*.03, '#3fe0ff'), (lambda p: np.hypot(p[..., 0], p[..., 1])-.075, '#ffffff')], res=.009); return k
def trophy():
    k = K_('trophy'); up = lambda f: (lambda p: f(np.stack([p[..., 0], p[..., 2], p[..., 1]], -1)))
    k.add('metal', up(lathe([(0, .02), (.07, .02), (.10, .10), (.24, .22), (.30, .40), (.315, .62), (.285, .62), (.265, .42), (.20, .26), (0, .20)], t=.012)), GOLD, res=.012)
    k.add('metal', up(tor((0, 0, .62), .30, .026, (0, 0, 1))), '#ffe08a', res=.011); k.add('metal', up(lathe([(0, -.26), (.05, -.26), (.045, .02), (0, .02)], t=.01)), GOLD, res=.011); k.add('metal', up(tor((0, 0, -.10), .055, .028, (0, 0, 1))), '#ffe08a', res=.010)
    for s_ in (1, -1): k.add('metal', uni(cap((s_*.27, .52, 0), (s_*.44, .60, 0), .030), cap((s_*.44, .60, 0), (s_*.43, .36, 0), .030), cap((s_*.43, .36, 0), (s_*.22, .24, 0), .028)), GOLD, res=.011); k.add('metal', su(cap((s_*.20, .60, 0), (s_*.25, .82, 0), .075, .018), k=.01), GOLD, res=.011)
    k.add('paint', lambda p: np.maximum(np.maximum(np.abs(p[..., 0]), np.abs(p[..., 2]))-.17, np.abs(p[..., 1]+.33)-.075)-.018, '#3a1f16', res=.012); k.add('metal', lambda p: np.maximum(np.maximum(np.abs(p[..., 0])-.11, np.abs(p[..., 1]+.33)-.045), np.abs(p[..., 2])-.198)-.004, GOLD, res=.010)
    k.add('paint', lambda p: np.maximum(paw((0, 0, 0), .125)(np.stack([p[..., 0]*0, p[..., 1]-.40, p[..., 0]], -1)), np.maximum(np.hypot(p[..., 0], p[..., 2])-.335, -(np.hypot(p[..., 0], p[..., 2])-.26)*0-1)), '#c8301e', res=.009); return k
def coin():
    k = K_('coin'); cy = lambda r, h: (lambda p: np.maximum(np.hypot(p[..., 0], p[..., 1])-r, np.abs(p[..., 2])-h)-.012)
    k.add('metal', cy(.44, .055), '#ffb81e', res=.011); k.add('metal', tor((0, 0, -.045), .40, .045, (0, 0, 1)), '#ffd95a', res=.010); P = lambda p: np.stack([p[..., 0]*0, p[..., 1], p[..., 0]], -1)
    k.add('metal', lambda p: np.maximum(paw((0, .0, 0), .235)(P(p)), np.abs(p[..., 2]+.07)-.028)-.010, '#fff0a0', res=.009); return k
def watch():
    k = K_('watch'); cy = lambda r, z, h: (lambda p: np.maximum(np.hypot(p[..., 0], p[..., 1])-r, np.abs(p[..., 2]-z)-h)-.014)
    k.add('metal', cy(.42, .02, .10), '#7a3cf0', res=.012); k.add('metal', tor((0, 0, -.085), .395, .040, (0, 0, 1)), GOLD, res=.010); k.add('paint', cy(.345, -.09, .012), '#fdfbff', res=.010)
    for a in np.arange(12)/12*6.283: k.add('paint', cap((np.sin(a)*.30, np.cos(a)*.30, -.118), (np.sin(a)*(.26 if round(a/1.5708*100) % 100 else .235), np.cos(a)*(.26 if round(a/1.5708*100) % 100 else .235), -.118), .014), DARK, res=.007)
    k.add('paint', su(cap((0, -.05, -.128), (.13, .17, -.128), .020, .010), ell((0, 0, -.13), (.042, .042, .02)), k=.01), RED, res=.007); k.add('paint', cap((0, 0, -.124), (-.02, .13, -.124), .015), DARK, res=.007)
    k.add('metal', cap((0, .44, .02), (0, .54, .02), .055), GOLD, res=.009); k.add('metal', cap((-.07, .575, .02), (.07, .575, .02), .048), '#ffe08a', res=.009)
    for s_ in (1, -1): k.add('metal', cap((s_*.31, .33, .02), (s_*.385, .41, .02), .042), GOLD, res=.009)
    return k
ALL = dict(trophy=trophy, coin=coin, watch=watch, rocket=rocket, hound=hound, bone=bone, mine=mine, magnet=magnet, meteor=flare, boost=boost, shield=shield, emp=emp, star=star, slick=slick, laser=laser, mine3=mine3, bark=bark, warp=warp)
if __name__ == '__main__':
    for i in sys.argv[2:] or list(ALL): RK.write(ALL[i](), sys.argv[1])
