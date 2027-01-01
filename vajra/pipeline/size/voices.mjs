// assets/audio/vo/<lang>/<key>.mp3 (pipeline/vo/synth.py) -> banks assets/audio/vo/<lang>_<bank>.mp3 and banks.json {lang: {bank: {on: [chapters], bytes, lines: {key: [offset, length]}}}}.
// The files are laid one after another and not touched, so a line cut out again is the file that went in. Lines rendered anew replace their old place in the bank; the single files are removed once the banks were read back and compared.
//   node pipeline/size/voices.mjs [--keep]      then node tools/manifest.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const D = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/audio/vo'), IX = path.join(D, 'banks.json'), keep = process.argv.includes('--keep');
const BANKS = [['ch1', [1], /^(pro|ch1|bark)\./], ['ch2', [2], /^(ch2|shushna)\./], ['ch3', [3], /^(ch3|yantra)\./], ['ch4', [4], /^(ch4|vritra|indra|ep)\./]]; // barks are heard everywhere, but each only now and then: by range after chapter 1
const old = fs.existsSync(IX) ? JSON.parse(fs.readFileSync(IX, 'utf8')) : {}, order = Object.keys(JSON.parse(fs.readFileSync(path.join(D, 'vo.json'), 'utf8'))), out = {}, singles = [];
for (const l of ['en', 'hi']) {
  const lines = new Map(); for (const b in old[l] || {}) { const buf = fs.readFileSync(path.join(D, `${l}_${b}.mp3`)); for (const [k, [o, n]] of Object.entries(old[l][b].lines)) lines.set(k, buf.subarray(o, o + n)); }
  const dir = path.join(D, l); if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.endsWith('.mp3')) { lines.set(f.slice(0, -4), fs.readFileSync(path.join(dir, f))); singles.push(path.join(dir, f)); }
  out[l] = {}; const left = new Set(lines.keys());
  for (const [b, on, re] of BANKS) { const keys = [...left].filter((k) => re.test(k)).sort((x, y) => order.indexOf(x) - order.indexOf(y)), at = {}; let off = 0; for (const k of keys) { at[k] = [off, lines.get(k).length]; off += lines.get(k).length; left.delete(k); } const f = path.join(D, `${l}_${b}.mp3`); fs.writeFileSync(f + '.tmp', Buffer.concat(keys.map((k) => lines.get(k)))); fs.renameSync(f + '.tmp', f); out[l][b] = { on, bytes: off, lines: at }; console.log(`${l}_${b}.mp3  ${keys.length} lines  ${(off / 1e6).toFixed(2)} MB`); }
  if (left.size) throw new Error(`no bank for ${[...left]}`);
  for (const b in out[l]) { const buf = fs.readFileSync(path.join(D, `${l}_${b}.mp3`)); for (const [k, [o, n]] of Object.entries(out[l][b].lines)) if (!buf.subarray(o, o + n).equals(lines.get(k))) throw new Error(`${l} ${k} differs`); }
}
fs.writeFileSync(IX, JSON.stringify(out) + '\n'); if (!keep) { for (const f of singles) fs.unlinkSync(f); for (const l of ['en', 'hi']) try { fs.rmdirSync(path.join(D, l)); } catch { /* not empty or gone */ } }
console.log(`${singles.length} single files packed, every line read back and equal`);
