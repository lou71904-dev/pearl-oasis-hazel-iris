from heights import *
import numpy as np
M='/home/claude/jaanga/mars-heightmaps-128p'
f=lambda lon,lat:(89-lat,lon+180)
body([M],f,'mars') if 0 else None
def run(folder,out):
    body(folder,0,f,out)
run([M],'mars'); run([S+f'moon-heightmaps-256p-{q}' for q in('ne','nw','se','sw')],'moon')
for n in ('mars','moon'):
    G=np.load(W+n+'_16.npy'); i=np.unravel_index(G.argmax(),G.shape); j=np.unravel_index(G.argmin(),G.shape); print(n,'max lat',90-i[0]/16,'lon',i[1]/16-180,'min lat',90-j[0]/16,j[1]/16-180)
