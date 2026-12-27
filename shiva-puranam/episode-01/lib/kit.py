"""Shared Blender toolkit for Shiva Puranam. Import this, build a scene, call render()."""
import bpy, bmesh, os, sys, math, fcntl, time, numpy as np
from mathutils import Vector, Matrix
HERE=os.path.dirname(os.path.abspath(__file__)); ASSETS=os.path.join(HERE,'..','assets'); sys.path.insert(0,HERE)
from human import Human, rotm
# ------------------------------------------------------------------ scene
def reset(w=1920,h=804,samples=64,transparent=False,exposure=0.0,look='AgX - Medium High Contrast'):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles
    c.samples=samples; c.use_adaptive_sampling=True; c.adaptive_threshold=.02; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=8; c.transparent_max_bounces=16; c.sample_clamp_indirect=6; c.caustics_reflective=c.caustics_refractive=False
    s.render.resolution_x,s.render.resolution_y=w,h; s.render.resolution_percentage=100; s.render.film_transparent=transparent; s.view_settings.view_transform='AgX'
    try: s.view_settings.look=look
    except Exception: pass
    s.view_settings.exposure=exposure; s.world=bpy.data.worlds.new('W'); s.world.use_nodes=True; s.render.use_persistent_data=True; s.render.threads_mode='FIXED'; s.render.threads=4; world((0,0,0),0); return s
def world(col,strength):
    b=[n for n in bpy.context.scene.world.node_tree.nodes if n.type=='BACKGROUND']; b=b[0] if b else None
    if b is None:
        nt=bpy.context.scene.world.node_tree; b=nt.nodes.new('ShaderNodeBackground'); o=nt.nodes.new('ShaderNodeOutputWorld'); nt.links.new(b.outputs[0],o.inputs[0])
    b.inputs[0].default_value=(*col,1); b.inputs[1].default_value=strength
def camera(loc,target,lens=50,fstop=None,focus=None,roll=0):
    d=bpy.data.cameras.new('cam'); o=bpy.data.objects.new('cam',d); bpy.context.collection.objects.link(o); o.location=loc; q=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y'); o.rotation_euler=(q.to_matrix()@Matrix.Rotation(math.radians(roll),3,'Z')).to_euler(); d.lens=lens; d.clip_end=20000; d.clip_start=.01
    if fstop: d.dof.use_dof=True; d.dof.aperture_fstop=fstop; d.dof.focus_distance=(Vector(focus or target)-Vector(loc)).length
    bpy.context.scene.camera=o; return o
def light(kind,loc,target,power,col=(1,1,1),size=1.0,size_y=None,cam_visible=False,spread=None):
    d=bpy.data.lights.new(kind,kind); o=bpy.data.objects.new(kind,d); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); d.energy=power; d.color=col
    if kind=='AREA':
        d.size=size
        if size_y: d.shape='RECTANGLE'; d.size_y=size_y
        if spread: d.spread=math.radians(spread)
    elif kind=='SUN': d.angle=math.radians(size)
    else: d.shadow_soft_size=size
    o.visible_camera=cam_visible; return o
