"""Animated effects and compositing in linear light (float32 HxWx3 or HxWx4 premultiplied). All functions are deterministic in time t (seconds)."""
import os; os.environ["OPENCV_IO_ENABLE_OPENEXR"]="1"
import math, numpy as np, cv2, numba as nb
nb.set_num_threads(min(int(os.environ.get('FX_THREADS','2')),nb.config.NUMBA_NUM_THREADS)); cv2.setNumThreads(int(os.environ.get('FX_THREADS','2')))
W,H=1920,804
_r=np.random.default_rng(11); VOL=_r.random((64,64,64),np.float32)
J=dict(fastmath=True,cache=True)
# ---------------------------------------------------------------- noise
@nb.njit(inline='always',**J)
def vn(V,x,y,z):
    xi=math.floor(x); yi=math.floor(y); zi=math.floor(z); fx=x-xi; fy=y-yi; fz=z-zi; fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy); fz=fz*fz*(3-2*fz); a=int(xi)&63; b=int(yi)&63; c=int(zi)&63; a1=(a+1)&63; b1=(b+1)&63; c1=(c+1)&63
    p=V[a,b,c]*(1-fx)+V[a1,b,c]*fx; q=V[a,b1,c]*(1-fx)+V[a1,b1,c]*fx; r=V[a,b,c1]*(1-fx)+V[a1,b,c1]*fx; s=V[a,b1,c1]*(1-fx)+V[a1,b1,c1]*fx
    return (p*(1-fy)+q*fy)*(1-fz)+(r*(1-fy)+s*fy)*fz
@nb.njit(**J)
def fbm(V,x,y,z,o):
    s=0.0; a=.5; n=0.0
    for i in range(o): s+=a*vn(V,x,y,z); n+=a; x,y,z=(x*1.62+y*1.18)+7.1,(y*1.62-x*1.18)+3.7,z*2.03+1.9; a*=.5
    return s/n
@nb.njit(inline='always',**J)
def sst(a,b,x):
    t=(x-a)/(b-a); t=0.0 if t<0 else (1.0 if t>1 else t); return t*t*(3-2*t)
@nb.njit(inline='always',**J)
def fire_col(T):
    """temperature 0..~2 -> linear fire colour"""
    T=max(T,0.0); return 1.9*T**1.25,.80*T**2.15,.20*T**3.6
# ---------------------------------------------------------------- camera
class Cam:
    """pos, target in metres, Z up. fov = horizontal degrees."""
    def __init__(s,pos,target,fov=50,roll=0):
        s.pos=np.array(pos,np.float64); f=np.array(target,float)-s.pos; s.f=f/np.linalg.norm(f); r=np.cross(s.f,[0,0,1.]); r/=np.linalg.norm(r); u=np.cross(r,s.f); a=math.radians(roll); s.r=r*math.cos(a)+u*math.sin(a); s.u=u*math.cos(a)-r*math.sin(a); s.k=math.tan(math.radians(fov)/2)
    def arr(s): return np.concatenate([s.pos,s.f,s.r,s.u,[s.k]])
    def project(s,p,w=W,h=H):
        d=np.asarray(p,float)-s.pos; z=d@s.f; x=(d@s.r)/(z*s.k); y=(d@s.u)/(z*s.k); return (x+1)/2*w, h/2-y*w/2, z
@nb.njit(inline='always',**J)
def ray(C,i,j,w,h):
    x=((i+.5)/w*2-1)*C[12]; y=-((j+.5)-h/2)/(w/2)*C[12]; dx=C[3]+x*C[6]+y*C[9]; dy=C[4]+x*C[7]+y*C[10]; dz=C[5]+x*C[8]+y*C[11]; n=1/math.sqrt(dx*dx+dy*dy+dz*dz); return dx*n,dy*n,dz*n
