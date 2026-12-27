"""Pack the CC0 MakeHuman/MPFB2 body data into one small npz. Usage: pack_human.py <mpfb2 dir> <out.npz>"""
import sys, os, gzip, json, numpy as np
M, out = sys.argv[1], sys.argv[2]
V=[];VT=[];F=[];FT=[];G=[];names=[];g=-1
for l in open(M+'/3dobjs/base.obj'):
    t=l.split()
    if not t: continue
    if t[0]=='v': V.append([float(x) for x in t[1:4]])
    elif t[0]=='vt': VT.append([float(x) for x in t[1:3]])
    elif t[0]=='g':
        if t[1] not in names: names.append(t[1])
        g=names.index(t[1])
    elif t[0]=='f':
        a=[x.split('/') for x in t[1:]]
        F.append([int(x[0])-1 for x in a]+[-1]*(4-len(a))); FT.append([int(x[1])-1 for x in a]+[-1]*(4-len(a))); G.append(g)
d=dict(V=np.array(V,np.float32),VT=np.array(VT,np.float32),F=np.array(F,np.int32),FT=np.array(FT,np.int32),G=np.array(G,np.int16),names=np.array(names))
tn=[];ti=[];tv=[];off=[0]
for r,_,fs in os.walk(M+'/targets'):
    for f in sorted(fs):
        if not f.endswith('.target.gz'): continue
        rel=os.path.relpath(os.path.join(r,f),M+'/targets')[:-10]
        if any(k in rel for k in ('female','baby','child','genitals','breast','buttocks','asym')): continue
        if rel.startswith('macrodetails/height') : continue
        I=[];D=[]
        for l in gzip.open(os.path.join(r,f),'rt'):
            t=l.split()
            if len(t)==4 and t[0][0]!='#': I.append(int(t[0])); D.append([float(x) for x in t[1:]])
        if not I: continue
        tn.append(rel); ti.append(np.array(I,np.int32)); tv.append(np.array(D,np.float16)); off.append(off[-1]+len(I))
d.update(tn=np.array(tn),ti=np.concatenate(ti),tv=np.concatenate(tv),toff=np.array(off))
rig=json.load(open(M+'/rigs/standard/rig.default.json')); w=json.load(open(M+'/rigs/standard/weights.default.json'))['weights']
d['rig']=np.array(json.dumps(rig)); wn=list(w); 
d['wn']=np.array(wn); d['wb']=np.concatenate([np.full(len(w[b]),i,np.int16) for i,b in enumerate(wn)]); 
d['wi']=np.concatenate([np.array([x[0] for x in w[b]],np.int32) for b in wn]); d['ww']=np.concatenate([np.array([x[1] for x in w[b]],np.float32) for b in wn])
np.savez_compressed(out,**d); print(len(tn),'targets',os.path.getsize(out)/1e6,'MB')
