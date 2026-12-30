"""Makes the game's item sounds, racer voices and horns as one file plus a table of where each one starts.
python3 make.py <node_modules with js-synthesizer> <work dir> <public/sfx dir>"""
import sys, json, os, subprocess, numpy as np
from scipy.signal import butter, sosfilt, lfilter
SR = 44100; mods, work, out = sys.argv[1:4]; rng = np.random.default_rng(5)
T = lambda d: np.arange(int(d*SR))/SR
noise = lambda d: rng.normal(size=int(d*SR))
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo/(SR/2), min(.98, hi/(SR/2))], 'band', output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f/(SR/2), output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f/(SR/2), 'high', output='sos'), x)
def env(n, a, d, p=2.): t = np.arange(n)/SR; return np.minimum(1, t/a)*np.exp(-np.maximum(0, t-a)*p/d)
def sweep(f0, f1, d, k=3.): t = T(d); f = f1+(f0-f1)*np.exp(-t*k/d); return np.cumsum(f)/SR*2*np.pi
def mix(*l):
    n = max(int(o*SR)+len(x) for x, o, _ in l); y = np.zeros(n)
    for x, o, g in l: i = int(o*SR); y[i:i+len(x)] += x*g
    return y
sat = lambda x, g=1.5: np.tanh(x*g)
def swept(x, f0, f1, q=1.2):   # a filter that slides from f0 to f1
    y = np.zeros(len(x)); lo = bd = 0.; f = 2*np.sin(np.pi*np.minimum(.22, np.geomspace(f0, f1, len(x))/SR))
    for i in range(len(x)): lo += f[i]*bd; h = x[i]-lo-bd/q; bd += f[i]*h; y[i] = lo
    return y
