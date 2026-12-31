// Cluster DAG construction, simplification, and meshing of signed-distance shapes.
#include "mesh.hpp"
#include "game.hpp"

struct Map32 {  // open-addressing u32 -> u32
  Vec<u32> k, v;
  u32 mask = 0, n = 0;
  void init(u32 cap) {
    u32 s = 16;
    while (s < cap * 2) s *= 2;
    k.fill(s, 0xffffffffu);
    v.resize(s);
    mask = s - 1;
    n = 0;
  }
  u32* get(u32 key, bool& fresh) {
    u32 h = mix(key) & mask;
    while (k[h] != 0xffffffffu && k[h] != key) h = (h + 1) & mask;
    fresh = k[h] == 0xffffffffu;
    if (fresh) {
      k[h] = key;
      n++;
    }
    return &v[h];
  }
  void drop() {
    k.drop();
    v.drop();
  }
};

void weld(Mesh& m) {
  u32 s = 16;
  while (s < m.v.n * 2) s *= 2;
  Vec<u32> tab;
  tab.fill(s, 0xffffffffu);
  Vec<u32> remap;
  remap.resize(m.v.n);
  u32 out = 0;
  for (u32 i = 0; i < m.v.n; i++) {
    f3 p = m.v[i];
    int q[3] = {(int)__builtin_floorf(p.x * 1024 + .5f), (int)__builtin_floorf(p.y * 1024 + .5f),
                (int)__builtin_floorf(p.z * 1024 + .5f)};
    p = {q[0] / 1024.f, q[1] / 1024.f, q[2] / 1024.f};
    u32 h = mix((u32)q[0] * 73856093u ^ (u32)q[1] * 19349663u ^ (u32)q[2] * 83492791u) & (s - 1);
    while (tab[h] != 0xffffffffu) {
      f3 o = m.v[tab[h]];
      if (o.x == p.x && o.y == p.y && o.z == p.z) break;
      h = (h + 1) & (s - 1);
    }
    if (tab[h] == 0xffffffffu) {
      tab[h] = out;
      m.v[out++] = p;
    }
    remap[i] = tab[h];
  }
  m.v.n = out;
  u32 t = 0;
  for (u32 i = 0; i < m.mat.n; i++) {
    u32 a = remap[m.idx[i * 3]], b = remap[m.idx[i * 3 + 1]], c = remap[m.idx[i * 3 + 2]];
    if (a == b || b == c || a == c) continue;
    m.idx[t * 3] = a;
    m.idx[t * 3 + 1] = b;
    m.idx[t * 3 + 2] = c;
    m.mat[t++] = m.mat[i];
  }
  m.idx.n = t * 3;
  m.mat.n = t;
  tab.drop();
  remap.drop();
}

static u32 spread(u32 x) {
  x &= 1023;
  x = (x | x << 16) & 0x30000ff;
  x = (x | x << 8) & 0x300f00f;
  x = (x | x << 4) & 0x30c30c3;
  return (x | x << 2) & 0x9249249;
}
struct KeyIdx {
  u32 k, i;
};
static void bounds(const Vec<f3>& v, const u32* idx, u32 n, f3& lo, f3& hi) {
  lo = {1e30f, 1e30f, 1e30f};
  hi = {-1e30f, -1e30f, -1e30f};
  for (u32 i = 0; i < n; i++) {
    f3 p = v[idx[i]];
    lo = {mn(lo.x, p.x), mn(lo.y, p.y), mn(lo.z, p.z)};
    hi = {mx(hi.x, p.x), mx(hi.y, p.y), mx(hi.z, p.z)};
  }
}
static u32 morton(f3 p, f3 lo, float inv) {
  return spread((u32)((p.x - lo.x) * inv)) | spread((u32)((p.y - lo.y) * inv)) << 1 | spread((u32)((p.z - lo.z) * inv)) << 2;
}

enum { MAXT = 128, MAXV = 192 };

