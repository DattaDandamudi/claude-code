// Small helpers used only by generated code.
#pragma once
#include "game.hpp"

UT_INLINE vf rnd(u32 site, vi who, u32 when) { return unit(mix(mix((vu)who * 0x9e3779b1u + site * 0x85ebca77u + g_info.seed) ^ (when * 0xc2b2ae3du + 0x27d4eb2fu))); }
UT_INLINE V3 facing(vf h) { return {vsin(h), F(0), vcos(h)}; }
UT_INLINE vf angle_of(V3 d) { return vatan2(d.x, d.z); }
UT_INLINE vf sd_box(V3 p, V3 size) { V3 q = vabs(p) - size * F(0.5f); return len(vmax(q, v3s(F(0)))) + vmin(hmax3(q), F(0)); }
UT_INLINE vf sd_cylinder(V3 p, vf r, vf h) { vf a = vsqrt(p.x * p.x + p.z * p.z) - r, b = vabs(p.y) - h * 0.5f; vf ox = vmax(a, F(0)), oy = vmax(b, F(0)); return vsqrt(ox * ox + oy * oy) + vmin(vmax(a, b), F(0)); }
UT_INLINE vf sd_blend(vf a, vf b, vf k) { vf h = sat(0.5f + 0.5f * (b - a) / vmax(k, F(1e-6f))); return lerp(b, a, h) - k * h * (1 - h); }
#define at_ent(a) gather(a, s.ent)

// Sums that do not depend on the order threads finish in.
UT_INLINE void add_fixed(i64& acc, vf v) { for (int i = 0; i < 16; i++) acc += (i64)((double)v[i] * 1048576.0); }
UT_INLINE float from_fixed(i64 a) { return (float)((double)a / 1048576.0); }
UT_INLINE float all_sum(const float* a, const float* alive, int n) { double t = 0; for (int i = 0; i < n; i += 1024) { vf s = F(0); for (int j = i; j < mn(i + 1024, n); j += 16) s += sel((load(alive + j) > 0) & (iota() + j < n), load(a + j), F(0)); t += hsum(s); } return (float)t; }
UT_INLINE float all_count(const float* alive, int n) { i64 t = 0; for (int j = 0; j < n; j += 16) t += __builtin_popcount(bits((load(alive + j) > 0) & (iota() + j < n))); return (float)t; }
UT_INLINE float all_avg(const float* a, const float* alive, int n) { float c = all_count(alive, n); return c > 0 ? all_sum(a, alive, n) / c : 0; }
UT_INLINE void hash_floats(u64& h, const float* a, int n) { for (int i = 0; i < n; i++) { u32 b; memcpy(&b, a + i, 4); h = (h ^ b) * 0x100000001b3ull; } }
template <class A, class B> static void integrate(A& pos, B& vel, int n) { parallel((n + 4095) / 4096, [&](int c) { for (int i = c * 4096; i < mn((c + 1) * 4096, n); i += 16) for (int k = 0; k < 3; k++) store(pos[k] + i, load(pos[k] + i) + load(vel[k] + i) * TICK); }); }

// Uniform grid, rebuilt every tick with a counting sort. Neighbours end up next
// to each other in memory, so a query reads a few straight runs.
struct Column { const float* from; float* to; };
struct Grid {
  float x0 = 0, z0 = 0, inv = 1; int nx = 1, nz = 1; Vec<int> start, cell;
  // Written so that "not a number" lands in cell 0 on every processor.
  static int at(float v, int n) { return !(v > 0) ? 0 : v >= (float)n ? n - 1 : (int)v; }
  int cx(float x) const { return at((x - x0) * inv, nx); }
  int cz(float z) const { return at((z - z0) * inv, nz); }
  void build(float size, int n, const float* x, const float* z, const float* alive, int* id, const Column* cols, int nc) {
    float lx = 1e30f, hx = -1e30f, lz = 1e30f, hz = -1e30f; for (int i = 0; i < n; i++) if (alive[i] > 0) { lx = mn(lx, x[i]); hx = mx(hx, x[i]); lz = mn(lz, z[i]); hz = mx(hz, z[i]); }
    if (hx < lx) lx = hx = lz = hz = 0; const float LIM = 1e6f; lx = fclamp(lx, -LIM, LIM); hx = fclamp(hx, -LIM, LIM); lz = fclamp(lz, -LIM, LIM); hz = fclamp(hz, -LIM, LIM);
    x0 = lx; z0 = lz; while ((double)((hx - lx) / size + 1) * ((hz - lz) / size + 1) > 4.0 * n + 4096) size *= 1.5f; inv = 1 / size; nx = (int)((hx - lx) * inv) + 1; nz = (int)((hz - lz) * inv) + 1;
    start.zero((size_t)nx * nz + 2); cell.resize(n + 16);
    parallel((n + 8191) / 8192, [&](int c) { for (int i = c * 8192; i < mn((c + 1) * 8192, n); i++) cell[i] = alive[i] > 0 ? cz(z[i]) * nx + cx(x[i]) : -1; });
    int* s = start.d + 1; for (int i = 0; i < n; i++) if (cell[i] >= 0) s[cell[i]]++;
    int t = 0; for (int i = 0; i < nx * nz; i++) { int c = s[i]; s[i] = t; t += c; }
    for (int i = 0; i < n; i++) if (cell[i] >= 0) id[s[cell[i]]++] = i;       // s[c] now ends cell c, so start[c] begins it
    start[(size_t)nx * nz + 1] = t; int m = t;
    parallel(nc, [&](int c) { const float* f = cols[c].from; float* o = cols[c].to; for (int i = 0; i < m; i++) o[i] = f[id[i]]; });
  }
};