def link(o): bpy.context.collection.objects.link(o); return o
# ------------------------------------------------------------------ materials
class M:
    """tiny node helper: m=M('name'); n=m.n('ShaderNodeTexNoise',Scale=5); m.l(n,'Fac',m.b,'Roughness')"""
    def __init__(s,name):
        s.m=bpy.data.materials.new(name); s.m.use_nodes=True; s.t=s.m.node_tree; s.t.nodes.clear(); s.b=s.t.nodes.new('ShaderNodeBsdfPrincipled'); s.o=s.t.nodes.new('ShaderNodeOutputMaterial'); s.t.links.new(s.b.outputs[0],s.o.inputs[0])
    def n(s,ty,props=None,**k):
        n=s.t.nodes.new(ty)
        for a,b in (props or {}).items(): setattr(n,a,b)
        for a,b in k.items(): s.sock(n.inputs,a).default_value=b
        return n
    @staticmethod
    def sock(c,k):
        if isinstance(k,int): return c[k]
        if k in c: return c[k]
        return c[k.replace('_',' ')]
    def l(s,a,ao,b,bi): s.t.links.new(s.sock(a.outputs,ao),s.sock(b.inputs,bi)); return b
    def set(s,**k):
        for a,b in k.items(): s.sock(s.b.inputs,a).default_value=b if not(isinstance(b,tuple) and len(b)==3 and s.sock(s.b.inputs,a).type=='RGBA') else (*b,1)
        return s
    def math(s,op,a,b=None,clamp=False):
        n=s.t.nodes.new('ShaderNodeMath'); n.operation=op; n.use_clamp=clamp
        for i,x in enumerate((a,b)):
            if x is None: continue
            if isinstance(x,(int,float)): n.inputs[i].default_value=x
            else: s.t.links.new(x,n.inputs[i])
        return n.outputs[0]
    def mix(s,fac,a,b,mode='MIX'):
        n=s.t.nodes.new('ShaderNodeMix'); n.data_type='RGBA'; n.blend_type=mode; I=[n.inputs[0],n.inputs[6],n.inputs[7]]
        for i,x in zip(I,(fac,a,b)):
            if isinstance(x,(int,float)): i.default_value=x
            elif isinstance(x,tuple): i.default_value=(*x,1) if len(x)==3 else x
            else: s.t.links.new(x,i)
        return n.outputs[2]
    def ramp(s,fac,stops):
        n=s.t.nodes.new('ShaderNodeValToRGB'); e=n.color_ramp.elements
        while len(e)<len(stops): e.new(.5)
        for x,(p,c) in zip(e,stops): x.position=p; x.color=(c,c,c,1) if isinstance(c,(int,float)) else (*c,1)
        s.t.links.new(fac,n.inputs[0]); return n.outputs[0]
    def attr(s,name): n=s.t.nodes.new('ShaderNodeAttribute'); n.attribute_name=name; return n.outputs['Fac']
    def bump(s,h,strength=.3,dist=.01,prev=None):
        n=s.t.nodes.new('ShaderNodeBump'); n.inputs['Strength'].default_value=strength; n.inputs['Distance'].default_value=dist; s.t.links.new(h,n.inputs['Height'])
        if prev: s.t.links.new(prev,n.inputs['Normal'])
        return n.outputs[0]
def gold(name='gold',col=(.83,.50,.16),rough=.28,wear=.5):
    m=M(name); m.set(Metallic=1,Roughness=rough); a=m.n('ShaderNodeTexNoise',Scale=60,Detail=8); g=m.n('ShaderNodeNewGeometry')
    d=m.ramp(g.outputs['Pointiness'],[(.44,0),(.52,1)]); c=m.mix(d,tuple(x*(1-.75*wear) for x in col),col); m.t.links.new(c,m.b.inputs['Base Color'])
    m.t.links.new(m.math('ADD',m.math('MULTIPLY',a.outputs[0],.35*wear),rough-.1),m.b.inputs['Roughness']); m.t.links.new(m.bump(a.outputs[0],.12,.002),m.b.inputs['Normal']); return m.m
def cloth(name='cloth',col=(.7,.28,.03),rough=.75,sheen=.5,weave=900,sss=.0):
    m=M(name); m.set(Roughness=rough,Sheen_Weight=sheen); n=m.n('ShaderNodeTexNoise',Scale=9,Detail=6); c=m.mix(n.outputs[0],tuple(x*.6 for x in col),tuple(min(1,x*1.25) for x in col)); m.t.links.new(c,m.b.inputs['Base Color'])
    w=m.n('ShaderNodeTexWave',Scale=weave/6.0); w2=m.n('ShaderNodeTexWave',{'bands_direction':'Z'},Scale=weave/6.0); m.t.links.new(m.bump(m.math('ADD',w.outputs[1],w2.outputs[1]),.15,.0008),m.b.inputs['Normal'])
    if sss: m.set(Subsurface_Weight=sss,Subsurface_Radius=(.02,.01,.005))
    return m.m
