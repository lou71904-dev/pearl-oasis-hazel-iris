import numpy as np, os, sys, glob, re
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
S='/home/claude/src/'; W=S+'w/'
def dec(p,t=128): 
    a=np.asarray(Image.open(p).convert('RGB')).astype(np.int32); return a[...,1]*256+a[...,0]-32768
def body(folder,n,fmt,out):
    """1-degree tiles -> 16 px/deg global grid, north up, lon -180..180"""
    G=np.zeros((2880,5760),np.float32); have=np.zeros((180,360),bool)
    def one(p):
        m=re.search(r'([+-]\d+)([+-]\d+)\.png$',p); lon,lat=int(m[1]),int(m[2]); a=dec(p).astype(np.float32); k=a.shape[0]//16
        if a.shape[0]%16: a=np.asarray(Image.fromarray(a).resize((256,256),1)); k=16
        b=a.reshape(16,k,16,k).mean((1,3)); return lon,lat,b
    fs=[f for d in folder for f in glob.glob(d+'/*/*.png')]
    with ThreadPoolExecutor(8) as ex:
        for lon,lat,b in ex.map(one,fs):
            r,c=fmt(lon,lat)
            if 0<=r<180 and 0<=c<360: G[r*16:r*16+16,c*16:c*16+16]=b; have[r,c]=1
    print(out,len(fs),'missing',(~have).sum(),np.argwhere(~have)[:4].tolist(),'range',G.min(),G.max()); np.save(W+out+'_16.npy',G)
if __name__=='__main__':
    ls=sorted(os.listdir(S+'moon-heightmaps-256p-ne')); print(ls[:3],os.listdir(S+'moon-heightmaps-256p-ne/+10')[:3],Image.open(glob.glob(S+'moon-heightmaps-256p-ne/+10/*.png')[0]).size)
    for q in ('ne','nw','se','sw'):
        fs=glob.glob(S+f'moon-heightmaps-256p-{q}/*/*.png'); L=[tuple(map(int,re.search(r'([+-]\d+)([+-]\d+)\.png$',f).groups())) for f in fs if re.search(r'([+-]\d+)([+-]\d+)\.png$',f)]; L=np.array(L); print(q,len(fs),L.min(0),L.max(0))
    fs=glob.glob('/home/claude/jaanga/mars-heightmaps-128p/*/*.png'); L=np.array([tuple(map(int,re.search(r'([+-]\d+)([+-]\d+)\.png$',f).groups())) for f in fs]); print('mars',L.min(0),L.max(0))
    # which corner does a tile name? check continuity
    a=dec('/home/claude/jaanga/mars-heightmaps-128p/-134/128p-134+18.png'); b=dec('/home/claude/jaanga/mars-heightmaps-128p/-133/128p-133+18.png'); c=dec('/home/claude/jaanga/mars-heightmaps-128p/-134/128p-134+19.png')
    print('E neighbour diff',abs(a[:,-1]-b[:,0]).mean(),'N above',abs(a[0]-c[-1]).mean(),abs(a[-1]-c[0]).mean())