# ---------------------------------------------------------------- pillar of fire (volumetric)
@nb.njit(parallel=True,**J)
def _pillar(V,C,w,h,t,R,z0,z1,px,py,speed,twist,detail,steps,power):
    out=np.zeros((h,w,4),np.float32); RM=R*2.1
    for j in nb.prange(h):
        for i in range(w):
            dx,dy,dz=ray(C,i,j,w,h); ox=C[0]-px; oy=C[1]-py; oz=C[2]; a=dx*dx+dy*dy; b=ox*dx+oy*dy; c=ox*ox+oy*oy-RM*RM; D=b*b-a*c
            if a<1e-9: continue
            if D<=0: continue
            D=math.sqrt(D); s0=max((-b-D)/a,.02); s1=(-b+D)/a
            if s1<=0: continue
            if abs(dz)>1e-6:
                u0=(z0-oz)/dz; u1=(z1-oz)/dz
                if u0>u1: u0,u1=u1,u0
                s0=max(s0,u0); s1=min(s1,u1)
            elif oz<z0 or oz>z1: continue
            if s1<=s0: continue
            ds=(s1-s0)/steps; jit=V[i&63,j&63,int(t*24)&63]; r_=g_=b_=0.0; tr=1.0
            for k in range(steps):
                s=s0+(k+jit)*ds; x=ox+dx*s; y=oy+dy*s; z=oz+dz*s; rr=math.sqrt(x*x+y*y)/R
                an=z/R*twist+t*.35; ca=math.cos(an); sa=math.sin(an); qx=(x*ca-y*sa)/R*detail; qy=(x*sa+y*ca)/R*detail; qz=z/R*.42*detail-t*speed
                n=fbm(V,qx+9,qy+5,qz,4); n2=fbm(V,qx*2.7+n*2.2,qy*2.7,qz*2.2-t*speed*.7,3)
                edge=1.0+1.55*(n-.5)+.55*(n2-.5); sh=sst(edge,edge*.30,rr)
                if sh<=.001: continue
                fil=1-abs(2*fbm(V,qx*1.9+n*3.1,qy*1.9-n*2.0,qz*.85+n2*1.3,4)-1); fil=fil**5; core=math.exp(-(rr*2.6)**2); T=sh*(.16+.62*n2*n2*2.2+.95*fil)+core*.42*(.5+n); e=sh*ds/R*power*(.05+.9*n2**3*3+2.6*fil*(.3+n)+.9*core); cr,cg,cb=fire_col(T); r_+=tr*cr*e; g_+=tr*cg*e; b_+=tr*cb*e; tr*=math.exp(-sh*ds/R*(.55+1.9*(1-fil)*n))
                if tr<.01: break
            out[j,i,0]=r_; out[j,i,1]=g_; out[j,i,2]=b_; out[j,i,3]=1-tr
    return out
def pillar(cam,t,R=1.0,z0=-1e5,z1=1e5,at=(0,0),speed=1.6,twist=.35,detail=1.7,steps=44,power=2.0,scale=.5,w=W,h=H):
    """infinite column of divine fire around the vertical axis through `at`. returns RGBA premultiplied"""
    a=_pillar(VOL,cam.arr(),int(w*scale),int(h*scale),float(t),float(R),float(z0),float(z1),float(at[0]),float(at[1]),speed,twist,detail,steps,power); return cv2.resize(a,(w,h),interpolation=cv2.INTER_CUBIC) if scale!=1 else a
# ---------------------------------------------------------------- ocean with fire / moon reflection
@nb.njit(inline='always',**J)
def _wave(V,x,y,t,o,chop):
    s=0.0; a=1.0; f=.16; n=0.0
    for i in range(o):
        v=vn(V,x*f+t*.21*(1+i*.32),y*f-t*.13*(1+i*.25),i*7.3+t*.10*(1+.5*i)); v=1-abs(2*v-1); s+=a*v**chop; n+=a; x,y=x*.82+y*.57,-x*.57+y*.82; f*=1.93; a*=.44
    return s/n