def emit(name,col,strength):
    m=M(name); e=m.n('ShaderNodeEmission',Strength=strength); e.inputs[0].default_value=(*col,1); m.l(e,0,m.o,0); return m.m
def skin(name='skin',base=(.42,.24,.15),ash=0.0,ash_col=(.62,.62,.64),tint=None,tint_attr='throat',rough=.45,sss=.18,age=0.0,pores=1.0,tripundra=True,trip_z=.782,lip=(.30,.09,.07)):
    """Layered skin. ash 0..1 sacred ash coverage. Mesh attributes used: tripundra, throat, cavity. tint=(r,g,b) for the blue throat."""
    m=M(name); m.set(Subsurface_Weight=sss,Subsurface_Radius=(.006,.0022,.0011),Subsurface_Scale=1.0); m.b.inputs['Specular IOR Level'].default_value=.45
    _a=m.t.nodes.new('ShaderNodeAttribute'); _a.attribute_name='rest'; ob=_a.outputs['Vector']; _x=m.n('ShaderNodeSeparateXYZ'); m.t.links.new(ob,_x.inputs[0]); X,Y,Z=(_x.outputs[i] for i in range(3))
    def noise(sc,det=6,rg=.55): n=m.n('ShaderNodeTexNoise',Scale=sc,Detail=det,Roughness=rg); m.t.links.new(ob,n.inputs['Vector']); return n.outputs[0]
    def vor(sc,f='F1'): n=m.n('ShaderNodeTexVoronoi',{'feature':f},Scale=sc); m.t.links.new(ob,n.inputs['Vector']); return n.outputs[0]
    big=noise(14); fine=noise(160); col=m.mix(m.ramp(big,[(.3,0),(.7,1)]),tuple(x*.78 for x in base),tuple(min(1,x*1.12) for x in base)); col=m.mix(m.math('MULTIPLY',m.ramp(fine,[(.55,0),(.8,1)]),.18+.3*age),col,tuple(x*.55 for x in base))
    try:
        im=bpy.data.images.load(os.path.join(ASSETS,'mpfb_lips.jpg'),check_existing=True); it=m.t.nodes.new('ShaderNodeTexImage'); it.image=im; im.colorspace_settings.name='Non-Color'; lipf=m.math('MULTIPLY',m.ramp(it.outputs[0],[(.1,0),(.6,1)]),1-.35*ash); col=m.mix(lipf,col,lip)
    except Exception as e: print('lips',e)
    if tint:   # neelakantha: soft blue throat
        tf=m.math('MULTIPLY',m.ramp(Z,[(.575,0),(.615,1),(.655,1),(.69,0)]),m.ramp(m.math('ADD',Y,.5),[(.44,1),(.49,0)])); col=m.mix(m.math('MULTIPLY',tf,m.ramp(big,[(.2,.5),(.7,.95)])),col,tint)
    r=None
    if ash>0:
        a1=noise(9,10,.68); a2=noise(70,10,.75); a3=noise(420,4,.6); f=m.math('ADD',m.math('ADD',m.math('MULTIPLY',a1,.5),m.math('MULTIPLY',a2,.32)),m.math('MULTIPLY',a3,.18)); lo=.72-.55*ash; f=m.ramp(f,[(max(0,lo-.09),0),(min(1,lo+.13),1)]); f=m.math('MULTIPLY',f,min(1,.35+.62*ash)); f=m.math('MULTIPLY',f,m.math('SUBTRACT',1.0,m.math('MULTIPLY',lipf,.8)))
        g=m.n('ShaderNodeNewGeometry'); f=m.math('MULTIPLY',f,m.ramp(g.outputs['Pointiness'],[(.40,.35),(.5,1)])); col=m.mix(f,col,ash_col); r=f
    if tripundra:   # three ash lines, slightly curved, brush-worn, plus closed third eye bindu
        ax=m.math('ABSOLUTE',X); zc=m.math('ADD',Z,m.math('MULTIPLY',m.math('MULTIPLY',X,X),2.2)); wob=m.math('MULTIPLY',m.math('SUBTRACT',noise(70,4),.5),.0022); zc=m.math('ADD',zc,wob); tot=None
        for k in range(3):
            d=m.math('ABSOLUTE',m.math('SUBTRACT',zc,trip_z+k*.0105)); f=m.ramp(m.math('MULTIPLY',d,100),[(.24,1),(.36,0)]); tot=f if tot is None else m.math('MAXIMUM',tot,f)
        tot=m.math('MULTIPLY',tot,m.ramp(m.math('MULTIPLY',ax,10),[(.40,1),(.52,0)])); tot=m.math('MULTIPLY',tot,m.math('LESS_THAN',Y,-.075)); tot=m.math('MULTIPLY',tot,m.ramp(noise(240,5,.7),[(.33,.30),(.55,1)])); col=m.mix(tot,col,(.88,.87,.84))
    m.t.links.new(col,m.b.inputs['Base Color']); ro=m.math('ADD',m.math('MULTIPLY',fine,.22),rough-.08)
    if r is not None: ro=m.math('ADD',ro,m.math('MULTIPLY',r,.28))
    m.t.links.new(ro,m.b.inputs['Roughness'])
    h=m.math('ADD',m.math('MULTIPLY',vor(900),.6*pores),m.math('MULTIPLY',noise(420,5),.7)); nb=m.bump(h,.22*pores,.0009); nb=m.bump(m.math('ADD',noise(60,8,.65),m.math('MULTIPLY',vor(120,'DISTANCE_TO_EDGE'),-.25*(1+age))),.18+.3*age,.0022,nb); m.t.links.new(nb,m.b.inputs['Normal']); return m.m
