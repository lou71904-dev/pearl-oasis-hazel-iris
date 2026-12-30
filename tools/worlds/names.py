import gzip,zlib,re,json,csv,math,os
O='/tmp/claude-0/s/103326425831/scratchpad/mc/mission-control-full/public/worlds/'
raw=open('t/nom.dat','rb').read(); txt=gzip.decompress(raw).decode('utf8')
W={'Mars':'mars','Moon':'moon','Mercury':'mercury','Venus':'venus','Ceres':'ceres','Vesta':'vesta','Pluto':'pluto','Charon':'charon','Io':'io','Europa':'europa','Ganymede':'ganymede','Callisto':'callisto','Titan':'titan','Enceladus':'enceladus','Rhea':'rhea','Dione':'dione','Tethys':'tethys','Iapetus':'iapetus','Mimas':'mimas','Triton':'triton','Miranda':'miranda','Ariel':'ariel','Umbriel':'umbriel','Titania':'titania','Oberon':'oberon','Phobos':'phobos','Deimos':'deimos'}
out={v:[] for v in W.values()}; seen=set()
for l in txt.split('\n'):
    if not l or l[0]=='#': continue
    m=re.match(r'^(.+?)\t\s*(\d+)\t_\("(.*?)"(?:,\s*"(.*?)")?\)\t(\S+)\t\s*(\S+)\t\s*(\S+)\t\s*(\S+)(?:\t_\("(.*?)"(?:,\s*"origin")?\))?',l)
    if not m: seen.add(l[:120]); continue
    p,i,n,t,c,la,lo,sz,o=m.groups()
    if p in W: lo=float(lo); out[W[p]].append([n,c,round(float(la),2),round(((lo+180)%360)-180,2),round(float(sz),1),(o or '').strip()])
print('unparsed',len(seen),list(seen)[:3])
tot=0
for w,l in out.items():
    l.sort(key=lambda a:-a[4]); 
    if len(l)>2600: l=[a for a in l if a[4]>=6 or a[5]][:2600]
    p=O+w+'-names.json'; json.dump(l,open(p,'w'),ensure_ascii=False,separators=(',',':')); tot+=os.path.getsize(p); print(w,len(l),end='; ')
print(tot//1000,'KB'); print(out['mars'][:2],[a for a in out['mars'] if 'Olympus Mons'==a[0]])
# ---- stars: everything you can see by eye, plus close neighbours
rows=[]; ins=False
for l in open('hyg/sql/stars.sql',encoding='utf8'):
    if l.startswith('INSERT'): ins=True; continue
    if ins and l.startswith('('): rows.append(next(csv.reader([l.strip().rstrip(',;')[1:-1]],quotechar="'",skipinitialspace=True,escapechar='\\')))
print(len(rows),rows[1][:18])
st=[]
for r in rows:
    g=lambda k,d=0.0:(float(r[k]) if r[k] not in('NULL','') else d)
    mag=g(13,99); dist=g(9,1e5); name=r[6] if r[6]!='NULL' else ''
    if r[0]=='0' or name=='Sol': continue
    if mag<=6.6 or name or dist<9: st.append((mag,g(7)*15,g(8),dist if dist<9e4 else 0,g(16,.6),r[15] if r[15]!='NULL' else '',name,r[5] if r[5]!='NULL' else '',r[29] if len(r)>29 and r[29]!='NULL' else ''))
st.sort(); print(len(st),st[:3])
import struct
b=b''.join(struct.pack('<ffffff',s[1],s[2],s[3],s[0],s[4],0) for s in st); open(O+'stars.bin','wb').write(b)
nm={i:[s[6],s[5],s[7]] for i,s in enumerate(st) if s[6]}; json.dump(nm,open(O+'stars.json','w'),ensure_ascii=False,separators=(',',':')); print(len(nm),'named')
c=json.load(open('t/conl.json')); L=[]
for f in c['features']: L.append([f.get('id') or f['properties'].get('id'),[[round(x,2) for q in s for x in q] for s in f['geometry']['coordinates']]])
n=json.load(open('t/con.json')); print(n['features'][0]['properties'],n['features'][0]['geometry']); N=[[f.get('id') or f['properties'].get('id'),f['properties'].get('en') or f['properties'].get('name'),[round(x,1) for x in f['geometry']['coordinates']]] for f in n['features']]
json.dump({'lines':L,'names':N},open(O+'constellations.json','w'),ensure_ascii=False,separators=(',',':')); print(len(L),len(N),os.path.getsize(O+'constellations.json'))
