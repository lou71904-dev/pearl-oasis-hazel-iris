"""Rocket parts for the garage. python3 parts.py <out dir> [ids]

Every part is modelled in the same space, so any mix fits: the nose joins at z -.78 (radius .20), the tail at
z .86 (radius .235), the wings grow out of the body between z .15 and .95, and the topper stands behind the seat.
MAIN and TRIM are the player's own colours. The game swaps them when it draws the palette.
"""
import sys
from rockets import *
import rockets as RK, make as M
MAIN, TRIM, GOLD, STEEL, DARK, BLACK = '#e2321f', '#fbf3e4', '#d9b050', '#c2cad4', '#4a464e', '#23212a'
CY, WARM, GREEN, PINK, VIO, WHITE = '#7fe4ff', '#ffb45a', '#8dff9a', '#ff86c8', '#b98cff', '#f6f8fc'
FIXED = [MAIN, TRIM, GOLD, STEEL, DARK, BLACK, CY, WARM, GREEN, PINK, VIO, WHITE, '#2b1c1c', '#5c5860', '#8a8f98', '#2a2126', '#2a2a30', '#9fd4ee', '#58b8ee', '#fff1cf', '#8a5a34', '#e8d9a8', '#3a363c', '#ff5a2a', '#2f86e8', '#f2c230', '#1d2f66', '#c9ccd6', '#d8d0c0', '#e9b06a', '#fff6e0', '#1a1420', '#c9a24a', '#e6ecf6']
Y0 = -.02
def K_(id): k = Rocket(id); k.mouth = .1; return k
def bands(K, h, zs, c=GOLD, w=.022, riv=True):
    for z in zs:
        K.add('metal', inter(off(h, .013), band(z, w)), c, res=.010)
        if riv: K.add('metal', rivets(h, z+(.045 if z < 0 else -.045), 28), '#d8d0c0', res=.006, fine=True)
side = lambda q: .2-np.abs(q[..., 0])
def emblem(z=-.02, y=-.055, r=.15): return [(inter(disc((0, y, z), r), side), MAIN), (inter(disc((0, y, z), r*.84), side), TRIM), (inter(paw((0, y, z), r*.63), side), MAIN)]
ang = lambda q, a: q[..., 0]*np.cos(a)+(q[..., 1]-Y0)*np.sin(a)
# ---------------------------------------------------------------- hulls
def h_pup():
    K = K_('hull-pup'); h = hullf([(-.78, .200), (-.52, .335), (-.22, .412), (.10, .428), (.42, .392), (.70, .300), (.86, .235)], 1, .98, Y0)
    b, p = cockpit(K, h, '#d9b050'); K.add('paint', b, TRIM, [(fore(-.50), MAIN), (inter(band(-.02, .30), lambda q: np.abs(q[..., 1]+.06)-.05), MAIN)]+emblem()+[(aft(.62), MAIN)]+p)
    bands(K, h, (-.50, .62)); porthole(K, h, .47, 8, .058); return K
def h_needle():
    K = K_('hull-needle'); h = hullf([(-.78, .200), (-.50, .272), (-.20, .345), (.10, .378), (.38, .345), (.66, .270), (.86, .235)], 1, 1, Y0)
    b, p = cockpit(K, h, STEEL, w=.245, l=.33); K.add('paint', b, MAIN, [(lambda q: np.abs(q[..., 1]+.02+.16*np.clip(-q[..., 2]-.05, 0, 1))-.036, TRIM), (lambda q: np.abs(np.abs(q[..., 1]+.02+.16*np.clip(-q[..., 2]-.05, 0, 1))-.056)-.006, BLACK), (lambda q: q[..., 1]+.235, BLACK)]+p)
    # Long shoulder rails.
    for s in (1, -1):
        K.add('metal', cap((s*.215, .165, -.60), (s*.30, .185, -.10), .020, .028), STEEL, res=.009); K.add('metal', cap((s*.30, .185, -.10), (s*.225, .165, .70), .028, .016), STEEL, res=.009); K.add('glow', ell((s*.212, .165, -.63), (.026, .026, .034)), CY, res=.008)
        for i in range(4): K.add('metal', fin([(.26, .44+i*.075), (.355, .47+i*.075), (.355, .50+i*.075), (.24, .485+i*.075)], .008, -8 if s > 0 else 188, (0, Y0, 0), .004, .1), BLACK, res=.008)
    bands(K, h, (-.70, .78), STEEL, .014, False); return K