def hair_mat(name='hair',col=(.035,.018,.010),rough=.38,ash=0.0):
    m=M(name); h=m.n('ShaderNodeBsdfHairPrincipled'); h.parametrization='COLOR'; m.l(h,0,m.o,0); h.inputs['Roughness'].default_value=rough; h.inputs['Radial Roughness'].default_value=.45; hi=m.n('ShaderNodeHairInfo'); c=m.mix(hi.outputs['Random'],tuple(x*.6 for x in col),tuple(min(1,x*1.9) for x in col))
    if ash: n=m.n('ShaderNodeTexNoise',Scale=25,Detail=5); c=m.mix(m.math('MULTIPLY',m.ramp(n.outputs[0],[(.45,0),(.7,1)]),ash),c,(.42,.38,.34))
    m.t.links.new(c,h.inputs['Color']); return m.m
def iris_mat(name,iris=(.16,.075,.025),glow=0.0,glow_col=(1,.45,.1)):
    m=M(name); tc=m.n('ShaderNodeTexCoord'); sp=m.n('ShaderNodeSeparateXYZ'); m.l(tc,'Object',sp,0); x,y,z=(sp.outputs[i] for i in range(3)); r=m.math('SQRT',m.math('ADD',m.math('MULTIPLY',x,x),m.math('MULTIPLY',z,z))); front=m.math('LESS_THAN',y,0.0)
    ang=m.math('ARCTAN2',x,z); cmb=m.n('ShaderNodeCombineXYZ'); m.t.links.new(m.math('MULTIPLY',ang,9.0),cmb.inputs[0]); m.t.links.new(m.math('MULTIPLY',r,3.0),cmb.inputs[1]); nz=m.n('ShaderNodeTexNoise',Scale=2.2,Detail=6); m.l(cmb,0,nz,'Vector')
    ic=m.mix(nz.outputs[0],tuple(v*.25 for v in iris),tuple(min(1,v*2.6) for v in iris)); ic=m.mix(m.ramp(r,[(.36,0),(.47,1)]),ic,(.012,.007,.005)); ic=m.mix(m.ramp(r,[(.165,1),(.19,0)]),ic,(.002,.002,.002)); vn=m.n('ShaderNodeTexNoise',Scale=7,Detail=9); m.l(tc,'Object',vn,'Vector'); sc=m.mix(m.ramp(vn.outputs[0],[(.52,0),(.72,1)]),(.70,.66,.61),(.55,.24,.18)); mask=m.math('MULTIPLY',m.ramp(r,[(.455,1),(.5,0)]),front); c=m.mix(mask,sc,ic); m.t.links.new(c,m.b.inputs['Base Color']); m.set(Roughness=.06,Subsurface_Weight=.08,Coat_Weight=1.0,Coat_Roughness=.02,Subsurface_Radius=(.004,.002,.001))
    if glow: m.b.inputs['Emission Color'].default_value=(*glow_col,1); m.t.links.new(m.math('MULTIPLY',m.math('MULTIPLY',mask,nz.outputs[0]),glow),m.b.inputs['Emission Strength'])
    return m.m