@nb.njit(parallel=True,**J)
def _ocean(V,C,w,h,t,amp,deep,sky0,sky1,L,nL,oct_,fogc,fogd,rough):
    out=np.zeros((h,w,4),np.float32)
    for j in nb.prange(h):
        for i in range(w):
            dx,dy,dz=ray(C,i,j,w,h)
            if dz>=-1e-4: continue
            s=-(C[2]-amp*.5)/dz
            for _ in range(3): x=C[0]+dx*s; y=C[1]+dy*s; hh=amp*_wave(V,x,y,t,3,1.6); s=(hh-C[2])/dz
            x=C[0]+dx*s; y=C[1]+dy*s; e=max(.012,s*.0016); o=oct_ if s<60 else max(3,oct_-2); fd=1/(1+s*s*2e-5)
            h0=_wave(V,x,y,t,o,1.6); nx=-(_wave(V,x+e,y,t,o,1.6)-h0)*amp/e*fd; ny=-(_wave(V,x,y+e,t,o,1.6)-h0)*amp/e*fd; m=1/math.sqrt(nx*nx+ny*ny+1); nx*=m; ny*=m; nz=m
            c=-(dx*nx+dy*ny+dz*nz); c=max(c,.0); F=.02+.98*(1-c)**5; rx=dx+2*c*nx; ry=dy+2*c*ny; rz=abs(dz+2*c*nz); k=rz**.45
            r=F*(sky0[0]*(1-k)+sky1[0]*k); g=F*(sky0[1]*(1-k)+sky1[1]*k); b=F*(sky0[2]*(1-k)+sky1[2]*k); sss=max(0.0,h0-.45)*1.4; r+=deep[0]*(.35+sss); g+=deep[1]*(.35+sss); b+=deep[2]*(.35+sss)
            for q in range(nL):   # lights: x,y,z0,z1,radius,r,g,b   (vertical glowing segments; sphere when z0==z1)
                lx=L[q,0]-x; ly=L[q,1]-y; a=rx*rx+ry*ry; u=(lx*rx+ly*ry)/max(a,1e-6)
                d2=lx*lx+ly*ly; at=1/(1+d2/(L[q,4]*L[q,4]*900)); dif=max(0.0,(lx*nx+ly*ny)/math.sqrt(d2+1)+.12*nz)*at*.018
                sp=0.0
                if u>0:
                    ex=lx-rx*u; ey=ly-ry*u; miss=math.sqrt(ex*ex+ey*ey); zz=hh+rz*u; ov=0.0
                    if zz<L[q,2]: ov=L[q,2]-zz
                    elif zz>L[q,3]: ov=zz-L[q,3]
                    wd=L[q,4]+rough*u; sp=math.exp(-(miss*miss)/(wd*wd))*math.exp(-(ov*ov)/(wd*wd))*(L[q,4]/wd)**.45
                r+=L[q,5]*(F*sp+dif); g+=L[q,6]*(F*sp+dif*.8); b+=L[q,7]*(F*sp+dif*.6)
            f=1-math.exp(-s*fogd); out[j,i,0]=r*(1-f)+fogc[0]*f; out[j,i,1]=g*(1-f)+fogc[1]*f; out[j,i,2]=b*(1-f)+fogc[2]*f; out[j,i,3]=sst(-1e-4,-.0016,dz)
    return out
def ocean(cam,t,amp=.6,deep=(.002,.010,.016),sky0=(.03,.05,.08),sky1=(.004,.008,.02),lights=(),octaves=7,fog=(.02,.03,.05),fogd=.0025,rough=.05,scale=1.0,w=W,h=H):
    """endless water at z=0. lights: list of (x,y,z0,z1,radius,(r,g,b)). Time t may be scaled for calmer seas. RGBA."""
    L=np.array([[*l[:5],*l[5]] for l in lights],np.float64).reshape(-1,8) if len(lights) else np.zeros((1,8)); f3=lambda v:np.array(v,np.float64); a=_ocean(VOL,cam.arr(),int(w*scale),int(h*scale),float(t),float(amp),f3(deep),f3(sky0),f3(sky1),L,len(lights),octaves,f3(fog),float(fogd),float(rough)); a[...,:3]*=a[...,3:]; return cv2.resize(a,(w,h),interpolation=cv2.INTER_CUBIC) if scale!=1 else a
