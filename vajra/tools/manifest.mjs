// Scan assets/ and write assets/manifest.json: every file with its size and what is inside it. Run after adding or changing an asset.
//   node tools/manifest.mjs            write           --check   exit 1 when the file on disk is out of date        --report   sizes per group, over-budget files
//   --root dir   another assets folder
// Groups (what loads when) come from the rules below ("ch1-late": chapter 1 uses it, but can start without it); assets/groups.json {"<id>": ["core","ch1",...]} overrides them.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { createHash } from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const at = process.argv.indexOf('--root'), ROOT = at > 0 ? path.resolve(process.argv[at + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets'), OUT = path.join(ROOT, 'manifest.json');
const KIND = { glb: 'model', gltf: 'model', ktx2: 'texture', png: 'texture', jpg: 'texture', jpeg: 'texture', webp: 'texture', avif: 'texture', hdr: 'texture', mp3: 'audio', m4a: 'audio', ogg: 'audio', wav: 'audio', opus: 'audio', json: 'json', bin: 'binary', woff2: 'font' };
const words = (s) => new RegExp(`^(${s.trim().split(/\s+/).join('|')})(_|$)`);
const RULES = [ // first match wins; kind, pattern on the id, groups
  // Kits lie in parts by who places them (pipeline/size/recipes.mjs): a part is listed under every chapter that uses it, because what no near chapter lists is let go (assets.js release()).
  ['model', /^(hero_arani|vajra|anim_humanoid|enemy_husk|nature|kit_temple__a|kit_baori__b)$/, ['core']], ['model', /^(kit_ashram__b)$/, ['ch1', 'ch2', 'ch3']], ['model', /^kit_ashram$/, ['ch1', 'ch4']], ['model', /^kit_statues__a$/, ['ch1']],
  ['model', /^(kit_statues|kit_temple__b)$/, ['ch2', 'ch3', 'ch4']], ['model', /^kit_temple__d$/, ['ch3', 'ch4']], ['model', /^kit_temple$/, ['ch3']], ['model', /^kit_baori$/, ['ch2']], ['model', /^kit_baori__d$/, ['ch2', 'ch4']], ['model', /^kit_/, ['ch1', 'ch2', 'ch3', 'ch4']],
  ['model', words('nature_cliffs'), ['ch4']], ['model', /^enemy_spitter/, ['ch2', 'ch3', 'ch4']], ['model', /^enemy_brute/, ['ch1-late', 'ch2', 'ch3', 'ch4']], // he closes chapter 1
  ['model', words('boss_shushna'), ['ch2']], ['model', words('boss_yantra'), ['ch3']], ['model', words('vritra_head vritra_body'), ['ch4']], ['model', /./, ['lazy']],
  // Materials: measured per chapter (what G.mat and the kits asked for with the chapter alone in the world). In chapter 1 the carved and red stone stands at the end of the river only, 150 m from where she starts.
  ['texture', words('trim_nrm trim_arm schist_carved trim_granite bronze_aged'), ['ch1-late', 'ch2', 'ch3', 'ch4']], ['texture', words('sandstone_red trim_red'), ['ch1-late', 'ch2', 'ch3', 'ch4']], ['texture', words('sandstone_blocks'), ['ch1-late', 'ch2', 'ch3']],
  ['texture', words('sandstone_buff'), ['ch1', 'ch2', 'ch3']], ['texture', words('trim_sandstone'), ['ch2', 'ch3', 'ch4']], ['texture', words('trim_bronze'), ['ch3']], ['texture', words('gold'), ['ch3', 'ch4']], ['texture', words('snow'), ['ch4']], ['texture', words('bone plaster_lime'), ['ch1', 'ch4']],
  ['texture', words('copper leather'), ['ch1', 'ch3', 'ch4']], ['texture', words('terracotta'), ['ch1', 'ch2']], ['texture', words('wood_old thatch'), ['ch1', 'ch2', 'ch4']],
  ['texture', /^(moon|milkyway)$/, ['lazy']], ['binary', /^stars$/, ['lazy']], ['texture', /./, ['core']], // the sky fetches its own
  ['json', /./, ['core']], ['binary', /^tops_/, ['lazy']], ['binary', /./, ['core']], ['audio', /./, null], ['font', /./, ['font']],
];

