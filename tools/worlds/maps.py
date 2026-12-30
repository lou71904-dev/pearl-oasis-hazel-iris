import os,numpy as np
from PIL import Image,ImageEnhance
Image.MAX_IMAGE_PIXELS=None
T='/home/claude/src/t/'; O='/tmp/claude-0/s/103326425831/scratchpad/mc/mission-control-full/public/worlds/'
def put(id,f,w,q=82,fn=None,sfx=''):
    im=Image.open(T+f)
    if im.mode!='RGB': im=im.convert('RGBA'); b=Image.new('RGBA',im.size,(0,0,0,255)); im=im.convert('RGB') 
    if fn: im=fn(im)
    if im.width>w: im=im.resize((w,w//2),Image.LANCZOS)
    p=O+f'{id}{sfx}.webp'; im.save(p,quality=q,method=5); print(id+sfx,im.size,os.path.getsize(p)//1000,end='; ')
rot=lambda im:im.transpose(Image.ROTATE_180); half=lambda im:Image.fromarray(np.roll(np.asarray(im),im.width//2,1))
for i in ('mars','moon','mercury'): put(i,f'8k_{i}.jpg',4096,84); put(i,f'8k_{i}.jpg',8192,72,None,'-8k')
put('venus','8k_venus_surface.jpg',4096,84,rot); put('venus','venus.png',1024,88,None,'-clouds')
put('earth','cel-earth.png',4096,84,lambda im:Image.eval(im,lambda v:min(255,int((v/255)**.8*265)))); put('earth','cel-earth-night.jpg',2048,80,None,'-night'); put('earth','2k_earth_clouds.jpg',2048,82,None,'-clouds')
put('jupiter','8k_jupiter.jpg',4096,86); put('saturn','8k_saturn.jpg',2048,88); put('uranus','uranus.png',1024,90); put('neptune','2k_neptune.jpg',2048,88); put('sun','8k_sun.jpg',4096,78); put('sky','8k_stars.jpg',4096,72)
put('pluto','pluto.png',1024,90,half); put('charon','charon.png',1024,90)
for i in ('ceres','vesta','europa','ganymede','callisto','enceladus','rhea','dione','tethys','iapetus','mimas','triton','miranda','ariel','umbriel','titania','oberon','phobos','deimos'): put(i,f'h-{i}.jpg',4096 if i in('europa','ganymede') else 2048,82)
put('io','h-io.png',4096,82); put('titan','cel-titan.png',2048,84); put('titan','h-titan-clouds.jpg',1024,84,None,'-clouds'); put('eris','eris.png',512,88); put('haumea','haumea.png',512,88)
r=Image.open(T+'8k_saturn_ring_alpha.png').convert('RGBA').crop((0,250,8192,251)).resize((2048,1),Image.BOX); r.resize((2048,4)).save(O+'saturn-ring.webp',quality=95,exact=True)
