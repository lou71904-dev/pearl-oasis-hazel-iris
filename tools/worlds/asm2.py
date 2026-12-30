from heights import *; import heights as H_
H_.dec=lambda p,t=0:(lambda a:a[...,1]*256+a[...,0])(np.asarray(Image.open(p).convert('RGB')).astype(np.int32))
f=lambda lon,lat:(89-lat,lon+180) if lat<60 else (-1,-1)
body([S+f'moon-heightmaps-256p-{q}' for q in('ne','nw','se','sw')],0,f,'moon')
mx=max(H_.dec(p).max() for lo in(-160,-159,-158) for la in (4,5,6) for p in [S+f'moon-heightmaps-256p-nw/{lo:+d}/256p{lo:+d}{la:+d}.png']); print('peak',mx)
a=H_.dec(S+'moon-heightmaps-256p-ne/+23/256p+23+0.png'); r=255-int(.674*256); print('A11',a[r,int(.473*256)],'offset from peak',mx-10786,'A11 h',a[r,int(.473*256)]-(mx-10786))
G=np.load(W+'moon_16.npy'); i=np.unravel_index(G.argmax(),G.shape); print(90-i[0]/16,i[1]/16-180)