def h_hauler():
    K = K_('hull-hauler')
    prof = [(-.78, .215), (-.74, .33), (-.62, .435), (-.40, .470), (.36, .470), (.58, .445), (.76, .345), (.86, .250)]
    h = hullf(prof, 1, .90, Y0-.01, 8)
    b, p = cockpit(K, h, '#d9b050'); K.add('paint', b, MAIN, [(band(-.29, .005), BLACK), (band(.32, .005), BLACK), (inter(band(.44, .062), lambda q: (np.abs((q[..., 2]+q[..., 1]*.8)*7.5 % 1-.5)-.25)*.07), BLACK), (lambda q: np.abs(q[..., 2]-.44)-.062, '#f2c230'), (fore(-.62), TRIM), (aft(.70), TRIM)]+p)
    for z in (-.60, .345, .535): K.add('metal', inter(off(h, .020), band(z, .022)), DARK, res=.010); K.add('metal', rivets(hullf([(a, r+.018) for a, r in prof], 1, .90, Y0-.01), z, 16, .013), STEEL, res=.008, fine=True)
    for s in (1, -1):   # crates strapped to the sides
        c = (s*.505, -.10, .02); K.add('metal', box(c, (.075, .125, .215), .018), GOLD, [(lambda q, c=c: np.maximum(np.abs(q[..., 1]-c[1])-.092, np.abs(q[..., 2]-c[2])-.180), MAIN), (lambda q: 9+0*q[..., 0], GOLD)], res=.010)
        K.add('glow', lambda q, s=s: np.maximum(paw((0, -.105, .02), .075)(q), np.abs(q[..., 0]-s*.582)-.010), '#fff1cf', res=.008)
        for dz in (-.15, .19): K.add('metal', box((s*.50, -.10, dz), (.088, .140, .014), .006), DARK, res=.009)
    return K
def h_bubble():
    K = K_('hull-bubble'); h = hullf([(-.78, .205), (-.68, .325), (-.42, .445), (-.06, .492), (.28, .462), (.58, .350), (.86, .235)], 1.0, .92, Y0-.01)
    b, p = cockpit(K, h, WHITE); K.add('paint', b, TRIM, [(lambda q: q[..., 1]+.02-.05*np.sin(q[..., 2]*5.4), MAIN), (inter(band(.0, 9), lambda q: np.abs(q[..., 1]+.02-.05*np.sin(q[..., 2]*5.4))-.012), GOLD)]+p)
    for z, a, r in ((-.27, -14, .078), (.02, -16, .098), (.32, -14, .080)): porthole(K, h, z, a, r, WHITE, CY)
    bands(K, h, (-.62, .70), WHITE, .020); return K
def h_rover():
    K = K_('hull-rover'); h = hullf([(-.78, .210), (-.60, .325), (-.30, .405), (.12, .420), (.48, .385), (.72, .300), (.86, .240)], 1, .95, Y0)
    b, p = cockpit(K, h, BLACK); K.add('paint', b, MAIN, [(inter(fore(-.30), lambda q: .19-q[..., 1]), BLACK), (lambda q: q[..., 1]+.17, BLACK), (inter(band(.1, 9), lambda q: np.abs(q[..., 1]+.155)-.014), TRIM), (inter(band(.36, .05), lambda q: .0-q[..., 1]*0-1), TRIM)]+p)
    for s in (1, -1):   # sand skis on struts, and a lamp each side
        K.add('metal', su(cap((s*.34, -.335, -.62), (s*.34, -.375, -.40), .030, .038), cap((s*.34, -.375, -.40), (s*.34, -.375, .56), .038), k=.02), STEEL, [(fore(-.42), GOLD)], res=.010)
        for z in (-.26, .30): K.add('metal', cap((s*.27, -.20, z), (s*.34, -.36, z+.02), .026, .020), DARK, res=.009); K.add('metal', tor((s*.302, -.275, z+.01), .030, .012, (s*.4, -.9, .1)), GOLD, res=.007)
        K.add('metal', cap((s*.27, .15, -.47), (s*.29, .16, -.60), .058, .068), BLACK, res=.009); K.add('glow', ell((s*.292, .161, -.615), (.056, .056, .024)), '#fff1cf', res=.008)
        K.add('metal', cap((s*.385, .02, .26), (s*.385, .02, .56), .052), GREEN if 0 else GOLD, [(band(.33, .012), BLACK), (band(.49, .012), BLACK)], res=.009)
    bands(K, h, (.70,), BLACK, .018); return K
