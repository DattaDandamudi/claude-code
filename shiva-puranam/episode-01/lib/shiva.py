"""Shiva, the hero character. build(...) returns the posed Human."""
from kit import *; from props import *
FACE={'head/head-oval':.55,'head/head-scale-horiz-decr':.25,'head/head-scale-vert-incr':.25,'chin/chin-width-incr':.25,'chin/chin-prominent-incr':.3,'chin/chin-bones-incr':.45,'chin/chin-jaw-drop-incr':.15,'nose/nose-greek-incr':.35,'nose/nose-hump-incr':.18,'nose/nose-width2-decr':.35,'nose/nose-width3-decr':.35,'nose/nose-point-width-decr':.3,'nose/nose-scale-depth-incr':.2,'nose/nose-scale-vert-incr':.2,'mouth/mouth-scale-horiz-incr':.12,'mouth/mouth-upperlip-volume-decr':.10,'mouth/mouth-cupidsbow-incr':.35,'cheek/x:cheek-bones-incr':.55,'cheek/x:cheek-volume-decr':.35,'eyes/x:eye-scale-incr':.28,'eyes/x:eye-corner2-up':.35,'eyes/x:eye-height2-decr':.1,'eyebrows/eyebrows-trans-down':.2,'forehead/forehead-scale-vert-incr':.2,'neck/neck-scale-horiz-incr':.35,'torso/torso-vshape-incr':.55,'torso/torso-muscle-pectoral-incr':.45,'torso/torso-muscle-dorsi-incr':.5,'arms/x:upperarm-shoulder-muscle-incr':.55,'arms/x:upperarm-muscle-incr':.4,'arms/x:lowerarm-muscle-incr':.4}
def eyes_closed(a):
    d={}
    for s_ in ('left','right'):
        for e,w in (('caucasian',.45),('african',.35),('asian',.2)): d[f'expression/units/{e}/eye-{s_}-closure']=a*w
    return d
def scalp_mask(R,line=.838):
    x,y,z=R[:,0],R[:,1],R[:,2]; hl=np.maximum(line-1.15*np.maximum(0,y+.108)-.9*np.maximum(0,np.abs(x)-.045)*(y<-.06),.688); ear=(np.abs(x)>.068)&(y>-.062)&(y<.012)&(z<.772); return (z>hl)&~ear&(y>-.118)
def scalp_roots(h,body,n,rng):
    V=h.norm(h.V0[h.ids]); X=np.array([v.co for v in body.data.vertices]); F=[tuple(p.vertices) for p in body.data.polygons]; m=scalp_mask(V); f=[a for a in F if all(m[list(a)])]; q=np.array([a if len(a)==4 else (*a,a[-1]) for a in f]); A=X[q]; ar=np.linalg.norm(np.cross(A[:,2]-A[:,0],A[:,3]-A[:,1]),axis=1); i=rng.choice(len(q),n,p=ar/ar.sum()); u,v=rng.random((2,n,1)); w=lambda B:(B[:,0]*(1-u)+B[:,1]*u)*(1-v)+(B[:,3]*(1-u)+B[:,2]*u)*v; nn=np.cross(A[i][:,2]-A[i][:,0],A[i][:,3]-A[i][:,1]); return w(A[i]),w(V[q][i]),nn/np.linalg.norm(nn,axis=1)[:,None]