// Reorders triangles so that consecutive runs form compact, connected clusters.
static void clusterize(const Vec<f3>& v, Vec<u32>& idx, Vec<u8>& mat, Vec<u32>& starts) {
  u32 nt = mat.n;
  starts.clear();
  if (!nt) {
    starts.push(0);
    return;
  }
  f3 lo, hi;
  bounds(v, idx.d, nt * 3, lo, hi);
  float ext = mx(hi.x - lo.x, mx(hi.y - lo.y, hi.z - lo.z)), inv = 1023.f / mx(ext, 1e-6f);
  Map32 map;
  map.init(nt * 3);
  Vec<u32> loc;
  loc.resize(nt * 3);
  u32 nv = 0;
  for (u32 i = 0; i < nt * 3; i++) {
    bool f;
    u32* s = map.get(idx[i], f);
    if (f) *s = nv++;
    loc[i] = *s;
  }
  Vec<u32> off, adj;
  off.zero(nv + 1);
  for (u32 i = 0; i < nt * 3; i++) off[loc[i] + 1]++;
  for (u32 i = 0; i < nv; i++) off[i + 1] += off[i];
  adj.resize(nt * 3);
  Vec<u32> fillp;
  fillp.resize(nv);
  memcpy(fillp.d, off.d, nv * 4);
  for (u32 i = 0; i < nt * 3; i++) adj[fillp[loc[i]]++] = i / 3;
  Vec<KeyIdx> ord;
  ord.resize(nt);
  Vec<f3> cen;
  cen.resize(nt);
  for (u32 t = 0; t < nt; t++) {
    cen[t] = (v[idx[t * 3]] + v[idx[t * 3 + 1]] + v[idx[t * 3 + 2]]) * (1 / 3.f);
    ord[t] = {morton(cen[t], lo, inv), t};
  }
  sort(ord.d, nt, [](const KeyIdx& a, const KeyIdx& b) { return a.k < b.k || (a.k == b.k && a.i < b.i); });
  Vec<u8> used;
  used.zero(nt);
  Vec<u32> vstamp;
  vstamp.fill(nv, 0xffffffffu);
  Vec<u32> tstamp;
  tstamp.fill(nt, 0xffffffffu);
  Vec<u32> out;
  out.reserve(nt);
  Vec<u32> front;
  u32 seed = 0, cid = 0;
  while (out.n < nt) {
    starts.push(out.n);
    front.clear();
    u32 cv = 0, ct = 0, probe = 0;
    f3 sum = {0, 0, 0};
    while (used[ord[seed].i]) seed++;
    probe = seed;
    u32 cur = ord[seed].i;
    for (;;) {
      u32 add = 0;
      for (int k = 0; k < 3; k++) add += vstamp[loc[cur * 3 + k]] != cid;
      if (cv + add > MAXV) break;
      used[cur] = 1;
      out.push(cur);
      ct++;
      cv += add;
      sum = sum + cen[cur];
      for (int k = 0; k < 3; k++) {
        u32 lv = loc[cur * 3 + k];
        if (vstamp[lv] == cid) continue;
        vstamp[lv] = cid;
        for (u32 a = off[lv]; a < off[lv + 1]; a++) {
          u32 t = adj[a];
          if (!used[t] && tstamp[t] != cid) {
            tstamp[t] = cid;
            front.push(t);
          }
        }
      }
      if (ct == MAXT) break;
      f3 c = sum * (1.f / ct);
      float best = 1e30f;
      int bi = -1;
      for (u32 i = 0; i < front.n;) {
        u32 t = front[i];
        if (used[t]) {
          front[i] = front[--front.n];
          continue;
        }
        int sh = 0;
        for (int k = 0; k < 3; k++) sh += vstamp[loc[t * 3 + k]] == cid;
        f3 d = cen[t] - c;
        float s = dot(d, d) * (sh == 3 ? 0.05f : sh == 2 ? 0.6f : 1.f);
        if (s < best) {
          best = s;
          bi = i;
        }
        i++;
      }
      if (bi >= 0) {
        cur = front[bi];
        front[bi] = front[--front.n];
        continue;
      }
      while (probe < nt && used[ord[probe].i]) probe++;  // disconnected: take the nearest piece along the curve
      if (probe >= nt || probe > seed + 4096) break;
      f3 d = cen[ord[probe].i] - c;
      float lim = ext * 0.35f;
      if (ct > 32 && dot(d, d) > lim * lim) break;
      cur = ord[probe].i;
    }
    cid++;
  }
  starts.push(nt);
  Vec<u32> ni;
  ni.resize(nt * 3);
  Vec<u8> nm;
  nm.resize(nt);
  for (u32 i = 0; i < nt; i++) {
    u32 t = out[i];
    for (int k = 0; k < 3; k++) ni[i * 3 + k] = idx[t * 3 + k];
    nm[i] = mat[t];
  }
  idx.drop();
  mat.drop();
  idx = ni;
  mat = nm;
  map.drop();
  loc.drop();
  off.drop();
  adj.drop();
  fillp.drop();
  ord.drop();
  cen.drop();
  used.drop();
  vstamp.drop();
  tstamp.drop();
  out.drop();
  front.drop();
}

struct Quad {
  double a00, a11, a22, a01, a02, a12, b0, b1, b2, c, w;
};
static void qadd(Quad& q, f3 n, double d, double w, bool count) {
  q.a00 += w * n.x * n.x;
  q.a11 += w * n.y * n.y;
  q.a22 += w * n.z * n.z;
  q.a01 += w * n.x * n.y;
  q.a02 += w * n.x * n.z;
  q.a12 += w * n.y * n.z;
  q.b0 += w * n.x * d;
  q.b1 += w * n.y * d;
  q.b2 += w * n.z * d;
  q.c += w * d * d;
  if (count) q.w += w;
}
static void qsum(Quad& q, const Quad& r) {
  double* a = (double*)&q;
  const double* b = (const double*)&r;
  for (int i = 0; i < 11; i++) a[i] += b[i];
}
static double qerr(const Quad& q, const Quad& r, f3 p) {
  Quad s = q;
  qsum(s, r);
  double x = p.x, y = p.y, z = p.z;
  double e = s.a00 * x * x + s.a11 * y * y + s.a22 * z * z + 2 * (s.a01 * x * y + s.a02 * x * z + s.a12 * y * z) +
             2 * (s.b0 * x + s.b1 * y + s.b2 * z) + s.c;
  return e <= 0 ? 0 : e / mx(s.w, 1e-12);
}
struct EdgeRec {
  u64 k;
  u32 t;
};
struct Collapse {
  float cost;
  u32 a, b;
};

