"""Makes the quick first look for every world: a small picture and a small height map, so nothing waits on the big ones."""
import json,os,re,sys
import numpy as np
from PIL import Image
O=sys.argv[1]; src=open(sys.argv[2]).read(); meta=json.loads(src[src.index('> = {')+4:].rstrip().rstrip(';'))
def dec(p):
    a=np.asarray(Image.open(p).convert('RGB')).astype(np.int64); z=(a[...,0]<<8)|a[...,1]; r=np.where(z&1,-((z+1)>>1),z>>1); return np.cumsum(np.cumsum(r,0),1)
def enc(v,path):
    H,W=v.shape; L=np.zeros_like(v); U=np.zeros_like(v); D=np.zeros_like(v); L[:,1:]=v[:,:-1]; U[1:]=v[:-1]; D[1:,1:]=v[:-1,:-1]
    r=v-(L+U-D); z=np.where(r>=0,2*r,-2*r-1); assert z.max()<65536
    im=np.zeros((H,W,3),np.uint8); im[...,0]=z>>8; im[...,1]=z&255; Image.fromarray(im).save(path,lossless=True,quality=100,method=6)
tot=0
ids=re.findall(r'w\(\{ id: "(\w+)"',open(sys.argv[3]).read())
for i in ids:
    m=Image.open(O+i+'.webp').convert('RGB'); m.resize((1024,512),Image.LANCZOS).save(O+i+'-s.webp',quality=72,method=6); a=os.path.getsize(O+i+'-s.webp'); b=0
    if i in meta:
        h=meta[i]['h']; v=dec(O+i+'-h.webp'); assert v.shape==(h['h'],h['w']) and v.min()>=0 and v.max()<65536,(i,v.min(),v.max())
        k=h['w']//720; s=v.reshape(h['h']//k,k,h['w']//k,k).mean((1,3)).round().astype(np.int64)
        # coarser steps too: this one is only looked at from far away
        c=4; s=(s/c).round().astype(np.int64); enc(s,O+i+'-hs.webp'); assert (dec(O+i+'-hs.webp')==s).all(); meta[i]['s']={'min':h['min'],'q':h['q']*c,'w':s.shape[1],'h':s.shape[0]}; b=os.path.getsize(O+i+'-hs.webp')
    tot+=a+b; print(i,a//1000,b//1000)
print('total KB',tot//1000)
for i,q in (('moon',76),('mercury',76),('venus',74)):
    p=O+i+'.webp'; Image.open(p).convert('RGB').save(p+'.t',format='WEBP',quality=q,method=6); print(i,os.path.getsize(p)//1000,'->',os.path.getsize(p+'.t')//1000); os.replace(p+'.t',p)
for i in ('moon','mercury'):
    p=O+i+'-8k.webp'; Image.open(p).convert('RGB').save(p+'.t',format='WEBP',quality=66,method=4); print(i,'8k',os.path.getsize(p)//1000,'->',os.path.getsize(p+'.t')//1000); os.replace(p+'.t',p)
open(sys.argv[2],'w').write(src[:src.index('> = {')+4]+json.dumps(meta,separators=(',',':'))+';\n')