# ---------------------------------------------------------------- sky: nebula, stars, clouds
@nb.njit(parallel=True,**J)
def _nebula(V,C,w,h,t,sc,c0,c1,c2,dens,seed):
    out=np.zeros((h,w,3),np.float32)
    for j in nb.prange(h):
        for i in range(w):
            dx,dy,dz=ray(C,i,j,w,h); x=dx*sc+seed; y=dy*sc+t*.01; z=dz*sc; q=fbm(V,x,y,z,5); r=fbm(V,x+3.1*q+t*.008,y+2.7*q,z+1.7,5); n=fbm(V,x*1.7+3.4*r,y*1.7+2.6*q,z*1.7,7); d=sst(.42,.80,n)*dens; e=sst(.50,.74,r); dk=sst(.40,.62,fbm(V,x*2.6+5*r,y*2.6,z*2.6+9,6)); d*=.25+.75*dk
            for k in range(3): out[j,i,k]=c0[k]+d*(c1[k]*(1-e)+c2[k]*e)+d*d*c2[k]*1.5*q
    return out
def nebula(cam,t=0,sc=1.6,base=(.0010,.0016,.0040),c1=(.012,.030,.085),c2=(.110,.040,.075),dens=1.0,seed=0.0,scale=.5,w=W,h=H):
    f3=lambda v:np.array(v,np.float64); a=_nebula(VOL,cam.arr(),int(w*scale),int(h*scale),float(t),sc,f3(base),f3(c1),f3(c2),dens,float(seed)); return cv2.resize(a,(w,h),interpolation=cv2.INTER_CUBIC)
_ST=None
def stars(cam,t=0,n=9000,bright=1.0,seed=5,w=W,h=H,band=.55):
    """real sky-sphere stars with colour, power-law brightness, subtle twinkle and a milky band"""
    global _ST
    if _ST is None or _ST[0]!=(n,seed,band):
        r=np.random.default_rng(seed); d=r.normal(size=(n,3)); m=r.random(n)<band; d[m]=d[m]*[1,1,.16]; Q=np.array([[.8,.1,.59],[-.3,.9,.25],[-.5,-.4,.77]]); d=d@Q; d/=np.linalg.norm(d,axis=1)[:,None]; b=.018*(r.random(n)+.0025)**-.92; T=r.random(n); c=np.stack([.75+.45*T,.85+.05*np.sin(T*9),1.25-.6*T],1); _ST=((n,seed,band),d,np.minimum(b,6),c,r.random(n)*6.28)
    _,d,b,c,ph=_ST; z=d@cam.f; k=z>.05; x=(d[k]@cam.r)/(z[k]*cam.k); y=(d[k]@cam.u)/(z[k]*cam.k); px=(x+1)/2*w; py=h/2-y*w/2; I=b[k]*bright*(1+.22*np.sin(t*(2+3*np.modf(ph[k]*7)[0])+ph[k])); o=np.zeros((h,w,3),np.float32); splat(o,px,py,np.full(len(px),.62*w/1920),I[:,None]*c[k]); return o
@nb.njit(**J)
def _splat(o,x,y,r,c):
    h,w,_=o.shape
    for q in range(len(x)):
        R=r[q]; e=int(R*3)+1; xi=int(x[q]); yi=int(y[q])
        if xi<-e or yi<-e or xi>=w+e or yi>=h+e: continue
        for j in range(max(0,yi-e),min(h,yi+e+1)):
            for i in range(max(0,xi-e),min(w,xi+e+1)):
                g=math.exp(-((i+.5-x[q])**2+(j+.5-y[q])**2)/(R*R)); o[j,i,0]+=c[q,0]*g; o[j,i,1]+=c[q,1]*g; o[j,i,2]+=c[q,2]*g
