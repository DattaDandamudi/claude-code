"""Download the CC0 source scans used by the material library into the texture cache.
   python3 pipeline/textures/fetch.py            cache dir: $VAJRA_TEX_CACHE (default: <tmp>/vajra-tex-cache)"""
import json, os, sys, tempfile, urllib.request, zipfile, io, concurrent.futures as cf
CACHE = os.environ.get('VAJRA_TEX_CACHE') or os.path.join(tempfile.gettempdir(), 'vajra-tex-cache')
H = {'User-Agent': 'texture-pipeline'}
PH = {  # Poly Haven id -> resolution
    'worn_rock_natural_01': '4k', 'sandstone_cracks': '2k', 'large_sandstone_blocks_01': '2k', 'seaside_rock': '4k', 'quarry_wall': '2k',
    'marble_cliff_05': '4k', 'rocks_ground_01': '2k', 'dirt_floor': '2k', 'mud_cracked_dry_03': '4k', 'ganges_river_pebbles': '2k', 'withered_grass': '2k',
    'brown_mud_03': '2k', 'rough_wood': '2k', 'bark_platanus': '2k', 'thatch_roof_angled': '2k', 'white_plaster_02': '2k', 'rough_linen': '2k', 'brown_leather': '2k',
}
ACG = {'Ground037': '2K', 'Snow006': '2K'}  # ambientCG id -> resolution
MAPS = {'Diffuse': 'col', 'nor_gl': 'nrm', 'arm': 'arm', 'Displacement': 'hgt'}

def get(url):
    for k in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=180).read()
        except Exception as e: err = e
    raise err

def ph(id_, res):
    d = os.path.join(CACHE, id_); os.makedirs(d, exist_ok=True)
    if len(os.listdir(d)) >= 4: return id_
    files = json.loads(get('https://api.polyhaven.com/files/' + id_))
    for m, short in MAPS.items():
        fmt = 'png' if m == 'Displacement' else 'jpg'
        if m == 'arm' and m not in files: print('no arm for', id_, list(files)); continue
        out = os.path.join(d, f'{short}.{fmt}')
        if not os.path.exists(out): open(out, 'wb').write(get(files[m][res][fmt]['url']))
    return id_

def acg(id_, res):
    d = os.path.join(CACHE, id_); os.makedirs(d, exist_ok=True)
    if os.listdir(d): return id_
    z = zipfile.ZipFile(io.BytesIO(get(f'https://ambientcg.com/get?file={id_}_{res}-JPG.zip')))
    for n in z.namelist():  # flat archive of images: keep only the maps we use, under fixed names
        for tag, short in (('_Color.', 'col'), ('_NormalGL.', 'nrm'), ('_Roughness.', 'rgh'), ('_AmbientOcclusion.', 'ao'), ('_Displacement.', 'hgt')):
            if tag in n: open(os.path.join(d, short + '.jpg'), 'wb').write(z.read(n))
    return id_

if __name__ == '__main__':
    with cf.ThreadPoolExecutor(5) as ex:
        for f in cf.as_completed([ex.submit(ph, *a) for a in PH.items()] + [ex.submit(acg, *a) for a in ACG.items()]): print('ok', f.result(), flush=True)
