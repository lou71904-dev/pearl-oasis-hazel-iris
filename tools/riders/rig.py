import numpy as np, sys, os, cv2, json, struct, io
from scipy import ndimage as nd
from PIL import Image
import fast_simplification as fs, xatlas
from fuse import fuse, S
from solid import solid, prep, normals, colour
HIP=dict(dogelon=.62,elon=.59,cz=.58,kraken=.62,vitalik=.59,robinhood=.62,coinbase=.65,saylor=.66,cryptocom=.58)
LIFT=dict(coinbase=.09,kraken=.07,dogelon=.05,saylor=.04)
GRIP=np.array([.14,.115,-.375])
ss=lambda a,b,x:(lambda u:u*u*(3-2*u))(np.clip((x-a)/(b-a),0,1))
def rot(axis,ang): a=np.asarray(axis,float); a=a/np.linalg.norm(a); K=np.array([[0,-a[2],a[1]],[a[2],0,-a[0]],[-a[1],a[0],0]]); return np.eye(3)+np.sin(ang)*K+(1-np.cos(ang))*K@K
def between(a,b): a=a/np.linalg.norm(a); b=b/np.linalg.norm(b); c=np.cross(a,b); return np.eye(3) if np.linalg.norm(c)<1e-6 else rot(c,np.arctan2(np.linalg.norm(c),a@b))
def marks(v):
    m=v['fm']>.5; H=v['H']; fc=v['fc']; L=dict(H=H)
    w=np.array([np.ptp(np.where(r)[0]) if r.any() else 0 for r in m]); w=nd.gaussian_filter1d(w.astype(float),2); a,b=int(H*.25),int(H*.42); L['neck']=a+int(np.argmin(w[a:b]))
    runs=lambda y:[(q[0],q[-1]) for q in np.split(np.where(m[y])[0],np.where(np.diff(np.where(m[y])[0])>2)[0]+1)]
    for y in range(L['neck']+15,int(H*.7)):
        if all(len(runs(k))>=3 for k in range(y,y+8)): break
    L['pit']=y; r=min(runs(y+4),key=lambda q:abs((q[0]+q[1])/2-fc)); L['xb']=(r[1]-r[0])/2*.97
    # Edge between arm and body, row by row: straight up from the armpit, and down the middle of the gap below it.
    e=np.full(H+40,np.nan); e[:y+3]=L['xb']
    for k in range(y+3,H):
        q=runs(k)
        if len(q)<2: continue
        mid=min(q,key=lambda q:abs((q[0]+q[1])/2-fc)); g=[fc-b for a,b in q if b<mid[0]]; h=[a-fc for a,b in q if a>mid[1]]
        if g and h: e[k]=((mid[1]-mid[0])/2+min(min(g),min(h)))/2
    ok=np.isfinite(e); last=np.where(ok)[0].max(); e[last+1:]=400; e[~np.isfinite(e)]=np.interp(np.where(~np.isfinite(e))[0],np.where(ok)[0],e[ok]); L['edge']=np.maximum(nd.gaussian_filter1d(e,2),L['xb']*.9)
    top=[np.where(m[L['neck']:,int(np.clip(fc+s*L['xb'],0,m.shape[1]-1))])[0][0]+L['neck'] for s in (-1,1)]; L['sho']=(np.mean(top)*.72+y*.28); L['headw']=np.percentile(w[int(H*.1):int(L['neck']*.8)],70); return L
def part(P,T,keep,least=.12):
    t=T[keep]; u,i=np.unique(t,return_inverse=True); i=i.reshape(-1,3)
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    k,l=connected_components(coo_matrix((np.ones(len(i)*2),(np.r_[i[:,0],i[:,1]],np.r_[i[:,1],i[:,2]])),shape=(len(u),len(u))),directed=False); q=np.bincount(l[i[:,0]]); t=t[q[l[i[:,0]]]>=q.max()*least]
    if True: pass
    t=t; u,i=np.unique(t,return_inverse=True); return P[u].astype(np.float32),i.reshape(-1,3).astype(np.uint32)