def h_bone():
    K = K_('hull-bone'); k1 = hullf([(-.78, .200), (-.50, .300), (-.18, .385), (.10, .405), (.42, .360), (.70, .270), (.86, .235)], 1, .98, Y0)
    knobs = [ell((s*.300, -.050, z), (.225, .215, .235)) for s in (1, -1) for z in (-.53, .62)]
    h = lambda q: su(k1, *knobs, k=.07)(q); h.r, h.sx, h.sy, h.y0 = k1.r, 1, .98, Y0
    b, p = cockpit(K, h, GOLD); K.add('paint', b, '#fff1cf', [(inter(band(.10, .165), lambda q: q[..., 1]-9), MAIN), (inter(disc((0, -.075, .10), .105), side), '#fff1cf'), (inter(paw((0, -.075, .10), .080), side), MAIN)]+p, res=.012)
    for z in (-.085, .285): K.add('metal', inter(off(k1, .016), band(z, .020)), GOLD, res=.010); K.add('metal', rivets(k1, z, 26, .020, 0), '#e8d9a8', res=.007, fine=True)
    return K
# ---------------------------------------------------------------- engines
def tail(K, c=MAIN, r=.235, z1=.95): K.add('paint', lathe([(0, .82), (r*.98, .82), (r, .86), (r*.90, z1), (0, z1)], (0, Y0, 0), .006), c, res=.011); K.add('metal', tor((0, Y0, .865), r+.004, .016, (0, 0, 1)), GOLD, res=.009)
def e_old():
    K = K_('engine-old'); tail(K); engine(K, (0, Y0, 1.00), .200, .30); K.at.update(thrusterL=[-.08, Y0, 1.12], thrusterR=[.08, Y0, 1.12]); return K
def e_quad():
    K = K_('engine-quad'); K.add('metal', turn(box((0, Y0, .905), (.205, .205, .055), .04), (0, Y0, .9), 0, 0, 0), DARK, [(lambda q: np.abs(np.abs(q[..., 0])+np.abs(q[..., 1]-Y0)-.27)-.018, GOLD)], res=.010)
    for n, (x, y) in dict(thrusterL=(-.135, .115), thrusterR=(.135, .115), thrusterL2=(-.135, -.155), thrusterR2=(.135, -.155)).items(): engine(K, (x, y, 1.02), .118, .25, '#5c5860', GOLD, WARM, n)
    K.add('metal', uni(*[cap((0, Y0, .97), (x*.7, y*.7, 1.0), .020) for x, y in ((-.135, .115), (.135, .115), (-.135, -.155), (.135, -.155))], ell((0, Y0, .97), (.052, .052, .06))), GOLD, res=.009); return K
def e_twin():
    K = K_('engine-twin'); tail(K, BLACK, .235, .93)
    for n, s in (('thrusterL', -1), ('thrusterR', 1)):
        c = (s*.185, Y0, 1.06); engine(K, c, .165, .36, '#8a8f98', MAIN, '#ff5a2a', n)
        K.add('paint', lathe([(.0, .74), (.055, .75), (.120, .82), (.140, .92), (.118, 1.0), (0, 1.0)], (s*.185, Y0, 0), .006), MAIN, [(band(.905, .018), TRIM)], res=.010)
        K.add('metal', uni(cap((s*.10, .15, .86), (s*.185, .165, 1.03), .017), cap((s*.10, -.19, .86), (s*.185, -.205, 1.03), .017)), GOLD, res=.008)
    return K
