"""Mission Control world files. Heights: MOLA (Mars), LOLA (Moon), SRTM30+ (Earth), recovered from relief maps (others)."""
import numpy as np, os, re, json, glob
from PIL import Image
from recon import recon
from scipy.ndimage import gaussian_filter as g
Image.MAX_IMAGE_PIXELS=None
S='/home/claude/src/'; O='/tmp/claude-0/s/103326425831/scratchpad/mc/mission-control-full/public/worlds/'
meta={}
def enc(h,q,path):
    """16-bit steps of q metres. Each pixel holds the miss from left+up-upleft, so most of the file is near zero."""
    lo=float(np.floor(h.min())); v=np.round((h-lo)/q).astype(np.int64); H,W=v.shape
    L=np.zeros_like(v); U=np.zeros_like(v); D=np.zeros_like(v); L[:,1:]=v[:,:-1]; U[1:]=v[:-1]; D[1:,1:]=v[:-1,:-1]
    r=v-(L+U-D); z=np.where(r>=0,2*r,-2*r-1); assert z.max()<65536
    im=np.zeros((H,W,3),np.uint8); im[...,0]=z>>8; im[...,1]=z&255; Image.fromarray(im).save(path,lossless=True,quality=100,method=6); return dict(min=lo,q=q,w=W,h=H,kb=os.path.getsize(path)//1000)
def rs(a,w,h): return np.asarray(Image.fromarray(a.astype(np.float32)).resize((w,h),Image.BOX if a.shape[1]>=w else Image.BICUBIC))
def smooth_fill(h,mask):
    a=np.where(mask,h,0.); w=mask.astype(float); out=h.copy(); 
    for s in (6,20,60):
        n=g(a,s,mode=('nearest','wrap')); d=g(w,s,mode=('nearest','wrap')); f=n/np.maximum(d,1e-6); out=np.where(~mask&(d>.02),f,out)
    return out
def world(id,h,q): m=enc(h,q,O+id+'-h.webp'); meta.setdefault(id,{})['h']=m; print(id,m)
# --- Mars: poles filled from the relief map
G=np.load(S+'w/mars_16.npy'); G[:32]=G[32:48].mean(0); G[-32:]=G[-48:-32].mean(0)
def poles(G,n,lim):
    H,W=1440,2880; h=rs(G,W,H); r=recon(n,1,-1); r=rs(r,W,H); lat=90-(np.arange(H)+.5)/8; ok=np.abs(lat)<lim
    hp=lambda x,s:x-g(x,s,mode=('nearest','wrap')); a=hp(r,60); 
    band=ok&(np.abs(lat)>lim-14); k=(a[band]*hp(np.where(ok[:,None],h,0),60)[band]).sum()/(a[band]**2).sum()
    print(n,'gain',k); base=h.copy()
    for sgn in (1,-1):
        rows=np.where(~ok&(sgn*lat>0))[0]; edge=np.where(ok&(sgn*lat>0))[0]; e=edge[0] if sgn>0 else edge[-1]
        ring=h[(slice(e,e+8) if sgn>0 else slice(e-7,e+1))].mean(0); ring=g(ring,10,mode='wrap'); mean=ring.mean()
        for i in rows: t=min(1,abs(i-e)/120); base[i]=ring*(1-t)+mean*t+a[i]*k
        s=slice(max(0,e-6),e+7); base[s]=g(base,(3,2),mode=('nearest','wrap'))[s]
    return base
world('mars',poles(G,'mars',87.8),4)
M=np.load(S+'w/moon_16.npy')-10000; world('moon',poles(M,'moon',59.9),4)
# --- Earth from web-mercator tiles, sea floor included
z=6; N=2**z*256; big=np.zeros((N//2,N//2),np.float32)
for x in range(2**z):
    for y in range(2**z):
        p=S+f'terrain-srtm30-plus-data-tms-1-7/{z}/{x}/{y}.png'
        if os.path.exists(p):
            a=np.asarray(Image.open(p)).astype(np.int32); v=a[...,0]+256*a[...,1]; v=np.where(v>32767,v-65536,v); v=np.where(np.abs(v)>12000,0,v); big[y*128:y*128+128,x*128:x*128+128]=v.reshape(128,2,128,2).mean((1,3))
H,W=1440,2880; lat=np.radians(90-(np.arange(H)+.5)/8); my=(.5-np.log(np.tan(np.clip(lat,-1.48,1.48)/2+np.pi/4))/(2*np.pi))*(N//2)-.5; mx=(np.arange(W)+.5)/W*(N//2)-.5
from scipy.ndimage import map_coordinates as mc
yy,xx=np.meshgrid(np.clip(my,0,N//2-1),mx,indexing='ij'); e=mc(g(big,1.1),[yy,xx],order=1,mode='nearest'); i=np.unravel_index(e.argmax(),e.shape); print('Earth top',e.max(),90-i[0]/8,i[1]/8-180,'low',e.min()); np.save(S+'w/earth8.npy',e); world('earth',e,5)
# --- recovered relief
for id,std,sz,rot in (('mercury',1150,2880,0),('venus',900,2880,1),('ceres',2100,1440,0),('pluto',1100,1440,0),('charon',1900,1440,0),('dione',900,1440,0),('tethys',1500,1440,0)):
    h=recon(id,1,-1); 
    if rot: h=h[::-1,::-1]
    h=h-g(h,130,mode=('nearest','wrap')); lat=90-(np.arange(1024)+.5)*180/1024; m=(np.abs(lat)<75)[:,None]&(np.abs(g(h,2))>1e-3*h.std()); 
    nm=np.asarray(Image.open(S+f't/{id}-normal.png').convert('RGB').resize((2048,1024),Image.BOX)).astype(float); rough=g(np.hypot(nm[...,0]-g(nm[...,0],6),nm[...,1]-g(nm[...,1],6)),12,mode=('nearest','wrap')); 
    if rot: rough=rough[::-1,::-1]
    mapped=rough>.12 if id in('pluto','charon') else np.ones_like(rough,bool)
    t=np.clip((80-np.abs(lat))/10,0,1)[:,None]*.65+.35; h=(h-np.median(h[m]))/h[m&mapped].std()*std*t
    h=np.clip(h,-6.5*std,12.5*std); world(id,rs(h,sz,sz//2),3); print('  range',h.min(),h.max(),'mapped',mapped.mean())
# --- close-ups
R=lambda n,la,lo,dw,dh,p:(n,la,lo,dw,dh,p)
sites={'mars':[R('olympus',18.6,-133.8,12,12,64),R('valles',-9,-71,16,10,64),R('gale',-5.2,137.8,4,4,128),R('jezero',18.4,77.5,4,4,128),R('gusev',-14.5,175.5,4,4,128),R('meridiani',-2,-5.5,4,4,128),R('elysium',25,147.2,8,8,64),R('arsia',-8.4,-120.1,8,8,64),R('ascraeus',11.9,-104.1,8,8,64),R('noctis',-7,-101,8,8,64),R('arcadia',40,-158,4,4,128),R('utopia',25,110,4,4,128),R('chryse',22.5,-48,4,4,128),R('ares',19.2,-33.3,4,4,128),R('cydonia',40.7,-9.5,4,4,128),R('korolev',72.8,164.5,6,4,64),R('kasei',24.6,-65,10,8,64)],
 'moon':[R('tycho',-43.3,-11.3,6,5,128),R('copernicus',9.6,-20.1,5,5,128),R('apollo11',.7,23.5,3,3,256),R('apollo12',-3.1,-23.4,3,3,256),R('apollo14',-3.6,-17.4,3,3,256),R('apollo15',26.1,3.6,4,4,256),R('apollo16',-9,15.5,3,3,256),R('apollo17',20.2,30.8,4,4,256),R('aristarchus',23.7,-47.4,5,5,128),R('plato',51.6,-9.4,8,5,128),R('rectaw',-22,-7.7,4,4,128),R('summit',5.4,-158.7,6,6,128),R('vonkarman',-45.4,177,5,5,128)]}
def tile(b,lo,la):
    lo=(lo+180)%360-180
    if b=='mars': p=f'/home/claude/jaanga/mars-heightmaps-128p/{lo:+d}/128p{lo:+d}{la:+d}.png'; o=32768; n=128
    else: q=('n' if la>=0 else 's')+('e' if lo>=0 else 'w'); p=S+f'moon-heightmaps-256p-{q}/{lo:+d}/256p{lo:+d}{la:+d}.png'; o=10000; n=256
    a=np.asarray(Image.open(p).convert('RGB').resize((n,n))).astype(np.int32); return (a[...,1]*256+a[...,0]-o).astype(np.float32)
os.makedirs(O+'sites',exist_ok=True)
for b,l in sites.items():
    meta[b]['sites']=[]
    for n,la,lo,dw,dh,p in l:
        x0=int(round(lo-dw/2)); y1=int(round(la+dh/2)); t=np.block([[tile(b,x0+i,y1-1-j) for i in range(dw)] for j in range(dh)]); k=t.shape[1]//(dw*p); t=t.reshape(dh*p,k,dw*p,k).mean((1,3))
        m=enc(t,2 if b=='mars' else 1,O+f'sites/{b}-{n}.webp'); m.update(id=n,lon=x0,lat=y1,ppd=p); meta[b]['sites'].append(m); print(b,n,m['kb'],'KB',t.min(),t.max())
json.dump(meta,open(S+'w/meta.json','w')); 