function glb(buf) { // contents of a GLB from its JSON chunk; models may lie gzipped
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf); if (buf.readUInt32LE(0) !== 0x46546c67) return {}; const j = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8')); const N = j.nodes || [], A = j.accessors || [], out = {};
  const tris = (m) => (m === undefined ? 0 : j.meshes[m].primitives.reduce((s, p) => s + (p.indices !== undefined ? A[p.indices].count : A[p.attributes.POSITION].count) / 3, 0)), sub = (n) => tris(n.mesh) + (n.children || []).reduce((s, c) => s + sub(N[c]), 0);
  if (j.animations?.length) out.clips = Object.fromEntries(j.animations.map((a) => [a.name, +Math.max(0, ...a.samplers.map((s) => A[s.input].max?.[0] || 0)).toFixed(3)]));
  if (j.skins?.length) out.joints = Math.max(...j.skins.map((s) => s.joints.length)); out.tris = Math.round((j.meshes || []).reduce((s, _, i) => s + tris(i), 0)); if (j.materials?.length) out.materials = j.materials.map((m) => m.name || ''); if (j.images?.length) out.images = j.images.length;
  const pieces = {}; for (const n of N) { const m = /^(.+)_LOD(\d)$/.exec(n.name || ''); if (m) ((pieces[m[1]] ||= { lods: [] }).lods[+m[2]] = Math.round(sub(n))); }
  for (const n of N) { const c = /^(.+)_COL(?:_\d+)?$/.exec(n.name || ''); if (c && pieces[c[1]]) pieces[c[1]].col = (pieces[c[1]].col || 0) + Math.round(sub(n)); const e = /^(.+?)[._](lamp|fx|socket)[._]?\d+/.exec(n.name || ''); if (e && pieces[e[1]]) pieces[e[1]][e[2]] = (pieces[e[1]][e[2]] || 0) + 1; }
  if (Object.keys(pieces).length) out.pieces = pieces; return out;
}
function ktx2(b) { // size, and where each mip level ends in the file (small levels come first, so a capped download can stop early)
  if (b.length < 80 || b.readUInt32LE(0) !== 0x58544bab) return {}; const n = Math.max(1, b.readUInt32LE(40)), mips = []; for (let i = 0; i < n; i++) mips.push(Number(b.readBigUInt64LE(80 + i * 24)) + Number(b.readBigUInt64LE(88 + i * 24)));
  for (let i = n - 2; i >= 0; i--) mips[i] = Math.max(mips[i], mips[i + 1]); return { w: b.readUInt32LE(20), h: b.readUInt32LE(24), mips, codec: b.readUInt32LE(44) === 1 ? 'etc1s' : b.readUInt32LE(12) === 0 ? 'uastc' : 'raw' };
}
const png = (b) => (b.readUInt32BE(0) === 0x89504e47 ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : {});
function duration(f) { try { return +(+execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { timeout: 8000 })).toFixed(2) || undefined; } catch { return undefined; } }

export function buildManifest() {
  const files = {}, prev = (() => { try { return JSON.parse(fs.readFileSync(OUT, 'utf8')).files; } catch { return {}; } })(), over = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'groups.json'), 'utf8')); } catch { return {}; } })();
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { if (e.name.startsWith('.')) continue; const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else add(f); } };
  const add = (f) => {
    const p = path.relative(ROOT, f).split(path.sep).join('/'), ext = path.extname(f).slice(1).toLowerCase(), kind = KIND[ext]; if (!kind || p === 'manifest.json' || p === 'groups.json') return; const buf = fs.readFileSync(f), bytes = buf.length; if (!bytes) { console.warn('empty file skipped:', p); return; }
    const id = path.basename(p, path.extname(p)), hash = createHash('sha1').update(buf).digest('hex').slice(0, 10), r = { kind, bytes, hash };
    let groups = over[id] || over[p]; if (!groups) groups = kind === 'audio' ? [p.split('/')[1] === 'vo' ? 'vo-' + (/^(en|hi)(_|$)/.exec(p.split('/')[2])?.[1] || 'en') : p.split('/')[1] || 'sfx'] : RULES.find(([k, re]) => k === kind && re.test(id))[2]; const late = groups.filter((g) => g.endsWith('-late')).map((g) => g.slice(0, -5)); groups = groups.map((g) => g.replace(/-late$/, '')); r.groups = groups; if (late.length) r.late = late;
    try { if (prev[p]?.hash === hash && prev[p].kind === kind && prev[p].v === 1) { const { late: _, ...was } = prev[p]; files[p] = { ...was, groups, ...(late.length ? { late } : {}) }; return; } r.v = 1; if (ext === 'glb') Object.assign(r, glb(buf)); else if (ext === 'ktx2') Object.assign(r, ktx2(buf)); else if (ext === 'png') Object.assign(r, png(buf)); else if (kind === 'audio') r.dur = duration(f); } catch (e) { console.warn(`could not look inside ${p}: ${e.message}`); }
    files[p] = r;
  };
  if (fs.existsSync(ROOT)) walk(ROOT); return { version: 1, total: Object.values(files).reduce((s, f) => s + f.bytes, 0), files };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const m = buildManifest(), str = '{"version":1,"total":' + m.total + ',"files":{\n' + Object.entries(m.files).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n}}\n', old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (process.argv.includes('--check')) { if (old !== str) { console.error('assets/manifest.json is out of date: run node tools/manifest.mjs'); process.exit(1); } console.log('manifest is current'); }
  else { const tmp = OUT + '.' + process.pid; fs.writeFileSync(tmp, str); fs.renameSync(tmp, OUT); const mb = (n) => (n / 1048576).toFixed(1) + ' MB', g = {}; for (const f of Object.values(m.files)) for (const k of f.groups) g[k] = (g[k] || 0) + f.bytes; // atomic: several people run this at once
    console.log(`${Object.keys(m.files).length} files, ${mb(m.total)}   ` + Object.entries(g).map(([k, v]) => `${k} ${mb(v)}`).join('  ')); for (const [p, f] of Object.entries(m.files)) if (f.bytes > 16 * 1048576) console.warn(`over the 16 MB file budget: ${p} ${mb(f.bytes)}`); if (m.total > 190e6) console.warn(`over the 190 MB (decimal) total budget: ${mb(m.total)}`); }
}