def e_ion():
    K = K_('engine-ion'); tail(K, WHITE, .235, .92)
    for z, r in ((.95, .235), (1.03, .262), (1.11, .235)): K.add('metal', tor((0, Y0, z), r, .023, (0, 0, 1)), STEEL, res=.009)
    for z, r in ((.99, .245), (1.07, .245)): K.add('glow', tor((0, Y0, z), r, .018, (0, 0, 1)), CY, res=.009)
    K.add('glow', ell((0, Y0, 1.0), (.130, .130, .130)), CY, res=.011); K.add('metal', tor((0, Y0, 1.0), .150, .014, (0, 0, 1)), STEEL, res=.008)
    for a in (45, 135, 225, 315): t = np.radians(a); K.add('metal', cap((np.cos(t)*.15, Y0+np.sin(t)*.15, .99), (np.cos(t)*.262, Y0+np.sin(t)*.262, 1.04), .015), STEEL, res=.008); K.add('metal', cap((np.cos(t)*.225, Y0+np.sin(t)*.225, .84), (np.cos(t)*.268, Y0+np.sin(t)*.268, 1.12), .020, .015), WHITE, res=.008)
    K.mouth = .16; K.at.update(thrusterL=[-.07, Y0, 1.10], thrusterR=[.07, Y0, 1.10]); return K
def e_turbine():
    K = K_('engine-turbine'); c = (0, Y0, 0)
    K.add('paint', lathe([(.225, .80), (.300, .84), (.318, .92), (.300, 1.12), (.262, 1.16), (.255, 1.10), (.268, .95), (.232, .86)], c, .006), MAIN, [(band(1.04, .022), TRIM), (aft(1.115), GOLD)], res=.011)
    K.add('metal', lathe([(0, .82), (.235, .82), (.250, .90), (.0, .96)], c), DARK, res=.011)
    for i in range(14): K.add('metal', turn(box((0, Y0+.165, 1.02), (.026, .092, .007), .004, ry=.6), (0, Y0, 1.02), 0, 0, i*2*np.pi/14), STEEL, res=.0085)
    K.add('metal', lathe([(0, .95), (.070, .95), (.075, 1.03), (.040, 1.15), (0, 1.18)], c, .004), MAIN, [(lambda q: (np.abs((np.arctan2(q[..., 1]-Y0, q[..., 0])/np.pi+q[..., 2]*4+9) % 1-.5)-.25)*.1, TRIM)], res=.008)
    K.add('glow', tor((0, Y0, .97), .165, .020, (0, 0, 1)), WARM, res=.009); K.mouth = .20; K.at.update(thrusterL=[-.10, Y0, 1.12], thrusterR=[.10, Y0, 1.12]); return K
def e_fusion():
    K = K_('engine-fusion'); tail(K, BLACK, .235, .92); K.add('glow', ell((0, Y0, .985), (.175, .175, .115)), VIO, res=.011)
    K.add('metal', uni(*[tor((0, Y0, .985), .180, .012, (np.cos(a), np.sin(a), 0)) for a in (0, np.pi/3, 2*np.pi/3)]), GOLD, res=.008)
    for n, a in (('thrusterL', 150), ('thrusterR', 30), ('thrusterL2', 270)):
        t = np.radians(a); x, y = np.cos(t)*.235, Y0+np.sin(t)*.235; engine(K, (x, y, 1.07), .112, .30, BLACK, GOLD, VIO, n)
        K.add('metal', cap((np.cos(t)*.16, Y0+np.sin(t)*.16, .85), (x, y, 1.0), .046, .058), DARK, [(lambda q: np.abs(q[..., 2]-.95)-.012, GOLD)], res=.009)
    engine(K, (0, Y0, 1.12), .105, .22, '#5c5860', GOLD, VIO); return K
# ---------------------------------------------------------------- wings
def blades(K, o, angles, t=.026, sw=0., tip=.55, c=MAIN, c2=TRIM, extra=()):
    for a in angles:
        r = np.radians(a); K.add('paint', fin(o, t, a, (0, Y0, 0), sweep=sw*(1 if np.cos(r) >= 0 else -1)), c, [(lambda q, r=r: tip-ang(q, r), c2)]+[(g(r), gc) for g, gc in extra])
def w_fins(): K = K_('wings-fins'); blades(K, [(.18, .20), (.60, .66), (.64, .92), (.54, .90), (.40, .78), (.18, .76)], (16, 164, -38, 218), tip=.53); return K
def w_swept():
    K = K_('wings-swept'); blades(K, [(.18, .02), (.72, .58), (.80, .86), (.72, .88), (.50, .66), (.18, .60)], (2, 178), .026, .10, .66, extra=[(lambda r: (lambda q: np.abs(ang(q, r)-.64)-.012), GOLD)])
    for s in (1, -1): K.add('metal', cap((s*.785, .045, .70), (s*.795, .05, .98), .018, .024), GOLD, res=.008); K.add('glow', ell((s*.795, .05, .995), (.022, .022, .022)), CY, res=.007)
    blades(K, [(.18, .50), (.44, .74), (.46, .90), (.18, .82)], (-42, 222), .022, tip=.38); return K
