// Culling, level of detail, and a software rasteriser for very small triangles.
#include "render.hpp"

enum { TILE = 64 };
struct ScreenCl {
  u32 off;
  int x0, y0, x1, y1;
};  // where its vertices are, and its box in pixels
struct BigTri {
  i64 x[3], y[3];
  float z[3];
  u32 id;
  int x0, y0, x1, y1;
};
struct Bin {
  u32 tile, ref;
};
struct Chunk {
  Vec<Vis> vis;
  Vec<u8> late;
  Vec<Bin> bins;
  Vec<BigTri> big;
  Vec<int> sx, sy;
  Vec<float> sz;
  Vec<ScreenCl> scr;
};
static Vec<Chunk> chunks;

struct View {
  V3 pl_n;
  float pl_d[6];
  f3 n[6];
  int np;
  f3 cam;
  float lodk, minz;
  bool ortho;
};
UT_INLINE f3 to_obj(const Inst& i, f3 d) { return {d.x * i.c - d.z * i.s, d.y, d.x * i.s + d.z * i.c}; }
UT_INLINE f3 to_world(const Inst& i, f3 d) { return {d.x * i.c + d.z * i.s, d.y, d.z * i.c - d.x * i.s}; }

// Pixels of error if a cluster with this error and sphere is drawn. Monotonic: a parent never reports less than its child.
UT_INLINE vf proj_err(vf err, vf x, vf y, vf z, vf r, f3 c, float k, float minz, bool ortho) {
  if (ortho) return err * k;
  vf dx = x - c.x, dy = y - c.y, dz = z - c.z;
  return err * k / vmax(vsqrt(dx * dx + dy * dy + dz * dz) - r, F(minz));
}

static void frustum(const Cam& c, f3* n, float* d, int& np) {
  if (c.ortho) {
    float hx = c.w / (2 * c.px_per_m), hy = c.h / (2 * c.px_per_m);
    f3 a[4] = {c.r, c.r * -1, c.u, c.u * -1};
    float e[4] = {hx, hx, hy, hy};
    for (int i = 0; i < 4; i++) {
      n[i] = a[i];
      d[i] = -dot(a[i], c.p) + e[i];
    }
    np = 4;
    return;
  }
  float tx = c.w * .5f / c.fx, ty = c.h * .5f / c.fx;
  f3 a[5] = {norm(c.f * tx + c.r), norm(c.f * tx - c.r), norm(c.f * ty + c.u), norm(c.f * ty - c.u), c.f};
  for (int i = 0; i < 5; i++) {
    n[i] = a[i];
    d[i] = -dot(a[i], c.p);
  }
  d[4] -= c.znear;
  np = 5;
}
static bool hidden(const HiZ& h, f3 c, float r) {  // sphere against farthest depth seen
  f3 d = c - h.cam.p;
  float z = dot(d, h.cam.f);
  if (z - r <= h.cam.znear) return false;
  float x = dot(d, h.cam.r), y = dot(d, h.cam.u), iz = 1 / (z - r), k = h.cam.fx;
  float cx = h.cam.cx + k * x / z, cy = h.cam.cy - k * y / z, rr = k * r * iz * 1.25f + 2;
  float fx0 = (cx - rr) / 8, fx1 = (cx + rr) / 8, fy0 = (cy - rr) / 8, fy1 = (cy + rr) / 8;
  if (fx0 < 0 || fy0 < 0 || fx1 >= h.w || fy1 >= h.h) return false;
  int x0 = (int)fx0, x1 = (int)fx1, y0 = (int)fy0, y1 = (int)fy1;
  if ((x1 - x0) * (y1 - y0) > 256) return false;
  for (int j = y0; j <= y1; j++)
    for (int i = x0; i <= x1; i++)
      if (h.z[j * h.w + i] <= iz) return false;
  return true;
}

