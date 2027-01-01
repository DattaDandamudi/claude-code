// Relief-carving kernel for the trim sheet. Built by carve.py with gcc -O3 -fopenmp.
// 1. sdf_trace: orthographic sphere tracing of a CSG tree of smooth-blended 3D primitives into a height patch (+ stroke id)
// 2. raster_grid: z-buffer rasteriser for finely tessellated parametric patches (petals, leaves, feathers, ears)
// 3. height-domain sculpting: conforming beads/tubes, engraving distance fields, draft walls, erosion, horizon AO
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <omp.h>
#define NP 20
// prim layout: 0 type, 1 stroke id, 2 group, 3..9 params, 10..18 rotation (row-major world->local), 19 z scale
// types: 0 round cone (ax ay az bx by bz r1, r2 in [10]), 1 ellipsoid (cx cy cz rx ry rz), 2 rounded box (cx cy cz hx hy hz round)
static inline float smin(float a, float b, float k) { if (k <= 0) return a < b ? a : b; float h = k - fabsf(a - b); if (h <= 0) return a < b ? a : b; return (a < b ? a : b) - h * h * 0.25f / k; }
static inline float cone(const float *q, float px, float py, float pz) {
  float zs = q[19], iz = 1.f / zs;
  float ax = q[3], ay = q[4], az = q[5] * iz, bx = q[6], by = q[7], bz = q[8] * iz, r1 = q[9], r2 = q[10]; pz *= iz;
  float bax = bx - ax, bay = by - ay, baz = bz - az, pax = px - ax, pay = py - ay, paz = pz - az;
  float l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2, a2 = l2 - rr * rr;
  float ms = zs < 1 ? zs : 1.f;
  if (l2 < 1e-10f || a2 <= 0) { float dx = r1 > r2 ? pax : px - bx, dy = r1 > r2 ? pay : py - by, dz = r1 > r2 ? paz : pz - bz; return (sqrtf(dx * dx + dy * dy + dz * dz) - (r1 > r2 ? r1 : r2)) * ms; }
  float il2 = 1.f / l2, y = pax * bax + pay * bay + paz * baz, z = y - l2;
  float vx = pax * l2 - bax * y, vy = pay * l2 - bay * y, vz = paz * l2 - baz * y;
  float x2 = vx * vx + vy * vy + vz * vz, y2 = y * y * l2, z2 = z * z * l2, k = (rr > 0 ? 1.f : -1.f) * rr * rr * x2, d;
  if ((z > 0 ? 1.f : -1.f) * a2 * z2 > k) d = sqrtf(x2 + z2) * il2 - r2;
  else if ((y > 0 ? 1.f : -1.f) * a2 * y2 < k) d = sqrtf(x2 + y2) * il2 - r1;
  else d = (sqrtf(x2 * a2 * il2) + y * rr) * il2 - r1;
  return d * ms;
}
static inline float ell(const float *q, float px, float py, float pz) {
  float x = px - q[3], y = py - q[4], z = pz - q[5]; const float *m = q + 10;
  float a = m[0] * x + m[1] * y + m[2] * z, b = m[3] * x + m[4] * y + m[5] * z, c = m[6] * x + m[7] * y + m[8] * z;
  float ra = q[6], rb = q[7], rc = q[8];
  float k0 = sqrtf(a * a / (ra * ra) + b * b / (rb * rb) + c * c / (rc * rc)), k1 = sqrtf(a * a / (ra * ra * ra * ra) + b * b / (rb * rb * rb * rb) + c * c / (rc * rc * rc * rc));
  return k1 < 1e-9f ? -fminf(ra, fminf(rb, rc)) : k0 * (k0 - 1.f) / k1;
}
static inline float box(const float *q, float px, float py, float pz) {
  float x = px - q[3], y = py - q[4], z = pz - q[5]; const float *m = q + 10; float r = q[9];
  float a = fabsf(m[0] * x + m[1] * y + m[2] * z) - q[6] + r, b = fabsf(m[3] * x + m[4] * y + m[5] * z) - q[7] + r, c = fabsf(m[6] * x + m[7] * y + m[8] * z) - q[8] + r;
  float o = sqrtf((a > 0 ? a * a : 0) + (b > 0 ? b * b : 0) + (c > 0 ? c * c : 0)), i = fmaxf(a, fmaxf(b, c)); return o + (i < 0 ? i : 0) - r;
}
static inline float prim(const float *q, float x, float y, float z) { int t = (int)q[0]; return t == 0 ? cone(q, x, y, z) : t == 1 ? ell(q, x, y, z) : box(q, x, y, z); }
static float eval(const float *P, const int *L, int n, const float *G, float x, float y, float z, int *id) {
  // L sorted by group then stroke. G: per group [k, op, k2, _]
  float d = 1e9f; int i = 0, best = -1; float bd = 1e9f;
  while (i < n) {
    int g = (int)P[L[i] * NP + 2]; float dg = 1e9f, gk = G[g * 4], bg = 1e9f; int ig = -1;
    while (i < n && (int)P[L[i] * NP + 2] == g) {
      int s = (int)P[L[i] * NP + 1]; float ds = 1e9f;
      while (i < n && (int)P[L[i] * NP + 1] == s && (int)P[L[i] * NP + 2] == g) { float e = prim(P + L[i] * NP, x, y, z); if (e < ds) ds = e; i++; }
      if (ds < bg) { bg = ds; ig = s; }
      dg = smin(dg, ds, gk);
    }
    if (G[g * 4 + 1] < 0.5f) { if (dg < bd) { bd = dg; best = ig; } d = smin(d, dg, G[g * 4 + 2]); }
    else d = -smin(-d, dg, G[g * 4 + 2]);
  }
  if (id) *id = best; return d;
}
// bb: per prim x0 x1 y0 y1 z1 (z top), already padded by blend radius
void sdf_trace(const float *P, const float *bb, int n, const float *G, float x0, float ytop, float ppc, int w, int h, float zfloor, float *H, int *ID) {
  const int T = 16; int tx = (w + T - 1) / T, ty = (h + T - 1) / T;
#pragma omp parallel for schedule(dynamic, 4)
  for (int t = 0; t < tx * ty; t++) {
    int X = (t % tx) * T, Y = (t / tx) * T; float cx0 = x0 + X / ppc, cx1 = x0 + (X + T) / ppc, cy1 = ytop - Y / ppc, cy0 = ytop - (Y + T) / ppc;
    int *L = malloc(sizeof(int) * (n + 1)), m = 0; float zt = zfloor;
    for (int i = 0; i < n; i++) { const float *b = bb + i * 5; if (b[0] < cx1 && b[1] > cx0 && b[2] < cy1 && b[3] > cy0) { L[m++] = i; if (b[4] > zt) zt = b[4]; } }
    for (int y = Y; y < Y + T && y < h; y++) for (int x = X; x < X + T && x < w; x++) {
      float px = x0 + (x + .5f) / ppc, py = ytop - (y + .5f) / ppc, z = zt, d = 0; int id = -1, hit = 0;
      if (m) for (int s = 0; s < 160 && z > zfloor; s++) { d = eval(P, L, m, G, px, py, z, 0); if (d < 0.0015f) { hit = 1; break; } z -= d * 0.92f; }
      if (hit) { eval(P, L, m, G, px, py, z, &id); H[y * w + x] = z; } else H[y * w + x] = -1e6f;
      if (ID) ID[y * w + x] = id;
    }
    free(L);
  }
}
// grid of (nv,nu,3) vertices in cm, written with max into H; M (optional) receives val where it wins
void raster_grid(const float *V, int nu, int nv, float x0, float ytop, float ppc, int w, int h, float *H, float *M, const float *A) {
  for (int j = 0; j < nv - 1; j++) for (int i = 0; i < nu - 1; i++) {
    int q[4] = {j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i};
    for (int t = 0; t < 2; t++) {
      int a = q[0], b = q[1 + t], c = q[2 + t];
      float ax = (V[a * 3] - x0) * ppc - .5f, ay = (ytop - V[a * 3 + 1]) * ppc - .5f, bx = (V[b * 3] - x0) * ppc - .5f, by = (ytop - V[b * 3 + 1]) * ppc - .5f, cx = (V[c * 3] - x0) * ppc - .5f, cy = (ytop - V[c * 3 + 1]) * ppc - .5f;
      float ar = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (fabsf(ar) < 1e-9f) continue; float ia = 1.f / ar;
      int mx = (int)ceilf(fminf(ax, fminf(bx, cx)) - 1e-3f), Mx = (int)floorf(fmaxf(ax, fmaxf(bx, cx)) + 1e-3f), my = (int)ceilf(fminf(ay, fminf(by, cy)) - 1e-3f), My = (int)floorf(fmaxf(ay, fmaxf(by, cy)) + 1e-3f);
      if (mx < 0) mx = 0; if (my < 0) my = 0; if (Mx > w - 1) Mx = w - 1; if (My > h - 1) My = h - 1;
      for (int y = my; y <= My; y++) for (int x = mx; x <= Mx; x++) {
        float u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) * ia, v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) * ia;
        if (u < -1e-3f || v < -1e-3f || u + v > 1.002f) continue; float z = V[a * 3 + 2] + u * (V[b * 3 + 2] - V[a * 3 + 2]) + v * (V[c * 3 + 2] - V[a * 3 + 2]);
        if (z > H[y * w + x]) { H[y * w + x] = z; if (M) M[y * w + x] = A[a] + u * (A[b] - A[a]) + v * (A[c] - A[a]); }
      }
    }
  }
}
// distance to polyline: D distance, S arc length at nearest, T signed lateral offset. seg count n-1. brute force inside maxd band
void poly_dist(const float *p, int n, float x0, float ytop, float ppc, int w, int h, float maxd, float *D, float *S, float *T) {
  for (int i = 0; i < w * h; i++) D[i] = 1e9f;
  float s0 = 0;
  for (int k = 0; k < n - 1; k++) {
    float ax = p[k * 2], ay = p[k * 2 + 1], bx = p[k * 2 + 2], by = p[k * 2 + 3], dx = bx - ax, dy = by - ay, L = sqrtf(dx * dx + dy * dy); if (L < 1e-9f) continue; float il = 1 / (L * L);
    int X0 = (int)floorf((fminf(ax, bx) - maxd - x0) * ppc), X1 = (int)ceilf((fmaxf(ax, bx) + maxd - x0) * ppc), Y0 = (int)floorf((ytop - fmaxf(ay, by) - maxd) * ppc), Y1 = (int)ceilf((ytop - fminf(ay, by) + maxd) * ppc);
    if (X0 < 0) X0 = 0; if (Y0 < 0) Y0 = 0; if (X1 > w) X1 = w; if (Y1 > h) Y1 = h;
    for (int y = Y0; y < Y1; y++) for (int x = X0; x < X1; x++) {
      float px = x0 + (x + .5f) / ppc - ax, py = ytop - (y + .5f) / ppc - ay, t = (px * dx + py * dy) * il; t = t < 0 ? 0 : t > 1 ? 1 : t;
      float ex = px - dx * t, ey = py - dy * t, d = sqrtf(ex * ex + ey * ey); int i = y * w + x;
      if (d < D[i]) { D[i] = d; if (S) S[i] = s0 + t * L; if (T) T[i] = (dx * py - dy * px) > 0 ? d : -d; }
    }
    s0 += L;
  }
}
// signed distance to closed polygon, negative inside
void poly_sdf(const float *p, int n, float x0, float ytop, float ppc, int w, int h, float *D) {
#pragma omp parallel for schedule(dynamic, 8)
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    float px = x0 + (x + .5f) / ppc, py = ytop - (y + .5f) / ppc, d = 1e18f; int in = 0;
    for (int i = 0, j = n - 1; i < n; j = i++) {
      float ex = p[j * 2] - p[i * 2], ey = p[j * 2 + 1] - p[i * 2 + 1], wx = px - p[i * 2], wy = py - p[i * 2 + 1], l = ex * ex + ey * ey, t = l > 0 ? (wx * ex + wy * ey) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      float bx = wx - ex * t, by = wy - ey * t, e = bx * bx + by * by; if (e < d) d = e;
      if ((p[i * 2 + 1] > py) != (p[j * 2 + 1] > py) && px < ex * (py - p[i * 2 + 1]) / ey + p[i * 2]) in = !in;
    }
    D[y * w + x] = in ? -sqrtf(d) : sqrtf(d);
  }
}
// stamp n ellipsoidal domes: s = [x y z r squash]
void stamp(const float *s, int n, float x0, float ytop, float ppc, int w, int h, float *H, int mode) {
  for (int k = 0; k < n; k++) {
    const float *q = s + k * 5; float cx = (q[0] - x0) * ppc - .5f, cy = (ytop - q[1]) * ppc - .5f, r = q[3] * ppc;
    int X0 = (int)ceilf(cx - r), X1 = (int)floorf(cx + r), Y0 = (int)ceilf(cy - r), Y1 = (int)floorf(cy + r); if (X0 < 0) X0 = 0; if (Y0 < 0) Y0 = 0; if (X1 > w - 1) X1 = w - 1; if (Y1 > h - 1) Y1 = h - 1;
    for (int y = Y0; y <= Y1; y++) for (int x = X0; x <= X1; x++) {
      float d2 = ((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (r * r); if (d2 >= 1) continue; float z = sqrtf(1 - d2) * q[3] * q[4]; int i = y * w + x;
      if (mode == 0) { z += q[2]; if (z > H[i]) H[i] = z; } else { z = q[2] - z; if (z < H[i]) H[i] = z; }
    }
  }
}
// draft walls: H = max_q H(q) - s |p-q| (s in height per px), periodic in x. chamfer sweeps
void draft(float *H, int w, int h, float s, int wrap) {
  const int dx[8] = {-1, 0, 1, -1, -2, 2, -1, 1}, dy[8] = {-1, -1, -1, 0, -1, -1, -2, -2}; float c[8]; for (int i = 0; i < 8; i++) c[i] = s * sqrtf(dx[i] * dx[i] + dy[i] * dy[i]);
  for (int pass = 0; pass < 2; pass++) {
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { float v = H[y * w + x]; for (int k = 0; k < 8; k++) { int X = x + dx[k], Y = y + dy[k]; if (Y < 0) continue; if (X < 0 || X >= w) { if (!wrap) continue; X = (X + w) % w; } float e = H[Y * w + X] - c[k]; if (e > v) v = e; } H[y * w + x] = v; }
    for (int y = h - 1; y >= 0; y--) for (int x = w - 1; x >= 0; x--) { float v = H[y * w + x]; for (int k = 0; k < 8; k++) { int X = x - dx[k], Y = y - dy[k]; if (Y >= h) continue; if (X < 0 || X >= w) { if (!wrap) continue; X = (X + w) % w; } float e = H[Y * w + X] - c[k]; if (e > v) v = e; } H[y * w + x] = v; }
  }
}
// horizon ambient occlusion over a height field in px units, cosine weighted about the surface normal's flat approximation; wraps in x, clamps in y inside [row bands]
void horizon_ao(const float *H, int w, int h, int dirs, int steps, float maxr, const int *band, float *A) {
#pragma omp parallel for schedule(dynamic, 16)
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    float z = H[y * w + x], acc = 0; int b = band ? band[y] : 0;
    for (int d = 0; d < dirs; d++) {
      float jit = (float)(((x * 7 + y * 13) & 15)) / 16.f, th = (d + jit * 0.999f) * 6.2831853f / dirs, c = cosf(th), s = sinf(th), m = 0;
      for (int k = 1; k <= steps; k++) { float t = (float)k / steps, r = 1.f + t * t * maxr; int X = (int)lroundf(x + c * r), Y = (int)lroundf(y + s * r); if (Y < 0 || Y >= h) break; if (band && band[Y] != b) break; X = ((X % w) + w) % w; float e = (H[Y * w + X] - z) / r; if (e > m) m = e; }
      acc += 1.f / (1.f + m * m);
    }
    A[y * w + x] = acc / dirs;
  }
}
// directional shadow for the relight preview: light direction (lx,ly,lz) in image space (x right, y down, z out)
void hf_shadow(const float *H, int w, int h, float lx, float ly, float lz, int steps, float *S) {
  float l = sqrtf(lx * lx + ly * ly), sx = lx / l, sy = ly / l, sl = lz / l;
#pragma omp parallel for schedule(dynamic, 16)
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    float z = H[y * w + x] + .3f, v = 1;
    for (int k = 1; k <= steps; k++) { float r = k * (k < 24 ? 1.f : 1.f + (k - 24) * .06f); float X = x + sx * r, Y = y + sy * r; int xi = (int)lroundf(X), yi = (int)lroundf(Y); if (yi < 0 || yi >= h) break; xi = ((xi % w) + w) % w; float g = (z + sl * r - H[yi * w + xi]) / (r * .06f + .6f); if (g < v) { v = g; if (v <= 0) { v = 0; break; } } }
    S[y * w + x] = v;
  }
}
// fracture scoops: q = [x y r z0 ax ay bowl rough], a tilted rough bowl through (x,y,z0) removes what stands above it. px units, wraps in x, stays inside its band
void chips(float *H, const float *N, const int *band, int w, int h, const float *Q, int n) {
  for (int k = 0; k < n; k++) {
    const float *q = Q + k * 8; int R = (int)ceilf(q[2] * 1.6f), cx = (int)q[0], cy = (int)q[1]; if (cy < 0 || cy >= h) continue; int b = band[cy];
    for (int dy = -R; dy <= R; dy++) { int y = cy + dy; if (y < 0 || y >= h || band[y] != b) continue; for (int dx = -R; dx <= R; dx++) { int x = ((cx + dx) % w + w) % w, i = y * w + x; float r = sqrtf(dx * dx + dy * dy) / (q[2] * fmaxf(.45f, 1.f + .45f * N[i])); if (r > 1.5f) continue; float z = q[3] + q[4] * dx + q[5] * dy + q[6] * r * r * r + (r > .9f ? (r - .9f) * q[2] * 2.2f : 0) + q[7] * N[(y * w + (x * 3 + 97) % w)] ; if (z < H[i]) H[i] = z; } }
  }
}