def w_drift():
    K = K_('wings-drift')
    for s in (1, -1):   # upright rudders on short arms
        K.add('paint', fin([(.18, .42), (.58, .52), (.58, .74), (.18, .74)], .030, 2 if s > 0 else 178, (0, Y0, 0)), TRIM, res=.011)
        g = poly(np.array([(.20, .30), (.86, .30), (1.02, .47), (.90, .46), (.62, .06), (.60, -.10), (.54, -.24), (.40, -.10)], float))
        K.add('paint', lambda q, s=s, g=g: np.maximum(g(np.stack([q[..., 2], q[..., 1]-Y0], -1))+.010, np.abs(q[..., 0]-s*(.575+.10*np.clip(q[..., 1], -.3, .5)))-.022)-.010, MAIN, [(lambda q: .20-q[..., 1], TRIM), (inter(lambda q: np.abs(q[..., 1]-.165)-.012, band(.5, 9)), GOLD)], res=.010)
        K.add('metal', cap((s*.572, -.24, .40), (s*.572, -.24, .64), .018, .012), GOLD, res=.008)
    return K
def w_delta():
    K = K_('wings-delta'); blades(K, [(.16, -.42), (.30, -.12), (.70, .70), (.70, .92), (.60, .94), (.16, .84)], (-4, 184), .024, 0, .60, extra=[(lambda r: (lambda q: np.abs(ang(q, r)-.585)-.012), BLACK), (lambda r: (lambda q: np.maximum(q[..., 2]-(.10+1.35*(ang(q, r)-.30)), .28-ang(q, r))), BLACK)])
    for s in (1, -1): K.add('paint', fin([(.0, .56), (.24, .82), (.26, .97), (.16, .96), (.0, .90)], .020, 78 if s > 0 else 102, (s*.62, -.05, 0)), MAIN, [(lambda q: .10-q[..., 1], TRIM)], res=.010)
    return K
def w_solar():
    K = K_('wings-solar')
    for s in (1, -1):
        K.add('metal', cap((s*.25, .02, .42), (s*.88, .12, .42), .022, .016), GOLD, res=.009)
        for i in range(2):
            c = (s*(.50+i*.27), .062+i*.042, .42); w = box(c, (.120, .012, .285), .006, rz=s*.155)
            K.add('metal', off(box(c, (.124, .012, .289), .008, rz=s*.155), .006), GOLD, res=.010)
            K.add('glow', lambda q, c=c, s=s: box((c[0], c[1]+.012, c[2]), (.112, .010, .277), .004, rz=s*.155)(q), '#1d2f66', [(lambda q, c=c: np.maximum(.010-np.abs((q[..., 2]-c[2])*10.8 % 1-.5)*.09, 0)*0+np.abs(np.abs((q[..., 2]-c[2])*10.8 % 1-.5)-.5)*.09-.006, '#58b8ee'), (lambda q, c=c: np.abs(q[..., 0]-c[0])-.005, '#58b8ee')], res=.010)
        K.add('glow', ell((s*.905, .125, .42), (.030, .030, .030)), GREEN, res=.008)
    blades(K, [(.18, .56), (.42, .80), (.44, .94), (.18, .86)], (-40, 220), .022, tip=.36); return K
def w_ears():
    K = K_('wings-ears')
    for s in (1, -1):   # a big pair of dog ears, folded at the tips
        a, b, c, d = V(s*.27, .06, .48), V(s*.52, .30, .54), V(s*.70, .33, .66), V(s*.80, .14, .78)
        flat = lambda q, s=s: q
        ear = su(cap(a, b, .125, .135), cap(b, c, .135, .105), cap(c, d, .105, .045), k=.05); n = V(-s*.35, .55, -.55); n /= np.linalg.norm(n)
        def thin(q, ear=ear, s=s): return np.maximum(ear(q), np.abs(q[..., 2]-(.49+.36*np.clip(np.abs(q[..., 0])-.27, 0, 1)))-.045)
        K.add('paint', lambda q, thin=thin: thin(q)-.006, MAIN, [(lambda q, ear=ear, s=s: np.maximum(ear(q)+.050, (.49+.36*np.clip(np.abs(q[..., 0])-.27, 0, 1))+.005-q[..., 2]), '#e9b06a')], res=.011)
    blades(K, [(.18, .40), (.46, .68), (.48, .90), (.38, .88), (.18, .80)], (-34, 214), .026, tip=.38); return K
