"""Mixes the parts, wraps the ringing tail back onto the start so the song loops, and writes wav files. python3 mix.py <dir> <out dir>"""
import sys, json, glob, os, numpy as np
from pedalboard import *
SR = 44100; d, out = sys.argv[1:3]
def rms(x): return np.sqrt((x**2).mean())+1e-9
# Loudness of each part next to the drums, by style.
LV = dict(drums=0, bass=-3.5, comp=-9.5, pad=-14, lead=-3.0, brass=-9.5); PUMP = {'comet': .35, 'horizon': .4, 'hyperlane': .5, 'saturn': .25}
def fx(stem, name):
    beat = 60/bpm
    return Pedalboard({
      'drums': [HighpassFilter(28), Compressor(-16, 3, 4, 90), PeakFilter(3500, 2, .8), Reverb(.18, .6, .07, 1.0, 1.0)],
      'bass': [HighpassFilter(32), Compressor(-20, 4, 6, 120), Distortion(4) if name.startswith(('io', 'horizon', 'comet')) else Gain(0), LowpassFilter(5200)],
      'comp': [HighpassFilter(170), Compressor(-20, 2.5, 8, 120), Chorus(.6, .12, 8, 0, .22), Reverb(.30, .5, .12, .9, 1.0)],
      'pad': [HighpassFilter(240), LowpassFilter(7000), Chorus(.4, .2, 10, 0, .35), Reverb(.7, .4, .3, .7, 1.0)],
      'lead': [HighpassFilter(200), Compressor(-18, 3, 6, 140), PeakFilter(2600, 2.5, .7), Delay(beat*.75, .22, .13), Reverb(.45, .5, .17, .85, 1.0)],
      'brass': [HighpassFilter(160), Compressor(-18, 2.5, 5, 120), HighShelfFilter(5000, 2), Reverb(.4, .5, .18, .85, 1.0)]}[stem])
for f in sorted(glob.glob(d+'/*.json')):
    name = os.path.basename(f)[:-5]; s = json.load(open(f)); bpm = s['bpm']; L = int(round(s['length']*SR)); mix = 0; ref = None
    for stem in ('drums', 'bass', 'comp', 'pad', 'lead', 'brass'):
        p = f'{d}/{name}.{stem}.f32'
        if not os.path.exists(p): continue
        x = np.fromfile(p, np.float32).reshape(2, -1).copy(); 
        y = fx(stem, name)(x*(.12/rms(x)), SR); act = np.abs(y).max(0) > .01; y = y/ (np.sqrt((y[:, act]**2).mean())+1e-9)*.13*10**(LV[stem]/20)
        if stem in ('comp', 'pad', 'bass'):
            g = PUMP.get(name.split('-')[0], 0)
            if g: ph = (np.arange(y.shape[1])/SR % (60/bpm))/(60/bpm); y = y*(1-g*np.exp(-ph*5))
        mix = mix+y
    n = mix.shape[1]; loop = mix[:, :L].copy(); loop[:, :n-L] += mix[:, L:]
    three = np.concatenate([loop[:, -SR*2:], loop, loop[:, :SR]], 1).astype(np.float32)   # warm the compressor on the end of the loop
    m = Pedalboard([HighpassFilter(25), LowShelfFilter(75, 3), PeakFilter(3000, -2.5, .6), HighShelfFilter(9500, 2.5), Compressor(-9, 1.5, 25, 200)])(three, SR); m = m*(.15/rms(m)); m = Pedalboard([Limiter(-1.2, 90)])(m.astype(np.float32), SR); m = m*min(1, .89/np.abs(m).max()); m = m[:, SR*2:SR*2+L]
    from scipy.io import wavfile
    wavfile.write(f'{out}/{name}.wav', SR, (np.clip(m.T, -1, 1)*32767).astype(np.int16)); print(name, f'{L/SR:.1f}s loud {20*np.log10(rms(m)):.1f}dB seam {np.abs(m[:, 0]-m[:, -1]).max():.3f}', flush=True)