static void cull(const Cam& cam, const HiZ* hz, float tau, int a, int b, Chunk& out, u64& src, bool cast_only) {
  f3 wn[6];
  float wd[6];
  int np;
  frustum(cam, wn, wd, np);
  for (int ii = a; ii < b; ii++) {
    const Inst& I0 = g_inst[ii];
    const Geo& g = *g_geos[I0.geo];
    if (!g.cl.n) continue;
    if (cast_only && (g.mat[0] == M_WATER || g.mat[0] == M_GROUND)) continue;
    src += g.src_tris;
    f3 bc = to_world(I0, f3{g.bound.x, g.bound.y, g.bound.z} * I0.scale) + I0.p;
    float br = g.bound.r * I0.scale;
    bool in = true;
    for (int k = 0; k < np && in; k++) in = dot(wn[k], bc) + wd[k] >= -br;
    if (!in) continue;
    if (cam.ortho && br * cam.px_per_m < .7f) continue;
    bool late_all = hz && hz->valid && hidden(*hz, bc, br);
    f3 n[6];
    float d[6];
    for (int k = 0; k < np; k++) {
      n[k] = to_obj(I0, wn[k]);
      d[k] = (dot(wn[k], I0.p) + wd[k]) / I0.scale;
    }
    f3 oc = to_obj(I0, cam.p - I0.p) * (1 / I0.scale);
    float k = cam.ortho ? cam.px_per_m * I0.scale : cam.fx, mz = cam.znear / I0.scale;
    for (u32 ni = 0; ni < g.nodes.n; ni++) {
      const Node& N = g.nodes[ni];
      f3 pc = {N.plod.x, N.plod.y, N.plod.z};
      float pe = cam.ortho ? N.maxperr * k : N.maxperr * k / mx(len(pc - oc) - N.plod.r, mz);
      if (pe <= tau) continue;
      f3 cc = {N.cull.x, N.cull.y, N.cull.z};
      bool ok = true;
      for (int q = 0; q < np && ok; q++) ok = dot(n[q], cc) + d[q] >= -N.cull.r;
      if (!ok) continue;
      vi m = (iota() < (int)N.count) &
             (proj_err(load(N.err), load(N.lx), load(N.ly), load(N.lz), load(N.lr), oc, k, mz, cam.ortho) <= tau) &
             (proj_err(load(N.perr), load(N.px), load(N.py), load(N.pz), load(N.pr), oc, k, mz, cam.ortho) > tau);
      if (!any(m)) continue;
      vf cx = load(N.cx), cy = load(N.cy), cz = load(N.cz), cr = load(N.cr);
      for (int q = 0; q < np; q++) m &= n[q].x * cx + n[q].y * cy + n[q].z * cz + d[q] >= -cr;
      u32 bm = bits(m);
      while (bm) {
        int l = __builtin_ctz(bm);
        bm &= bm - 1;
        Vis v = {(u32)ii, N.first + l};
        if (late_all ||
            ((hz && hz->valid && hidden(*hz, to_world(I0, f3{cx[l], cy[l], cz[l]} * I0.scale) + I0.p, cr[l] * I0.scale))))
          out.late.push(1);
        else
          out.late.push(0);
        out.vis.push(v);
      }
    }
  }
}

