"""Heights back from a relief (normal) map: least squares on the slopes, then checked against real measurements."""
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
T='/home/claude/src/t/'
def solve(p,q):
    # periodic east-west, mirrored north-south
    H,W=p.shape; P=np.vstack([p,p[::-1]]); Q=np.vstack([q,-q[::-1]])
    u=np.fft.fftfreq(W)*2*np.pi; v=np.fft.fftfreq(2*H)*2*np.pi; U,V=np.meshgrid(u,v)
    D=U*U+V*V; D[0,0]=1; h=np.fft.ifft2((-1j*U*np.fft.fft2(P)-1j*V*np.fft.fft2(Q))/D).real[:H]; return h
def load(n,size=(2048,1024)):
    a=np.asarray(Image.open(T+n+'-normal.png').convert('RGB').resize(size,Image.BOX)).astype(np.float64)/127.5-1
    z=np.maximum(a[...,2],.2); return a[...,0]/z,a[...,1]/z
def recon(n,cosfix,sy):
    p,q=load(n); H,W=p.shape; p=p-p.mean(1,keepdims=True); lat=(0.5-(np.arange(H)+.5)/H)*np.pi; c=np.cos(lat)[:,None]
    if cosfix==1: p=p*c
    if cosfix==2: p=p/np.maximum(c,.15)
    return solve(-p, sy*q)
def corr(a,b,w): 
    a=a-(a*w).sum()/w.sum(); b=b-(b*w).sum()/w.sum(); return (a*b*w).sum()/np.sqrt((a*a*w).sum()*(b*b*w).sum())
if __name__=='__main__':
    for n in ('moon',):
        G=np.load(f'/home/claude/src/w/{n}_16.npy'); G=np.asarray(Image.fromarray(G).resize((2048,1024),Image.BOX)); H,W=G.shape; lat=(0.5-(np.arange(H)+.5)/H)*180; w=np.repeat((np.cos(np.radians(lat))*(np.abs(lat)<58))[:,None],W,1)
        for cf in (0,1,2):
            for sy in (1,-1):
                h=recon(n,cf,sy); from scipy.ndimage import gaussian_filter as g
                hp=lambda x,s: x-g(x,s,mode=('nearest','wrap')); print(n,cf,sy,'all %.3f'%corr(h,G,w),' fine %.3f'%corr(hp(h,20),hp(G,20),w),'mid %.3f'%corr(hp(h,120),hp(G,120),w))