def splat(o,x,y,r,c): _splat(o,np.asarray(x,np.float64),np.asarray(y,np.float64),np.asarray(r,np.float64),np.asarray(c,np.float64)); return o
@nb.njit(parallel=True,**J)
def _clouds(V,C,w,h,t,zb,zt,sc,cov,steps,Lp,Lc,amb,ext,wx,wy,maxd):
    out=np.zeros((h,w,4),np.float32)
    for j in nb.prange(h):
        for i in range(w):
            dx,dy,dz=ray(C,i,j,w,h)
            if abs(dz)<1e-5: dz=1e-5
            a=(zb-C[2])/dz; b=(zt-C[2])/dz
            if a>b: a,b=b,a
            a=max(a,.05); b=min(b,maxd)
            if b<=a: continue
            ds=(b-a)/steps; s=a+ds*V[i&63,j&63,int(t*24)&63]; r_=g_=b_=0.0; tr=1.0
            for k in range(steps):
                x=C[0]+dx*s; y=C[1]+dy*s; z=C[2]+dz*s; hh=(z-zb)/(zt-zb); n=fbm(V,x*sc+t*wx,y*sc+t*wy,z*sc*1.5-t*.02,6); d=sst(1-cov,1-cov+.30,n)*sst(0,.18,hh)*sst(1.0,.55,hh)
                if d>.002:
                    lx=Lp[0]-x; ly=Lp[1]-y; lz=Lp[2]-z
                    if Lp[3]>0: lz=0.0        # vertical line light (the pillar)
                    D=math.sqrt(lx*lx+ly*ly+lz*lz)+1e-3; q=.55/sc; n1=fbm(V,(x+lx/D*q)*sc+t*wx,(y+ly/D*q)*sc+t*wy,(z+lz/D*q)*sc*1.5-t*.02,4); sh=math.exp(-3.2*max(0.0,n1-(1-cov))*4); I=sh/(1+(D/Lp[4])**2)
                    e=1-math.exp(-d*ds*ext); r_+=tr*e*(Lc[0]*I+amb[0]*(.3+.7*hh)); g_+=tr*e*(Lc[1]*I+amb[1]*(.3+.7*hh)); b_+=tr*e*(Lc[2]*I+amb[2]*(.3+.7*hh)); tr*=1-e
                    if tr<.015: break
                s+=ds
            fd=math.exp(-a/maxd*2.2); out[j,i,0]=r_*fd; out[j,i,1]=g_*fd; out[j,i,2]=b_*fd; out[j,i,3]=(1-tr)*fd
    return out
def clouds(cam,t,zb,zt,sc=.12,cover=.55,light=(0,0,0),line=True,reach=12.0,col=(3.0,1.3,.45),amb=(.02,.03,.06),ext=.9,wind=(.05,.02),steps=34,maxd=160.0,scale=.4,w=W,h=H):
    """volumetric cloud slab between heights zb and zt, lit by a point or (line=True) by the pillar. RGBA"""
    a=_clouds(VOL,cam.arr(),int(w*scale),int(h*scale),float(t),float(zb),float(zt),float(sc),float(cover),steps,np.array([*light,1.0 if line else 0.0,reach]),np.array(col,float),np.array(amb,float),float(ext),float(wind[0]),float(wind[1]),float(maxd)); return cv2.resize(cv2.GaussianBlur(a,(0,0),.8),(w,h),interpolation=cv2.INTER_CUBIC)
# ---------------------------------------------------------------- particles
def embers(t,n=500,seed=1,cam=None,box=((-6,6),(-6,6),(-1,8)),rise=.9,swirl=.6,size=.012,col=(3.2,1.1,.22),life=5.0,shutter=1/48,w=W,h=H,attract=None):
    """sparks in 3D (needs cam) with motion blur streaks; additive RGB"""
    r=np.random.default_rng(seed); u=r.random((n,6)); L=life*(.5+u[:,3]); o=np.zeros((h,w,3),np.float32); X=[]
    for tt in (t-shutter/2,t,t+shutter/2):
        a=((tt/L+u[:,4])%1); p=np.stack([box[k][0]+(box[k][1]-box[k][0])*u[:,k] for k in range(3)],1); ph=u[:,5]*6.28; s_=tt*(.6+u[:,3]); p[:,0]+=swirl*(np.sin(s_*1.7+ph)+.5*np.sin(s_*3.9+ph*3))*.5; p[:,1]+=swirl*np.cos(s_*1.3+ph*2)*.5; p[:,2]+=rise*(a-.5)*L; X.append(p)
    a=((t/L+u[:,4])%1); I=np.sin(np.pi*a)**.7*(.35+1.5*u[:,5]**3)*(.7+.3*np.sin(t*23*(.5+u[:,3])+u[:,5]*40)); q=[(p-cam.pos) for p in X]; z=q[1]@cam.f; k=z>.15
    for f_ in np.linspace(0,1,5):
        p=q[0]*(1-f_)+q[2]*f_; zz=np.maximum(p@cam.f,.1); x=((p@cam.r)/(zz*cam.k)+1)/2*w; y=h/2-(p@cam.u)/(zz*cam.k)*w/2; rad=np.clip(size/(zz*cam.k)*w/2,.55,26); fade=np.minimum(1,(1.2/rad)**0+0)*np.minimum(1,(size/(zz*cam.k)*w/2/.55))**2; splat(o,x[k],y[k],rad[k],(I*fade/5)[k,None]*np.array(col)*np.minimum(1,6/rad[k,None]))
    return o