static void add_big(Chunk& c, const Cam& cam, const f3* p, u32 id) {  // clip a polygon in camera space, then split it
  f3 poly[2][12];
  int n = 3;
  memcpy(poly[0], p, sizeof(f3) * 3);
  int cur = 0;
  float G = 8192.f / cam.fx;
  const f3 pn[5] = {{0, 0, 1}, {1, 0, G}, {-1, 0, G}, {0, 1, G}, {0, -1, G}};
  const float pd[5] = {-cam.znear, 0, 0, 0, 0};
  for (int k = 0; k < 5 && n >= 3; k++) {
    int m = 0;
    f3* s = poly[cur];
    f3* o = poly[cur ^ 1];
    for (int i = 0; i < n; i++) {
      f3 a = s[i], b = s[(i + 1) % n];
      float da = dot(pn[k], a) + pd[k], db = dot(pn[k], b) + pd[k];
      if (da >= 0) o[m++] = a;
      if ((da >= 0) != (db >= 0)) o[m++] = a + (b - a) * (da / (da - db));
    }
    n = m;
    cur ^= 1;
  }
  i64 X[12], Y[12];
  float Z[12];
  for (int i = 0; i < n; i++) {
    f3 v = poly[cur][i];
    float iz = 1 / mx(v.z, cam.znear);
    X[i] = (i64)__builtin_floorf((cam.cx + cam.fx * v.x * iz) * 256 + .5f);
    Y[i] = (i64)__builtin_floorf((cam.cy - cam.fx * v.y * iz) * 256 + .5f);
    Z[i] = iz;
  }
  for (int i = 1; i + 1 < n; i++) {
    BigTri t = {{X[0], X[i], X[i + 1]}, {Y[0], Y[i], Y[i + 1]}, {Z[0], Z[i], Z[i + 1]}, id, 0, 0, 0, 0};
    i64 lx = mn(t.x[0], mn(t.x[1], t.x[2])), hx = mx(t.x[0], mx(t.x[1], t.x[2])), ly = mn(t.y[0], mn(t.y[1], t.y[2])),
        hy = mx(t.y[0], mx(t.y[1], t.y[2]));
    t.x0 = (int)mx<i64>(0, lx >> 8);
    t.y0 = (int)mx<i64>(0, ly >> 8);
    t.x1 = (int)mn<i64>(cam.w - 1, hx >> 8);
    t.y1 = (int)mn<i64>(cam.h - 1, hy >> 8);
    if (t.x0 <= t.x1 && t.y0 <= t.y1) c.big.push(t);
  }
}