def room(x, d=.35, g=.18): ir = noise(d)*np.exp(-T(d)*9/d*.7); ir = lp(ir, 5000); w = np.convolve(x, ir)[:len(x)+int(d*SR)]; w /= np.abs(w).max()+1e-9; return np.pad(x, (0, len(w)-len(x)))+w*g*np.abs(x).max()
def boom(d=1.5, big=1.): return room(sat(mix((swept(noise(d)*env(int(d*SR), .004, .75), 5200, 70), 0, 1.6), (np.sin(sweep(130, 34, .7))*env(int(.7*SR), .003, .4), 0, 1.5*big), (hp(noise(.05), 1500)*env(int(.05*SR), .001, .02), 0, .5), (bp(noise(1.0), 700, 3500)*env(int(SR), .05, .5)*(rng.random(SR) > .995).astype(float).cumsum() % 2 if False else bp(noise(1.), 900, 3000)*env(int(SR), .06, .4), .12, .16)), 1.3), .5, .2)
C = {}
C['boom'] = boom(); C['bigboom'] = boom(2.0, 1.4)
C['rocket'] = mix((swept(noise(.8)*env(int(.8*SR), .02, .5), 500, 5200, 2), 0, 1.), (np.sin(sweep(900, 180, .3))*env(int(.3*SR), .002, .12), 0, .35))
C['magnet'] = (lambda t: sat((np.sign(np.sin(2*np.pi*(95+25*t)*t))*.3+np.sin(2*np.pi*190*t+3*np.sin(2*np.pi*13*t))*.8+np.sin(2*np.pi*(380+90*t)*t+2*np.sin(2*np.pi*21*t))*.4)*(.7+.3*np.sin(2*np.pi*13*t))*np.minimum(1, t*18)*np.minimum(1, (2-t)*6), 1.1))(T(2.))
z = noise(.9); C['zap'] = room(sat(mix((bp(z, 1500, 9000)*(rng.random(len(z)//400+1).repeat(400)[:len(z)] > .45)*env(len(z), .002, .45), 0, 1.3), (np.sign(np.sin(sweep(1800, 60, .8)))*env(int(.8*SR), .002, .35), 0, .35), (np.sin(sweep(200, 40, .9))*env(int(.9*SR), .002, .5), 0, .8)), 1.4), .4, .2)
C['splat'] = mix((lp(noise(.4), 1100)*env(int(.4*SR), .003, .10), 0, 1.4), (np.sin(sweep(420, 90, .25))*env(int(.25*SR), .004, .1), .02, .7), (bp(noise(.3), 400, 1500)*env(int(.3*SR), .03, .1), .09, .5))
C['bonk'] = mix((np.sin(2*np.pi*620*T(.35))*env(int(.35*SR), .001, .07), 0, 1), (np.sin(2*np.pi*1370*T(.3))*env(int(.3*SR), .001, .04), 0, .5), (np.sin(sweep(300, 120, .3))*env(int(.3*SR), .001, .1), 0, .6))
C['throw'] = swept(noise(.35)*np.hanning(int(.35*SR)), 700, 2600, 2)
C['drop'] = mix((np.sin(sweep(900, 260, .22, 2))*env(int(.22*SR), .003, .12), 0, .8), (np.sin(sweep(700, 180, .22, 2))*env(int(.22*SR), .003, .1), .10, .5))
C['shield'] = room(mix(*[(np.sin(2*np.pi*f*T(.9))*env(int(.9*SR), .01, .4), i*.055, .5) for i, f in enumerate((523, 784, 1047, 1568))]), .6, .3)
C['block'] = room(mix((np.sin(2*np.pi*1960*T(.5))*env(int(.5*SR), .001, .18), 0, .7), (np.sin(2*np.pi*2637*T(.5))*env(int(.5*SR), .001, .12), 0, .4), (hp(noise(.08), 3000)*env(int(.08*SR), .001, .02), 0, .5)), .4, .25)
C['star'] = room(mix(*[(np.sin(2*np.pi*f*T(.5)+1.5*np.sin(2*np.pi*f*2*T(.5)))*env(int(.5*SR), .003, .22), i*.075, .5) for i, f in enumerate((523, 659, 784, 1047, 1319, 1568, 2093))]), .7, .3)
C['warp'] = room(mix((swept(noise(1.1)*np.hanning(int(1.1*SR)), 250, 6000, 3), 0, .9), (np.sin(np.cumsum(np.geomspace(110, 1400, int(.9*SR)))/SR*6.283+4*np.sin(2*np.pi*17*T(.9)))*np.hanning(int(.9*SR)), 0, .6)), .8, .35)
C['fall'] = np.sin(np.cumsum(np.geomspace(2400, 350, int(.85*SR)))/SR*6.283)*np.linspace(.15, .6, int(.85*SR))+swept(noise(.85)*np.linspace(.1, .9, int(.85*SR)), 3000, 600, 2)
C['boost'] = room(mix((swept(noise(1.2)*env(int(1.2*SR), .02, .8), 260, 3600, 1.6), 0, 1.2), (np.sin(sweep(60, 180, .8, 2))*env(int(.8*SR), .02, .5), 0, .8), (hp(noise(.05), 900)*env(int(.05*SR), .001, .03), 0, .6)), .4, .15)
C['hound'] = mix((swept(noise(1.2)*env(int(1.2*SR), .03, .9), 400, 4200, 3), 0, .7), (np.sin(np.cumsum(520+180*np.sign(np.sin(2*np.pi*5*T(1.1))))/SR*6.283)*np.hanning(int(1.1*SR))**.4, 0, .35))
C['fanfare'] = None
# Voices: a buzz through moving mouth shapes. Each racer has a pitch, a mouth size and a rasp.
FM = dict(a=(800, 1250, 2600), o=(480, 820, 2500), e=(480, 1900, 2650), i=(300, 2300, 3000), u=(330, 700, 2300), r=(420, 1150, 1600), w=(300, 620, 2200))
def say(shape, pitch, dur, f0, size, rasp, vib=0.):
    n = int(dur*SR); t = np.arange(n)/SR; k = np.linspace(0, 1, len(pitch)); f = f0*np.interp(t/dur, k, pitch)*(1+vib*np.sin(2*np.pi*6.5*t)); jit = lp(rng.normal(size=n), 60)*rasp*6; ph = np.cumsum(f*(1+jit))/SR; src = 2*(ph % 1)-1; src = np.sign(src)*np.abs(src)**1.6+rng.normal(size=n)*(.05+rasp*.5); y = np.zeros(n); B = 256
    keys = np.linspace(0, 1, len(shape)); st = [np.zeros(2) for _ in range(3)]
    for i in range(0, n, B):
        u = i/n; seg = src[i:i+B]; tot = 0
        for j in range(3):
            fr = np.interp(u, keys, [FM[c][j] for c in shape])/size; bw = (90, 120, 180)[j]*1.2; R = np.exp(-np.pi*bw/SR); a = [1, -2*R*np.cos(2*np.pi*fr/SR), R*R]; o, st[j] = lfilter([(1-R)*1.6], a, seg, zi=st[j]); tot = tot+o*(1, .75, .4)[j]
        y[i:i+B] = tot
    e = np.minimum(1, t/.018)*np.minimum(1, (dur-t)/.07); return hp(y*e, 90)
VO = dict(dogelon=(250, .82, .05), elon=(205, .9, .10), saylor=(112, 1.18, .22), vitalik=(420, .70, .0), cz=(170, 1.0, .28), coinbase=(150, 1.15, .06), kraken=(330, .74, .03), robinhood=(300, .78, .04), cryptocom=(122, 1.12, .24))
for id, (f, sz, ra) in VO.items():
    dog = id in ('dogelon', 'elon', 'saylor', 'robinhood'); cat = id in ('cz', 'cryptocom')
    C[f'{id}_yay'] = mix((say('uia' if not dog else 'wao', [1, 1.7, 1.35], .34, f, sz, ra, .02), 0, 1), (say('ua' if not dog else 'wa', [1.2, 1.9, 1.5], .30, f, sz, ra, .02), .30, 1))
    C[f'{id}_ouch'] = say('aou' if not dog else 'aiu', [1.6, 2.1, .8] if not cat else [1.2, 1.7, .6], .42, f, sz, ra+.03, .04)
    C[f'{id}_win'] = mix((say('ua', [1, 1.5], .22, f, sz, ra), 0, .9), (say('ua', [1.1, 1.7], .22, f, sz, ra), .22, .9), (say('uaaa', [1.2, 2.0, 2.1, 1.6], .8, f, sz, ra, .035), .46, 1))
C['bark'] = room(sat(mix((say('war', [1.1, 1.5, .7], .17, 165, 1.12, .3), 0, 1.6), (say('war', [1.1, 1.55, .65], .22, 160, 1.12, .32), .23, 1.7), (np.sin(sweep(150, 60, .2))*env(int(.2*SR), .004, .09), .23, .6)), 2.2), .5, .25)
# Horns and the podium tune come from the sampled instruments: [program, [(start, length, note), …]]
H = dict(dogelon=(56, [(0, .12, 72), (.13, .12, 76), (.26, .45, 79)]), elon=(62, [(0, .18, 60), (0, .18, 67), (.22, .5, 65), (.22, .5, 72)]), saylor=(58, [(0, .75, 41), (0, .75, 48), (0, .75, 36)]), vitalik=(9, [(i*.07, .6, n) for i, n in enumerate((84, 88, 91, 96, 100))]), cz=(63, [(0, .1, 74), (.12, .1, 74), (.24, .4, 77), (.24, .4, 71)]), coinbase=(78, [(0, .2, 79), (.2, .2, 84), (.4, .35, 79)]), kraken=(60, [(0, .3, 58), (0, .3, 65), (.34, .6, 53), (.34, .6, 60)]), robinhood=(60, [(0, .1, 67), (.12, .1, 67), (.24, .1, 67), (.36, .5, 72)]), cryptocom=(61, [(0, .8, 48), (0, .8, 55), (0, .8, 60), (0, .8, 64)]))
sc = {k: dict(p=p, n=n) for k, (p, n) in H.items()}
sc['fanfare'] = dict(p=61, n=[(t, l, n) for t, l, ch in ((0, .16, (60, 64, 67)), (.18, .16, (60, 64, 67)), (.36, .16, (60, 64, 67)), (.54, .5, (65, 69, 72)), (1.08, .3, (62, 67, 71)), (1.4, .3, (64, 67, 72)), (1.72, 1.6, (67, 72, 76, 79))) for n in ch])
json.dump(sc, open(f'{work}/horns.json', 'w'))
open(f'{work}/horns.cjs', 'w').write('''const fs=require("fs"),path=require("path"),[,,m,w]=process.argv;console.error=()=>{};const x=path.join(m,"js-synthesizer/externals"),L=require(path.join(x,fs.readdirSync(x).filter(f=>/with-libsndfile\\.js$/.test(f)).pop())),J=require(path.join(m,"js-synthesizer"));
(async()=>{J.Synthesizer.initializeWithFluidSynthModule(L);await J.waitForReady();const s=new J.Synthesizer();s.init(44100,{reverbActive:true,chorusActive:false,gain:.6});const id=await s.loadSFont(fs.readFileSync(path.join(m,"@librescore/sf3/MuseScore_General_Lite.sf3.wasm")));
for(const [k,h] of Object.entries(JSON.parse(fs.readFileSync(w+"/horns.json")))){s.midiAllSoundsOff(0);s.midiProgramSelect(0,id,0,h.p);const N=Math.ceil((Math.max(...h.n.map(n=>n[0]+n[1]))+.5)*44100),a=new Float32Array(N),b=new Float32Array(N),e=[];for(const [t,l,n] of h.n)e.push([Math.round(t*44100),1,n],[Math.round((t+l)*44100),0,n]);e.sort((p,q)=>p[0]-q[0]||p[1]-q[1]);let at=0,i=0;while(at<N){while(i<e.length&&e[i][0]<=at){const v=e[i++];v[1]?s.midiNoteOn(0,v[2],118):s.midiNoteOff(0,v[2])}const to=Math.min(N,i<e.length?e[i][0]:N,at+8192),p=new Float32Array(to-at),q=new Float32Array(to-at);s.render([p,q]);a.set(p,at);b.set(q,at);at=to}for(let j=0;j<N;j++)a[j]=(a[j]+b[j])/2;fs.writeFileSync(w+"/h_"+k+".f32",Buffer.from(a.buffer))}process.exit(0)})()''')
subprocess.run(['node', f'{work}/horns.cjs', mods, work], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
for k in sc: C[k if k == 'fanfare' else f'{k}_horn'] = np.fromfile(f'{work}/h_{k}.f32', np.float32).astype(float)
# Bumps, the slingshot, a crate breaking and a coin
ring_ = lambda fs, d, dec: sum(np.sin(2*np.pi*f*T(d)+i)*env(int(d*SR), .001, dec/(1+i*.35))/(1+i*.4) for i, f in enumerate(fs))
C['thud'] = sat(mix((np.sin(sweep(190, 52, .28))*env(int(.28*SR), .001, .12), 0, 1.5), (lp(noise(.16), 1500)*env(int(.16*SR), .001, .05), 0, 1.1), (ring_((310, 742, 1190), .3, .07), 0, .35)))
C['clang'] = room(sat(mix((np.sin(sweep(240, 60, .3))*env(int(.3*SR), .001, .13), 0, 1.6), (ring_((523, 1130, 1717, 2540, 3390), .6, .20), 0, .75), (hp(noise(.12), 2200)*env(int(.12*SR), .001, .03), 0, .9))), .3, .14)
C['sling'] = room(mix((swept(noise(1.0)*env(int(1.0*SR), .05, .6), 500, 7000, 2.2), 0, 1.1), (np.sin(np.cumsum(np.geomspace(160, 980, int(.5*SR)))/SR*6.283)*env(int(.5*SR), .02, .3), 0, .7), (np.sin(sweep(90, 45, .5))*env(int(.5*SR), .004, .25), 0, .9)), .4, .2)
C['crate'] = room(sat(mix((hp(noise(.35), 2600)*env(int(.35*SR), .001, .10), 0, 1.0), *[(ring_((f, f*2.76), .5, .13), t, .5) for f, t in ((1568, 0), (1976, .035), (2349, .075), (3136, .12))], (np.sin(sweep(210, 70, .2))*env(int(.2*SR), .001, .08), 0, 1.0))), .4, .2)
C['coin'] = room(mix((ring_((1319, 2638, 5300), .12, .10), 0, .8), (ring_((1976, 3952, 7900), .55, .24), .065, 1.0)), .25, .1)
LOUD = dict(boom=1., bigboom=1.1, throw=.5, drop=.6, rocket=.75, hound=.75, magnet=.45, fall=.55, block=.6, fanfare=.95)
tab, parts, at = {}, [], 0.
for k, x in C.items():
    e = np.sqrt(lp(x**2, 20).clip(0)).max()+1e-9; g = (.30 if '_' not in k else .24)*LOUD.get(k, .85)/e; y = np.tanh(x*g*1.1)/1.1; m = np.abs(y).max(); y = y*min(1, .92/m); y[-200:] *= np.linspace(1, 0, 200)
    parts += [y, np.zeros(int(.06*SR))]; tab[k] = [round(at, 4), round(len(y)/SR, 4)]; at += (len(y)+int(.06*SR))/SR
from scipy.io import wavfile
wavfile.write(f'{work}/fx.wav', SR, (np.concatenate(parts)*32767).astype(np.int16)); os.makedirs(out, exist_ok=True)
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', f'{work}/fx.wav', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', f'{out}/fx.m4a']); subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', f'{work}/fx.wav', '-c:a', 'libmp3lame', '-b:a', '96k', f'{out}/fx.mp3'])
json.dump(tab, open(f'{out}/fx.json', 'w'), separators=(',', ':')); print(len(tab), 'sounds', round(at, 1), 's', os.path.getsize(f'{out}/fx.m4a')//1000, 'KB')