// Quadric edge collapse onto existing vertices. `lock` marks shared group borders.
static float simplify(const Vec<f3>& gv, Vec<u32>& idx, Vec<u8>& mat, const Vec<u8>& lockg, u32 target) {
  Map32 map;
  map.init(idx.n);
  Vec<u32> l2g;
  Vec<u32> t;
  t.resize(idx.n);
  for (u32 i = 0; i < idx.n; i++) {
    bool f;
    u32* s = map.get(idx[i], f);
    if (f) {
      *s = l2g.n;
      l2g.push(idx[i]);
    }
    t[i] = *s;
  }
  u32 nv = l2g.n;
  Vec<f3> p;
  p.resize(nv);
  Vec<Quad> q;
  q.zero(nv);
  Vec<u8> lock;
  lock.resize(nv);
  f3 org = gv[l2g[0]];
  for (u32 i = 0; i < nv; i++) {
    p[i] = gv[l2g[i]] - org;
    lock[i] = lockg[l2g[i]];
  }
  Vec<EdgeRec> er;
  Vec<Collapse> cs;
  Vec<u32> off, adj, remap;
  Vec<u8> touched;
  remap.resize(nv);
  auto less = [](const EdgeRec& a, const EdgeRec& b) { return a.k < b.k || (a.k == b.k && a.t < b.t); };
  double worst = 0;
  bool first = true;
  while (mat.n > target) {
    u32 nt = mat.n;
    er.clear();
    for (u32 i = 0; i < nt; i++)
      for (int k = 0; k < 3; k++) {
        u32 a = t[i * 3 + k], b = t[i * 3 + (k + 1) % 3];
        er.push({a < b ? (u64)a << 32 | b : (u64)b << 32 | a, i});
      }
    sort(er.d, er.n, less);
    if (first) {
      for (u32 i = 0; i < nt; i++) {
        f3 a = p[t[i * 3]], n = cross(p[t[i * 3 + 1]] - a, p[t[i * 3 + 2]] - a);
        float l = len(n);
        if (l < 1e-12f) continue;
        n = n * (1 / l);
        for (int k = 0; k < 3; k++) qadd(q[t[i * 3 + k]], n, -dot(n, a), l * .5, true);
      }
      for (size_t i = 0; i < er.n;) {
        size_t j = i + 1;
        while (j < er.n && er[j].k == er[i].k) j++;
        if (j - i == 1 || (j - i == 2 && mat[er[i].t] != mat[er[i + 1].t]))
          for (size_t e = i; e < j; e++) {
            u32 a = er[e].k >> 32, b = (u32)er[e].k, tr = er[e].t;
            f3 n = cross(p[t[tr * 3 + 1]] - p[t[tr * 3]], p[t[tr * 3 + 2]] - p[t[tr * 3]]);
            f3 d = p[b] - p[a], m = norm(cross(d, n));
            double w = dot(d, d) * 2;
            qadd(q[a], m, -dot(m, p[a]), w, false);
            qadd(q[b], m, -dot(m, p[a]), w, false);
          }
        i = j;
      }
      first = false;
    }
    off.zero(nv + 1);
    for (u32 i = 0; i < nt * 3; i++) off[t[i] + 1]++;
    for (u32 i = 0; i < nv; i++) off[i + 1] += off[i];
    adj.resize(nt * 3);
    {
      Vec<u32> f;
      f.resize(nv);
      memcpy(f.d, off.d, nv * 4);
      for (u32 i = 0; i < nt * 3; i++) adj[f[t[i]]++] = i / 3;
      f.drop();
    }
    cs.clear();
    for (size_t i = 0; i < er.n; i++) {
      if (i && er[i].k == er[i - 1].k) continue;
      u32 a = er[i].k >> 32, b = (u32)er[i].k;
      if (lock[a] && lock[b]) continue;
      double ab = lock[a] ? 1e30 : qerr(q[a], q[b], p[b]), ba = lock[b] ? 1e30 : qerr(q[a], q[b], p[a]);
      f3 d = p[a] - p[b];
      float tie = dot(d, d) * 1e-7f;  // flat areas: short edges first
      if (ab <= ba)
        cs.push({(float)ab + tie, a, b});
      else
        cs.push({(float)ba + tie, b, a});
    }
    sort(cs.d, cs.n, [](const Collapse& x, const Collapse& y) {
      return x.cost < y.cost || (x.cost == y.cost && (x.a < y.a || (x.a == y.a && x.b < y.b)));
    });
    for (u32 i = 0; i < nv; i++) remap[i] = i;
    touched.zero(nv);
    u32 goal = (nt - target), removed = 0, done = 0;
    float passlim = cs.n ? cs[mn((size_t)(goal * 3 / 4), cs.n - 1)].cost * 1.5f + 1e-12f : 0;
    for (size_t i = 0; i < cs.n && removed < goal; i++) {
      u32 a = cs[i].a, b = cs[i].b;
      if (touched[a] || touched[b]) continue;
      if (cs[i].cost > passlim) break;
      bool ok = true;
      u32 gone = 0;
      for (u32 e = off[a]; e < off[a + 1] && ok; e++) {
        u32 tr = adj[e];
        u32 w[3];
        int ai = 0;
        bool deg = false;
        for (int k = 0; k < 3; k++) {
          w[k] = remap[t[tr * 3 + k]];
          if (t[tr * 3 + k] == a) ai = k;
        }
        u32 c = w[(ai + 1) % 3], d = w[(ai + 2) % 3];
        if (c == b || d == b || c == d) {
          deg = true;
          gone++;
        }
        if (deg) continue;
        f3 n0 = cross(p[c] - p[a], p[d] - p[a]), n1 = cross(p[c] - p[b], p[d] - p[b]);
        if (dot(n0, n1) <= 0.15f * len(n0) * len(n1)) ok = false;
      }
      if (!ok) continue;
      remap[a] = b;
      qsum(q[b], q[a]);
      touched[a] = touched[b] = 1;
      removed += gone ? gone : 1;
      done++;
      if (cs[i].cost > worst) worst = cs[i].cost;
    }
    if (!done) break;
    u32 o = 0;
    for (u32 i = 0; i < nt; i++) {
      u32 a = remap[t[i * 3]], b = remap[t[i * 3 + 1]], c = remap[t[i * 3 + 2]];
      if (a == b || b == c || a == c) continue;
      t[o * 3] = a;
      t[o * 3 + 1] = b;
      t[o * 3 + 2] = c;
      mat[o++] = mat[i];
    }
    t.n = o * 3;
    mat.n = o;
  }
  idx.resize(t.n);
  for (u32 i = 0; i < t.n; i++) idx[i] = l2g[t[i]];
  map.drop();
  l2g.drop();
  t.drop();
  p.drop();
  q.drop();
  lock.drop();
  er.drop();
  cs.drop();
  off.drop();
  adj.drop();
  remap.drop();
  touched.drop();
  return fsqrt((float)worst);
}

