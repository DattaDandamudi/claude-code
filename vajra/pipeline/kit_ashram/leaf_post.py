"""Un-premultiply, bleed colour under the alpha edge, renormalise, write webp. python3 leaf_post.py dir"""
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
d = sys.argv[1]
z = np.load(d + '/atlas_raw.npz'); c, n = z['c'].astype(np.float32), z['n'].astype(np.float32)
R = c.shape[0]
a = np.clip(c[..., 3], 0, 1)
col = c[..., :3] / np.maximum(a, 1e-3)[..., None]
nr = n[..., :3] / np.maximum(n[..., 3], 1e-3)[..., None] * 2 - 1
nr[..., 2] = np.maximum(np.abs(nr[..., 2]), 0.15)
nr /= np.linalg.norm(nr, axis=-1, keepdims=True)
# bleed
idx = nd.distance_transform_edt(a < 0.6, return_distances=False, return_indices=True)
col = col[idx[0], idx[1]]; nr = nr[idx[0], idx[1]]
low = np.stack([nd.gaussian_filter(col[..., k], 6) for k in range(3)], -1)
dist = nd.distance_transform_edt(a < 0.6)
m = np.clip(dist / 12, 0, 1)[..., None]
col = col * (1 - m) + low * m
s = np.where(col <= 0.0031308, col * 12.92, 1.055 * np.power(np.maximum(col, 1e-6), 1 / 2.4) - 0.055)
al = np.clip((a - 0.5) * 1.35 + 0.55, 0, 1) * (a > 0.02)
rgba = np.dstack([np.clip(s, 0, 1), al])
Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), 'RGBA').save(d + '/leaf_col.webp', quality=86, method=6, exact=True, alpha_quality=92)
nm = Image.fromarray(((nr * 0.5 + 0.5) * 255 + 0.5).clip(0, 255).astype(np.uint8)).resize((R // 2, R // 2), Image.LANCZOS); nm.save(d + '/leaf_nrm.webp', quality=88, method=6)
Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA').save(d + '/leaf_col.png')
bg = Image.new('RGBA', (R, R), (120, 130, 150, 255)); bg.alpha_composite(Image.open(d + '/leaf_col.png')); bg.convert('RGB').resize((1024, 1024), Image.LANCZOS).save(d + '/leaf_preview.png')
print('coverage per tile', [[round(float(al[i * R // 4:(i + 1) * R // 4, j * R // 4:(j + 1) * R // 4].mean()), 2) for j in range(4)] for i in range(4)])
