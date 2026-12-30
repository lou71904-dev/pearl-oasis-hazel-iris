import gzip
import re
import json
import os
import struct

import sys

# pack.py <out folder>: one download per track
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = sys.argv[1]
G = R + '/public/'
B = dict(valles='dogelon', station='elon', tranquility='cz', europa='coinbase', horizon='kraken', hyperlane='robinhood',
         saturn='cryptocom', io='saylor', starbridge='vitalik', comet='comet', ceres='ceres', vesta='vesta')
N = dict(valles='Valles, Mars', station='Station', io='Io, Jupiter', europa='Europa', tranquility='Tranquility', saturn='Saturn',
         hyperlane='Hyperlane', horizon='Horizon', starbridge='Starbridge', ceres='Ceres', comet='Comet', vesta='Vesta')
os.makedirs(P + '/packs', exist_ok=True)
rows = []
BORROWED = r'''logo-monument|x-monument|bitcoin-monument|shield-monument|feather-monument|coin-in-lava|card-billboard|floating-metal-cards|shield-crest-arch|lion-crest|coin-monument-in-ice|ice-encased-coins|forged-coin-stacks|hash-glyph|eth-octahedron|smart-contract|starship|falcon|starlink|dragon-capsule|mechazilla|raptor|orbital-roadster|gold-coin-fountain'''
for t in N:
    b = B[t]
    r = G + f'boards/{b}/'
    fs = ['placements.json']
    fs += [p['file'] for p in json.load(open(r + 'placements.json'))['props'] if not re.search(BORROWED, p['file'])]
    idx = {}
    blob = bytearray()
    for f in dict.fromkeys(fs):
        z = gzip.compress(open(r + f, 'rb').read(), 9)
        idx[f'boards/{b}/' + f] = [len(blob), len(z)]
        blob += z
    head = json.dumps(idx, separators=(',', ':')).encode()
    with open(f'{P}/packs/{t}.bin', 'wb') as out:
        out.write(struct.pack('<I', len(head)) + head + blob)
    size = os.path.getsize(f'{P}/packs/{t}.bin') / 1e6
    rows.append(f'  ["{t}", "{N[t]}", {size:.1f}],')
    print(t, len(idx), round(size, 1), 'MB')
with open(R + '/web/src/tracks.ts', 'w') as out:
    out.write('import type { ThemeId } from "@/game/spike3d";\n\n/** id, name, download size in MB */\nexport const TRACKS: [ThemeId, string, number][] = [\n' + '\n'.join(rows) + '\n];\n')