// Fallback for groups that edge collapse cannot reduce (many small loose parts):
// merge vertices inside grid cells. Locked vertices never move.
static float sloppy(const Vec<f3>& v, Vec<u32>& idx, Vec<u8>& mat, const Vec<u8>& lock, u32 target) {
  f3 lo, hi;
  bounds(v, idx.d, idx.n, lo, hi);
  float ext = mx(hi.x - lo.x, mx(hi.y - lo.y, hi.z - lo.z));
  Map32 rep;
  Vec<u32> best;
  Vec<u8> bm;
  float err = 0;
  for (int n = 48; n >= 2; n = n * 3 / 4) {
    float inv = n / mx(ext, 1e-6f);
    rep.init(idx.n);
    Vec<u32> r;
    r.resize(idx.n);
    float e2 = 0;
    for (u32 i = 0; i < idx.n; i++) {
      u32 g = idx[i];
      if (lock[g]) {
        r[i] = g;
        continue;
      }
      f3 p = (v[g] - lo) * inv;
      u32 key = (u32)p.x | (u32)p.y << 7 | (u32)p.z << 14;
      bool f;
      u32* s = rep.get(key, f);
      if (f) *s = g;
      r[i] = *s;
      f3 d = v[*s] - v[g];
      e2 = mx(e2, dot(d, d));
    }
    best.clear();
    bm.clear();
    for (u32 i = 0; i < mat.n; i++) {
      u32 a = r[i * 3], b = r[i * 3 + 1], c = r[i * 3 + 2];
      if (a == b || b == c || a == c) continue;
      best.push(a);
      best.push(b);
      best.push(c);
      bm.push(mat[i]);
    }
    r.drop();
    err = fsqrt(e2);
    if (bm.n <= target) break;
  }
  if (bm.n < mat.n) {
    idx.drop();
    mat.drop();
    idx = best;
    mat = bm;
  } else {
    best.drop();
    bm.drop();
    err = 0;
  }
  rep.drop();
  return err;
}

static Sphere tight(const Vec<f3>& v, const u32* idx, u32 n) {
  f3 lo, hi;
  bounds(v, idx, n, lo, hi);
  f3 c = (lo + hi) * .5f;
  float r = 0;
  for (u32 i = 0; i < n; i++) {
    f3 d = v[idx[i]] - c;
    r = mx(r, dot(d, d));
  }
  return {c.x, c.y, c.z, fsqrt(r) * 1.0001f + 1e-5f};
}
static Sphere enclose(const Sphere* s, u32 n) {
  f3 c = {0, 0, 0};
  for (u32 i = 0; i < n; i++) c = c + f3{s[i].x, s[i].y, s[i].z};
  c = c * (1.f / n);
  float r = 0;
  for (u32 i = 0; i < n; i++) r = mx(r, len(f3{s[i].x, s[i].y, s[i].z} - c) + s[i].r);
  return {c.x, c.y, c.z, r * 1.0001f + 1e-5f};
}