static void transform(const Cam& cam, const Vis* vis, const u32* pick, u32 n, Chunk& c, int tw) {
  c.sx.clear();
  c.sy.clear();
  c.sz.clear();
  c.scr.clear();
  c.bins.clear();
  c.big.clear();
  for (u32 i = 0; i < n; i++) {
    const Inst& in = g_inst[vis[pick[i]].inst];
    const Geo& g = *g_geos[in.geo];
    const Cluster& cl = g.cl[vis[pick[i]].cl];
    u32 o = c.sx.n, pad = (cl.nv + 15) & ~15;
    c.sx.resize(o + pad);
    c.sy.resize(o + pad);
    c.sz.resize(o + pad);
    f3 rel = in.p - cam.p;
    float s = in.scale;
    auto row = [&](f3 a) { return f3{(a.x * in.c - a.z * in.s) * s, a.y * s, (a.x * in.s + a.z * in.c) * s}; };
    f3 R = row(cam.r), U = row(cam.u), D = row(cam.f);
    float tx = dot(cam.r, rel), ty = dot(cam.u, rel), tz = dot(cam.f, rel);
    vf lox = F(1e30f), hix = F(-1e30f), loy = lox, hiy = hix;
    vi clip = I(0);
    for (u32 v = 0; v < cl.nv; v += 16) {
      vf x = load(&g.vx[cl.voff + v]), y = load(&g.vy[cl.voff + v]), z = load(&g.vz[cl.voff + v]);
      vf cx = R.x * x + R.y * y + R.z * z + tx, cy = U.x * x + U.y * y + U.z * z + ty, cz = D.x * x + D.y * y + D.z * z + tz;
      vi used = iota() + (int)v < (int)cl.nv;
      vf sx, sy, iz;
      if (cam.ortho) {
        sx = cam.cx + cx * cam.px_per_m;
        sy = cam.cy - cy * cam.px_per_m;
        iz = 1 - (cz + cam.zrange) / (2 * cam.zrange);
      } else {
        iz = 1 / vmax(cz, F(cam.znear));
        sx = cam.cx + cam.fx * cx * iz;
        sy = cam.cy - cam.fx * cy * iz;
        clip |= used & ((cz < cam.znear) | (vabs(sx) > 8192) | (vabs(sy) > 8192));
      }
      sx = clampv(sx, -30000, 30000);
      sy = clampv(sy, -30000, 30000);
      storei(&c.sx[o + v], toi(vfloor(sx * 256 + .5f)));
      storei(&c.sy[o + v], toi(vfloor(sy * 256 + .5f)));
      store(&c.sz[o + v], iz);
      lox = vmin(lox, sel(used, sx, lox));
      hix = vmax(hix, sel(used, sx, hix));
      loy = vmin(loy, sel(used, sy, loy));
      hiy = vmax(hiy, sel(used, sy, hiy));
    }
    if (any(clip)) {
      for (u32 t = 0; t < cl.nt; t++) {
        f3 p[3];
        for (int k = 0; k < 3; k++) {
          u32 v = cl.voff + g.tri[(cl.toff + t) * 3 + k];
          f3 a = {g.vx[v], g.vy[v], g.vz[v]};
          p[k] = {dot(R, a) + tx, dot(U, a) + ty, dot(D, a) + tz};
        }
        add_big(c, cam, p, (pick[i] + 1) << 7 | t);
      }
      c.scr.push({o, 1, 1, 0, 0});
      continue;
    }
    ScreenCl sc = {o, mx(0, (int)__builtin_reduce_min(lox)), mx(0, (int)__builtin_reduce_min(loy)),
                   mn(cam.w - 1, (int)__builtin_reduce_max(hix)), mn(cam.h - 1, (int)__builtin_reduce_max(hiy))};
    if (__builtin_reduce_max(hix) < 0 || __builtin_reduce_max(hiy) < 0) sc.x1 = -1;
    c.scr.push(sc);
    if (sc.x0 <= sc.x1 && sc.y0 <= sc.y1)
      for (int y = sc.y0 / TILE; y <= sc.y1 / TILE; y++)
        for (int x = sc.x0 / TILE; x <= sc.x1 / TILE; x++) c.bins.push({(u32)(y * tw + x), i});
  }
  for (u32 i = 0; i < c.big.n; i++) {
    BigTri& t = c.big[i];
    for (int y = t.y0 / TILE; y <= t.y1 / TILE; y++)
      for (int x = t.x0 / TILE; x <= t.x1 / TILE; x++) c.bins.push({(u32)(y * tw + x), i | 0x80000000u});
  }
}