# ---------------------------------------------------------------- noses
def collar(K, c=GOLD): K.add('metal', tor((0, Y0, -.785), .200, .020, (0, 0, 1)), c, res=.009)
def n_cone():
    K = K_('nose-cone'); collar(K); K.add('paint', hullf([(-1.06, .012), (-.98, .080), (-.88, .150), (-.77, .200)], 1, 1, Y0), MAIN, [(fore(-.99), GOLD)]); K.add('metal', uni(cap((0, Y0, -1.04), (0, Y0, -1.22), .012, .005), ell((0, Y0, -1.235), (.028,)*3)), '#e8d9a8', res=.007); return K
def n_ram():
    K = K_('nose-ram'); collar(K, DARK); K.add('metal', cap((0, Y0, -.76), (0, Y0, -.92), .155, .13), DARK, res=.011)
    bar = lambda q: np.sqrt((np.maximum(np.abs(q[..., 0])-.36, 0))**2+((q[..., 1]-Y0)/1.0)**2+(q[..., 2]+.99-.42*q[..., 0]**2)**2)-.088
    K.add('metal', bar, STEEL, [(lambda q: (np.abs((q[..., 0]*1.0+q[..., 1]*.9)*6.5 % 1-.5)-.25)*.09, '#f2c230'), (lambda q: 9+0*q[..., 0], BLACK)], res=.011)
    for s in (1, -1): K.add('metal', cap((s*.13, Y0, -.80), (s*.30, Y0, -.95), .034), DARK, res=.009); K.add('metal', ell((s*.36, Y0, -.945), (.115, .115, .10)), MAIN, res=.010)
    for x in (-.22, 0, .22): K.add('metal', cap((x, Y0, -1.05+.42*x*x), (x, Y0, -1.19+.42*x*x), .050, .006), GOLD, res=.008)
    return K
def n_drill():
    K = K_('nose-drill'); collar(K, DARK); K.add('metal', lathe([(0, -.90), (.215, -.90), (.225, -.84), (.205, -.77), (0, -.77)], (0, Y0, 0), .006), MAIN, [(band(-.84, .014), TRIM)], res=.010)
    def dr(q):
        z = np.clip(q[..., 2], -1.32, -.89); R = (z+1.33)*.44; a = np.arctan2(q[..., 1]-Y0, q[..., 0]); rho = np.hypot(q[..., 0], q[..., 1]-Y0); w = np.abs(((a/np.pi+z*13) % 1)-.5)*2
        return np.maximum((rho-R*(.80+.24*w))*.62, np.maximum(-1.33-q[..., 2], q[..., 2]+.89))
    K.add('metal', dr, STEEL, [(fore(-1.24), GOLD)], res=.0085); return K
def n_scoop():
    K = K_('nose-scoop'); collar(K); K.add('metal', cap((0, Y0, -.76), (0, Y0, -.93), .17, .085), DARK, res=.011)
    # A horseshoe magnet with its mouth to the road ahead.
    K.add('paint', lambda q: np.maximum(np.abs(np.where(q[..., 2] > -1.12, np.hypot(q[..., 0], q[..., 2]+1.12), np.abs(q[..., 0]))-.175)-.062, np.maximum(np.abs(q[..., 1]-Y0)-.062, -q[..., 2]-1.32))-.012, MAIN, [(fore(-1.245), WHITE), (fore(-1.215), GOLD)], res=.010)
    for s in (1, -1): K.add('glow', tor((s*.175, Y0, -1.365), .040, .010, (0, 0, 1)), CY, res=.007)
    return K