struct Lev {
  Vec<u32> idx;
  Vec<u8> mat;
  Vec<u32> start;
  Vec<float> err;
  Vec<Sphere> lod;
  Vec<Sphere> plod;
  Vec<float> perr;
  u32 n() { return err.n; }
};
struct GroupOut {
  Vec<u32> idx;
  Vec<u8> mat;
  Vec<u32> start;
  float err;
  Sphere lod;
  bool stuck;
};
struct Pair {
  u64 k;
};

static void group_clusters(const Vec<f3>& v, Lev& L, Vec<u32>& order, Vec<u32>& gstart) {
  u32 n = L.n();
  f3 lo, hi;
  bounds(v, L.idx.d, L.idx.n, lo, hi);
  float inv = 1023.f / mx(mx(hi.x - lo.x, mx(hi.y - lo.y, hi.z - lo.z)), 1e-6f);
  Vec<u32> cnt;
  cnt.zero(v.n + 1);
  Vec<u32> stamp;
  stamp.fill(v.n, 0xffffffffu);
  for (u32 c = 0; c < n; c++)
    for (u32 i = L.start[c] * 3; i < L.start[c + 1] * 3; i++)
      if (stamp[L.idx[i]] != c) {
        stamp[L.idx[i]] = c;
        cnt[L.idx[i] + 1]++;
      }
  for (u32 i = 0; i < v.n; i++) cnt[i + 1] += cnt[i];
  Vec<u32> list;
  list.resize(cnt[v.n]);
  Vec<u32> f;
  f.resize(v.n);
  memcpy(f.d, cnt.d, v.n * 4);
  stamp.fill(v.n, 0xffffffffu);
  for (u32 c = 0; c < n; c++)
    for (u32 i = L.start[c] * 3; i < L.start[c + 1] * 3; i++)
      if (stamp[L.idx[i]] != c) {
        stamp[L.idx[i]] = c;
        list[f[L.idx[i]]++] = c;
      }
  Vec<KeyIdx> ord;
  ord.resize(n);
  for (u32 c = 0; c < n; c++) {
    Sphere s = tight(v, &L.idx[L.start[c] * 3], (L.start[c + 1] - L.start[c]) * 3);
    ord[c] = {morton({s.x, s.y, s.z}, lo, inv), c};
  }
  sort(ord.d, n, [](const KeyIdx& a, const KeyIdx& b) { return a.k < b.k || (a.k == b.k && a.i < b.i); });
  Vec<u8> used;
  used.zero(n);
  Vec<float> w;
  w.zero(n);
  Vec<u32> cand;
  order.clear();
  gstart.clear();
  stamp.fill(v.n, 0xffffffffu);
  u32 seed = 0, gid = 0;
  const u32 TARGET = 16;
  while (order.n < n) {
    gstart.push(order.n);
    while (used[ord[seed].i]) seed++;
    u32 cur = ord[seed].i, probe = seed;
    cand.clear();
    for (u32 g = 0;;) {
      used[cur] = 1;
      order.push(cur);
      if (++g == TARGET) break;
      for (u32 i = L.start[cur] * 3; i < L.start[cur + 1] * 3; i++) {
        u32 vv = L.idx[i];
        if (stamp[vv] == gid) continue;
        stamp[vv] = gid;
        for (u32 a = cnt[vv]; a < cnt[vv + 1]; a++) {
          u32 c = list[a];
          if (used[c]) continue;
          if (w[c] == 0) cand.push(c);
          w[c] += 1;
        }
      }
      float best = 0;
      int bi = -1;
      for (u32 i = 0; i < cand.n; i++)
        if (!used[cand[i]] && w[cand[i]] > best) {
          best = w[cand[i]];
          bi = cand[i];
        }
      if (bi < 0) {
        while (probe < n && used[ord[probe].i]) probe++;
        if (probe >= n || probe > seed + 64) break;
        bi = ord[probe].i;
      }
      cur = bi;
    }
    for (u32 i = 0; i < cand.n; i++) w[cand[i]] = 0;
    gid++;
  }
  gstart.push(n);
  cnt.drop();
  stamp.drop();
  list.drop();
  f.drop();
  ord.drop();
  used.drop();
  w.drop();
  cand.drop();
}

static void emit(Geo& g, const Vec<f3>& v, Lev& L, u32 level) {
  (void)level;
  for (u32 c = 0; c < L.n(); c++) {
    Cluster k;
    k.voff = g.vx.n;
    k.toff = g.mat.n;
    k.err = L.err[c];
    k.perr = L.perr[c];
    k.lod = L.lod[c];
    k.plod = L.plod[c];
    u32 a = L.start[c], b = L.start[c + 1];
    k.cull = tight(v, &L.idx[a * 3], (b - a) * 3);
    u32 loc[MAXV];
    u32 nl = 0;
    for (u32 i = a * 3; i < b * 3; i++) {
      u32 j = 0;
      while (j < nl && loc[j] != L.idx[i]) j++;
      if (j == nl) {
        loc[nl++] = L.idx[i];
        f3 p = v[L.idx[i]];
        g.vx.push(p.x);
        g.vy.push(p.y);
        g.vz.push(p.z);
      }
      g.tri.push((u8)j);
    }
    for (u32 i = a; i < b; i++) g.mat.push(L.mat[i]);
    while (g.vx.n & 15) {
      g.vx.push(0);
      g.vy.push(0);
      g.vz.push(0);
    }
    k.nv = nl;
    k.nt = b - a;
    g.cl.push(k);
  }
}