// One triangle inside one tile. 1/256-pixel coordinates and exact integer edges, so neighbours neither overlap nor leave gaps.
template <class T, class VT>
static inline void fill(Target& t, const i64* X, const i64* Y, const float* Z, u32 id, int x0, int y0, int x1, int y1,
                        bool two_sided) {
  i64 area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
  if (area == 0) return;
  int i1 = 1, i2 = 2;
  if (area > 0) {
    if (!two_sided) return;
  } else {
    i1 = 2;
    i2 = 1;
    area = -area;
  }
  // Start on a multiple of 16: a tile's width is one too, so no write reaches a tile that another thread is drawing.
  const int xs = x0;
  x0 &= ~15;
  // Counter-clockwise in the world is clockwise on a screen whose y points down: area < 0 is front-facing and gets swapped above.
  const int v[3] = {0, i1, i2};
  T A[3], B[3], E[3];
  i64 px = (i64)x0 * 256 + 128, py = (i64)y0 * 256 + 128;
  for (int e = 0; e < 3; e++) {
    int a = v[(e + 1) % 3], b = v[(e + 2) % 3];
    i64 dx = X[b] - X[a], dy = Y[b] - Y[a];
    bool tl = dy < 0 || (dy == 0 && dx > 0);
    i64 w = dx * (py - Y[a]) - dy * (px - X[a]) - (tl ? 0 : 1);
    E[e] = (T)w;
    A[e] = (T)(-dy * 256);
    B[e] = (T)(dx * 256);
  }
  double ia = 1.0 / (double)area;
  double z0 = Z[0], z1 = Z[v[1]], z2 = Z[v[2]];
  double w1 = (double)((X[v[0]] - X[v[2]]) * (py - Y[v[2]]) - (Y[v[0]] - Y[v[2]]) * (px - X[v[2]])) * ia,
         w2 = (double)((X[v[1]] - X[v[0]]) * (py - Y[v[0]]) - (Y[v[1]] - Y[v[0]]) * (px - X[v[0]])) * ia;
  float zz = (float)(z0 + w1 * (z1 - z0) + w2 * (z2 - z0)),
        zx = (float)((-(double)(Y[v[0]] - Y[v[2]]) * (z1 - z0) - (double)(Y[v[1]] - Y[v[0]]) * (z2 - z0)) * 256 * ia),
        zy = (float)(((double)(X[v[0]] - X[v[2]]) * (z1 - z0) + (double)(X[v[1]] - X[v[0]]) * (z2 - z0)) * 256 * ia);
  float zmax = mx(Z[0], mx(Z[1], Z[2]));
  VT step = __builtin_convertvector(iota(), VT);
  vf fx = tof(iota());
  for (int y = y0; y <= y1; y++) {
    T e0 = E[0], e1 = E[1], e2 = E[2];
    float zr = zz + zy * (y - y0);
    for (int x = x0; x <= x1; x += 16) {
      VT m = (step * A[0] + e0) | (step * A[1] + e1) | (step * A[2] + e2);
      vi in = __builtin_convertvector(m >= 0, vi) & (iota() + x <= x1) & (iota() + x >= xs);
      if (any(in)) {
        size_t o = (size_t)y * t.stride + x;
        vf z = vmin(zr + zx * (fx + (float)(x - x0)), F(zmax)), oz = load(&t.z[o]);
        vi oi = loadi(&t.id[o]);
        vi w = in & ((z > oz) | ((z == oz) & ((vi)((vu)oi < (vu)I((int)id)))));
        store(&t.z[o], sel(w, z, oz));
        storei(&t.id[o], seli(w, I((int)id), oi));
      }
      e0 += A[0] * 16;
      e1 += A[1] * 16;
      e2 += A[2] * 16;
    }
    E[0] += B[0];
    E[1] += B[1];
    E[2] += B[2];
  }
}
static bool sided(u8 m) { return m == M_LEAF; }
static u64 draw_cluster(Target& t, const Chunk& c, const Vis& v, u32 vi_index, const ScreenCl& sc, int tx0, int ty0, int tx1,
                        int ty1) {
  const Geo& g = *g_geos[g_inst[v.inst].geo];
  const Cluster& cl = g.cl[v.cl];
  const u8* tri = &g.tri[cl.toff * 3];
  const int* sx = &c.sx[sc.off];
  const int* sy = &c.sy[sc.off];
  const float* sz = &c.sz[sc.off];
  bool two = sided(g.mat[cl.toff]);
  u64 n = 0;
  for (u32 b = 0; b < cl.nt; b += 16) {
    vi ia, ib, ic;
    u32 m = mn(16u, cl.nt - b);
    for (u32 k = 0; k < 16; k++) {
      u32 q = (b + mn(k, m - 1)) * 3;
      ia[k] = tri[q];
      ib[k] = tri[q + 1];
      ic[k] = tri[q + 2];
    }
    vi ax = gatheri(sx, ia), ay = gatheri(sy, ia), bx = gatheri(sx, ib), by = gatheri(sy, ib), cx = gatheri(sx, ic),
       cy = gatheri(sy, ic);
    vi lx = vmini(ax, vmini(bx, cx)), hx = vmaxi(ax, vmaxi(bx, cx)), ly = vmini(ay, vmini(by, cy)), hy = vmaxi(ay, vmaxi(by, cy));
    vi x0 = vmaxi((lx + 127) >> 8, I(tx0)), x1 = vmini((hx - 128) >> 8, I(tx1)), y0 = vmaxi((ly + 127) >> 8, I(ty0)),
       y1 = vmini((hy - 128) >> 8, I(ty1));
    vi keep = (iota() < (int)m) & (x0 <= x1) & (y0 <= y1);
    if (!two) {
      vf ar = tof(bx - ax) * tof(cy - ay) - tof(cx - ax) * tof(by - ay);
      keep &= (ar < 1);
    }
    u32 k = bits(keep);
    n += __builtin_popcount(k);
    while (k) {
      int l = __builtin_ctz(k);
      k &= k - 1;
      i64 X[3] = {ax[l], bx[l], cx[l]}, Y[3] = {ay[l], by[l], cy[l]};
      float Z[3] = {sz[ia[l]], sz[ib[l]], sz[ic[l]]};
      u32 id = (vi_index + 1) << 7 | (b + l);
      if (hx[l] - lx[l] < 60 * 256 && hy[l] - ly[l] < 60 * 256)
        fill<int, vi>(t, X, Y, Z, id, x0[l], y0[l], x1[l], y1[l], two);
      else
        fill<i64, vl>(t, X, Y, Z, id, x0[l], y0[l], x1[l], y1[l], two);
    }
  }
  return n;
}

