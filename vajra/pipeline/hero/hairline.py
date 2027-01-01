"""Step 7b. Over the finished 4K skin colour map: a hairline of fine roots in place of coarse spikes, and feet and shins less pale. Keeps the first map as skin_col0.png, so it can run again. -> S/tex/skin_col.png"""
import os, shutil
import numpy as np; from PIL import Image; from scipy.ndimage import gaussian_filter, distance_transform_edt, map_coordinates, binary_closing, binary_opening, label
S = O = os.environ['HERO_SCRATCH'] + '/tex/'
if not os.path.exists(S + 'skin_col0.png'): shutil.copy(S + 'skin_col.png', S + 'skin_col0.png')
LUT=np.array([v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in np.arange(256)/255],'f4'); lin=LUT[np.asarray(Image.open(S+'skin_col0.png').convert('RGB'))]; H,W=lin.shape[:2]; ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
lum=lin@np.array([.2126,.7152,.0722],'f4')
# --- hairline
y1=1900; L=lum[:y1]; dark=L<.030; dark=binary_opening(dark,iterations=6); lb,n=label(dark); sz=np.bincount(lb.ravel()); sz[0]=0; keep=np.isin(lb,np.nonzero(sz>60000)[0])
soft=gaussian_filter(keep.astype('f4'),26); body=soft>.5; sd=distance_transform_edt(body).astype('f4')-distance_transform_edt(~body).astype('f4'); sd=gaussian_filter(sd,5.) # px, + inside the hair; 1 px is about .12 mm on the face
gy,gx=np.gradient(gaussian_filter(sd,14.)); g=np.hypot(gx,gy)+1e-6; gx/=g; gy/=g
rng=np.random.default_rng(5); yy,xx=np.meshgrid(np.arange(y1,dtype='f4'),np.arange(W,dtype='f4'),indexing='ij')
def lic(seed,sig,l,step,lean): # noise drawn out along the way the hair grows, leaning a little sideways
    n=gaussian_filter(np.random.default_rng(seed).standard_normal((y1,W),dtype='f4'),sig); ca,sa=np.cos(lean),np.sin(lean); dx,dy=gx*ca-gy*sa,gx*sa+gy*ca; a=np.zeros_like(n)
    for i in range(-l,l+1): a+=map_coordinates(n,[yy+dy*i*step,xx+dx*i*step],order=1,mode='nearest')
    a-=gaussian_filter(a,30); return a/a.std()
fine=lic(1,.9,16,1.6,.25); fine2=lic(2,1.1,14,1.6,-.3); clump=gaussian_filter(rng.standard_normal((y1,W),dtype='f4'),(38,38)); clump/=clump.std()
e=sd+clump*9+6; dens=ss(-52,30,e); root=ss(.1,.75,(np.maximum(fine,fine2*.9)*.42+.5)-(1-dens)*1.18+.18); k=np.maximum(root*ss(-58,-20,e)*.9,ss(8,44,e))
band=(sd>-170)&(sd<200)
# skin under the old spikes: pull colour in from clean skin
bad=binary_opening(L<.085,iterations=1)|(gaussian_filter((L<.05).astype('f4'),4)>.05); w=(~bad&(sd<30)).astype('f4'); fill=np.zeros_like(lin[:y1]); tot=np.zeros((y1,W),'f4')
for s in (6,16,40,90):
    ww=gaussian_filter(w,s); q=np.stack([gaussian_filter(lin[:y1,:,c]*w,s) for c in range(3)],-1)/np.maximum(ww,1e-5)[...,None]; t=np.clip(ww*8,0,1)*(1-tot); fill+=q*t[...,None]; tot+=t
fill/=np.maximum(tot,1e-4)[...,None]; fill*=(1+.05*gaussian_filter(rng.standard_normal((y1,W),dtype='f4'),1.5)/.19)[...,None]; near=ss(-185,-120,sd)*0+(gaussian_filter((bad&(sd<60)).astype('f4'),5)>.02); nk=gaussian_filter(near.astype('f4'),5)[...,None]
skin=lin[:y1]*(1-nk)+fill*nk; hair=np.array([.0165,.0112,.0088],'f4')*(1+.35*np.clip(fine,-1,1.5)*.5)[...,None]; out=skin*(1-k[...,None]*.95)+hair*k[...,None]*.95; out*=1-.16*(ss(-95,0,sd)*(1-k))[...,None]; b=(gaussian_filter(band.astype('f4'),6))[...,None]; new=lin.copy(); new[:y1]=lin[:y1]*(1-b)+out*b
# only where a hairline is: not the seams of the chart
# --- feet and shins: road dust, not plaster
m=np.zeros((H,W),'f4')
for x0,x1,y0,y1_ in ((940,1830,2740,3700),(3190,4096,2740,3680)): m[y0:y1_,x0:x1]=1
# keep clear of the mouth chart
m[2820:3230,1755:2200]=0; m=gaussian_filter(m,5); base=np.array([.190,.098,.055],'f4'); l2=new@np.array([.2126,.7152,.0722],'f4'); detail=(l2/np.maximum(gaussian_filter(l2,60),1e-3))[...,None]; low=np.stack([gaussian_filter(new[...,c],60) for c in range(3)],-1); foot=(low*.34+base*.66)*detail**1.25; new=new*(1-m[...,None])+foot*m[...,None]
# shins: fade the same way towards the ankle
s=np.zeros((H,W),'f4'); s[2200:2940,1110:3290]=1; s*=ss(2150,2650,np.arange(H,dtype='f4')[:,None]); s*=(l2>.06); s=gaussian_filter(s,10)*(1-m); low=np.stack([gaussian_filter(new[...,c],60) for c in range(3)],-1); sh=(low*.5+base*.5)*detail; new=new*(1-s[...,None]*.8)+sh*s[...,None]*.8
new=np.clip(new,0,1); o=np.empty((H,W,3),'u1')
for i in range(0,H,256): q=new[i:i+256]; o[i:i+256]=(np.where(q<=.0031308,q*12.92,1.055*q**(1/2.4)-.055)*255+.5).astype('u1')
Image.fromarray(o).save(O+'skin_col.png',compress_level=1)