# ------------------------------------------------------------------ geometry
def mesh(name,V,F,mat=None,smooth=True,subsurf=0,uv=None):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V],[],F); 
    if uv is not None: u=me.uv_layers.new(name='UVMap'); u.data.foreach_set('uv',np.asarray(uv,np.float32).ravel())
    me.update(); o=link(bpy.data.objects.new(name,me))
    if smooth: me.shade_smooth()
    if mat: me.materials.append(mat)
    if subsurf: s=o.modifiers.new('ss','SUBSURF'); s.levels=s.render_levels=subsurf
    return o
def setattrib(o,name,vals): a=o.data.attributes.new(name,'FLOAT','POINT'); a.data.foreach_set('value',np.asarray(vals,np.float32)); return a
def tube(name,pts,rad,mat=None,res=10,closed=False,taper=None):
    """smooth tube through points; taper=list of radius multipliers per point"""
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=rad; cu.bevel_resolution=res//2; cu.resolution_u=6; cu.use_fill_caps=True; sp=cu.splines.new('NURBS'); sp.points.add(len(pts)-1); sp.order_u=min(4,len(pts)); sp.use_endpoint_u=not closed; sp.use_cyclic_u=closed
    for i,p in enumerate(pts): sp.points[i].co=(*p,1); sp.points[i].radius=taper[i] if taper is not None else 1
    o=link(bpy.data.objects.new(name,cu)); 
    if mat: cu.materials.append(mat)
    return o
def sphere(loc,r,mat=None,seg=32,scale=(1,1,1),name='sph'):
    bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=seg,v_segments=seg//2,radius=r); me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.shade_smooth(); o=link(bpy.data.objects.new(name,me)); o.location=loc; o.scale=scale
    if mat: me.materials.append(mat)
    return o
def strands(name,curves,radius,mat,tip=.35):
    """curves: list of (k,3) arrays or a (n,k,3) array -> Cycles hair. radius in metres at the root."""
    n=[len(c) for c in curves]; hc=bpy.data.hair_curves.new(name); hc.add_curves(n); P_=np.concatenate([np.asarray(c,np.float32) for c in curves]); hc.points.foreach_set('position',P_.ravel()); R=np.concatenate([np.linspace(1,tip,k) for k in n])*radius; hc.points.foreach_set('radius',R.astype(np.float32)); hc.materials.append(mat); o=link(bpy.data.objects.new(name,hc)); return o
def resample(p,k):
    p=np.asarray(p,float); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; t=np.linspace(0,d[-1],k)
    try:
        from scipy.interpolate import CubicSpline; return CubicSpline(d,p)(t)
    except Exception: return np.stack([np.interp(t,d,p[:,i]) for i in range(3)],1)