def jata(h,body,bvh,rng,mat,up=120,down=70,wind=(0,0,0),length=.50,detail=1.0,bun=1.0):
    """piled matted locks (jatajuta) plus long locks over shoulders and back"""
    H=h.R['head']; w=lambda p:H@h.denorm(np.asarray(p,float))+h.T['head']; top=np.array([0,-.012,.925]); G=[]
    r,r0,n=scalp_roots(h,body,up,rng); 
    for a,b,nn in zip(r,r0,n):
        th=math.atan2(b[1]-top[1],b[0]); e=rng.uniform(0,1); turns=rng.uniform(.8,1.6)*2*np.pi; p=[a,a+nn*.010]
        q0=b.copy()
        for t in (.35,.7,1.0): q=q0*(1-t)+np.array([.036*math.cos(th),top[1]+.036*math.sin(th),.942])*t; rel=q-np.array([0,-.03,.80]); q=q+rel/np.linalg.norm(rel)*(.016*math.sin(np.pi*min(t,.95))+.012+.008*rng.random()); p.append(w(q))
        base=.945+.018*e; tp=base+.115*bun*rng.uniform(.55,1.0)
        for t in np.linspace(0,1,14)[1:]: an=th+turns*t; rad=(.040+.030*math.sin(np.pi*min(1,t*1.05)*.9+.25))*(1-.45*t**3)*rng.uniform(.93,1.07); p.append(w([rad*math.cos(an),top[1]+.010+rad*math.sin(an),base+(tp-base)*t]))
        G.append(resample(p,40))
    a=matted_locks('jata_up',G,.0078,mat,rng,per=int(120*detail),k=46,twist=9,frizz=.22,strand=.00026,taper=.75); G=[]
    r,r0,n=scalp_roots(h,body,down*5,rng); keep=[i for i in range(len(r)) if r0[i][1]>-.055 and r0[i][2]<.83][:down]; wd=np.asarray(wind,float)
    for i in keep:
        a_,b,nn=r[i],r0[i],n[i]; sd=np.sign(b[0]) or 1; front=b[1]<-.012 and rng.random()<.8; L=length*rng.uniform(.65,1.15); pts=[a_,a_+nn*.02+np.array([0,.004,.006])]; c=pts[-1].copy(); vel=nn*.5+np.array([sd*.25,-.15 if front else .35,-.4]); N=16
        for k in range(N):
            t=(k+1)/N; g=np.array([sd*(.30 if t<.35 else -.02),(-.35 if front else .16)*(t<.5),-1.0]); vel=vel*.62+(g+wd*t*2.2+rng.normal(0,.13,3))*.38; c=c+vel/np.linalg.norm(vel)*L/N; pts.append(c.copy())
        p=drape(bvh,np.array(pts[2:]),.010+.030*rng.random()**1.5,2); G.append(resample(np.r_[np.array(pts[:2]),p],40))
    matted_locks('jata_down',G,.0072,mat,rng,per=int(110*detail),k=54,twist=11,frizz=.30,strand=.00025,taper=.45)
    r,r0,n=scalp_roots(h,body,int(9000*detail),rng); C=[]   # fine combed hair hugging the scalp + flyaways
    for a_,b,nn in zip(r,r0,n):
        t=(top-b); t=t-(t@nn)*nn; t/=np.linalg.norm(t)+1e-9; t=H@t; L=rng.uniform(.03,.06); s_=np.linspace(0,1,7)[:,None]; C.append(a_+t*L*s_+nn*(.0035*np.sin(np.pi*s_*.5)+.001)+np.cumsum(rng.normal(0,.0006,(7,3)),0)*(s_>0))
    strands('scalp',np.array(C),.00022,mat); r,r0,n=scalp_roots(h,body,int(700*detail),rng); s_=np.linspace(0,1,12)[None,:,None]; d=n+rng.normal(0,.5,n.shape)+np.array([0,0,.4])+wd; C=r[:,None]+d[:,None]*rng.uniform(.012,.045,(len(r),1,1))*s_+np.cumsum(rng.normal(0,.0022,(len(r),12,3)),1)*(s_>0); strands('fly',C,.00008,mat)
