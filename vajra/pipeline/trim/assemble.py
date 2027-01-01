"""Stack the rows into the 400 x 400 cm sheet, add frame fillets, give the walls draft, weather it. Writes sheet_clean.npy and sheet.npy (float32, pixels of height) to scratch."""
import sys, time, importlib, os
from carve import *
import weather as wx
ROWS = [('row0_lotus', 0), ('row1_elephants', 1), ('row2_creeper', 2), ('row3_kirtimukha', 3), ('row4_bands', 4), ('row5_geese', 5), ('row6_tiles', 6)]
def fillet(H, ppc=10.24):
    """Raised reeds above and below a figure course."""
    y = (np.arange(H.shape[0]) + .5) / ppc; d = np.minimum(y, 50 - y); z = np.interp(d, [0, .08, .3, 1.35, 1.5, 1.62, 1.75, 2.25, 2.36], [4.6, 5.0, 5.4, 5.4, 5.0, 3.6, 3.6, 3.9, -9]); return np.maximum(H, z[:, None]).astype(F)
def main(only=None):
    S = np.zeros((4096, 4096), F)
    for n, k in ROWS:
        f = f'{SCRATCH}/{n}.npy'; t = time.time()
        src = [f'{HERE}/{x}' for x in (n + '.py', 'flora.py', 'carve.py', 'carve.c', 'row0_lotus.py')]
        if not os.path.exists(f) or os.path.getmtime(f) < max(os.path.getmtime(s) for s in src): np.save(f, importlib.import_module(n).build()); print(n, round(time.time() - t, 1), flush=True)
        H = np.load(f); H = fillet(H) if k in (1, 2, 3, 5) else H; S[k * 512:k * 512 + H.shape[0]] = H
    S *= 10.24
    for a, b in wx.BANDS: S[a:b] = draft(S[a:b].copy(), 7.5)
    np.save(f'{SCRATCH}/sheet_clean.npy', S); t = time.time(); H, info = wx.weather(S); print('weather', round(time.time() - t, 1), H.min(), H.max()); np.save(f'{SCRATCH}/sheet.npy', H); np.savez(f'{SCRATCH}/info.npz', **{k: v.astype(np.float16) for k, v in info.items()})
if __name__ == '__main__': main()