def matted_locks(name,guides,radius,mat,rng,per=90,k=34,twist=5.0,frizz=.25,strand=.00022,taper=.55):
    """turn guide polylines into rope-like matted locks (jata) made of real strands"""
    out=[]
    for g in guides:
        r=radius*rng.uniform(.7,1.3); p=resample(g,k); T=np.gradient(p,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]+1e-9; u=np.cross(T,[.31,.17,.93]); u/=np.linalg.norm(u,axis=1)[:,None]+1e-9; v=np.cross(T,u); t=np.linspace(0,1,k)
        a=rng.uniform(0,2*np.pi,per); q=np.sqrt(rng.uniform(.25,1,per)); tw=twist*rng.uniform(.7,1.3)*rng.choice([-1,1]); lump=1+.22*np.sin(t*rng.uniform(18,34)+rng.uniform(0,6))+.12*np.sin(t*rng.uniform(40,60)); env=(np.minimum(1,t*9+.35))*(1-(1-taper)*t)*lump
        ang=a[:,None]+tw*t[None]*2*np.pi+.35*np.sin(rng.uniform(4,9,per)[:,None]*t[None]*3+rng.uniform(0,6,per)[:,None]); rr=r*q[:,None]*env[None]; X=p[None]+rr[...,None]*(np.cos(ang)[...,None]*u[None]+np.sin(ang)[...,None]*v[None])
        f=np.cumsum(rng.normal(0,1,(per,k,3)),1); f-=f[:,:1]; X=X+f*r*frizz*.16; fl=rng.random(per)<.10; X[fl]+=np.cumsum(rng.normal(0,1,(fl.sum(),k,3)),1)*r*.16; out.append(X.astype(np.float32))
    return strands(name,np.concatenate(out),strand,mat)
def add_eye(h,side,mat,radius_scale=1.0,name=None):
    c,r,g=h.eye(side); bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=64,v_segments=32,radius=1); 
    for v in bm.verts:   # cornea bulge, axis -Y
        d=math.hypot(v.co.x,v.co.z)
        if v.co.y<0 and d<.5: v.co.y-=.10*(1-(d/.5)**2)
    me=bpy.data.meshes.new('eye'+side); bm.to_mesh(me); bm.free(); me.shade_smooth(); me.materials.append(mat); o=link(bpy.data.objects.new(name or 'eye'+side,me)); o.location=c; o.scale=(r*radius_scale,)*3; o.rotation_euler=Vector((0,-1,0)).rotation_difference(Vector(g)).to_euler(); return o
def add_body(h,mat,name='body',subsurf=2,mask=None,groups=('body',)):
    V,F,uv=h.mesh(groups,mask); o=mesh(name,V,F,mat,True,subsurf,uv); h.ids=h.last_ids.copy(); a=o.data.attributes.new('rest','FLOAT_VECTOR','POINT'); a.data.foreach_set('vector',h.norm(h.V0[h.ids]).astype(np.float32).ravel()); return o
def lashes(h,mat,rng):
    out=[]
    for sd in 'lr':
        for k,(ln,n) in (('1',(.0085,150)),('2',(.005,90))):
            pass
    for g in s_groups(h,'eyelashes'):
        V,F,uv=h.mesh((g,)); mesh(g,V,F,mat,True,1,uv)
def surface(o):
    from mathutils.bvhtree import BVHTree
    return BVHTree.FromObject(o,bpy.context.evaluated_depsgraph_get())
def drape(bvh,pts,gap,iters=1):
    """push points out of a body so ropes, locks, beads and cloth rest on it"""
    out=[]
    for p in pts:
        q=Vector(p)
        for _ in range(iters+1):
            c,n,_i,d=bvh.find_nearest(q)
            if c is None: break
            sd=(q-c).dot(n)
            if sd<gap: q=c+n*gap
        out.append(tuple(q))
    return np.array(out)
