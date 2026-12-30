import numpy as np, cv2, onnxruntime as ort, os, sys
from scipy import ndimage as nd
S=os.path.dirname(os.path.abspath(__file__))
so=ort.SessionOptions(); so.intra_op_num_threads=2
_d=None
def _run(rgb,m):
    global _d
    if _d is None: _d=ort.InferenceSession(S+'/depth_anything_v2_vitb.onnx',so)
    h,w=rgb.shape[:2]; s=int(max(h,w)*1.14); y0,x0=(s-h)//2,(s-w)//2
    p=np.full((s,s,3),205,np.float32); a=m[...,None]; p[y0:y0+h,x0:x0+w]=rgb*a+205*(1-a); N=518
    acc=0
    for flip in (0,1):
        q=p[:,::-1] if flip else p; t=cv2.resize(q,(N,N),interpolation=cv2.INTER_AREA if s>N else cv2.INTER_CUBIC)[...,::-1]/255.
        t=((t-[.485,.456,.406])/[.229,.224,.225]).astype(np.float32).transpose(2,0,1)[None]; o=np.squeeze(_d.run(None,{_d.get_inputs()[0].name:t})[0]); acc=acc+(o[:,::-1] if flip else o)
    return cv2.resize(acc/2,(s,s),interpolation=cv2.INTER_CUBIC)[y0:y0+h,x0:x0+w]
def depth(rgb,m):
    """Relative depth, larger = nearer. The head gets its own closer look, matched to the whole figure."""
    d=_run(rgb,m); h=rgb.shape[0]; k=int(h*.42); e=_run(rgb[:k],m[:k]); ok=(m[:k]>.9); ok[int(k*.9):]=False
    c=np.polyfit(e[ok],d[:k][ok],1); e=e*c[0]+c[1]; w=np.clip((k-np.arange(k)-6)/(k*.2),0,1)[:,None]; w=w*w*(3-2*w); d[:k]=d[:k]*(1-w)+e*w; return d
BOX=dict(cz=(300,488),kraken=(280,486))
def views(n,H=520):
    im=cv2.imread(f'{S}/src/{n}.jpg'); m=np.load(f'{S}/cut/{n}_m.npy').astype(np.float32); b=m>.5
    if n in BOX: cuts=[(0,BOX[n][0]),BOX[n],(BOX[n][1],768)]
    else:
        l,k=nd.label(b); st=sorted([s for i,s in enumerate(nd.find_objects(l)) if (l[s]==i+1).sum()>6000],key=lambda s:s[1].start); cuts=None
    out=[]
    for i in range(3):
        if cuts: sub=np.zeros_like(b); sub[:,cuts[i][0]:cuts[i][1]]=b[:,cuts[i][0]:cuts[i][1]]; l2,k2=nd.label(sub); sub=l2==1+np.argmax(nd.sum(sub,l2,range(1,k2+1)))
        else: sub=l==l[st[i]][b[st[i]]&(l[st[i]]>0)][np.argmax(np.bincount(l[st[i]][l[st[i]]>0])[l[st[i]][b[st[i]]&(l[st[i]]>0)]])]
        ys,xs=np.where(sub); y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1; P=6
        c=lambda a:cv2.copyMakeBorder(a[y0:y1,x0:x1],0,0,P,P,cv2.BORDER_REPLICATE if a.ndim==3 else cv2.BORDER_CONSTANT,value=0)
        if n=='vitalik' and i>0: y0=y1-out_h   # its horn tilts, so the pictures share a scale and a floor instead of a height
        if i==0: out_h=y1-y0
        s=H/(y1-y0); sz=(int(round((x1-x0+2*P)*s)),H)
        mm=cv2.resize(c((m*nd.binary_dilation(sub,iterations=2)).astype(np.float32)),sz,interpolation=cv2.INTER_CUBIC); rr=cv2.resize(c(im),sz,interpolation=cv2.INTER_LANCZOS4)
        out.append((rr.astype(np.float32),np.clip(mm,0,1)))
    return out
def fit(d,prof,ok):
    """Scale and shift d (per-row nearest value) onto a silhouette profile, shrugging off outliers."""
    A=np.stack([d[ok],np.ones(ok.sum())],1); y=prof[ok]; w=np.ones(len(y))
    for _ in range(25): c=np.linalg.lstsq(A*w[:,None],y*w,rcond=None)[0]; r=np.abs(A@c-y); w=1/np.sqrt(1+(r/5)**2)
    return c,np.median(r)