def dust(t,n=300,seed=2,col=(.5,.42,.32),size=(1.0,5.0),drift=(12,-6),alpha=.10,w=W,h=H):
    """out-of-focus floating motes in screen space; additive RGB"""
    r=np.random.default_rng(seed); u=r.random((n,6)); x=(u[:,0]*w*1.2+t*drift[0]*(.4+u[:,2]*1.4)+18*np.sin(t*.5+u[:,3]*6.28))%(w*1.2)-w*.1; y=(u[:,1]*h*1.2+t*drift[1]*(.4+u[:,2]*1.4)+14*np.sin(t*.4+u[:,4]*6.28))%(h*1.2)-h*.1; R=size[0]+(size[1]-size[0])*u[:,2]**3; I=alpha*(.3+.7*u[:,5])*(.6+.4*np.sin(t*1.2+u[:,3]*20))/np.maximum(1,R/2); return splat(np.zeros((h,w,3),np.float32),x,y,R,I[:,None]*np.array(col))
# ---------------------------------------------------------------- layers and lens
def load(path):
    """RGBA float32 linear premultiplied from .exr (Blender) or sRGB .png"""
    if path.endswith('.exr'):
        import OpenEXR
        with OpenEXR.File(path) as f: ch=f.channels(); k=next((k for k in ('RGBA','RGB') if k in ch),None); a=np.array(ch[k].pixels if k else np.dstack([ch[c].pixels for c in 'RGBA' if c in ch]),np.float32)
        if a.shape[2]==3: a=np.dstack([a,np.ones(a.shape[:2],np.float32)])
        return np.nan_to_num(np.clip(a,0,200))
    a=cv2.imread(path,cv2.IMREAD_UNCHANGED); 
    if a is None: raise FileNotFoundError(path)
    a=a.astype(np.float32)/(65535 if a.dtype==np.uint16 else 255); a=np.dstack([a[...,2],a[...,1],a[...,0],a[...,3] if a.ndim==3 and a.shape[2]==4 else np.ones(a.shape[:2],np.float32)]); a[...,:3]=np.where(a[...,:3]<.04045,a[...,:3]/12.92,((a[...,:3]+.055)/1.055)**2.4)*a[...,3:]; return a
def place(L,scale=1.0,dx=0.0,dy=0.0,rot=0.0,w=W,h=H,pivot=None,blur=0.0):
    """put a layer in frame: scale 1 = layer width fills the frame width. dx,dy in output pixels (subpixel smooth). pivot in layer 0..1"""
    lh,lw=L.shape[:2]; s=scale*w/lw; px,py=((pivot or (.5,.5))[0]*lw,(pivot or (.5,.5))[1]*lh); a=math.radians(rot); c,q=math.cos(a)*s,math.sin(a)*s; tx=w/2+dx+(px-lw/2)*w/lw-c*px+q*py; ty=h/2+dy+(py-lh/2)*w/lw-q*px-c*py; o=cv2.warpAffine(L,np.array([[c,-q,tx],[q,c,ty]],np.float32),(w,h),flags=cv2.INTER_AREA if s<.6 else cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT); o=np.maximum(o,0); return cv2.GaussianBlur(o,(0,0),blur) if blur>0 else o