def fuzz_on(o,mat,n,length,radius,rng,name='fuzz',mask=None,lean=(0,0,-1),leanw=.5,curl=.15,k=5,jitter=.35):
    """short hair/fur on a mesh object. mask(points Nx3)->keep probability"""
    dg=bpy.context.evaluated_depsgraph_get(); me=o.evaluated_get(dg).to_mesh(); me.calc_loop_triangles(); nv=len(me.vertices); co=np.empty(nv*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3); no=np.empty(nv*3); me.vertices.foreach_get('normal',no); no=no.reshape(-1,3); t=np.empty(len(me.loop_triangles)*3,int); me.loop_triangles.foreach_get('vertices',t); t=t.reshape(-1,3)
    A=co[t]; ar=np.linalg.norm(np.cross(A[:,1]-A[:,0],A[:,2]-A[:,0]),axis=1); i=rng.choice(len(t),n,p=ar/ar.sum()); b=rng.dirichlet((1,1,1),n); p=(A[i]*b[...,None]).sum(1); nn=(no[t][i]*b[...,None]).sum(1)
    if mask is not None: m=rng.random(n)<mask(p); p=p[m]; nn=nn[m]
    n=len(p); d=nn*(1-leanw)+np.asarray(lean)*leanw+rng.normal(0,jitter,(n,3)); d/=np.linalg.norm(d,axis=1)[:,None]; L=length*rng.uniform(.6,1.2,n)[:,None,None]; s_=np.linspace(0,1,k)[None,:,None]; C=p[:,None]+nn[:,None]*L*s_*.25+d[:,None]*L*s_+np.cumsum(rng.normal(0,curl/k,(n,k,3)),1)*L*(s_>0)
    ob=strands(name,C,radius,mat,tip=.2); ob.matrix_world=o.matrix_world; return ob
def s_groups(h,k): return [g for g in h.nm if k in g]
# ------------------------------------------------------------------ render
class Slot:
    """at most N renders at once on this machine (default 1 heavy render of 4 threads, tests use 2 threads and 2 slots)"""
    def __init__(s,n=2): s.n=n
    def __enter__(s):
        t0=time.time(); d=os.environ.get('SP_LOCKS','/tmp/sp_locks'); os.makedirs(d,exist_ok=True)
        while True:
            for i in range(s.n):
                f=open(f'{d}/slot{i}','w')
                try: fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB); s.f=f; s.wait=time.time()-t0; return s
                except OSError: f.close()
            time.sleep(.5)
    def __exit__(s,*a): s.f.close()
def render(path,pct=100,samples=None,depth=False,exr=False,threads=None):
    """render(path.png). exr=True writes linear multilayer-free EXR with alpha. depth=True also writes <path>_z.npy"""
    s=bpy.context.scene; s.render.resolution_percentage=pct
    if samples: s.cycles.samples=samples
    s.render.threads=threads or 2; f=s.render.image_settings; f.media_type='IMAGE' if hasattr(f,'media_type') else None
    f.file_format='OPEN_EXR' if exr else 'PNG'; f.color_mode='RGBA'; f.color_depth='16'; s.render.filepath=path; os.makedirs(os.path.dirname(os.path.abspath(path)),exist_ok=True)
    with Slot() as q: t=time.time(); bpy.ops.render.render(write_still=True); print('RENDER',os.path.basename(path),round(time.time()-t,1),'s (waited',round(q.wait,1),')')
    if depth: depth_pass(path.rsplit('.',1)[0]+'_z.npy',pct)
def depth_pass(path,pct=100):
    """analytic depth by ray casting on a half-res grid (metres along the view axis, inf=sky)"""
    s=bpy.context.scene; cam=s.camera; W=int(s.render.resolution_x*pct/200); H=int(s.render.resolution_y*pct/200); dg=bpy.context.evaluated_depsgraph_get(); fr=[cam.matrix_world@v for v in cam.data.view_frame(scene=s)]; o=cam.matrix_world.translation; tr,br,bl,tl=fr; ax=(cam.matrix_world.to_3x3()@Vector((0,0,-1))).normalized(); Z=np.full((H,W),np.inf,np.float32)
    for j in range(H):
        a=tl.lerp(bl,(j+.5)/H); b=tr.lerp(br,(j+.5)/H)
        for i in range(W):
            d=(a.lerp(b,(i+.5)/W)-o).normalized(); hit,p,*_=s.ray_cast(dg,o,d,distance=1e4)
            if hit: Z[j,i]=(p-o).dot(ax)
    np.save(path,Z); return Z
