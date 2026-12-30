"""Turns songs.py into timed notes. python3 score.py <out.json> <song> [final]"""
import sys, json, random, re
from songs import SONGS, FEELS
PC = dict(c=0, d=2, e=4, f=5, g=7, a=9, b=11)
Q = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'M7': (0, 4, 7, 11), 'm7': (0, 3, 7, 10), '5': (0, 7, 12)}
def pc(s): return PC[s[0].lower()]+(s[1:2] == '#')-(s[1:2] == 'b')
def chord(s):
    s, _, b = s.partition('/'); m = re.match(r'([A-G][#b]?)(.*)', s); r = pc(m[1]); return r, Q[m[2]], pc(b) if b else r
def melody(txt):
    t = 0
    for i, bar in enumerate(txt.split('|')):
        n = 0
        for tok in bar.split():
            a, l = tok.rsplit('.', 1); l = int(l)
            if a != 'r': yield t+n, l, pc(a[:-1])+12*(int(a[-1])+1)
            n += l
        assert n == 16, (i, bar, n); t += 16
def build(id, final=False):
    s, rng = SONGS[id], random.Random(id); feel = FEELS[s['feel']]; up = 1 if final else 0; bpm = s['bpm']*(1.12 if final else 1); st = 60/bpm/4; ev = {k: [] for k in ('drums', 'bass', 'comp', 'pad', 'lead', 'brass')}; prog = {}
    form = [('I', 4), ('A', 8), ('A2', 8), ('B', 8), ('C', 8), ('A2', 8), ('B', 8)]
    bars = []
    for sec, n in form:
        cs = s['A' if sec in ('I', 'A', 'A2') else sec].split(); bars += [(sec, i, n, [chord(x) for x in cs[(i+4 if sec == 'I' else i) % 8].split('+')]) for i in range(n)]
    chan = {}
    def ch(stem, p, key=0):
        k = (stem, p, key)
        if k not in chan: chan[k] = len([1 for q in chan if q[0] == stem]); assert chan[k] < 9, k
        return chan[k]
    def note(stem, p, t, l, n, v, pan=0, key=0, tight=.92):
        c = ch(stem, p, key); prog[f'{stem}:{c}'] = (p, pan); j = rng.gauss(0, .0025); ev[stem].append((max(0, t*st+j), max(.04, l*st*tight), c, n+up, max(1, min(127, int(v+rng.gauss(0, 3))))))
    def drum(t, n, v): ev['drums'].append((max(0, t*st+rng.gauss(0, .0015)), .12, 9, n, max(1, min(127, int(v+rng.gauss(0, 4))))))
    prev = [60, 64, 67]
    def voice(c, centre):
        nonlocal prev
        r, q, _ = c; q = q[-3:] if len(q) > 3 else q;
        opts = []
        for o in (36, 48, 60, 72):
            b = [o+(r+x) % 12 for x in q]; b.sort()
            for k in range(3): opts.append(sorted(b[k:]+[x+12 for x in b[:k]]))
        best = min(opts, key=lambda v: sum(abs(a-b) for a, b in zip(v, prev))*.5+abs(sum(v)/3-centre)*1.6); prev = best; return best
    kit = dict(k=36, s=38, h=42, o=46, r=51, c=39)
    if s['kit'] in (24, 25): kit['r'] = 59
    T = 0; L = 16*len(bars)
    for bi, (sec, i, n, cs) in enumerate(bars):
        half = 16//len(cs); nxt = bars[(bi+1) % len(bars)][3][0]; soft = sec == 'C' and i < 4; last = i == n-1
        # Drums
        pat = {**feel, **(feel['B'] if sec in ('B', 'C') else {})}
        if sec in ('B', 'C') and 'r' in feel['B']: pat['h'] = '.'*16
        for d in 'kshorc':
            row = pat.get(d, '.'*16)
            if soft and d in 'src': row = '.'*16
            if soft and d == 'k' and i % 2: row = 'x.......x.......'
            if sec == 'I' and i < 2 and d in 'sc': continue
            for k, x in enumerate(row):
                if x == '.': continue
                if last and k >= 8 and d in 'sr': continue
                base = dict(k=112, s=112, h=74, o=80, r=78, c=88)[d]; v = {'o': base+10, 'x': base if k % 4 == 0 or d in 'ks' else base-16, '-': base*.42}[x]; drum(T+k, kit[d], v)
        if i == 0 or (sec in ('A2', 'B') and i == 4 and s['feel'] in ('rock', 'anthem', 'euro')): drum(T, 49 if i == 0 else 57, 104)
        if last:   # a fill into the next part
            fill = rng.choice([[(8, 38), (9, 38), (10, 50), (11, 50), (12, 47), (13, 47), (14, 43), (15, 43)], [(8, 38), (10, 38), (11, 38), (12, 50), (13, 47), (14, 43), (15, 38)], [(8, 50), (9, 50), (10, 47), (11, 38), (12, 43), (13, 43), (14, 38), (15, 38)]])
            for k, d in fill: drum(T+k, d, 84+k*2.4)
        elif i % 4 == 3 and not soft:
            for k, d in ((13, 38), (14, 47), (15, 43)): drum(T+k, d, 88)
        if sec == 'C' and i >= 6:
            for k in range(0, 16, 2 if i == 6 else 1): drum(T+k, 38, 54+k*3+(i-6)*8)
        P = s['perc']; busy = final or sec in ('A2', 'B')
        if P in ('tamb', 'shaker', 'bells', 'castanet') and (busy or P == 'bells') and not soft:
            for k in range(0, 16, 1 if (final or P == 'shaker') else 2): drum(T+k, dict(tamb=54, shaker=70, bells=83, castanet=85)[P], (72 if k % 4 == 2 else 50)*(1.0 if P != 'shaker' else .95))
        if P == 'taiko':
            for k in (0, 3, 6, 8, 11, 14) if sec != 'I' else (0, 8): drum(T+k, 41 if k % 8 else 35, 94)
        # Chords
        for ci, c in enumerate(cs):
            t0 = T+ci*half; r, q, b = c
            follow = cs[ci+1] if ci+1 < len(cs) else nxt
            # Bass
            p, line = s['bass']; root = 28+(b-28) % 12; root += 12 if root < 31 else 0; seg = line[:half] if len(cs) > 1 else line
            if soft: seg = 'R-------R-----5a'[:half]
            k = 0
            while k < len(seg):
                x = seg[k]; k2 = k+1
                while k2 < len(seg) and seg[k2] == '-': k2 += 1
                if x not in '.-':
                    m = root+{'R': 0, '5': q[2] if q != Q['5'] else 7, '8': 12, '3': q[1] if q != Q['5'] else 0, '7': 10, 'a': 0}[x]
                    if x == 'a': tgt = 28+(follow[2]-28) % 12; tgt += 12 if tgt < 31 else 0; m = tgt-1 if tgt != root else root+7
                    note('bass', p, t0+k, k2-k, m, 104 if k % 8 == 0 else 90, tight=.88)
                k = k2
            v = voice(c, 62)
            for pi, part in enumerate(s['comp']):
                p, pat_, vol, pan, *oc = part; oc = oc[0] if oc else 0
                if soft and pi: continue
                if sec == 'I' and i < 2 and pi: continue
                pp = pat_[:half] if len(cs) > 1 else pat_; hits = [k for k, x in enumerate(pp) if x != '.']
                for hi, k in enumerate(hits):
                    e = hits[hi+1] if hi+1 < len(hits) else len(pp); ln = 1 if pp[k] == 'x' else e-k; vv = vol+22+(8 if k % 4 == 0 else 0); ns = v if p not in (29, 30) else [x for x in (36+(r-36) % 12, 43+(r-36) % 12, 48+(r-36) % 12)]
                    if p in (29, 30): ns = [x+12 if x < 40 else x for x in ns]
                    for ni, m in enumerate(ns): note('comp', p, t0+k+(ni*.06 if p in (24, 25, 27) else 0), ln, m+(0 if p in (29, 30) else oc), vv, pan, pi, .8 if ln == 1 else .95)
            if s.get('arp') and (sec != 'I' or i >= 2):
                p, a, vol, pan = s['arp']; tones = sorted([60+(r+x) % 12 for x in q[:3]])+[60+r % 12+12]
                for k in range(half): note('comp', p, t0+k, 1.6, tones[int(a[k])]+(12 if p in (8, 9, 80, 46) else 0), vol+18+(10 if k % 4 == 0 else 0), pan, 'arp')
            if s['pad'] and sec != 'I':
                p, vol = s['pad']
                for m in v+([v[0]+12] if sec in ('B', 'C') else []): note('pad', p, t0, half, m+0, vol+20+(10 if sec == 'B' else 0), 0, tight=1.02)
            if s['stab'] and sec in ('I', 'A2', 'B') and not (sec == 'B' and i % 2):
                p, pat_, vol = s['stab']; pp = pat_[:half] if len(cs) > 1 else pat_
                for k, x in enumerate(pp):
                    if x == '.': continue
                    e = 1.4 if x == 'x' else 3.5
                    for m in v: note('brass', p, t0+k, e, m+(0 if m > 58 else 12), vol+30, .2, 'st')
        # The tune
        if sec in ('A', 'A2', 'B') and i == 0:
            mel = list(melody(s['mb' if sec == 'B' else 'ma'])); p, dbl = s['leads'][sec]; rep = bi > 30
            for t, l, m in mel:
                vv = 104+(6 if t % 8 == 0 else 0); hi = 12 if p in (81, 9) and max(x[2] for x in mel) < 74 else 0
                note('lead', p, T+t, l, m+hi-(12 if p in (48, 57, 61, 27) and m > 86 else 0), vv, 0, 'mel', .94)
                if dbl: note('lead', dbl, T+t, l, m-(12 if dbl not in (73, 9, 11, 48) else 0), 82, .15, 'dbl', .94)
                if (rep or sec == 'B') and l >= 2:      # a harmony line under the tune
                    c = bars[(bi+t//16) % len(bars)][3]; c = c[(t % 16)//(16//len(c))]; tones = [x for x in range(m-9, m-2) if (x-c[0]) % 12 in [y % 12 for y in c[1]]]
                    if tones: note('lead', s['harm'], T+t, l, tones[-1], 74, -.3, 'har', .92)
        if sec == 'C':      # a riff over the breakdown
            p, _ = s['leads']['C']; shape = RIFF[id]; c = cs[0]; r, q, _ = c; tones = sorted({60+(r+x) % 12 for x in q[:3]}); tones = tones+[x+12 for x in tones]+[x+24 for x in tones]; k = 0
            for tok in shape[i % 2].split():
                d, l = tok.split('.'); l = int(l)
                if d != 'r': note('lead', p, T+k, l, tones[int(d)+(1 if i >= 4 else 0)], 100, 0, 'riff')
                k += l
        if sec == 'I' and i == 3:
            for k in range(8): note('brass', 61, T+8+k, 1, voice(cs[-1], 62)[k % 3]+12*(k//3), 84+k*4, 0, 'run')
        T += 16
    return dict(stems={k: sorted(v) for k, v in ev.items() if v}, prog=prog, kit=s['kit'], length=L*st, bpm=bpm)
# Riffs for the breakdowns: chord step and length.
R = ['3.2 4.2 5.2 4.2 3.2 2.2 3.4', '5.3 4.3 3.2 2.4 r.4', '3.3 3.3 4.2 5.4 4.4', '6.2 5.2 4.2 3.2 4.4 r.4', '2.1 3.1 4.2 3.2 5.2 4.2 3.2 2.2 1.2', '4.6 3.2 5.4 r.4', '0.2 2.2 3.2 5.2 6.2 5.2 3.2 2.2', '4.2 r.2 4.2 r.2 5.2 4.2 3.4']
RIFF = dict(valles=(R[6], R[1]), io=(R[4], R[5]), station=(R[2], R[7]), tranquility=(R[0], R[1]), comet=(R[6], R[6]), europa=(R[0], R[3]), saturn=(R[2], R[1]), vesta=(R[7], R[3]), ceres=(R[6], R[0]), horizon=(R[2], R[5]), hyperlane=(R[2], R[3]), starbridge=(R[6], R[1]))
if __name__ == '__main__': json.dump(build(sys.argv[2], len(sys.argv) > 3), open(sys.argv[1], 'w'))
