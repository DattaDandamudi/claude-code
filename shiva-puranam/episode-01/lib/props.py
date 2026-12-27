"""Sacred props and ornaments: trishula, damaru, serpent, rudraksha, crescent, kundala, bangles."""
from kit import *
def frame(pts):
    p=np.asarray(pts,float); T=np.gradient(p,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; u=np.cross(T[0],[.2,.1,1]); u/=np.linalg.norm(u); U=[u]
    for i in range(1,len(p)): v=U[-1]-(U[-1]@T[i])*T[i]; U.append(v/np.linalg.norm(v))
    U=np.array(U); return p,T,U,np.cross(T,U)
def sweep(name,pts,rx,ry,mat,seg=24,up=None,subsurf=0):
    """elliptical sweep with per-point radii rx (sideways) and ry; up = fixed normal reference direction"""
    p,T,U,V=frame(pts)
    if up is not None: V=np.asarray(up,float)-(T@np.asarray(up,float))[:,None]*T; V/=np.linalg.norm(V,axis=1)[:,None]; U=np.cross(V,T)
    a=np.linspace(0,2*np.pi,seg,endpoint=False); rx=np.broadcast_to(rx,len(p)); ry=np.broadcast_to(ry,len(p)); X=p[:,None]+rx[:,None,None]*np.cos(a)[None,:,None]*U[:,None]+ry[:,None,None]*np.sin(a)[None,:,None]*V[:,None]; n=len(p); F=[(i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j) for i in range(n-1) for j in range(seg)]+[tuple(range(seg))[::-1],tuple((n-1)*seg+j for j in range(seg))]
    uv=[]
    for f in F: uv+=[((k%seg)/seg,(k//seg)/n) for k in f]
    o=mesh(name,X.reshape(-1,3),F,mat,True,subsurf); ar=o.data.attributes.new('sc','FLOAT2','CORNER'); ar.data.foreach_set('vector',np.array(uv,np.float32).ravel()); return o
def scale_mat(name='snake',c1=(.022,.020,.014),c2=(.20,.15,.07),u=22,v=235):
    m=M(name); at=m.t.nodes.new('ShaderNodeAttribute'); at.attribute_name='sc'; mp=m.n('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(u,v,1); m.t.links.new(at.outputs['Vector'],mp.inputs[0]); br=m.n('ShaderNodeTexVoronoi',{'voronoi_dimensions':'2D','distance':'MANHATTAN'},Scale=1.0,Randomness=.55); m.l(mp,0,br,'Vector'); sp=m.n('ShaderNodeSeparateXYZ'); m.t.links.new(at.outputs['Vector'],sp.inputs[0]); n=m.n('ShaderNodeTexNoise',Scale=22,Detail=4); band=m.ramp(m.math('ADD',m.math('MULTIPLY',m.math('SINE',m.math('MULTIPLY',sp.outputs[1],140.0)),.25),n.outputs[0]),[(.42,0),(.62,1)]); c=m.mix(band,c1,c2); c=m.mix(m.ramp(br.outputs[0],[(.35,0),(.62,1)]),c,tuple(x*.2 for x in c1)); m.t.links.new(c,m.b.inputs['Base Color']); m.set(Roughness=.3,Coat_Weight=.35,Coat_Roughness=.2); m.t.links.new(m.bump(m.math('SUBTRACT',1.0,br.outputs[0]),.7,.0016),m.b.inputs['Normal']); return m.m
def cobra(pts,r=.015,mat=None,hood=True,eye=None):
    """serpent along pts (tail -> head). The last part of the path should rise; the head looks along the last segment."""
    p=resample(pts,170); t=np.linspace(0,1,170); rr=r*np.clip(t*7,.12,1)*(1-.28*np.clip((t-.8)/.2,0,1)); rx=rr.copy(); ry=rr.copy()
    if hood: b=np.exp(-((t-.90)/.042)**2); rx=rx*(1+2.3*b); ry=ry*(1-.45*b)
    hd=np.exp(-((t-.985)/.016)**2); rx*=1+.42*hd; ry*=1+.05*hd; e=np.clip((1-t)/.012,0,1)**.5; rx*=np.maximum(e,.12); ry*=np.maximum(e,.12); mat=mat or scale_mat(); d=np.asarray(pts[-1],float)-np.asarray(pts[-2],float); d/=np.linalg.norm(d)
    o=sweep('cobra',p,rx,ry,mat,seg=28,up=None if not hood else tuple(np.cross(np.cross(d,[0,0,1]),d)),subsurf=1); _,T,_,_=frame(p); hp=p[int(170*.982)]; T=T[int(170*.982)]; up=np.cross(np.cross(T,[0,0,1]),T); up/=np.linalg.norm(up); sd=np.cross(T,up); em=eye or M('snake_eye').set(Base_Color=(.35,.12,.01),Roughness=.05,Coat_Weight=1.0).m
    for s_ in (-1,1): sphere(hp+sd*s_*r*.86+up*r*.38,r*.17,em,16)
    return o
_bead=None
def rudraksha_mat():
    m=M('rudraksha'); n=m.n('ShaderNodeTexVoronoi',{'feature':'SMOOTH_F1'},Scale=5); n2=m.n('ShaderNodeTexNoise',Scale=9,Detail=6); tc=m.n('ShaderNodeTexCoord'); m.l(tc,'Object',n,'Vector'); m.l(tc,'Object',n2,'Vector'); f=m.math('ADD',n.outputs[0],m.math('MULTIPLY',n2.outputs[0],.5)); m.t.links.new(m.mix(m.ramp(f,[(.35,0),(.8,1)]),(.055,.017,.008),(.23,.085,.035)),m.b.inputs['Base Color']); m.set(Roughness=.5); m.t.links.new(m.bump(f,.9,.12),m.b.inputs['Normal']); return m.m
def beads(pts,r,mat=None,name='mala',jitter=.06,rng=None,closed=True):
    """string of rudraksha beads along a path, real displaced geometry, instanced"""
    global _bead; rng=rng or np.random.default_rng(3); mat=mat or rudraksha_mat()
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=4,radius=1)
    for v in bm.verts: a=math.atan2(v.co.y,v.co.x); v.co*=1-.16*abs(math.cos(2.5*a))**8*(1-abs(v.co.z)**4)+.055*math.sin(11*v.co.x+3*v.co.z)*math.sin(13*v.co.y)*math.sin(12*v.co.z+1)
    me=bpy.data.meshes.new('bead'); bm.to_mesh(me); bm.free(); me.shade_smooth(); me.materials.append(mat); p=np.asarray(pts,float); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; n=max(2,int(d[-1]/(r*1.92))); t=np.linspace(0,d[-1],n,endpoint=not closed); q=np.stack([np.interp(t,d,p[:,i]) for i in range(3)],1); T=np.gradient(q,axis=0)
    for a,tt in zip(q,T): o=link(bpy.data.objects.new(name,me)); o.location=a; o.scale=(r*rng.uniform(.93,1.05),)*3; o.rotation_euler=(Vector(tt).to_track_quat('Z','Y').to_matrix()@Matrix.Rotation(rng.uniform(0,6.28),3,'Z')).to_euler()
    return q
def mala(h,bvh,r=.0055,drop=.24,width=.085,gap=None,yo=0,name='mala',mat=None,rng=None,z0=None):
    """garland hanging from the neck, resting on chest and shoulders"""
    nb=h.P('neck01'); t=np.linspace(0,2*np.pi,160,endpoint=False); x=width*np.sin(t); f=(1+np.cos(t))/2; z=nb[2]+.025-(drop+.03)*f**1.5; y=nb[1]+.055-.21*f**.55+yo; p=np.stack([nb[0]+x,y,z],1); p=drape(bvh,p,gap or r*1.02,3)
    for _ in range(3): p=(np.roll(p,1,0)+2*p+np.roll(p,-1,0))/4; p=drape(bvh,p,gap or r*1.02,1)
    return beads(np.r_[p,p[:1]],r,mat,name,rng=rng)
def ring_on(h,bone,child,at,bvh,r,mat=None,kind='beads',tilt=0,gap=None):
    """bead or metal band round a limb at fraction `at` between two joints"""
    a,b=h.P(bone),h.P(child); c=a+(b-a)*at; d=(b-a)/np.linalg.norm(b-a); u=np.cross(d,[.3,.9,.1]); u/=np.linalg.norm(u); v=np.cross(d,u); pts=[]
    for t in np.linspace(0,2*np.pi,72,endpoint=False):
        e=u*np.cos(t)+v*np.sin(t); hit,n,_,ds=bvh.ray_cast(Vector(c+e*.16),Vector(-e),.16); q=np.array(hit)+e*(gap or r*.95) if hit else c+e*.045; pts.append(q)
    pts=np.array(pts)
    for _ in range(4): pts=(np.roll(pts,1,0)+2*pts+np.roll(pts,-1,0))/4
    if kind=='beads': return beads(np.r_[pts,pts[:1]],r,mat)
    return tube('band',pts,r,mat,12,closed=True)
def crescent(loc,R=.045,mat=None,rot=(0,0,0),thick=.006):
    n=60; a=np.linspace(np.radians(-68),np.radians(248),n); out=np.stack([np.cos(a),np.sin(a)],1)*R; cx,cy,r2=0,.34*R,.80*R; inn=[]
    for t in np.linspace(0,1,n): b=np.radians(-52)+t*np.radians(284); inn.append((cx+r2*np.cos(b),cy+r2*np.sin(b)))
    inn=np.array(inn); inn[0]=out[0]; inn[-1]=out[-1]; V=[];F=[]
    for i in range(n):
        m_=(out[i]+inn[i])/2; w=np.linalg.norm(out[i]-inn[i]); t=thick*min(1,w/(.3*R)); V+=[(out[i][0],0,out[i][1]),(m_[0],-t,m_[1]),(inn[i][0],0,inn[i][1]),(m_[0],t,m_[1])]
    for i in range(n-1):
        for k in range(4): F.append((i*4+k,i*4+(k+1)%4,i*4+4+(k+1)%4,i*4+4+k))
    if mat is None: m=M('moon'); nz=m.n('ShaderNodeTexNoise',Scale=60,Detail=6); m.set(Base_Color=(.85,.88,.95),Roughness=.35,Subsurface_Weight=.4); m.b.inputs['Emission Color'].default_value=(.72,.84,1,1); m.t.links.new(m.math('ADD',m.math('MULTIPLY',nz.outputs[0],1.6),.35),m.b.inputs['Emission Strength']); mat=m.m
    o=mesh('crescent',V,F,mat,True,1); o.location=loc; o.rotation_euler=rot; return o
def blade(name,outline,thick,mat):
    """flat ground blade: outline polygon in XZ (list of (x,z)) with a raised centre ridge"""
    o2=np.asarray(outline,float); n=len(o2); c=o2.mean(0); inner=c+(o2-c)*.35; V=[(x,0,z) for x,z in o2]+[(x,-thick,z) for x,z in inner]+[(x,thick,z) for x,z in inner]; F=[]
    for i in range(n): j=(i+1)%n; F+=[(i,j,n+j,n+i),(j,i,2*n+i,2*n+j)]
    F+=[tuple(range(n,2*n)),tuple(range(3*n-1,2*n-1,-1))]; o=mesh(name,V,F,mat,False); b=o.modifiers.new('b','BEVEL'); b.width=thick*.15; b.segments=2; return o
def ribbon_blade(name,cl,w,thick,mat):
    """curved blade along a centre line (k,2) in XZ with half widths w, diamond cross-section"""
    cl=np.asarray(cl,float); T=np.gradient(cl,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]+1e-9; N=np.stack([-T[:,1],T[:,0]],1); V=[];F=[]
    for p,n_,wi in zip(cl,N,w): a=p+n_*wi; b=p-n_*wi; t=thick*min(1,wi/max(w)*1.5); V+=[(a[0],0,a[1]),(p[0],-t,p[1]),(b[0],0,b[1]),(p[0],t,p[1])]
    k=len(cl)
    for i in range(k-1):
        for j in range(4): F.append((i*4+j,i*4+(j+1)%4,i*4+4+(j+1)%4,i*4+4+j))
    F+=[(3,2,1,0),(4*k-4,4*k-3,4*k-2,4*k-1)]; o=mesh(name,V,F,mat,False); return o
def trishula(base,direction=(0,0,1),length=2.0,size=.17,steel=None,shaft=None,facing=(0,-1,0),damaru_at=None):
    """trident. base=foot of the staff. Returns parent empty; everything is parented to it."""
    e=link(bpy.data.objects.new('trishula',None)); steel=steel or gold('steel',(.62,.60,.56),.22,.6); shaft=shaft or gold('shaft',(.30,.19,.09),.38,.8); before=set(bpy.data.objects); L=length; s_=size
    tube('shaft',[(0,0,0),(0,0,L*.33),(0,0,L*.66),(0,0,L)],.0125,shaft,12)
    for z,r in ((L-.05,.02),(L-.02,.026),(L+.005,.019),(L*.72,.0165),(L*.70,.0165),(.03,.018)): sphere((0,0,z),r,steel,24,(1,1,.55))
    t=np.linspace(0,1,40); ribbon_blade('mid',np.stack([0*t,L+t*s_*1.65],1),s_*.155*np.sin(np.pi*np.clip(t*.86+.14,0,1))**.8*(1-t**6)+.0008,.009,steel)
    for sg in (-1,1):
        P_=[(0,L+.004),(sg*s_*.40,L+.01),(sg*s_*.70,L+s_*.26),(sg*s_*.66,L+s_*.66),(sg*s_*.50,L+s_*.95),(sg*s_*.60,L+s_*1.32)]; cl=resample(np.array([(a,b,0) for a,b in P_]),60)[:,:2]; tt=np.linspace(0,1,60); ribbon_blade('side',cl,s_*(.05+.075*np.exp(-((tt-.72)/.17)**2))*(1-tt**7)+.0008,.008,steel)
    if damaru_at: damaru((0.0,-.035,L*damaru_at),.055,rot=(0,math.radians(90),math.radians(12)))
    for o in set(bpy.data.objects)-before: 
        if o.parent is None: o.parent=e
    z=Vector(direction).normalized(); y=-Vector(facing); y=(y-z*y.dot(z)).normalized(); x=y.cross(z); e.matrix_world=Matrix.Translation(base)@Matrix((x,y,z)).transposed().to_4x4(); return e
def damaru(loc,R=.06,rot=(0,0,0),wood=None,skinm=None):
    """hourglass drum, axis along local Z"""
    e=link(bpy.data.objects.new('damaru',None)); before=set(bpy.data.objects); z=np.linspace(-1,1,41); r=R*(.42+.58*np.abs(z)**1.5); w=wood or gold('wood',(.20,.075,.03),.45,.7); w.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value=0
    sweep('dbody',np.stack([0*z,0*z,z*R*.95],1),r,r,w,40); sk=skinm or cloth('dskin',(.62,.50,.36),.6,.1); rope=cloth('rope',(.42,.27,.13),.8,.3)
    for s_ in (-1,1): sphere((0,0,s_*R*.95),R*1.0,sk,40,(1,1,.05)); tube('rim',[(R*1.01*math.cos(a),R*1.01*math.sin(a),s_*R*.93) for a in np.linspace(0,2*np.pi,24,endpoint=False)],R*.055,rope,8,True)
    for i in range(12): a=i*np.pi/6; b=a+np.pi/12; tube('cord',[(R*1.03*math.cos(a),R*1.03*math.sin(a),-R*.93),(R*.47*math.cos((a+b)/2),R*.47*math.sin((a+b)/2),0),(R*1.03*math.cos(b),R*1.03*math.sin(b),R*.93)],R*.018,rope,6); tube('cord',[(R*1.03*math.cos(b),R*1.03*math.sin(b),R*.93),(R*.47*math.cos(b+.13),R*.47*math.sin(b+.13),0),(R*1.03*math.cos(a+np.pi/6),R*1.03*math.sin(a+np.pi/6),-R*.93)],R*.018,rope,6)
    for o in set(bpy.data.objects)-before:
        if o.parent is None: o.parent=e
    e.location=loc; e.rotation_euler=rot; return e
