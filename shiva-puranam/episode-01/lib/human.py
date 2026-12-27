"""Parametric, posable human built from the CC0 MakeHuman base mesh. 1 unit = 1 m, Z up, facing -Y. x>0 is the figure's own LEFT."""
import os, json, numpy as np
A=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets','human_cc0.npz')
_z=None
def _load():
    global _z
    if _z is None: z=np.load(A); _z={k:z[k] for k in z.files}; _z['rig']=json.loads(str(_z['rig'])); _z['tidx']={n:i for i,n in enumerate(_z['tn'])}
    return _z
def _axis(v): return np.stack([v[...,0],-v[...,2],v[...,1]],-1)*0.1   # MH dm, Y up -> m, Z up
def rotm(ax,deg):
    ax=np.asarray(ax,float); ax=ax/np.linalg.norm(ax); a=np.radians(deg); K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]])
    return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
def rot_between(a,b):
    a=a/np.linalg.norm(a); b=b/np.linalg.norm(b); c=a@b; v=np.cross(a,b); s=np.linalg.norm(v)
    if s<1e-8: return np.eye(3) if c>0 else rotm(np.cross(a,[1,0,0.1]),180)
    return rotm(v,np.degrees(np.arctan2(s,c)))
class Human:
    def __init__(s,muscle=.75,weight=.45,age=.5,ethnic=(.45,.35,.2),ideal=.8,targets=None):
        """muscle/weight/ideal 0..1; age .5 young adult .. 1 old; ethnic=(caucasian,african,asian); targets={'nose/nose-hump-incr':.4,...}; 'x:' prefix applies to both l- and r-."""
        z=_load(); s.z=z; V=z['V'].astype(np.float64).copy(); old=max(0,min(1,(age-.5)*2)); s.log=[]
        def seg(x,lo,mid,hi): return {lo:1-2*x,mid:2*x} if x<.5 else {mid:2-2*x,hi:2*x-1}
        def add(n,w):
            i=z['tidx'].get(n)
            if i is None:
                if 'averagemuscle-averageweight' not in n: s.log.append(n)
                return
            if abs(w)<1e-6: return
            a,b=z['toff'][i],z['toff'][i+1]; V[z['ti'][a:b]]+=w*z['tv'][a:b].astype(np.float64)
        for ag,aw in (('young',1-old),('old',old)):
            if aw<=0: continue
            for e,w in zip(('caucasian','african','asian'),ethnic): add(f'macrodetails/{e}-male-{ag}',aw*w)
            for m,mw in seg(muscle,'minmuscle','averagemuscle','maxmuscle').items():
                for q,qw in seg(weight,'minweight','averageweight','maxweight').items():
                    add(f'macrodetails/universal-male-{ag}-{m}-{q}',aw*mw*qw); add(f'macrodetails/proportions/male-{ag}-{m}-{q}-idealproportions',aw*mw*qw*ideal)
        for n,w in (targets or {}).items():
            if '/x:' in n:
                for side in 'lr': add(n.replace('/x:',f'/{side}-'),w)
            else: add(n,w)
        if s.log: print('UNKNOWN TARGETS',s.log)
        s.V0=_axis(V); s.nm=list(z['names']); s.F=z['F']; s.G=z['G']
        s.rig=z['rig']; s.head={}; s.tail={}
        for b,r in s.rig.items(): s.head[b]=s._pt(r['head']); s.tail[b]=s._pt(r['tail'])
        s.children={b:[] for b in s.rig}; s.order=[]
        for b,r in s.rig.items():
            if r['parent']: s.children[r['parent']].append(b)
        st=[b for b,r in s.rig.items() if not r['parent']]
        while st: b=st.pop(0); s.order.append(b); st+=s.children[b]
        s.reset(); e=s._grp('helper-l-eye'); c=(s.V0[e].min(0)+s.V0[e].max(0))/2; top=s.V0[s._grp('body')][:,2].max(); s.lm=(c[2],c[1],top)
    def norm(s,X):
        """rest coordinates -> canonical head space (eye z .7284, y -.1246, crown .9289) so face features land on any sculpt"""
        X=np.asarray(X,float).copy(); ez,ey,tz=s.lm; k=(.9289-.7284)/(tz-ez); X[...,2]=.7284+(X[...,2]-ez)*k; X[...,1]=-.1246+(X[...,1]-ey)*k; X[...,0]*=k; return X
    def denorm(s,X):
        X=np.asarray(X,float).copy(); ez,ey,tz=s.lm; k=(tz-ez)/(.9289-.7284); X[...,2]=ez+(X[...,2]-.7284)*k; X[...,1]=ey+(X[...,1]+.1246)*k; X[...,0]*=k; return X
    def _grp(s,g): return np.unique(s.F[s.G==s.nm.index(g)].ravel())
    def _pt(s,d):
        k=d['strategy']
        if k=='CUBE': return s.V0[s._grp(d['cube_name'])].mean(0)
        if k=='VERTEX': return s.V0[d['vertex_index']].copy()
        return s.V0[d['vertex_indices']].mean(0)
    # ---- posing (world-space, order matters: parents first) ----
    def reset(s): s.R={b:np.eye(3) for b in s.rig}; s.T={b:np.zeros(3) for b in s.rig}
    def _sub(s,b):
        o=[b]; i=0
        while i<len(o): o+=s.children[o[i]]; i+=1
        return o
    def P(s,b,tip=False): p=s.tail[b] if tip else s.head[b]; return s.R[b]@p+s.T[b]
    def rot(s,b,axis,deg):
        """Rotate bone b and everything below it about its joint, world axis."""
        s._app(b,rotm(axis,deg)); return s
    def _app(s,b,Q):
        c=s.P(b)
        for k in s._sub(b): s.R[k]=Q@s.R[k]; s.T[k]=Q@(s.T[k]-c)+c
    def aim(s,b,dirv,child=None):
        """Point bone b (from its joint to joint `child`, or its own tip) along a world direction."""
        e=s.P(child) if child else s.P(b,True); s._app(b,rot_between(e-s.P(b),np.asarray(dirv,float))); return s
    def twist(s,b,child,deg): e=s.P(child)-s.P(b); return s.rot(b,e,deg)
    def reach(s,side,target,pole,wrist_dir=None):
        """2-bone IK. Put the wrist of side 'L'/'R' at a world point; the elbow bends toward the pole point."""
        return s._ik('upperarm01.'+side,'lowerarm01.'+side,'wrist.'+side,target,pole)
    def leg(s,side,target,pole): return s._ik('upperleg01.'+side,'lowerleg01.'+side,'foot.'+side,target,pole)
    def _ik(s,a,b,c,target,pole):
        t=np.asarray(target,float); A_=s.P(a); L1=np.linalg.norm(s.P(b)-A_); L2=np.linalg.norm(s.P(c)-s.P(b)); d=t-A_; D=np.linalg.norm(d); D2=min(D,(L1+L2)*.998); u=d/D
        x=(L1*L1-L2*L2+D2*D2)/(2*D2); h=np.sqrt(max(L1*L1-x*x,0)); p=np.asarray(pole,float)-A_; p=p-(p@u)*u; p=p/np.linalg.norm(p)
        s.aim(a,u*x+p*h,b); s.aim(b,A_+u*D2-s.P(b),c); return s
    def orient_hand(s,side,fingers,palm):
        """Set hand: fingers point along `fingers`, palm normal faces `palm`."""
        w='wrist.'+side; s.aim(w,fingers,'finger3-1.'+side); f=np.asarray(fingers,float); f/=np.linalg.norm(f)
        a=s.P('finger2-1.'+side)-s.P('finger5-1.'+side); n=np.cross(a,f)*(1 if side=='L' else -1); n-=(n@f)*f; n/=np.linalg.norm(n)
        p=np.asarray(palm,float); p=p-(p@f)*f; p/=np.linalg.norm(p); ang=np.degrees(np.arctan2(np.cross(n,p)@f,n@p)); s.rot(w,f,ang); return s
    def curl(s,side,amounts,thumb=0,spread=0):
        """Curl fingers. amounts: one number or [index,middle,ring,little] in degrees per joint (0 straight, 85 fist)."""
        if np.isscalar(amounts): amounts=[amounts]*4
        for i,am in zip((2,3,4,5),amounts):
            for j in (1,2,3):
                b=f'finger{i}-{j}.{side}'; f=s.P(b,True)-s.P(b); a=s.P('finger2-1.'+side)-s.P('finger5-1.'+side); f=f/np.linalg.norm(f); a=a-(a@f)*f
                s.rot(b,np.cross(f,s.palm(side)),am)
        if thumb:
            for j in (2,3):
                b=f'finger1-{j}.{side}'; f=s.P(b,True)-s.P(b); s.rot(b,np.cross(f,(s.P('finger3-1.'+side)-s.P(b))),thumb)
        return s
    def palm(s,side):
        f=s.P('finger3-1.'+side)-s.P('wrist.'+side); a=s.P('finger2-1.'+side)-s.P('finger5-1.'+side); n=np.cross(a,f)*(1 if side=='L' else -1); return n/np.linalg.norm(n)
    def verts(s):
        z=s.z; X=s.V0; N=len(X); O=np.zeros((N,3)); W=np.zeros(N); wn=z['wn']; bi=z['wb']; vi=z['wi']; ww=z['ww']
        for i,b in enumerate(wn):
            m=bi==i; v=vi[m]; w=ww[m]; O[v]+=w[:,None]*(X[v]@s.R[b].T+s.T[b]); W[v]+=w
        k=W>1e-6; O[k]/=W[k,None]; O[~k]=X[~k]; return O
    def mesh(s,groups=('body',),mask=None):
        """-> verts, faces(list), uvs(per loop) for the chosen groups, posed. mask(v0)->bool keeps vertices by rest position."""
        ids=[s.nm.index(g) for g in groups]; m=np.isin(s.G,ids); 
        if mask is not None: kv=mask(s.V0); m&=np.all(np.where(s.F>=0,kv[s.F],True),1)
        F=s.F[m]; FT=s.z['FT'][m]; u=np.unique(F[F>=0]); mp=np.full(len(s.V0),-1); mp[u]=np.arange(len(u)); X=s.verts()[u]
        fs=[[int(mp[i]) for i in f if i>=0] for f in F]; uv=np.concatenate([s.z['VT'][[i for i in f if i>=0]] for f in FT]); s.last_ids=u; return X,fs,uv
    def weight(s,bones,ids=None):
        z=s.z; W=np.zeros(len(s.V0)); 
        for i,b in enumerate(z['wn']):
            if any(b.startswith(k) for k in bones): m=z['wb']==i; W[z['wi'][m]]+=z['ww'][m]
        return W if ids is None else W[ids]
    def eye(s,side):
        """centre, radius, gaze direction of an eyeball in the pose"""
        g='helper-%s-eye'%side.lower(); v=s.V0[s._grp(g)]; c=(v.min(0)+v.max(0))/2; r=(v.max(0)-v.min(0)).max()/2; b='eye.'+side; return s.R[b]@c+s.T[b],r,s.R[b]@np.array([0,-1.,0])
