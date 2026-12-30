import numpy as np, sys, os, cv2, time
from scipy import ndimage as nd
from skimage.measure import marching_cubes
import fast_simplification as fs
from fuse import fuse, edt, S
def samp(im,x,y): return nd.map_coordinates(im,[y,x],order=1,mode='nearest')
def solid(v,step=1.6,sm=1.0,ears=True):
    H=v['H']; fm,dm,bm=v['fm'],v['dm'],v['bm']
    X=np.arange(-fm.shape[1]*.56,fm.shape[1]*.56,step); Z=np.arange(-v['dc']-6,dm.shape[1]-v['dc']+6,step); Y=np.arange(-6,H+6,step)   # Z here: + toward the back
    ef=np.maximum(edt(fm),-40); eb=edt(bm)
    ef=np.stack([samp(ef,X+v['fc'],np.full(len(X),y)) for y in Y]); es=np.stack([samp(edt(dm),Z+v['dc'],np.full(len(Z),y)) for y in Y])
    for e in (ef,es): e[(Y<1)|(Y>H-2)]=np.minimum(e[(Y<1)|(Y>H-2)],-3)
    q=lambda im,m:nd.gaussian_filter(im,1.0)
    zf=np.stack([samp(q(v['zf'],0),X+v['fc'],np.full(len(X),y)) for y in Y]); zb=np.stack([samp(q(v['zb'],0),v['bc']-X,np.full(len(X),y)) for y in Y]); xs=np.stack([samp(q(v['xs'],0),Z+v['dc'],np.full(len(Z),y)) for y in Y])
    # Ears and limbs: the front and back pictures disagree by a few pixels about where these sit, which would pinch them to
    # nothing. Give every spot at least the thickness a round shape of that width has, placed where the side picture allows.
    w=np.maximum(ef,0); R=np.minimum(nd.maximum_filter(w,size=(int(34/step),int(34/step))),v['H']*.05); half=np.sqrt(np.maximum(2*R*w-w*w,0))*.95; half=np.where(w>0,np.maximum(half,np.minimum(w,2)),0)
    back=np.array([np.where(q>0)[0][[0,-1]] if (q>0).any() else (0,0) for q in es]); lo,hi=Z[back[:,0]][:,None]+half,Z[back[:,1]][:,None]-half
    mid=(zb-zf)/2; ax=np.abs(X); disk=lambda k:np.hypot(*np.mgrid[-k:k+1,-k:k+1])<=k
    big=nd.binary_dilation(nd.binary_opening(ef>0,disk(int(v['H']*.058/step))),disk(2)); limb=nd.binary_dilation((ef>0)&~big,disk(2))
    limb&=~(np.abs(X)[None,:]<v['H']*.05); seen=limb; inside=es>0
    for i in range(len(Y)):
        if not ears and Y[i]<v['H']*.2: continue
        for j in np.where(seen[i]&(ef[i]>0))[0]:
            o=np.where((xs[i]>=ax[j]-3)&inside[i])[0]
            if len(o)>2: c=Z[o].mean(); mid[i,j]=c if abs(c-mid[i,j])>5 else mid[i,j]
    g=lambda q,k:nd.gaussian_filter(q,k)
    mid=np.where(seen,g(np.where(seen,mid,0),(9,5))/np.maximum(g(seen.astype(float),(9,5)),.02),mid); mid=np.where(lo<hi,np.clip(mid,lo,hi),(lo+hi)/2); thin=limb&((zf+zb)/2<half*1.5)|((zf+zb)/2<np.minimum(half,3))
    zf=np.where(thin,half-mid,zf); zb=np.where(thin,half+mid,zb)
    f=np.empty((len(Y),len(X),len(Z)),np.float32)
    for i in range(len(Y)):
        a=np.minimum(ef[i][:,None],es[i][None,:]); z=Z[None,:]
        a=np.minimum(a,(zf[i][:,None]+z)*.8); a=np.minimum(a,(zb[i][:,None]-z)*.8); c=(xs[i][None,:]-np.abs(X)[:,None])*.8; c=np.where(thin[i][:,None],20,c); f[i]=np.minimum(a,c)
    f=nd.gaussian_filter(np.clip(f,-12,12),sm); f=np.pad(f,1,constant_values=-12)
    l,k=nd.label(f>0); 
    if k>1: c=np.bincount(l.ravel()); c[0]=0; f[(c[l]<max(2500,0))&(l>0)]=-1; print('  parts',[int(x) for x in sorted(c)[-4:]])
    V,T,_,_=marching_cubes(f,0); V=(V-1)*step; P=np.stack([V[:,1]+X[0],V[:,0]+Y[0],V[:,2]+Z[0]],1); return P,T
def normals(P,T):
    n=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]); N=np.zeros_like(P)
    for k in range(3): np.add.at(N,T[:,k],n)
    return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
def colour(v,P,N):
    """Blend the three pictures by how squarely each one sees the point. P,N in body space: x right in the front picture, y down, z back."""
    x,y,z=P.T; out=np.zeros((len(P),3),np.float32); W=np.zeros(len(P),np.float32)
    def add(im,m,u,w,vis):
        nonlocal out,W
        c=np.stack([samp(im[...,k],u,y) for k in range(3)],1); a=samp(v[m+'_in'],u,y); w=(np.maximum(w,0)**6+1e-5)*np.maximum(vis,2e-3)*np.clip(a/3,0.02,1); out+=c*w[:,None]; W+=w
    see=lambda d,near,t=8:np.clip(1.9-(d-near)/t,0.0,1)      # hidden behind something nearer in that picture
    add(v['F_'],'fm',x+v['fc'],-N[:,2]*1.35,see(samp(v['zf'],x+v['fc'],y),-z,30)); add(v['B_'],'bm',v['bc']-x,N[:,2]*1.25,see(samp(v['zb'],v['bc']-x,y),z,30)); add(v['D_'],'dm',z+v['dc'],np.abs(N[:,0]),see(samp(v['xs'],z+v['dc'],y),np.abs(x)))
    return out/np.maximum(W,1e-6)[:,None],W
def prep(v):
    for k,m in (('F','fm'),('D','dm'),('B','bm')):
        b=v[m]>.5; core=nd.binary_erosion(b,iterations=4); i=nd.distance_transform_edt(~core,return_distances=False,return_indices=True); v[k+'_']=v[k][i[0],i[1]]; v[m+'_in']=nd.distance_transform_edt(b).astype(np.float32)
        d={'fm':'zf','dm':'xs','bm':'zb'}[m]; core=nd.binary_erosion(b,iterations=3); i=nd.distance_transform_edt(~core,return_distances=False,return_indices=True); v[d]=v[d][i[0],i[1]]
    return v
if __name__=='__main__':
    import struct
    for n in sys.argv[1:]:
        t=time.time(); v=prep(fuse(n)); P,T=solid(v,ears=n!='robinhood'); print(n,len(T),'tris',round(time.time()-t),'s'); N=normals(P,T)
        if np.median(np.sum(N*(P-np.array([0,v['H']/2,0])),1))<0: T=T[:,::-1]; N=-N
        C,W=colour(v,P,N); np.savez_compressed(f'{S}/cut/{n}_s.npz',P=P,T=T,N=N,C=C)
