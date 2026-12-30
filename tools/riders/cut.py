import numpy as np, cv2, onnxruntime as ort, os, glob
S=os.path.dirname(os.path.abspath(__file__)); seg=ort.InferenceSession(os.path.expanduser('~/.u2net/isnet-general-use.onnx'))
def mask(im):
    h,w=im.shape[:2]; s=max(h,w); p=np.full((s,s,3),205,np.uint8); y,x=(s-h)//2,(s-w)//2; p[y:y+h,x:x+w]=im
    t=cv2.resize(p,(1024,1024),interpolation=cv2.INTER_CUBIC)[...,::-1].astype(np.float32)/255-0.5
    o=seg.run(None,{seg.get_inputs()[0].name:t.transpose(2,0,1)[None]})[0][0,0]; o=(o-o.min())/(o.max()-o.min())
    return cv2.resize(o,(s,s),interpolation=cv2.INTER_LINEAR)[y:y+h,x:x+w]
os.makedirs(S+'/cut',exist_ok=True); rows=[]
for f in sorted(glob.glob(S+'/src/*.jpg')):
    n=os.path.basename(f)[:-4]; im=cv2.imread(f); m=mask(im); b=(m>.5).astype(np.uint8)
    k,l,st,_=cv2.connectedComponentsWithStats(b); big=sorted([i for i in range(1,k) if st[i,4]>6000],key=lambda i:st[i,0]); print(n,[tuple(st[i]) for i in big])
    rows.append(np.where(b[...,None]>0,im,(200,60,200)).astype(np.uint8)); np.save(S+f'/cut/{n}_m.npy',m)
g=np.vstack([np.hstack(rows[i:i+3]) for i in (0,3,6)]); cv2.imwrite(S+'/cut/all.jpg',cv2.resize(g,(1500,1500)))
