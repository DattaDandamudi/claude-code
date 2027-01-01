// Terrain simulation kernels for VAJRA. Built and called by build.py through ctypes.
//   gcc -O3 -march=native -ffast-math -fopenmp -shared -fPIC erode.c -o liberode.so -lm
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#ifdef _OPENMP
#include <omp.h>
#endif
#define CLAMP(v,a,b) ((v)<(a)?(a):(v)>(b)?(b):(v))
static inline uint32_t hash2(int32_t x, int32_t y, uint32_t s) { uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + s * 2246822519u; h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; h *= 2654435761u; return h ^ (h >> 15); }
static inline float grad(uint32_t h, float x, float y) { float a = (float)(h & 0xffff) * (6.2831853f / 65536.f); return cosf(a) * x + sinf(a) * y; }
static inline float gn(float x, float y, uint32_t s) {
  float fx = floorf(x), fy = floorf(y); int32_t ix = (int32_t)fx, iy = (int32_t)fy; float u = x - fx, v = y - fy;
  float su = u * u * u * (u * (u * 6 - 15) + 10), sv = v * v * v * (v * (v * 6 - 15) + 10);
  float a = grad(hash2(ix, iy, s), u, v), b = grad(hash2(ix + 1, iy, s), u - 1, v), c = grad(hash2(ix, iy + 1, s), u, v - 1), d = grad(hash2(ix + 1, iy + 1, s), u - 1, v - 1);
  return 1.5f * (a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv);
}
void fbm(const float *X, const float *Z, float *o, long n, int oct, float lac, float gain, uint32_t seed) {
#pragma omp parallel for schedule(static)
  for (long i = 0; i < n; i++) { float x = X[i], z = Z[i], a = 1, s = 0, t = 0; for (int k = 0; k < oct; k++) { s += a * gn(x, z, seed + k * 17); t += a; a *= gain; float nx = 0.8f * x - 0.6f * z, nz = 0.6f * x + 0.8f * z; x = nx * lac; z = nz * lac; } o[i] = s / t; }
}
// Musgrave ridged multifractal, 0..~1
void ridged(const float *X, const float *Z, float *o, long n, int oct, float lac, float gain, float sharp, uint32_t seed) {
#pragma omp parallel for schedule(static)
  for (long i = 0; i < n; i++) { float x = X[i], z = Z[i], a = 1, s = 0, t = 0, w = 1; for (int k = 0; k < oct; k++) { float r = 1.f - fabsf(gn(x, z, seed + k * 31)); r = powf(r > 0 ? r : 0, sharp); r *= w; w = CLAMP(r * 1.9f, 0.f, 1.f); s += a * r; t += a; a *= gain; float nx = 0.8f * x - 0.6f * z, nz = 0.6f * x + 0.8f * z; x = nx * lac; z = nz * lac; } o[i] = s / t; }
}
// ---- drainage: priority flood gives a receiver for every cell and a stack ordered from outlets upstream ----
typedef struct { float h; int32_t i; } HN;
static void hpush(HN *q, long *n, HN v) { long i = (*n)++; while (i > 0) { long p = (i - 1) >> 1; if (q[p].h <= v.h) break; q[i] = q[p]; i = p; } q[i] = v; }
static HN hpop(HN *q, long *n) { HN r = q[0], v = q[--(*n)]; long i = 0, m = *n; for (;;) { long c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && q[c + 1].h < q[c].h) c++; if (q[c].h >= v.h) break; q[i] = q[c]; i = c; } q[i] = v; return r; }
static const int DX[8] = {1, -1, 0, 0, 1, 1, -1, -1}, DZ[8] = {0, 0, 1, -1, 1, -1, 1, -1};
static const float DL[8] = {1, 1, 1, 1, 1.41421356f, 1.41421356f, 1.41421356f, 1.41421356f};
static void drainage(const float *H, int nx, int nz, int32_t *rec, float *rl, int32_t *order, uint32_t seed) {
  long N = (long)nx * nz, qn = 0, on = 0; HN *q = malloc(sizeof(HN) * (N + 8)); uint8_t *done = calloc(N, 1);
  for (int x = 0; x < nx; x++) for (int e = 0; e < 2; e++) { long i = x + (long)(e ? nz - 1 : 0) * nx; if (!done[i]) { done[i] = 1; rec[i] = -1; rl[i] = 1; hpush(q, &qn, (HN){H[i], (int32_t)i}); } }
  for (int z = 0; z < nz; z++) for (int e = 0; e < 2; e++) { long i = (e ? nx - 1 : 0) + (long)z * nx; if (!done[i]) { done[i] = 1; rec[i] = -1; rl[i] = 1; hpush(q, &qn, (HN){H[i], (int32_t)i}); } }
  while (qn) {
    HN c = hpop(q, &qn); order[on++] = c.i; int x = c.i % nx, z = c.i / nx;
    for (int k = 0; k < 8; k++) { int X = x + DX[k], Z = z + DZ[k]; if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue; long j = X + (long)Z * nx; if (done[j]) continue; done[j] = 1; rec[j] = c.i; rl[j] = DL[k]; float h = H[j]; if (h <= c.h) h = c.h + 1e-4f; hpush(q, &qn, (HN){h, (int32_t)j}); }
  }
  // steepest true descent where one exists (priority flood alone gives parallel streams on slopes)
#pragma omp parallel for schedule(static)
  for (long i = 0; i < N; i++) if (rec[i] >= 0) { int x = i % nx, z = i / nx; float best = 0; int bk = -1; for (int k = 0; k < 8; k++) { int X = x + DX[k], Z = z + DZ[k]; if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue; float s = (H[i] - H[X + (long)Z * nx]) / DL[k] * (0.93f + 0.14f * (hash2((int)i, k, seed) & 255) / 255.f); if (s > best) { best = s; bk = k; } } if (bk >= 0) { rec[i] = (int32_t)(x + DX[bk] + (long)(z + DZ[bk]) * nx); rl[i] = DL[bk]; } }
  free(q); free(done);
}
static int cmpH(const void *a, const void *b) { float x = ((const HN *)a)->h, y = ((const HN *)b)->h; return x < y ? -1 : x > y; }
// Implicit stream power incision (Braun and Willett 2013, n = 1), dh/dt = -K A^m S, on hardness K(x)
void stream_power(float *H, const float *K, int nx, int nz, float dx, float m, float dt, int iters, float *area, uint32_t seed) {
  long N = (long)nx * nz; int32_t *rec = malloc(N * 4), *ord = malloc(N * 4); float *rl = malloc(N * 4), *A = malloc(N * 4);
  for (int it = 0; it < iters; it++) {
    drainage(H, nx, nz, rec, rl, ord, seed + it);
    for (long i = 0; i < N; i++) A[i] = dx * dx;
    // descent receivers can precede in priority order only by height, so walk the order upstream to downstream
    for (long k = N - 1; k >= 0; k--) { int32_t i = ord[k]; if (rec[i] >= 0) A[rec[i]] += A[i]; }
    for (long k = 0; k < N; k++) { int32_t i = ord[k]; int32_t r = rec[i]; if (r < 0) continue; if (H[i] <= H[r]) continue; float F = K[i] * dt * powf(A[i], m) / (rl[i] * dx); H[i] = (H[i] + F * H[r]) / (1 + F); }
  }
  if (area) memcpy(area, A, N * 4);
  free(rec); free(ord); free(rl); free(A);
}
// Multiple flow direction accumulation, smooth enough to paint with
void flow_mfd(const float *H, int nx, int nz, float dx, float p, float *A) {
  long N = (long)nx * nz; HN *q = malloc(sizeof(HN) * N); for (long i = 0; i < N; i++) { q[i].h = -H[i]; q[i].i = (int32_t)i; A[i] = 1; }
  qsort(q, N, sizeof(HN), cmpH);
  for (long k = 0; k < N; k++) { int32_t i = q[k].i; int x = i % nx, z = i / nx; float w[8], s = 0; for (int d = 0; d < 8; d++) { w[d] = 0; int X = x + DX[d], Z = z + DZ[d]; if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue; float dh = (H[i] - H[X + (long)Z * nx]) / DL[d]; if (dh > 0) { w[d] = powf(dh, p); s += w[d]; } } if (s > 0) for (int d = 0; d < 8; d++) if (w[d] > 0) A[x + DX[d] + (long)(z + DZ[d]) * nx] += A[i] * w[d] / s; }
  free(q); (void)dx;
}
// ---- particle hydraulic erosion: droplets carry sediment, erode through a soft brush, deposit where they slow ----
static inline uint32_t rnd(uint32_t *s) { *s ^= *s << 13; *s ^= *s >> 17; *s ^= *s << 5; return *s; }
void droplets(float *H, const float *soft, int nx, int nz, float dx, long nd, int life, int rad, float inertia, float capacity, float erodeRate, float depositRate, float evap, float *flow, float *dep, uint32_t seed) {
  int bn = 0; int bx[1024], bz[1024]; float bw[1024], bs = 0;
  for (int z = -rad; z <= rad; z++) for (int x = -rad; x <= rad; x++) { float d = sqrtf((float)(x * x + z * z)); if (d < rad + 0.01f && bn < 1024) { bx[bn] = x; bz[bn] = z; bw[bn] = rad ? 1.f - d / (rad + 0.01f) : 1.f; bs += bw[bn]; bn++; } }
  for (int i = 0; i < bn; i++) bw[i] /= bs;
  const float inv = 1.f / dx; // work with slopes so results do not depend on the cell size
#pragma omp parallel for schedule(dynamic, 4096)
  for (long d = 0; d < nd; d++) {
    uint32_t s = hash2((int32_t)d, (int32_t)(d >> 31), seed) | 1u; float x = (rnd(&s) % 1000003) / 1000003.f * (nx - 3) + 1, z = (rnd(&s) % 1000003) / 1000003.f * (nz - 3) + 1;
    float vx = 0, vz = 0, sp = 1, water = 1, sed = 0;
    for (int l = 0; l < life; l++) {
      int ix = (int)x, iz = (int)z; float u = x - ix, v = z - iz; long i = ix + (long)iz * nx; float a = H[i], b = H[i + 1], c = H[i + nx], e = H[i + nx + 1];
      float gx = (b - a) * (1 - v) + (e - c) * v, gz = (c - a) * (1 - u) + (e - b) * u, h = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v;
      vx = vx * inertia - gx * inv * (1 - inertia); vz = vz * inertia - gz * inv * (1 - inertia); float L = sqrtf(vx * vx + vz * vz);
      if (L < 1e-6f) break; vx /= L; vz /= L; float X = x + vx, Z = z + vz; if (X < 1 || Z < 1 || X >= nx - 2 || Z >= nz - 2) break;
      int jx = (int)X, jz = (int)Z; float U = X - jx, V = Z - jz; long j = jx + (long)jz * nx; float nh = H[j] * (1 - U) * (1 - V) + H[j + 1] * U * (1 - V) + H[j + nx] * (1 - U) * V + H[j + nx + 1] * U * V;
      float dh = nh - h, slope = -dh * inv, cap = CLAMP(slope, 0.004f, 1.2f) * sp * water * capacity * dx; if (flow) flow[i] += water;
      if (sed > cap || dh > 0) { float amt = dh > 0 ? fminf(dh, sed) : (sed - cap) * depositRate; sed -= amt; H[i] += amt * (1 - u) * (1 - v); H[i + 1] += amt * u * (1 - v); H[i + nx] += amt * (1 - u) * v; H[i + nx + 1] += amt * u * v; if (dep) dep[i] += amt; }
      else { float got = 0, amt = fminf((cap - sed) * erodeRate * soft[i], -dh); for (int k = 0; k < bn; k++) { int qx = ix + bx[k], qz = iz + bz[k]; if (qx < 0 || qz < 0 || qx >= nx || qz >= nz) continue; long q = qx + (long)qz * nx; float room = H[q] - nh, take = fminf(amt * bw[k], room); if (take > 0) { H[q] -= take; got += take; } } if (dep) dep[i] -= got; sed += got; }
      sp = sqrtf(fmaxf(0.f, sp * sp - dh * inv * 4.f)); if (sp > 6) sp = 6; water *= 1 - evap; x = X; z = Z; if (water < 0.02f) break;
    }
  }
}
// ---- thermal erosion: anything steeper than the local talus tangent slides to its lower neighbours ----
void thermal(float *H, const float *talus, int nx, int nz, float dx, int iters, float rate, float *dep) {
  long N = (long)nx * nz; float *D = malloc(N * 4);
  for (int it = 0; it < iters; it++) {
    memset(D, 0, N * 4);
#pragma omp parallel for schedule(static)
    for (int z = 1; z < nz - 1; z++) for (int x = 1; x < nx - 1; x++) {
      long i = x + (long)z * nx; float s = 0; // gather form: net exchange with each neighbour, so it is safe in parallel and conserves mass
      for (int k = 0; k < 8; k++) { long j = i + DX[k] + (long)DZ[k] * nx; float dh = H[j] - H[i], t = (dh > 0 ? talus[j] : talus[i]) * dx * DL[k]; if (dh > t) s += dh - t; else if (dh < -t) s += dh + t; }
      D[i] = s * rate * 0.125f;
    }
#pragma omp parallel for schedule(static)
    for (long i = 0; i < N; i++) { H[i] += D[i]; if (dep && D[i] > 0) dep[i] += D[i]; }
  }
  free(D);
}
// Sky visibility from horizons in nd directions, 0..1
void skyvis(const float *H, int nx, int nz, float dx, int nd, float maxd, float *o) {
#pragma omp parallel for schedule(dynamic, 8)
  for (int z = 0; z < nz; z++) for (int x = 0; x < nx; x++) {
    float s = 0, h0 = H[x + (long)z * nx];
    for (int k = 0; k < nd; k++) { float a = (k + 0.37f) * 6.2831853f / nd, cx = cosf(a), cz = sinf(a), m = 0; for (float t = 1.0f; t * dx < maxd; t = t * 1.35f + 0.6f) { int X = (int)lrintf(x + cx * t), Z = (int)lrintf(z + cz * t); if (X < 0 || Z < 0 || X >= nx || Z >= nz) break; float g = (H[X + (long)Z * nx] - h0) / (t * dx); if (g > m) m = g; } float sn = m / sqrtf(1 + m * m); s += 1 - sn; }
    o[x + (long)z * nx] = s / nd;
  }
}
// ---- small ray marcher for looking at silhouettes without a browser ----
static float samp(const float *H, int nx, int nz, float fx, float fz) { if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return -1e9f; int x = (int)fx, z = (int)fz; float u = fx - x, v = fz - z; long i = x + (long)z * nx; return (H[i] * (1 - u) + H[i + 1] * u) * (1 - v) + (H[i + nx] * (1 - u) + H[i + nx + 1] * u) * v; }
void preview(const float *C, int cx, int cz, float cx0, float cz0, float cdx, const float *F, int fx, int fz, float fx0, float fz0, float fdx, const float *cam, const float *sun, int W, int Ht, uint8_t *img) {
  float f[3] = {cam[3] - cam[0], cam[4] - cam[1], cam[5] - cam[2]}, L = sqrtf(f[0] * f[0] + f[1] * f[1] + f[2] * f[2]); for (int i = 0; i < 3; i++) f[i] /= L;
  float r[3] = {-f[2], 0, f[0]}; L = sqrtf(r[0] * r[0] + r[2] * r[2]); r[0] /= L; r[2] /= L; float up[3] = {r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]}; float th = tanf(cam[6] * 0.5f * 0.0174533f);