def n_radar():
    K = K_('nose-radar'); collar(K); K.add('paint', hullf([(-.98, .05), (-.94, .110), (-.86, .165), (-.77, .200)], 1, 1, Y0), TRIM, [(fore(-.93), MAIN)])
    K.add('metal', cap((0, .05, -.90), (0, .20, -.93), .026, .020), DARK, res=.009); t = lambda f: turn(f, (0, .24, -.95), -.55)
    bowl = ell((0, .24, -1.10), (.235, .235, .175)); K.add('metal', t(inter(shell(bowl, .012), fore(-1.095))) if 0 else t(lambda q: np.maximum(np.abs(ell((0, .24, -1.10), (.235, .235, .165))(q))-.011, -1.10-q[..., 2])), WHITE, [(t(lambda q: np.abs(np.hypot(q[..., 0], q[..., 1]-.24)-.175)-.012), MAIN)], res=.009)
    K.add('metal', t(cap((0, .24, -.95), (0, .24, -1.17), .009)), GOLD, res=.007); K.add('glow', t(ell((0, .24, -1.18), (.030,)*3)), GREEN, res=.007); return K
def n_snoot():
    K = K_('nose-snoot'); collar(K); K.add('paint', su(ell((0, Y0-.01, -.86), (.200, .185, .20)), ell((0, Y0-.045, -.99), (.135, .105, .130)), ell((0, Y0-.11, -.95), (.105, .060, .11)), k=.05), '#fff1cf', [(lambda q: Y0+.045-q[..., 1]+.35*np.clip(-q[..., 2]-.92, 0, 1), MAIN)], res=.010)
    K.add('paint', su(ell((0, Y0+.015, -1.115), (.066, .048, .042)), ell((0, Y0-.015, -1.11), (.034, .030, .034)), k=.02), '#1a1420', res=.007); K.add('glow', ell((.022, Y0+.045, -1.140), (.014, .009, .008)), WHITE, res=.006)
    K.add('paint', su(ell((.0, Y0-.175, -1.0), (.045, .022, .062)), ell((0, Y0-.21, -1.035), (.040, .040, .022)), k=.02), PINK, res=.007)
    for s in (1, -1): K.add('paint', cap((s*.10, Y0+.075, -.965), (s*.055, Y0+.09, -1.005), .012, .010), '#1a1420', res=.007)
    return K
# ---------------------------------------------------------------- toppers: stand at z .54, on or just inside the hull
Z = .56
def t_antenna(): K = K_('topper-antenna'); K.add('metal', uni(cap((0, .22, Z), (0, .37, Z), .034, .022), cap((0, .36, Z), (0, .78, Z+.10), .010, .007)), GOLD, res=.008); K.add('glow', ell((0, .80, Z+.105), (.046,)*3), '#ff5a2a', res=.008); K.add('metal', tor((0, .56, Z+.05), .045, .009, (0, 1, .2)), GOLD, res=.007); return K
def t_party():
    K = K_('topper-party'); K.add('paint', turn(lambda q: np.maximum((np.hypot(q[..., 0], q[..., 2]-Z)-.17*np.clip((.72-q[..., 1])/.42, 0, 1))*.9, np.maximum(.28-q[..., 1], q[..., 1]-.72)), (0, .3, Z), .16), MAIN, [(lambda q: (np.abs((q[..., 1]*7+np.arctan2(q[..., 2]-Z, q[..., 0])/np.pi) % 1-.5)-.25)*.11, TRIM)], res=.009)
    K.add('glow', ell((0, .725, Z+.075), (.052,)*3), PINK, res=.009); K.add('metal', tor((0, .30, Z), .166, .018, (0, 1, .16)), GOLD, res=.009); return K
def t_flag():
    K = K_('topper-flag'); K.add('metal', uni(cap((0, .20, Z-.06), (0, .92, Z), .016, .012), ell((0, .935, Z), (.030,)*3)), GOLD, res=.008)
    w = lambda q: .030*np.sin((q[..., 2]-Z)*15); fl = lambda q: np.maximum(np.maximum(np.abs(q[..., 0]-w(q))-.010, np.abs(q[..., 1]-.755)-.125), np.abs(q[..., 2]-Z-.225)-.215)
    bone = lambda q: np.minimum(np.maximum(np.abs(q[..., 1]-.755)-.022, np.abs(q[..., 2]-Z-.225)-.085), np.min([np.hypot(q[..., 1]-.755-a*.026, q[..., 2]-Z-.225-b*.095)-.036 for a in (1, -1) for b in (1, -1)], 0))
    K.add('paint', fl, BLACK, [(bone, '#fff6e0'), (lambda q: Z+.405-q[..., 2], MAIN)], res=.008); return K