static Vec<u32> tstart;
static Vec<u64> trefs;
static void draw(const Cam& cam, Target& t, const Vec<Vis>& vis, const Vec<u32>& pick, RasterStats& st, Vec<u8>* dirty = 0) {
  u32 n = pick.n;
  if (!n) return;
  const u32 CH = 128;
  int nc = (n + CH - 1) / CH, tw = (cam.w + TILE - 1) / TILE, th = (cam.h + TILE - 1) / TILE;
  if ((int)chunks.n < nc) {
    u32 o = chunks.n;
    chunks.resize(nc);
    memset((void*)(chunks.d + o), 0, (nc - o) * sizeof(Chunk));
  }
  parallel(nc, [&](int c) { transform(cam, vis.d, pick.d + c * CH, mn(CH, n - c * CH), chunks[c], tw); });
  tstart.zero(tw * th + 2);
  for (int c = 0; c < nc; c++)
    for (u32 i = 0; i < chunks[c].bins.n; i++) tstart[chunks[c].bins[i].tile + 2]++;
  for (int i = 0; i < tw * th; i++) tstart[i + 2] += tstart[i + 1];
  trefs.resize(tstart[tw * th + 1] + 1);
  for (int c = 0; c < nc; c++)
    for (u32 i = 0; i < chunks[c].bins.n; i++) {
      Bin b = chunks[c].bins[i];
      trefs[tstart[b.tile + 1]++] = (u64)c << 32 | b.ref;
    }
  if (dirty)
    for (int q = 0; q < tw * th; q++)
      if (tstart[q] < (q ? tstart[q + 1] : tstart[1])) (*dirty)[q] = 1;
  u64 total = 0;
  parallel(tw * th, [&](int q) {
    int x0 = q % tw * TILE, y0 = q / tw * TILE, x1 = mn(x0 + TILE, cam.w) - 1, y1 = mn(y0 + TILE, cam.h) - 1;
    u64 k = 0;
    for (u32 i = tstart[q]; i < tstart[q + 1]; i++) {
      u32 c = trefs[i] >> 32, r = (u32)trefs[i];
      const Chunk& C = chunks[c];
      if (r & 0x80000000u) {
        const BigTri& b = C.big[r & 0x7fffffffu];
        k++;
        const Vis& v = vis[(b.id >> 7) - 1];
        const Geo& g = *g_geos[g_inst[v.inst].geo];
        fill<i64, vl>(t, b.x, b.y, b.z, b.id, mx(x0, b.x0), mx(y0, b.y0), mn(x1, b.x1), mn(y1, b.y1),
                      sided(g.mat[g.cl[v.cl].toff]));
      } else {
        u32 id = pick[c * CH + r];
        k += draw_cluster(t, C, vis[id], id, C.scr[r], x0, y0, x1, y1);
      }
    }
    __atomic_fetch_add(&total, k, __ATOMIC_RELAXED);
  });
  st.tris += total;
  st.clusters += n;
}
static void build_hiz(const Cam& cam, const Target& t, HiZ& h) {
  h.w = cam.w / 8;
  h.h = cam.h / 8;
  h.z.resize(h.w * h.h);
  h.cam = cam;
  h.valid = true;
  parallel(h.h, [&](int y) {
    for (int x = 0; x < h.w; x++) {
      float m = 1e30f;
      for (int j = 0; j < 8; j++)
        for (int i = 0; i < 8; i++) m = mn(m, t.z[(size_t)(y * 8 + j) * t.stride + x * 8 + i]);
      h.z[y * h.w + x] = m;
    }
  });
}