def edt(m):
    b=np.pad(m>.5,1); return np.where(b,nd.distance_transform_edt(b)-.5,-(nd.distance_transform_edt(~b)-.5)).astype(np.float32)[1:-1,1:-1]
def fuse(n):
    (F,fm),(D,dm),(B,bm)=views(n); H=F.shape[0]
    # Centre lines. Head and chest rows only: tails and arms would pull them off.
    top=slice(int(H*.1),int(H*.34))
    mid=lambda m:np.median([(np.where(r>.5)[0][[0,-1]]).mean() for r in m[top] if (r>.5).any()])
    fc,dc,bc=mid(fm),mid(dm),mid(bm)
    dF,dD,dB=depth(F,fm),depth(D,dm),depth(B,bm)
    side=dm>.5; rows=np.arange(H); front=np.array([dc-np.where(r)[0][0] if r.any() else np.nan for r in side]); back=np.array([np.where(r)[0][-1]-dc if r.any() else np.nan for r in side])
    fw=np.array([np.where(r>.5)[0][-1]-fc if (r>.5).any() else np.nan for r in fm])
    near=lambda d,m:np.array([np.percentile(d[y][nd.binary_erosion(m[y]>.5,iterations=3)],98) if nd.binary_erosion(m[y]>.5,iterations=3).any() else np.nan for y in rows])
    nF,nD,nB=near(dF,fm),near(dD,dm),near(dB,bm)
    # At an outline the surface turns side-on, so it sits near the middle of the body there. That fixes the slope of each fit.
    def rim(d,m,inset=4):
        a=np.full(H,np.nan); 
        for y in rows:
            q=np.where(m[y]>.5)[0]
            if len(q)>30: a[y]=(d[y,q[0]+inset]+d[y,q[-1]-inset])/2
        return a
    cz=(front-back)/2; rF,rB,rD=rim(dF,fm),rim(dB,bm),rim(dD,dm); z=np.zeros(H)
    def two(nr,prof,rm,mid,lim):
        c=[]
        for lo,hi in ((.1,.37),(.36,lim)):
            u=(rows>H*lo)&(rows<H*hi); d=np.r_[nr,rm]; p=np.r_[prof,mid]; ok=np.r_[u,u]&np.isfinite(d)&np.isfinite(p); q,e=fit(d,p,ok); c.append(q)
        w=np.clip((rows-H*.34)/(H*.05),0,1)[:,None]; return (c[0][0]*(1-w)+c[1][0]*w,c[0][1]*(1-w)+c[1][1]*w),e
    cF,eF=two(nF,front,rF,cz+front*.12,.6); cB,eB=two(nB,back,rB,-cz+back*.12,.46); cD,eD=two(nD,fw,rD,z+6,.6); print(n,'errors px',[round(float(x),1) for x in (eF,eB,eD)])
    # Row by row, let the side picture's nearest point reach as far out as the front outline does. Brings back hands and ears.
    xs=dD*cD[0]+cD[1]; nx=near(xs,dm); k=np.clip(fw/np.maximum(nx,1),.95,2.2); k=np.where(np.isfinite(k),k,1.); k=nd.gaussian_filter1d(nd.maximum_filter1d(k,7),2.5); xs=xs*k[:,None]
    return dict(F=F,fm=fm,D=D,dm=dm,B=B,bm=bm,fc=fc,dc=dc,bc=bc,zf=dF*cF[0]+cF[1],zb=dB*cB[0]+cB[1],xs=xs,front=front,back=back,H=H)
if __name__=='__main__':
    for n in sys.argv[1:]:
        v=fuse(n); np.savez_compressed(f'{S}/cut/{n}_v.npz',**v)
        vis=lambda z,m:cv2.applyColorMap((np.clip((z+40)/190,0,1)*255).astype(np.uint8),cv2.COLORMAP_TURBO)*(m[...,None]>.5)
        cv2.imwrite(f'{S}/cut/{n}_d.jpg',np.hstack([v['F'],vis(v['zf'],v['fm']),v['D'],vis(v['xs'],v['dm']),v['B'],vis(v['zb'],v['bm'])]))
