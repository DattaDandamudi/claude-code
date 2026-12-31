// Tiny static server with range support. node tools/serve.mjs [--port 8080] [--open]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { spawn } from 'node:child_process';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };
export function serve(port = 0, root = ROOT) {
  const srv = http.createServer((req, res) => {
    const p = path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)); let f = path.join(root, p === '/' ? 'index.html' : p);
    if (!f.startsWith(root)) { res.writeHead(403).end(); return; }
    fs.stat(f, (e, st) => {
      if (e || !st.isFile()) { res.writeHead(404).end('not found'); return; }
      const h = { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
      const r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
      if (r) { const a = +r[1], b = r[2] ? +r[2] : st.size - 1; res.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 }); fs.createReadStream(f, { start: a, end: b }).pipe(res); }
      else { res.writeHead(200, { ...h, 'content-length': st.size }); fs.createReadStream(f).pipe(res); }
    });
  });
  return new Promise((ok) => srv.listen(port, '127.0.0.1', () => ok({ srv, port: srv.address().port, url: `http://127.0.0.1:${srv.address().port}/` })));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--port'); const { url } = await serve(i > 0 ? +process.argv[i + 1] : 8080); console.log('Vajra is at ' + url);
  if (process.argv.includes('--open')) spawn(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [url], { stdio: 'ignore', detached: true }).on('error', () => {});
}
