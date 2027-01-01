"""Download the CC0 recordings that recipes.py layers with synthesis. Every id is checked on its own page for the CC0 dedication before it is kept.
  python3 fetch.py [dir]      writes <dir>/<id>.mp3 (the high quality preview freesound serves to everyone) and sources.lock.json next to this file
Cache folder: $VAJRA_SFX_SRC or ./.src (not committed). VCSL and Sonic Pi samples (CC0) come from pipeline/music/fetch_samples.sh."""
import html, json, os, re, subprocess, sys, time, urllib.parse
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); DIR = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('VAJRA_SFX_SRC', HERE + '/.src'); LOCK = HERE + '/sources.lock.json'
CC0 = 'creativecommons.org/publicdomain/zero/1.0'
def curl(u, out=None, x=[]): # long ambiences: the first 6 MB are plenty
    a = ['curl', '-sSfL', '-m', '120', '--retry', '2', '-A', 'Mozilla/5.0', *x, u] + (['-o', out] if out else []); r = subprocess.run(a, capture_output=True); return r.returncode == 0 if out else r.stdout.decode('utf8', 'ignore')
def one(i):
    f = f'{DIR}/{i}.mp3'
    for k in range(3):
        p = curl(f'https://freesound.org/s/{i}/'); m = re.search(r'previews/(\d+)/(\d+_\d+)-[lh]q\.mp3', p)
        if m: break
        time.sleep(1 + k)
    if not m or CC0 not in p: return i, None, 'no page' if not m else 'NOT CC0'
    t = re.search(r'<title>\s*Freesound\s*-\s*(.*?)\s*</title>', p, re.S); au = re.search(r'/people/([^/"]+)/sounds/%s/' % i, p); title = re.sub(r'\s+', ' ', html.unescape(t[1])) if t else ''; title = title[:title.rfind(' by ')] if ' by ' in title else title
    if not curl(f'https://cdn.freesound.org/previews/{m[1]}/{m[2]}-hq.mp3', f, ['-r', '0-5999999']): return i, None, 'download failed'
    return i, {'title': title, 'author': urllib.parse.unquote(au[1]) if au else '?', 'url': f'https://freesound.org/s/{i}/', 'licence': 'CC0 1.0', 'checked': time.strftime('%Y-%m-%d')}, 'ok'
def main():
    os.makedirs(DIR, exist_ok=True); lock = json.load(open(LOCK)) if os.path.exists(LOCK) else {}; ids = [l.split('#')[0].strip() for l in open(HERE + '/sources.txt')]
    ids = [i for i in dict.fromkeys(ids) if i and not (i in lock and os.path.exists(f'{DIR}/{i}.mp3'))]
    with ThreadPoolExecutor(5) as ex:
        for i, r, why in ex.map(one, ids):
            if r: lock[i] = r; json.dump(lock, open(LOCK, 'w'), indent=0, sort_keys=True, ensure_ascii=False)
            print(why, i, (r or {}).get('title', ''), flush=True)
if __name__ == '__main__': main()