void build_geo(Mesh& m, Geo& g) {
  weld(m);
  g.src_tris = m.mat.n;
  bounds(m.v, m.idx.d, m.idx.n, g.lo, g.hi);
  g.bound = tight(m.v, m.idx.d, m.idx.n);
  Lev L;
  L.idx = m.idx;
  L.mat = m.mat;
  m.idx = Vec<u32>();
  m.mat = Vec<u8>();
  clusterize(m.v, L.idx, L.mat, L.start);
  u32 n = L.start.n - 1;
  L.err.fill(n, 0);
  L.lod.resize(n);
  for (u32 c = 0; c < n; c++) L.lod[c] = tight(m.v, &L.idx[L.start[c] * 3], (L.start[c + 1] - L.start[c]) * 3);
  g.levels = 0;
  const float INF = 1e30f;
  // Corners of groups that could not be simplified. Such a group stays visible next to every coarser version of
  // its neighbours, so these corners must never move again.
  Vec<u8> kept;
  kept.zero(m.v.n);
  for (;;) {
    n = L.n();
    L.perr.fill(n, INF);
    L.plod.resize(n);
    for (u32 c = 0; c < n; c++) L.plod[c] = g.bound;
    g.levels++;
    if (n <= 1 || g.levels > 24) {
      emit(g, m.v, L, g.levels);
      break;
    }
    Vec<u32> order, gs;
    group_clusters(m.v, L, order, gs);
    u32 ng = gs.n - 1;
    Vec<u8> lock;
    lock.resize(m.v.n);
    memcpy(lock.d, kept.d, m.v.n);
    Vec<u32> owner;
    owner.fill(m.v.n, 0xffffffffu);
    for (u32 q = 0; q < ng; q++)
      for (u32 i = gs[q]; i < gs[q + 1]; i++) {
        u32 c = order[i];
        for (u32 e = L.start[c] * 3; e < L.start[c + 1] * 3; e++) {
          u32 vv = L.idx[e];
          if (owner[vv] == 0xffffffffu)
            owner[vv] = q;
          else if (owner[vv] != q)
            lock[vv] = 1;
        }
      }
    Vec<GroupOut> out;
    out.zero(ng);
    parallel(ng, [&](int q) {
      GroupOut& o = out[q];
      Vec<Sphere> sp;
      float ce = 0;
      for (u32 i = gs[q]; i < gs[q + 1]; i++) {
        u32 c = order[i];
        sp.push(L.lod[c]);
        ce = mx(ce, L.err[c]);
        for (u32 e = L.start[c]; e < L.start[c + 1]; e++) {
          for (int k = 0; k < 3; k++) o.idx.push(L.idx[e * 3 + k]);
          o.mat.push(L.mat[e]);
        }
      }
      u32 nt = o.mat.n, target = nt / 2;
      Vec<u32> bi;
      Vec<u8> bm;
      bi.resize(o.idx.n);
      memcpy(bi.d, o.idx.d, o.idx.n * 4);
      bm.resize(nt);
      memcpy(bm.d, o.mat.d, nt);
      float e = simplify(m.v, o.idx, o.mat, lock, target);
      if (o.mat.n > nt * 0.8f) {
        o.idx.drop();
        o.mat.drop();
        o.idx = bi;
        o.mat = bm;
        e = sloppy(m.v, o.idx, o.mat, lock, target);
      } else {
        bi.drop();
        bm.drop();
      }
      o.stuck = o.mat.n > nt * 0.85f || o.mat.n == 0;
      o.err = mx(ce, e) * 1.00001f + 1e-6f;
      o.lod = enclose(sp.d, sp.n);
      if (!o.stuck) clusterize(m.v, o.idx, o.mat, o.start);
      sp.drop();
    });
    Lev N;
    N.start.push(0);
    bool progress = false;
    for (u32 q = 0; q < ng; q++) {
      GroupOut& o = out[q];
      if (!o.stuck) {
        progress = true;
        for (u32 i = gs[q]; i < gs[q + 1]; i++) {
          L.perr[order[i]] = o.err;
          L.plod[order[i]] = o.lod;
        }
        for (u32 c = 0; c + 1 < o.start.n; c++) {
          for (u32 e = o.start[c]; e < o.start[c + 1]; e++) {
            for (int k = 0; k < 3; k++) N.idx.push(o.idx[e * 3 + k]);
            N.mat.push(o.mat[e]);
          }
          N.start.push(N.mat.n);
          N.err.push(o.err);
          N.lod.push(o.lod);
        }
      } else {
        for (u32 i = gs[q]; i < gs[q + 1]; i++)
          for (u32 e = L.start[order[i]] * 3; e < L.start[order[i] + 1] * 3; e++) kept[L.idx[e]] = 1;
      }
      o.idx.drop();
      o.mat.drop();
      o.start.drop();
    }
    emit(g, m.v, L, g.levels);
    order.drop();
    gs.drop();
    lock.drop();
    owner.drop();
    out.drop();
    L.idx.drop();
    L.mat.drop();
    L.start.drop();
    L.err.drop();
    L.lod.drop();
    L.plod.drop();
    L.perr.drop();
    L = N;
    if (!progress) break;
  }
  kept.drop();
  m.drop();
  for (u32 i = 0; i < g.cl.n; i += 16) {
    Node k;
    memset(&k, 0, sizeof k);
    k.first = i;
    k.count = mn((u32)16, (u32)(g.cl.n - i));
    Sphere a[16], b[16];
    for (u32 j = 0; j < 16; j++) {
      const Cluster& c = g.cl[i + mn(j, k.count - 1)];
      k.err[j] = c.err;
      k.perr[j] = c.perr;
      k.lx[j] = c.lod.x;
      k.ly[j] = c.lod.y;
      k.lz[j] = c.lod.z;
      k.lr[j] = c.lod.r;
      k.px[j] = c.plod.x;
      k.py[j] = c.plod.y;
      k.pz[j] = c.plod.z;
      k.pr[j] = c.plod.r;
      k.cx[j] = c.cull.x;
      k.cy[j] = c.cull.y;
      k.cz[j] = c.cull.z;
      k.cr[j] = c.cull.r;
      a[j] = c.plod;
      b[j] = c.cull;
      k.maxperr = mx(k.maxperr, c.perr);
    }
    k.plod = enclose(a, 16);
    k.cull = enclose(b, 16);
    g.nodes.push(k);
  }
}