#define HT(X,Z) ({ float _h = samp(C, cx, cz, ((X) - cx0) / cdx, ((Z) - cz0) / cdx); if (_h < -1e8f) _h = samp(F, fx, fz, ((X) - fx0) / fdx, ((Z) - fz0) / fdx); _h; })
#pragma omp parallel for schedule(dynamic, 4)
  for (int py = 0; py < Ht; py++) for (int px = 0; px < W; px++) {
    float a = (2 * (px + .5f) / W - 1) * th * W / Ht, b = (1 - 2 * (py + .5f) / Ht) * th, d[3]; for (int i = 0; i < 3; i++) d[i] = f[i] + r[i] * a + up[i] * b; float l = sqrtf(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); for (int i = 0; i < 3; i++) d[i] /= l;
    float t = 0.3f, pt = 0; int hit = 0; for (int k = 0; k < 900 && t < 6000; k++) { float x = cam[0] + d[0] * t, y = cam[1] + d[1] * t, z = cam[2] + d[2] * t, h = HT(x, z); if (h < -1e8f) h = -100; if (y < h) { hit = 1; break; } pt = t; t += fmaxf(0.02f + t * 0.003f, (y - h) * 0.35f); }
    float col[3], sky = CLAMP(0.5f + d[1] * 1.2f, 0, 1); col[0] = 0.85f - 0.5f * sky; col[1] = 0.72f - 0.32f * sky; col[2] = 0.6f - 0.02f * sky;
    if (hit) { for (int k = 0; k < 12; k++) { float m = 0.5f * (t + pt), y = cam[1] + d[1] * m; if (y < HT(cam[0] + d[0] * m, cam[2] + d[2] * m)) t = m; else pt = m; }
      float x = cam[0] + d[0] * t, z = cam[2] + d[2] * t, e = fmaxf(0.5f, t * 0.0016f), hx = HT(x + e, z) - HT(x - e, z), hz = HT(x, z + e) - HT(x, z - e), y = HT(x, z); float n[3] = {-hx, 2 * e, -hz}; l = sqrtf(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]); for (int i = 0; i < 3; i++) n[i] /= l;
      float nl = n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]; if (nl > 0) { float s = 1.5f; for (int k = 0; k < 90 && s < 1500; k++) { float q = y + 0.4f + sun[1] * s, h = HT(x + sun[0] * s, z + sun[2] * s); if (q < h) { nl = 0; break; } s += fmaxf(1.f, (q - h) * 0.6f); } } if (nl < 0) nl = 0;
      float al[3] = {0.42f, 0.33f, 0.24f}; if (n[1] < 0.72f) { al[0] = 0.3f; al[1] = 0.27f; al[2] = 0.25f; } if (y > 170 && n[1] > 0.6f) { al[0] = al[1] = al[2] = 0.8f; }
      float fog = 1 - expf(-t / 2600.f), am = 0.32f + 0.2f * n[1]; float sc[3] = {1.5f, 1.05f, 0.7f}, ac[3] = {0.55f, 0.6f, 0.85f}, fc[3] = {0.72f, 0.62f, 0.58f}; for (int i = 0; i < 3; i++) col[i] = (al[i] * (nl * sc[i] * 1.6f + am * ac[i])) * (1 - fog) + fc[i] * fog; }
    for (int i = 0; i < 3; i++) img[(px + (long)py * W) * 3 + i] = (uint8_t)(255 * powf(CLAMP(col[i], 0, 1), 1 / 2.2f));
  }
}