def t_beanie():
    K = K_('topper-beanie'); K.add('paint', lambda q: np.maximum(ell((0, .33, Z), (.185, .150, .185))(q), .32-q[..., 1]), MAIN, [(lambda q: (np.abs((np.arctan2(q[..., 2]-Z, q[..., 0])/np.pi*3+9) % 1-.5)-.25)*.10, TRIM)], res=.009); K.add('metal', tor((0, .325, Z), .186, .016, (0, 1, 0)), GOLD, res=.009)
    K.add('metal', cap((0, .46, Z), (0, .56, Z), .012), GOLD, res=.007); return K
def t_prop():   # turns on its own
    K = K_('topper-prop'); K.add('paint', both(turn(ell((.125, .56, Z), (.120, .010, .042)), (0, .56, Z), 0, 0, 0)), '#f2c230', res=.008); K.add('paint', ell((0, .57, Z), (.030,)*3), '#ff5a2a', res=.007); return K
def t_disco():
    K = K_('topper-disco'); K.add('metal', uni(cap((0, .20, Z), (0, .44, Z), .018), cap((0, .22, Z), (0, .36, Z), .050, .024)), GOLD, res=.008)
    c = V(0, .60, Z)
    def tile(q): d = q-c; a = np.arctan2(d[..., 2], d[..., 0])*8/np.pi; e = np.arcsin(np.clip(d[..., 1]/np.maximum(ln(d), 1e-6), -1, 1))*8/np.pi; return a, e
    K.add('metal', lambda q: ell(tuple(c), (.165,)*3)(q)+.006*(np.maximum(np.abs((tile(q)[0]+99) % 1-.5), np.abs((tile(q)[1]+99) % 1-.5)) > .42), '#e6ecf6', [(lambda q: (np.floor(tile(q)[0]+99)*7+np.floor(tile(q)[1]+99)*3) % 5-.5, PINK), (lambda q: (np.floor(tile(q)[0]+99)*3+np.floor(tile(q)[1]+99)*5) % 7-.5, CY)], res=.0075); return K
def t_crown():
    K = K_('topper-crown'); c = (0, 0, Z)
    def cr(q):
        a = np.arctan2(q[..., 2]-Z, q[..., 0]); rho = np.hypot(q[..., 0], q[..., 2]-Z); R = .150+.10*(q[..., 1]-.32); top = .43+.115*np.abs(((a/np.pi*3.5+9) % 1)-.5)*2
        return np.maximum(np.abs(rho-R)-.015, np.maximum(.30-q[..., 1], (q[..., 1]-top)*.62))
    K.add('metal', cr, '#f2c230', res=.0085); K.add('metal', tor((0, .315, Z), .152, .020, (0, 1, 0)), '#f2c230', res=.009)
    for i in range(7):
        a = (i/3.5)*np.pi; K.add('metal', ell((np.cos(a)*.176, .548, Z+np.sin(a)*.176), (.022,)*3), '#fff1cf', res=.007); K.add('glow', ell((np.cos(a)*.162, .372, Z+np.sin(a)*.162), (.020, .026, .020)), ('#ff5a2a', CY)[i % 2], res=.007)
    K.add('paint', ell((0, .35, Z), (.135, .10, .135)), MAIN, res=.010); return K
ALL = {f().id: f for f in (h_pup, h_needle, h_hauler, h_bubble, h_rover, h_bone, e_old, e_quad, e_twin, e_ion, e_turbine, e_fusion, w_fins, w_swept, w_drift, w_delta, w_solar, w_ears, n_cone, n_ram, n_drill, n_scoop, n_radar, n_snoot, t_antenna, t_party, t_flag, t_beanie, t_prop, t_disco, t_crown)}

def i_paw(): K = K_('icon-paw'); g = paw((0, .1, 0), .5); K.add('paint', lambda q: np.maximum(g(q), np.abs(q[..., 0])-.07)-.03, GOLD, res=.012); return K   # only for the power-up card
class Pal(list):
    """One palette for every part, always in the same order, so a whole rocket shares one texture."""
    def clear(s): pass
    def append(s, h): raise SystemExit(f'{h} is not in FIXED')
if __name__ == '__main__':
    M.PAL = RK.M.PAL = Pal(FIXED); RK.col = M.col
    ALL['icon-paw'] = i_paw
    for i in sys.argv[2:] or list(ALL): write(ALL[i](), sys.argv[1])