// ---------------------------------------------------------------- shapes from distance fields
// Dual contouring: find where the user's formula changes sign, then place one
// vertex per cell on the planes around it, which keeps hard edges hard.
void mesh_from_field(int kind, float R, Mesh& m, u8 matid) {
  const int C = 48;
  float cs = 2 * R / C;
  f3 lo = {R, R, R}, hi = {-R, -R, -R};
  bool found = false;
  Lock mu;
  parallel(C, [&](int z) {
    f3 a = {R, R, R}, b = {-R, -R, -R};
    bool f = false;
    for (int y = 0; y < C; y++)
      for (int x = 0; x < C; x += 16) {
        vf px = (tof(iota() + x) + .5f) * cs - R;
        vf d = g_shape(kind, v3(px, F((y + .5f) * cs - R), F((z + .5f) * cs - R)));
        u32 k = bits(vabs(d) < cs * 1.2f);
        while (k) {
          int l = __builtin_ctz(k);
          k &= k - 1;
          f = true;
          f3 p = {px[l], (y + .5f) * cs - R, (z + .5f) * cs - R};
          a = {mn(a.x, p.x), mn(a.y, p.y), mn(a.z, p.z)};
          b = {mx(b.x, p.x), mx(b.y, p.y), mx(b.z, p.z)};
        }
      }
    if (f) {
      mu.take();
      found = true;
      lo = {mn(a.x, lo.x), mn(a.y, lo.y), mn(a.z, lo.z)};
      hi = {mx(b.x, hi.x), mx(b.y, hi.y), mx(b.z, hi.z)};
      mu.give();
    }
  });
  if (!found) return;
  lo = lo - f3{cs, cs, cs};
  hi = hi + f3{cs, cs, cs};
  float ext = mx(hi.x - lo.x, mx(hi.y - lo.y, hi.z - lo.z));
  const int RES = 176;
  float h = ext / RES;
  int nx = ((int)((hi.x - lo.x) / h) + 18) & ~15, ny = (int)((hi.y - lo.y) / h) + 2, nz = (int)((hi.z - lo.z) / h) + 2;
  Vec<float> val;
  val.resize((size_t)nx * ny * nz);
  parallel(nz, [&](int z) {
    for (int y = 0; y < ny; y++)
      for (int x = 0; x < nx; x += 16)
        store(&val[((size_t)z * ny + y) * nx + x],
              g_shape(kind, v3(tof(iota() + x) * h + lo.x, F(y * h + lo.y), F(z * h + lo.z))));
  });
  auto at = [&](int x, int y, int z) { return val[((size_t)z * ny + y) * nx + x]; };
  Vec<u32> cell;
  cell.fill((size_t)nx * ny * nz, 0xffffffffu);
  Vec<u32> cells;
  for (int z = 0; z + 1 < nz; z++)
    for (int y = 0; y + 1 < ny; y++)
      for (int x = 0; x + 1 < nx; x++) {
        int s = 0;
        for (int c = 0; c < 8; c++) s += at(x + (c & 1), y + (c >> 1 & 1), z + (c >> 2)) < 0;
        if (s && s < 8) {
          size_t id = ((size_t)z * ny + y) * nx + x;
          cell[id] = cells.n;
          cells.push((u32)id);
        }
      }
  m.v.resize(cells.n);
  static const u8 E[12][2] = {{0, 1}, {2, 3}, {4, 5}, {6, 7}, {0, 2}, {1, 3}, {4, 6}, {5, 7}, {0, 4}, {1, 5}, {2, 6}, {3, 7}};
  parallel((cells.n + 255) / 256, [&](int b) {
    for (u32 i = b * 256; i < mn((u32)cells.n, (u32)(b + 1) * 256); i++) {
      u32 id = cells[i];
      int x = id % nx, y = id / nx % ny, z = id / nx / ny;
      vf ex = F(0), ey = F(0), ez = F(0);
      int n = 0;
      for (int e = 0; e < 12; e++) {
        int p = E[e][0], q = E[e][1];
        float a = at(x + (p & 1), y + (p >> 1 & 1), z + (p >> 2)), c = at(x + (q & 1), y + (q >> 1 & 1), z + (q >> 2));
        if ((a < 0) == (c < 0)) continue;
        float t = a / (a - c);
        ex[n] = (p & 1) + t * ((q & 1) - (p & 1));
        ey[n] = (p >> 1 & 1) + t * ((q >> 1 & 1) - (p >> 1 & 1));
        ez[n] = (p >> 2) + t * ((q >> 2) - (p >> 2));
        n++;
      }
      V3 w = v3((ex + x) * h + lo.x, (ey + y) * h + lo.y, (ez + z) * h + lo.z);
      vf e = F(h * .05f);
      V3 g = norm(v3(g_shape(kind, v3(w.x + e, w.y, w.z)) - g_shape(kind, v3(w.x - e, w.y, w.z)),
                     g_shape(kind, v3(w.x, w.y + e, w.z)) - g_shape(kind, v3(w.x, w.y - e, w.z)),
                     g_shape(kind, v3(w.x, w.y, w.z + e)) - g_shape(kind, v3(w.x, w.y, w.z - e))));
      float qx = 0, qy = 0, qz = 0;
      for (int k = 0; k < n; k++) {
        qx += ex[k];
        qy += ey[k];
        qz += ez[k];
      }
      qx /= n;
      qy /= n;
      qz /= n;
      for (int it = 0; it < 24; it++) {
        float fx = 0, fy = 0, fz = 0;
        for (int k = 0; k < n; k++) {
          float d = g.x[k] * (ex[k] - qx) + g.y[k] * (ey[k] - qy) + g.z[k] * (ez[k] - qz);
          fx += g.x[k] * d;
          fy += g.y[k] * d;
          fz += g.z[k] * d;
        }
        float s = 1.4f / n;
        qx += fx * s;
        qy += fy * s;
        qz += fz * s;
      }
      qx = fclamp(qx, 0, 1);
      qy = fclamp(qy, 0, 1);
      qz = fclamp(qz, 0, 1);
      m.v[i] = {(x + qx) * h + lo.x, (y + qy) * h + lo.y, (z + qz) * h + lo.z};
    }
  });
  auto quad = [&](u32 a, u32 b, u32 c, u32 d, bool flip) {
    if (a == 0xffffffffu || b == 0xffffffffu || c == 0xffffffffu || d == 0xffffffffu) return;
    if (flip) {
      u32 t = b;
      b = d;
      d = t;
    }
    m.tri(a, b, c, matid);
    m.tri(a, c, d, matid);
  };
  auto ci = [&](int x, int y, int z) { return cell[((size_t)z * ny + y) * nx + x]; };
  for (int z = 1; z + 1 < nz; z++)
    for (int y = 1; y + 1 < ny; y++)
      for (int x = 1; x + 1 < nx; x++) {
        bool a = at(x, y, z) < 0;
        if (a != (at(x + 1, y, z) < 0)) quad(ci(x, y - 1, z - 1), ci(x, y, z - 1), ci(x, y, z), ci(x, y - 1, z), !a);
        if (a != (at(x, y + 1, z) < 0)) quad(ci(x - 1, y, z - 1), ci(x - 1, y, z), ci(x, y, z), ci(x, y, z - 1), !a);
        if (a != (at(x, y, z + 1) < 0)) quad(ci(x - 1, y - 1, z), ci(x, y - 1, z), ci(x, y, z), ci(x - 1, y, z), !a);
      }
  val.drop();
  cell.drop();
  cells.drop();
}

void mesh_heightfield(float half, int n, Mesh& m, u8 matid) {
  m.v.resize((size_t)(n + 1) * (n + 1));
  float s = 2 * half / n;
  parallel(n + 1, [&](int z) {
    for (int x = 0; x <= n; x += 16) {
      vf px = tof(iota() + x) * s - half;
      vf h = ground_height(v3(px, F(0), F(z * s - half)));
      for (int k = 0; k < 16 && x + k <= n; k++) m.v[(size_t)z * (n + 1) + x + k] = {px[k], h[k], z * s - half};
    }
  });
  for (int z = 0; z < n; z++)
    for (int x = 0; x < n; x++) {
      u32 a = z * (n + 1) + x, b = a + 1, c = a + n + 1, d = c + 1;
      if ((x ^ z) & 1) {
        m.tri(a, c, b, matid);
        m.tri(b, c, d, matid);
      } else {
        m.tri(a, c, d, matid);
        m.tri(a, d, b, matid);
      }
    }
}