def parallax(L,Z,cam_dx=0.0,cam_dy=0.0,push=0.0,focus=None,lens=50.0):
    """true depth parallax for one rendered image. Z=depth map in metres (from kit.depth_pass, any size), camera offsets in metres, push = metres moved forward"""
    h,w=L.shape[:2]; z=cv2.resize(np.where(np.isfinite(Z),Z,1e4).astype(np.float32),(w,h),interpolation=cv2.INTER_LINEAR); f=lens/36*w; z=cv2.GaussianBlur(cv2.erode(z,np.ones((5,5))),(0,0),2.0); F=focus or float(np.median(z[z<9e3])); zz=np.maximum(z-push,.05); k=zz/z; g=np.meshgrid(np.arange(w,dtype=np.float32),np.arange(h,dtype=np.float32)); mx=(g[0]-w/2)*k+w/2+f*cam_dx*(1/z-1/F); my=(g[1]-h/2)*k+h/2-f*cam_dy*(1/z-1/F); return cv2.remap(L,mx.astype(np.float32),my.astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
def over(bg,L,gain=1.0,opacity=1.0): return bg*(1-L[...,3:]*opacity)+L[...,:3]*gain*opacity
def tint(L,c): o=L.copy(); o[...,:3]*=np.array(c,np.float32); return o
def fbm2(w,h,sc,t=0,seed=0,oct_=5,drift=(0,0)): return _f2(VOL,w,h,sc,float(t),float(seed),oct_,float(drift[0]),float(drift[1]))
@nb.njit(parallel=True,**J)
def _f2(V,w,h,sc,t,seed,o,ax,ay):
    r=np.zeros((h,w),np.float32)
    for j in nb.prange(h):
        for i in range(w): r[j,i]=fbm(V,i/w*sc+seed+ax*t,j/w*sc+ay*t,t*.15+seed*1.7,o)
    return r
def fog(bg,t,col,amount=.35,sc=3.0,drift=(.05,.01),seed=0,mask=None):
    """drifting mist over the image; mask HxW 0..1"""
    h,w=bg.shape[:2]; n=cv2.resize(fbm2(w//4,h//4,sc,t,seed,6,drift),(w,h),interpolation=cv2.INTER_CUBIC); a=np.clip((n-.32)*2.0,0,1)*amount; a=a if mask is None else a*mask; return bg*(1-a[...,None])+a[...,None]*np.array(col,np.float32)
def flicker(t,seed=0,amt=.12): return 1+amt*(.6*math.sin(t*7.3+seed)+.5*math.sin(t*12.7+seed*2.1)+.4*math.sin(t*19.1+seed*.7)*math.sin(t*3.1))/1.5
def haze(img,t,amount=2.5,sc=9.0,rise=1.6,mask=None):
    """heat shimmer"""
    h,w=img.shape[:2]; a=cv2.resize(fbm2(w//4,h//4,sc,t,3,3,(0,rise)),(w,h))-.5; b=cv2.resize(fbm2(w//4,h//4,sc,t,17,3,(0,rise)),(w,h))-.5; m=1.0 if mask is None else mask; g=np.meshgrid(np.arange(w,dtype=np.float32),np.arange(h,dtype=np.float32)); return cv2.remap(img,(g[0]+a*amount*4*m).astype(np.float32),(g[1]+b*amount*4*m).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
def rays(img,cx,cy,strength=.35,length=.55,thresh=1.0,col=None):
    """volumetric light shafts radiating from pixel (cx,cy)"""
    h,w=img.shape[:2]; s=cv2.resize(np.maximum(img-thresh,0),(w//4,h//4),interpolation=cv2.INTER_AREA); s=np.minimum(s,8); c=(cx/4,cy/4); o=s.copy(); k=length
    for _ in range(6): M=np.array([[1+k*.5,0,-c[0]*k*.5],[0,1+k*.5,-c[1]*k*.5]],np.float32); o=(o+cv2.warpAffine(o,M,(w//4,h//4),flags=cv2.INTER_LINEAR))*.5; k*=.5
    o=cv2.resize(o,(w,h),interpolation=cv2.INTER_CUBIC); return img+np.maximum(o,0)*strength*(1 if col is None else np.array(col,np.float32))
def bloom(img,amount=.10,thresh=.8,sizes=(4,12,36,110),anam=.0):
    h,w=img.shape[:2]; b=np.minimum(np.maximum(img-thresh,0),30); o=np.zeros_like(img); q=cv2.resize(b,(w//2,h//2),interpolation=cv2.INTER_AREA)
    for s in sizes:
        d=max(1,int(s/8)); g=cv2.resize(q,(max(2,w//2//d),max(2,h//2//d)),interpolation=cv2.INTER_AREA); g=cv2.GaussianBlur(g,(0,0),s/2/d); o+=cv2.resize(g,(w,h),interpolation=cv2.INTER_CUBIC)/len(sizes)
    if anam: g=cv2.resize(b,(w//8,h//4),interpolation=cv2.INTER_AREA); g=cv2.GaussianBlur(g,(0,0),sigmaX=w/60,sigmaY=.7); o+=cv2.resize(g,(w,h))*anam*np.array([.8,.9,1.2],np.float32)
    return img+np.maximum(o,0)*amount*4
_V={}
def grade(img,t=0,exposure=0.0,contrast=1.08,sat=1.06,lift=(0,0,0),gain=(1,1,1),vignette=.32,grain=.022,ca=.0008,black=.0):
    """final look: lens, filmic tone curve, grade, vignette, grain -> uint8 sRGB"""
    h,w=img.shape[:2]; x=img*(2.0**exposure)*np.array(gain,np.float32)+np.array(lift,np.float32)
    if ca: 
        for ch,s in ((0,1+ca),(2,1-ca)): x[...,ch]=cv2.warpAffine(np.ascontiguousarray(x[...,ch]),np.array([[s,0,w/2*(1-s)],[0,s,h/2*(1-s)]],np.float32),(w,h),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
    if vignette:
        k=(w,h)
        if k not in _V: g=np.meshgrid(np.linspace(-1,1,w),np.linspace(-1,1,h)*.62); _V[k]=np.clip((g[0]**2+g[1]**2)/1.38,0,1).astype(np.float32)[...,None]
        x=x*(1-vignette*_V[k]**1.3)
    x=np.maximum(x,0); m=x@np.array([.2126,.7152,.0722],np.float32); mx=x.max(2)
    des=np.clip((mx-1.2)/9,0,.80)[...,None]; x=x*(1-des)+mx[...,None]*des        # highlights go to white like film
    a=.22;b_=.30;c=.10;d=.20;e=.01;f=.30; F=lambda v:((v*(a*v+c*b_)+d*e)/(v*(a*v+b_)+d*f))-e/f; y=F(x*2.2)/F(11.2); y=np.clip(y,0,1)
    y=np.where(y<.0031308,y*12.92,1.055*np.power(np.maximum(y,1e-8),1/2.4)-.055); l=(y@np.array([.2126,.7152,.0722],np.float32))[...,None]; y=l+(y-l)*sat; y=np.clip(y,0,1); s_=y*y*(3-2*y); y=y+(s_-y)*(contrast-1)*2.4+black
    if grain: r=np.random.default_rng(int(t*24)*7919+13); n=cv2.GaussianBlur(r.normal(0,1,(h,w)).astype(np.float32),(0,0),.75)*1.7; y=y+n[...,None]*grain*(.35+.65*(1-np.abs(2*l-1)))
    return (np.clip(y,0,1)*255+.5).astype(np.uint8)
def ease(u): u=min(1,max(0,u)); return u*u*u*(u*(6*u-15)+10)
def drift(t,amt=1.0,seed=0): return amt*(math.sin(t*.53+seed)+.6*math.sin(t*.91+seed*2.3)+.3*math.sin(t*1.7+seed*.7)),amt*(math.sin(t*.47+seed*1.9)+.6*math.sin(t*1.03+seed)+.3*math.sin(t*1.9+seed*3))
def save(path,img8): cv2.imwrite(path,img8[...,::-1])