def smooth(P,T,n=2):
    for _ in range(n):
        A=np.zeros_like(P); c=np.zeros(len(P)); 
        for a,b in ((0,1),(1,2),(2,0)): np.add.at(A,T[:,a],P[T[:,b]]); np.add.at(A,T[:,b],P[T[:,a]]); np.add.at(c,T[:,a],1); np.add.at(c,T[:,b],1)
        P=P*.5+A/np.maximum(c,1)[:,None]*.5
    return P
def build(n,lite=False,cache={}):
    if n not in cache:
        v=prep(fuse(n)); P,T=solid(v,ears=n!='robinhood'); N=normals(P,T)
        if np.median(np.sum(N*(P-np.array([0,v['H']/2,0])),1))<0: T=T[:,::-1]
        cache[n]=(v,smooth(P,T),T.astype(np.int64))
    v,P,T=cache[n]; L=marks(v); H=L['H']; hip=HIP[n]*H; s=.80/hip; c=P[T].mean(1); xb,neck,pit=L['xb'],L['neck'],L['pit']
    ed=lambda p:np.interp(p[:,1],np.arange(len(L['edge'])),L['edge']); bw=lambda p:2.5+13*(1-ss(pit-26,pit+4,p[:,1]))
    warm=lambda p:ss(ed(p)-bw(p),ed(p)+bw(p),np.abs(p[:,0]))*ss(neck+2,neck+16,p[:,1]+0*p[:,0]); whead=lambda p:1-ss(neck-9,neck+9,p[:,1])
    W=warm(c); hw=whead(c); arm=(W>.12)&(c[:,1]>neck+3)&(c[:,1]<H*.8)
    # The better of the two arms is used on both sides.
    side=1 if (arm&(c[:,0]>0)&(c[:,1]>pit)).sum()>=(arm&(c[:,0]<0)&(c[:,1]>pit)).sum() else -1
    if n=='saylor': side=1
    out={'head':part(P,T,hw>.12),'body':part(P,T,(hw<.88)&(W<.9)&(c[:,1]<hip+H*.06)),'arm':part(P,T,arm&(c[:,0]*side>0))}
    # --- sit down
    zc=np.median(P[(np.abs(P[:,1]-hip)<8)&(np.abs(P[:,0])<20),2]); G=lambda p:np.stack([-p[:,0]*s,(hip-p[:,1])*s-.10+LIFT.get(n,0),(p[:,2]-zc)*s],1); lean=rot([1,0,0],-.10); base=np.array([0,-.1,0])
    pose=lambda q:(q-base)@lean.T+base; nk=np.array([[0,neck,np.median(P[(np.abs(P[:,1]-neck)<6),2])]]); NK=G(nk)[0]; hs=float(np.clip(.44/(L['headw']*s),1,1.45)); up=rot([1,0,0],.10)
    def body(p):
        q=G(p); h=whead(p)[:,None]; q=q*(1-h)+((q-NK)*hs+NK)*h; r=pose(q); PN=pose(NK[None])[0]; return r*(1-h)+((r-PN)@up.T+PN)*h
    a=out['arm'][0]; J=np.array([[side*xb*1.0,L['sho'],np.median(a[np.abs(a[:,1]-L['sho'])<8,2])]]); far=a[np.argsort(-(np.abs(a[:,0])-xb+ (a[:,1]-L['sho'])))[:max(30,len(a)//12)]]; hand=G(np.median(far,0)[None])[0]; Jg=G(J)[0]; Jp=pose(Jg[None])[0]
    sx=np.sign(Jg[0]); tgt=GRIP*np.array([sx,1,1]); d0=hand-Jg; l=np.linalg.norm(d0); D=tgt-Jp; reach=np.linalg.norm(D); st=float(np.clip(reach/l,.9,1.3)); l*=st; reach=min(reach,l*.995); up1=l*.5; lo1=l*.5
    ca=np.clip((up1**2+reach**2-lo1**2)/(2*up1*reach),-1,1); dirn=D/np.linalg.norm(D); bend=np.array([sx*.5,-.9,.15]); bend=bend-dirn*(bend@dirn); bend/=np.linalg.norm(bend); E=Jp+dirn*up1*ca+bend*up1*np.sqrt(1-ca*ca); HND=Jp+dirn*reach
    R1=between(d0,E-Jp); R2=between(d0,HND-E); u0=d0/np.linalg.norm(d0)
    def armf(p):
        q=G(p); rel=q-Jg; al=rel@u0; rel=rel+u0*(al*(st-1))[:,None]; al=al*st; w=ss(up1-.06,up1+.06,al)[:,None]; p1=rel@R1.T+Jp; p2=(rel-u0*up1)@R2.T+E; r=p1*(1-w)+p2*w; k=warm(p)[:,None]; return pose(q)*(1-k)+r*k
    # Bits of hip or coat that got carried off with the arm end in long stretched triangles. Cut those, keep the arm itself.
    p,t=out['arm']; q=armf(p.astype(float)); e=lambda z:np.max([np.linalg.norm(z[t[:,a]]-z[t[:,b]],axis=1) for a,b in ((0,1),(1,2),(2,0))],axis=0); ok=e(q)<np.maximum(e(p.astype(float))*s*4.5,.012); out['arm']=part(p,t.astype(np.int64),ok,.5)
    budget=dict(head=8000,body=3600,arm=1700) if not lite else dict(head=2900,body=1200,arm=650); parts={}
    for k,(p,t) in out.items():
        p,t=np.asarray(p,np.float32),np.asarray(t,np.int64)
        for ag in (5,7,9,12,16):
            if len(t)<=budget[k]*1.15: break
            p,t=fs.simplify(p,t,target_reduction=min(.98,1-budget[k]/len(t)),agg=ag); t=np.asarray(t,np.int64)
        parts[k]=(np.asarray(p,np.float32),np.asarray(t,np.uint32))
    # --- unwrap and bake in the standing pose
    A=xatlas.Atlas(); order=list(parts)
    for k in order: A.add_mesh(parts[k][0],parts[k][1],normals(parts[k][0].astype(float),parts[k][1].astype(np.int64)).astype(np.float32))
    po=xatlas.PackOptions(); po.resolution=1024 if not lite else 512; po.padding=3; po.bilinear=True; A.generate(pack_options=po); R=1024 if not lite else 512
    tex=np.zeros((R,R,3),np.float32); hit=np.zeros((R,R),bool); geo={}
    for i,k in enumerate(order):
        vm,ix,uv=A[i]; p=parts[k][0][vm].astype(float); nn=normals(parts[k][0].astype(float),parts[k][1].astype(np.int64))[vm]; geo[k]=[p,ix.astype(np.int64),uv.astype(np.float32),nn]; px=uv*R-.5
        X,Y,Q,M=[],[],[],[]
        for t in ix:
            a,b,d=px[t]; x0,y0=np.floor(np.minimum(np.minimum(a,b),d)).astype(int)-1; x1,y1=np.ceil(np.maximum(np.maximum(a,b),d)).astype(int)+1; gx,gy=np.meshgrid(np.arange(max(x0,0),min(x1,R-1)+1),np.arange(max(y0,0),min(y1,R-1)+1)); gx,gy=gx.ravel(),gy.ravel()
            D=(b[0]-a[0])*(d[1]-a[1])-(d[0]-a[0])*(b[1]-a[1])
            if abs(D)<1e-9: continue
            u=((gx-a[0])*(d[1]-a[1])-(d[0]-a[0])*(gy-a[1]))/D; w=((b[0]-a[0])*(gy-a[1])-(gx-a[0])*(b[1]-a[1]))/D; e=.6/np.sqrt(abs(D)); ok=(u>=-e)&(w>=-e)&(u+w<=1+e); u,w=np.clip(u[ok],0,1)[:,None],np.clip(w[ok],0,1)[:,None]
            X.append(gx[ok]); Y.append(gy[ok]); Q.append(p[t[0]]*(1-u-w)+p[t[1]]*u+p[t[2]]*w); M.append(nn[t[0]]*(1-u-w)+nn[t[1]]*u+nn[t[2]]*w)
        X,Y,Q,M=map(np.concatenate,(X,Y,Q,M)); M/=np.maximum(np.linalg.norm(M,axis=1,keepdims=True),1e-6); tex[Y,X]=colour(v,Q,M)[0]; hit[Y,X]=True
    i=nd.distance_transform_edt(~hit,return_distances=False,return_indices=True); tex=tex[i[0],i[1]].clip(0,255)
    g={}
    for k in ('head','body'): p,t,uv,_=geo[k]; q=body(p); g[k]=(q,t,uv)
    p,t,uv,_=geo['arm']; q=armf(p); t=t[np.max([np.linalg.norm(q[t[:,a_]]-q[t[:,b_]],axis=1) for a_,b_ in ((0,1),(1,2),(2,0))],axis=0)<(.16 if lite else .1)]; g['armR' if sx>0 else 'armL']=(q,t,uv); g['armL' if sx>0 else 'armR']=(q*np.array([-1,1,1]),t[:,::-1],uv)
    piv=dict(head=pose(NK[None])[0],body=np.zeros(3),armR=Jp*[sx,1,1],armL=Jp*[-sx,1,1])
    img=Image.fromarray(tex[...,::-1].astype(np.uint8)); f=io.BytesIO(); img.save(f,'JPEG',quality=90); jpg=f.getvalue()
    bv,acc,meshes,nodes,blob=[],[],[],[],b''
    def view(a,t,typ,mm=False):
        nonlocal blob
        b=a.tobytes(); bv.append(dict(buffer=0,byteOffset=len(blob),byteLength=len(b))); blob+=b+b'\0'*(-len(b)%4); acc.append(dict(bufferView=len(bv)-1,componentType=t,count=len(a) if typ!='SCALAR' else a.size,type=typ,**(dict(min=a.min(0).tolist(),max=a.max(0).tolist()) if mm else {}))); return len(acc)-1
    for k,(q,t,uv) in g.items():
        nn=normals(q,t); 
        # Same spot, different texture piece: share one normal so the seams do not show.
        key=np.round(q*1e4).astype(np.int64); _,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.ravel(); acn=np.zeros((inv.max()+1,3)); np.add.at(acn,inv,nn); nn=acn[inv]; nn/=np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-9)
        at=dict(POSITION=view((q-piv[k]).astype(np.float32),5126,'VEC3',True),NORMAL=view(nn.astype(np.float32),5126,'VEC3'),TEXCOORD_0=view(uv,5126,'VEC2')); meshes.append(dict(primitives=[dict(attributes=at,indices=view(t.astype(np.uint16).ravel(),5123,'SCALAR'),material=0)])); nodes.append(dict(name=k,mesh=len(meshes)-1,translation=[float(x) for x in piv[k]]))
    bv.append(dict(buffer=0,byteOffset=len(blob),byteLength=len(jpg))); blob+=jpg+b'\0'*(-len(jpg)%4)
    js=dict(asset=dict(version='2.0',generator='riders'),scene=0,scenes=[dict(nodes=list(range(len(nodes))))],nodes=nodes,meshes=meshes,accessors=acc,bufferViews=bv,buffers=[dict(byteLength=len(blob))],images=[dict(bufferView=len(bv)-1,mimeType='image/jpeg')],samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],textures=[dict(source=0,sampler=0)],materials=[dict(name='rider',pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),roughnessFactor=.62,metallicFactor=0))])
    j=json.dumps(js,separators=(',',':')).encode(); j+=b' '*(-len(j)%4); os.makedirs(S+'/out',exist_ok=True)
    open(f"{S}/out/rider-{n}{'-lite' if lite else ''}.glb",'wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(blob))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(blob),b'BIN\0')+blob)
    print(n,'lite' if lite else 'full',sum(len(t) for _,t,_ in g.values()),'tris',len(blob)//1024,'KB','side',side,'hs',round(hs,2),'stretch',round(st,2),{k:round(float(L[k])/H,2) for k in ('neck','pit','sho')},'hand gap',round(float(np.linalg.norm(HND-tgt)),3),flush=True)
if __name__=='__main__':
    for n in sys.argv[1:]: build(n); build(n,True)
