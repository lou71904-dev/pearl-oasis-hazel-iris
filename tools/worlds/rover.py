"""Dogelon's rover for Mission Control. python3 rover.py <out dir>. Same frame as the rockets: nose at -Z, seat at (0,.28,.1)."""
import sys
from parts import *
import parts as PT, rockets as RK, make as M
def rover():
    K = K_('rover'); hole = box((0, .42, .10), (.235, .26, .27), .10)
    body = uni(box((0, .02, -.02), (.40, .15, .78), .09), turn(box((0, .15, -.52), (.34, .09, .30), .07), (0, .15, -.52), -.16), box((0, .18, .56), (.36, .13, .24), .06))
    K.add('paint', sub(body, hole), MAIN, [(lambda q: q[..., 1]+.05, BLACK), (lambda q: np.abs(q[..., 1]+.035)-.014, TRIM), (inter(lambda q: np.abs(q[..., 0])-.10, inter(fore(-.30), lambda q: .1-q[..., 1])), TRIM), (inter(paw((0, .06, .0), .13), side) if 0 else (lambda q: 9+0*q[..., 0]), TRIM)], res=.012)
    K.add('metal', inter(tor((0, .185, .10), .27, .022, (0, 1, 0)), lambda q: q[..., 1]*0-1), BLACK, res=.010)
    for s in (1, -1):
        g = paw((0, .07, .0), .14); K.add('paint', lambda q, s=s, g=g: np.maximum(np.maximum(g(q), np.abs(q[..., 0]-s*.402)-.010), -1), TRIM, res=.008)
        K.add('metal', cap((s*.30, -.10, -.52), (s*.47, -.16, -.52), .040), DARK, res=.010); K.add('metal', cap((s*.30, -.10, .02), (s*.47, -.16, .02), .040), DARK, res=.010); K.add('metal', cap((s*.30, -.10, .56), (s*.47, -.16, .56), .040), DARK, res=.010)
        K.add('metal', uni(cap((s*.43, .02, -.52), (s*.43, .05, -.24), .022), cap((s*.43, .05, -.24), (s*.43, .02, .02), .022), cap((s*.43, .02, .02), (s*.43, .02, .56), .022)), GOLD, res=.009)
        K.add('metal', cap((s*.24, .13, -.80), (s*.24, .13, -.83), .070), BLACK, res=.009); K.add('glow', ell((s*.24, .13, -.845), (.062, .062, .022)), '#fff1cf', res=.008)
        K.add('metal', uni(cap((s*.27, .20, .36), (s*.25, .82, .42), .024), cap((s*.25, .82, .42), (0, .86, .42), .024)), GOLD, res=.009)
        K.add('glow', ell((s*.30, .20, .815), (.045, .032, .014)), '#ff5a2a', res=.007)
    # bumper, solar deck, dish, camera mast
    K.add('metal', cap((-.30, -.07, -.84), (.30, -.07, -.84), .045), STEEL, res=.010)
    K.add('metal', box((0, .335, .60), (.38, .016, .22), .01), GOLD, res=.010); K.add('glow', box((0, .352, .60), (.365, .006, .205), .004), '#1d2f66', [(lambda q: np.abs(np.abs(q[..., 0]*8 % 1-.5)-.5)*.12-.007, '#58b8ee'), (lambda q: np.abs(np.abs((q[..., 2]-.6)*8 % 1-.5)-.5)*.12-.007, '#58b8ee')], res=.009)
    K.add('metal', cap((.27, .30, -.40), (.27, .74, -.36), .020, .015), STEEL, res=.008); K.add('paint', box((.27, .80, -.38), (.085, .055, .065), .018), TRIM, res=.009)
    for s in (1, -1): K.add('metal', cap((.27+s*.038, .80, -.44), (.27+s*.038, .80, -.462), .026), BLACK, res=.007)
    t = lambda f: turn(f, (-.24, .62, .62), -.5); K.add('metal', cap((-.24, .34, .62), (-.24, .60, .62), .018), STEEL, res=.008)
    K.add('metal', t(lambda q: np.maximum(np.abs(ell((-.24, .62, .47), (.165, .165, .13))(q))-.010, .47-q[..., 2])), WHITE, res=.009); K.add('glow', t(ell((-.24, .62, .46), (.022,)*3)), GREEN, res=.007)
    K.add('glass', inter(shell(ell((0, .30, .02), (.30, .34, .36)), .008), inter(fore(-.10), lambda q: .22-q[..., 1])), CY, res=.012) if 0 else None
    K.add('metal', cap((-.13, .36, -.17), (.13, .36, -.17), .018), DARK, res=.008)
    return K
def wheel():
    K = K_('rover-wheel'); r = lambda q: np.hypot(q[..., 1], q[..., 2])
    tyre = lambda q: np.sqrt(np.maximum(np.abs(q[..., 0])-.055, 0)**2+(r(q)-.135)**2)-.055
    tread = lambda q: tyre(q)-.014*(np.abs((np.arctan2(q[..., 1], q[..., 2])*7/np.pi+np.abs(q[..., 0])*7) % 1-.5) < .26)*(r(q) > .16)
    K.add('metal', tread, BLACK, res=.008); K.add('metal', lambda q: np.maximum(r(q)-.105, np.abs(q[..., 0])-.045), GOLD, [(lambda q: r(q)-.040, MAIN), (lambda q: .085-r(q), DARK)], res=.008)
    return K
if __name__ == '__main__':
    M.PAL = RK.M.PAL = Pal(FIXED); RK.col = M.col
    write(rover(), sys.argv[1]); write(wheel(), sys.argv[1])
