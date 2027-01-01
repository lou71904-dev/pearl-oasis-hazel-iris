"""Heights for phones: half as fine, about a quarter of the size. python3 medium.py <worlds folder>"""
import glob,os,sys
import numpy as np
from PIL import Image
def dec(p):
    a=np.asarray(Image.open(p).convert('RGB')).astype(np.int64); z=(a[...,0]<<8)|a[...,1]; r=np.where(z&1,-((z+1)>>1),z>>1); return np.cumsum(np.cumsum(r,0),1)
def enc(v,path):
    H,W=v.shape; L=np.zeros_like(v); U=np.zeros_like(v); D=np.zeros_like(v); L[:,1:]=v[:,:-1]; U[1:]=v[:-1]; D[1:,1:]=v[:-1,:-1]
    r=v-(L+U-D); z=np.where(r>=0,2*r,-2*r-1); assert z.max()<65536
    im=np.zeros((H,W,3),np.uint8); im[...,0]=z>>8; im[...,1]=z&255; Image.fromarray(im).save(path,lossless=True,quality=100,method=6)
for f in sorted(glob.glob(sys.argv[1]+'/*-h.webp')):
    v=dec(f); h,w=v.shape; s=(v.reshape(h//2,2,w//2,2).mean((1,3))/2).round().astype(np.int64); o=f[:-7]+'-hm.webp'; enc(s,o); assert (dec(o)==s).all(); print(os.path.basename(f),v.shape,os.path.getsize(f)//1000,'->',os.path.getsize(o)//1000)