void raster(const Cam& cam, Target& t, Vec<Vis>* visp, HiZ* hz, float tau, RasterStats& st, bool cast_only, int first, int last,
            Vec<u8>* dirty) {
  if (last < 0) last = g_inst.n;
  static Vec<Vis> own;
  Vec<Vis>& vis = visp ? *visp : own;
  vis.clear();
  t.w = cam.w;
  t.h = cam.h;
  t.stride = (cam.w + 15) & ~15;
  t.z.resize((size_t)t.stride * t.h + 64);
  t.id.resize((size_t)t.stride * t.h + 64);
  if (!dirty)
    parallel(t.h, [&](int y) {
      memset(&t.z[(size_t)y * t.stride], 0, t.stride * 4);
      memset(&t.id[(size_t)y * t.stride], 0, t.stride * 4);
    });
  const int CH = 64;
  int nc = (last - first + CH - 1) / CH;
  if ((int)chunks.n < nc) {
    u32 o = chunks.n;
    chunks.resize(nc);
    memset((void*)(chunks.d + o), 0, (nc - o) * sizeof(Chunk));
  }
  u64 src = 0;
  parallel(nc, [&](int c) {
    chunks[c].vis.clear();
    chunks[c].late.clear();
    u64 s = 0;
    cull(cam, hz, tau, first + c * CH, mn(first + (c + 1) * CH, last), chunks[c], s, cast_only);
    __atomic_fetch_add(&src, s, __ATOMIC_RELAXED);
  });
  st.src_tris = src;
  // Every cluster in view gets a number, in a fixed order, whether or not it ends up drawn: equal depths are settled by number,
  // so the picture does not depend on what was hidden in the picture before.
  static Vec<u32> now, late;
  now.clear();
  late.clear();
  for (int c = 0; c < nc; c++)
    for (u32 i = 0; i < chunks[c].vis.n; i++) {
      (chunks[c].late[i] ? late : now).push(vis.n);
      vis.push(chunks[c].vis[i]);
    }
  draw(cam, t, vis, now, st, dirty);
  if (hz) {
    build_hiz(cam, t, *hz);
    if (late.n) {
      now.clear();
      for (u32 i = 0; i < late.n; i++) {
        const Inst& in = g_inst[vis[late[i]].inst];
        const Sphere& s = g_geos[in.geo]->cl[vis[late[i]].cl].cull;
        if (!hidden(*hz, to_world(in, f3{s.x, s.y, s.z} * in.scale) + in.p, s.r * in.scale)) now.push(late[i]);
      }
      draw(cam, t, vis, now, st);
      build_hiz(cam, t, *hz);
    }
  }
}
