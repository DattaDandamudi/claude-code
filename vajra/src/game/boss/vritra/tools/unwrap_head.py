"""Unwraps the reduced head mesh with xatlas.   python unwrap_head.py mesh.npz out.npz [padding]   The mesh comes from `bake_head.py mesh`, the result goes to `bake_head.py bake`."""
import sys; import xatlas, numpy as np, time
m=np.load(sys.argv[1]); co,no,vi=m['co'],m['no'],m['vi']; t=time.time()
# the mouth and the far nape get fewer texels: shrink them for the charting only
a=xatlas.Atlas(); a.add_mesh(co.astype(np.float32),vi.astype(np.uint32),no.astype(np.float32)); c=xatlas.ChartOptions(); c.max_iterations=2; c.normal_deviation_weight=1.2; c.roundness_weight=.05; c.straightness_weight=3.; c.normal_seam_weight=1.; c.max_cost=float(sys.argv[3]) if len(sys.argv)>3 else 6.; p=xatlas.PackOptions(); p.resolution=2048; p.padding=5; p.bruteForce=False; p.rotate_charts=True
a.generate(c,p); vm,ix,uv=a[0]; print('charts',a.chart_count,'util',a.utilization,'size',a.width,a.height,len(vm),time.time()-t)
uv=uv*np.array([a.width,a.height])/max(a.width,a.height) if uv.max()<=1.0001 else uv/max(a.width,a.height)
np.savez(sys.argv[2],co=co,no=no,vi=vi,uv=uv[ix.reshape(-1)])