def brows(h,body,mat,rng,n=900,thick=1.0,z=.7475,length=.0095,arch=.006,beard=None):
    V=h.V0[h.ids]; X=np.array([v.co for v in body.data.vertices]); from scipy.spatial import cKDTree; bv=surface(body); H=h.R['head']; out=[]
    for sd in (-1,1):
        t=rng.random(n//2)**.85; x=sd*(.0125+.040*t); zz=z+arch*np.sin(np.pi*np.minimum(1,t*1.15)*.62)*1.6-.004*t**3+rng.normal(0,.0019*thick,n//2)*(1.1-.75*t)
        for xi,zi,ti in zip(x,zz,t):
            o=Vector(H@h.denorm(np.array([xi,-.30,zi]))+h.T['head']); d=Vector(H@np.array([0,1,0])); c,nn,_,_=bv.ray_cast(o,d)
            if c is None: continue
            g=H@np.array([sd*(.55+.5*ti),-.15,.55*(1-ti*1.5)]); g=g/np.linalg.norm(g); s_=np.linspace(0,1,6)[:,None]; L=length*rng.uniform(.7,1.15)*(1.05-.4*ti); out.append(np.array(c)+g*L*s_+np.array(nn)*(.0014*np.sin(np.pi*s_*.8)+.0002)+np.cumsum(rng.normal(0,.00025,(6,3)),0)*(s_>0))
    return strands('brows',np.array(out),.00011,mat,tip=.15)
def tiger_mat():
    m=M('tiger'); h=m.n('ShaderNodeBsdfHairPrincipled'); h.parametrization='COLOR'; h.inputs['Roughness'].default_value=.45; m.l(h,0,m.o,0); tc=m.n('ShaderNodeTexCoord'); w=m.n('ShaderNodeTexWave',{'bands_direction':'DIAGONAL'},Scale=4.2,Distortion=14.0,Detail=3.0); w.inputs['Detail Scale'].default_value=1.7; m.l(tc,'Object',w,'Vector'); n=m.n('ShaderNodeTexNoise',Scale=14,Detail=3); m.l(tc,'Object',n,'Vector'); c=m.mix(n.outputs[0],(.42,.17,.035),(.66,.36,.11)); c=m.mix(m.ramp(w.outputs[1],[(.60,0),(.70,1)]),c,(.012,.008,.006)); m.t.links.new(c,h.inputs['Color']); return m.m
def build(pose=None,ash=.62,closed=0.0,smile=.12,detail=1.0,hair=True,ornaments=True,skirt=True,snake=True,wind=(0,0,0),subsurf=2,seed=7,arms4=False,targets=None,eye_glow=0,skin_kw=None,down=110,length=.56,hide_to=-.30):
    """pose(h) receives the Human before meshing. closed 0..1 eyelids. detail scales strand counts (.4 for wide shots)."""
    rng=np.random.default_rng(seed); T=dict(FACE); T.update(eyes_closed(closed)); 
    for e,w in (('caucasian',.45),('african',.35),('asian',.2)): T[f'expression/units/{e}/mouth-corner-puller']=smile*w
    T.update(targets or {}); h=Human(muscle=.97,weight=.27,ideal=1.0,ethnic=(.55,.30,.15),targets=T)
    if pose: pose(h)
    k=dict(ash=ash,base=(.33,.215,.165),ash_col=(.60,.615,.66),tint=(.045,.10,.30)); k.update(skin_kw or {}); sk=skin('shiva_skin',**k); b=add_body(h,sk,'shiva',subsurf); h.body=b; h.bvh=bv=surface(b)
    im=iris_mat('iris',(.13,.06,.02),eye_glow)
    for s_ in 'LR': add_eye(h,s_,im)
    hm=hair_mat('jata_hair',(.014,.0075,.0045),.36,.16); dark=hair_mat('brow_hair',(.012,.007,.005),.35); brows(h,b,dark,rng,thick=1.05); lash(h,b,dark,rng)
    if hair: jata(h,b,bv,rng,hm,down=down,detail=detail,wind=wind,length=length)
    if ornaments:
        rm=rudraksha_mat(); mala(h,bv,.0062,.30,.092,mat=rm); mala(h,bv,.0048,.20,.080,yo=-.004,mat=rm)
        for s_ in 'LR': ring_on(h,'upperarm01.'+s_,'lowerarm01.'+s_,.52,bv,.0065,rm); ring_on(h,'lowerarm01.'+s_,'wrist.'+s_,.86,bv,.0055,rm); ring_on(h,'lowerarm01.'+s_,'wrist.'+s_,.80,bv,.0055,rm)
        H=h.R['head']; tw=lambda p:H@h.denorm(np.asarray(p,float))+h.T['head']; crescent(tw((.050,-.075,.990)),.034,rot=(Matrix(H)@Matrix.Rotation(math.radians(-28),3,'Y')@Matrix.Rotation(math.radians(8),3,'X')).to_euler())
        gm=gold('kundala',(.80,.52,.20),.25)
        for sd in (-1,1): c=tw((sd*.0755,-.022,.674)); tube('kundala',[c+H@np.array([sd*.004,.017*math.cos(a),.017*math.sin(a)-.004]) for a in np.linspace(0,2*np.pi,20,endpoint=False)],.0028,gm,10,True)
    if snake:
        nb=h.P('neck01'); S_=[]; 
        for t in np.linspace(0,1,40): a=np.pi*.62+t*2*np.pi*1.28; rr=.088+.012*t; S_.append(nb+np.array([rr*math.sin(a),.012-rr*math.cos(a)*.92,.035-.030*t-.045*max(0,math.cos(a))]))
        S_=drape(bv,S_,.0165,3); e=S_[-1]; rise=[e+np.array([.030,-.02,.012]),e+np.array([.055,-.045,.050]),e+np.array([.060,-.052,.095]),e+np.array([.058,-.072,.128]),e+np.array([.054,-.108,.136])]; cobra(np.r_[S_,rise],.0150)
    if skirt:
        V,F,uv=h.mesh(('helper-skirt',),lambda R:R[:,2]>hide_to); a=np.arctan2(V[:,0],-V[:,1]); lo=np.clip((V[:,2].max()-V[:,2])/.45,0,1); wv=(np.sin(a*9+2.1*np.sin(a*2)+lo*1.5)+.6*np.sin(a*17+1.3+lo*2)+.4*np.sin(a*5-1))*.0125*lo**.8; cc=V.mean(0); rd=(V-cc)*np.array([1,1,0]); rd/=np.linalg.norm(rd,axis=1)[:,None]+1e-9; V=V+rd*wv[:,None]; V[:,2]+=(.030*np.sin(a*3+.8)+.022*np.sin(a*7))*lo**3; f=cloth('hide',(.30,.13,.04),.9,.2); o=mesh('hide',V,F,f,True,2); fuzz_on(o,tiger_mat(),int(90000*detail),.016,.00030,rng,'tiger',lean=(0,0,-1),leanw=.72,jitter=.12,curl=.10)
    h.rng=rng; return h
def lash(h,b,mat,rng):
    for g,L,n in (('eyelashes-1',.0085,9),('eyelashes-2',.0048,7)):
        for side in 'lr':
            ids=h._grp(f'helper-{side}-{g}') if f'helper-{side}-{g}' in h.nm else []; 
            if not len(ids): continue
            X=h.verts()[ids]; V0=h.V0[ids]; c,r,gz=h.eye(side.upper()); D=X-c; d=np.linalg.norm(D,axis=1); near=d<np.percentile(d,45); far=X[~near]; 
            if near.sum()<4: continue
            from scipy.spatial import cKDTree; k=cKDTree(far); C=[]; O=X[near]; o=np.argsort(O[:,0]); O=O[o]
            for t in rng.random(n*22)*(len(O)-1):
                i=int(t); q=O[i]*(1-(t-i))+O[i+1]*(t-i); _,j=k.query(q); dr=far[j]-q; s_=np.linspace(0,1,5)[:,None]; C.append(q+dr*s_*rng.uniform(.7,1.0)+rng.normal(0,.0003,3)*s_)
            strands('lash',np.array(C),.00009,mat,tip=.1)
