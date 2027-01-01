"""A sheet with only the charts that are used: what is left over is filled smoothly from its surroundings, so mip levels do not bleed and the empty part costs next to nothing.
python3 pipeline/size/sheets.py sheet.png mask.raw out.ktx2 kind(col|nrm|lin) size pad "ktx flags" """
import os, subprocess, sys, numpy as np; from PIL import Image; from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None; KTX = '/opt/tools/ktx/bin/ktx'; os.environ['LD_LIBRARY_PATH'] = '/opt/tools/ktx/lib'
src, mask, out, kind, size, pad, flags = sys.argv[1:8]; size = int(size); a = np.asarray(Image.open(src).convert('RGB')).astype(np.float32) / 255; R = a.shape[0]; m = np.fromfile(mask, np.uint8).reshape(R, R) > 0
if kind == 'col': a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
if kind == 'nrm': a = a * 2 - 1
if int(pad): m = nd.binary_dilation(m, np.ones((3, 3), bool), iterations=int(pad))  # the bake went that far beyond the charts
w = m.astype(np.float32)[..., None]; pyr = [(a * w, w)]
while pyr[-1][0].shape[0] > 1: q, k = pyr[-1]; h = q.shape[0] // 2; f = lambda x: x.reshape(h, 2, h, 2, -1).sum((1, 3)); pyr.append((f(q), f(k)))
fill = pyr[-1][0] / np.maximum(pyr[-1][1], 1e-6)
for q, k in pyr[-2::-1]: up = np.repeat(np.repeat(fill, 2, 0), 2, 1); up = nd.uniform_filter(up, (3, 3, 1)) if up.shape[0] > 4 else up; fill = np.where(k > 0, q / np.maximum(k, 1e-6), up)
b = fill.reshape(R // 32, 32, R // 32, 32, 3).mean((1, 3)); b = np.round(b * 64) / 64  # one value per 32 texels: whole blocks repeat
a = np.where(w > 0, a, np.repeat(np.repeat(b, 32, 0), 32, 1)); k = R // size
if k > 1: a = a.reshape(size, k, size, k, 3).mean((1, 3))
if kind == 'nrm': a = a / np.maximum(np.linalg.norm(a, axis=2, keepdims=True), 1e-6) * .5 + .5
if kind == 'col': a = np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 0) ** (1 / 2.4) - .055)
png = out + '.png'; Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(png, compress_level=1)
fmt = ['--format', 'R8G8B8_SRGB', '--assign-tf', 'srgb', '--assign-primaries', 'bt709'] if kind == 'col' else ['--format', 'R8G8B8_UNORM', '--assign-tf', 'linear', '--assign-primaries', 'none']
subprocess.run([KTX, 'create', '--generate-mipmap', '--threads', '3', *fmt, *(['--normalize'] if kind == 'nrm' else []), *flags.split(), png, out], check=True); print(out, round(m.mean(), 3), os.path.getsize(out))
