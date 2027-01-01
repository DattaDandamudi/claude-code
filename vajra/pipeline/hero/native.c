// Small native kernel for the hero pipeline: BVH ray casts, closest point, AO, UV rasteriser and a preview renderer.
// gcc -O3 -march=native -ffast-math -fopenmp -shared -fPIC native.c -o native.so -lm
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <omp.h>
typedef struct { float x, y, z; } v3;
static inline v3 V(float x, float y, float z) { v3 r = {x, y, z}; return r; }
static inline v3 add(v3 a, v3 b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline v3 sub(v3 a, v3 b) { return V(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline v3 mul(v3 a, float s) { return V(a.x * s, a.y * s, a.z * s); }
static inline v3 mulv(v3 a, v3 b) { return V(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline float dot(v3 a, v3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline v3 cross(v3 a, v3 b) { return V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
static inline v3 norm(v3 a) { float l = dot(a, a); return l > 1e-20f ? mul(a, 1.f / sqrtf(l)) : V(0, 0, 1); }
static inline float mx(float a, float b) { return a > b ? a : b; }
static inline float mn(float a, float b) { return a < b ? a : b; }
static inline float cl(float x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
typedef struct { v3 lo; int left; v3 hi; int n; } node; // n>0 leaf: left = first
typedef struct { int w, h; uint8_t *p; } tex;           // rgba8
typedef struct { tex col, nrm, orm; float base[4]; float rough, metal, alpha_cut, sss; int two, kind; float nscale; } mat;
typedef struct { int nt; v3 *a, *e1, *e2; int *id; node *nd; int nn; const int *F; const float *P, *N, *UV, *T; const int *M; mat *mats; } scene;

static void bounds(v3 *c, v3 *lo, v3 *hi, int *ix, int s, int e, v3 *L, v3 *H, v3 *cL, v3 *cH) {
  *L = *cL = V(1e30f, 1e30f, 1e30f); *H = *cH = V(-1e30f, -1e30f, -1e30f);
  for (int i = s; i < e; i++) { int k = ix[i];
#define G(a) L->a = mn(L->a, lo[k].a); H->a = mx(H->a, hi[k].a); cL->a = mn(cL->a, c[k].a); cH->a = mx(cH->a, c[k].a);
    G(x) G(y) G(z)
  }
}
static float area(v3 a, v3 b) { v3 d = sub(b, a); return d.x < 0 ? 0 : d.x * d.y + d.y * d.z + d.z * d.x; }
static int build(scene *S, v3 *c, v3 *lo, v3 *hi, int *ix, int s, int e, int me) {
  v3 L, H, cL, cH; bounds(c, lo, hi, ix, s, e, &L, &H, &cL, &cH); node *N = &S->nd[me]; N->lo = L; N->hi = H; int n = e - s; if (n <= 3) { N->left = s; N->n = n; return me; }
  v3 d = sub(cH, cL); int ax = d.x > d.y ? (d.x > d.z ? 0 : 2) : (d.y > d.z ? 1 : 2); float o = (&cL.x)[ax], w = (&d.x)[ax]; int m = (s + e) / 2;
  if (w > 1e-9f) { enum { B = 16 }; v3 bl[B], bh[B]; int bn[B] = {0}; for (int i = 0; i < B; i++) { bl[i] = V(1e30f, 1e30f, 1e30f); bh[i] = V(-1e30f, -1e30f, -1e30f); }
    for (int i = s; i < e; i++) { int k = ix[i], b = (int)(((&c[k].x)[ax] - o) / w * B); if (b > B - 1) b = B - 1; bn[b]++; bl[b] = V(mn(bl[b].x, lo[k].x), mn(bl[b].y, lo[k].y), mn(bl[b].z, lo[k].z)); bh[b] = V(mx(bh[b].x, hi[k].x), mx(bh[b].y, hi[k].y), mx(bh[b].z, hi[k].z)); }
    float best = 1e30f; int bi = -1; for (int j = 1; j < B; j++) { v3 l1 = V(1e30f, 1e30f, 1e30f), h1 = V(-1e30f, -1e30f, -1e30f), l2 = l1, h2 = h1; int n1 = 0, n2 = 0; for (int i = 0; i < B; i++) { v3 *l = i < j ? &l1 : &l2, *h = i < j ? &h1 : &h2; if (!bn[i]) continue; *(i < j ? &n1 : &n2) += bn[i]; *l = V(mn(l->x, bl[i].x), mn(l->y, bl[i].y), mn(l->z, bl[i].z)); *h = V(mx(h->x, bh[i].x), mx(h->y, bh[i].y), mx(h->z, bh[i].z)); } if (!n1 || !n2) continue; float q = n1 * area(l1, h1) + n2 * area(l2, h2); if (q < best) { best = q; bi = j; } }
    if (bi > 0) { int i = s, j = e - 1; while (i <= j) { int k = ix[i], b = (int)(((&c[k].x)[ax] - o) / w * B); if (b > B - 1) b = B - 1; if (b < bi) i++; else { ix[i] = ix[j]; ix[j] = k; j--; } } if (i > s && i < e) m = i; } }
  int l = S->nn; S->nn += 2; N->left = l; N->n = 0; build(S, c, lo, hi, ix, s, m, l); build(S, c, lo, hi, ix, m, e, l + 1); return me;
}
scene *sc_new(const float *P, const int *F, int nt) {
  scene *S = calloc(1, sizeof(scene)); S->nt = nt; S->a = malloc(sizeof(v3) * nt); S->e1 = malloc(sizeof(v3) * nt); S->e2 = malloc(sizeof(v3) * nt); S->id = malloc(sizeof(int) * nt); S->nd = malloc(sizeof(node) * (2 * nt + 2)); S->F = F; S->P = P;
  v3 *c = malloc(sizeof(v3) * nt), *lo = malloc(sizeof(v3) * nt), *hi = malloc(sizeof(v3) * nt);
  for (int i = 0; i < nt; i++) { const v3 *p = (const v3 *)P; v3 A = p[F[i * 3]], B = p[F[i * 3 + 1]], C = p[F[i * 3 + 2]]; lo[i] = V(mn(A.x, mn(B.x, C.x)), mn(A.y, mn(B.y, C.y)), mn(A.z, mn(B.z, C.z))); hi[i] = V(mx(A.x, mx(B.x, C.x)), mx(A.y, mx(B.y, C.y)), mx(A.z, mx(B.z, C.z))); c[i] = mul(add(lo[i], hi[i]), .5f); S->id[i] = i; }
  S->nn = 1; build(S, c, lo, hi, S->id, 0, nt, 0); const v3 *p = (const v3 *)P;
  for (int i = 0; i < nt; i++) { int k = S->id[i]; v3 A = p[F[k * 3]]; S->a[i] = A; S->e1[i] = sub(p[F[k * 3 + 1]], A); S->e2[i] = sub(p[F[k * 3 + 2]], A); }
  free(c); free(lo); free(hi); return S;
}
void sc_free(scene *S) { free(S->a); free(S->e1); free(S->e2); free(S->id); free(S->nd); free(S->mats); free(S); }
static inline void texel(const tex *t, float u, float v, float *o) { // bilinear, repeat
  u = (u - floorf(u)) * t->w - .5f; v = (v - floorf(v)) * t->h - .5f; int x = (int)floorf(u), y = (int)floorf(v); float fx = u - x, fy = v - y; int x0 = (x + t->w) % t->w, x1 = (x + 1) % t->w, y0 = (y + t->h) % t->h, y1 = (y + 1) % t->h;
  const uint8_t *a = t->p + 4 * (size_t)(y0 * t->w + x0), *b = t->p + 4 * (size_t)(y0 * t->w + x1), *c = t->p + 4 * (size_t)(y1 * t->w + x0), *d = t->p + 4 * (size_t)(y1 * t->w + x1);
  for (int i = 0; i < 4; i++) o[i] = ((a[i] * (1 - fx) + b[i] * fx) * (1 - fy) + (c[i] * (1 - fx) + d[i] * fx) * fy) / 255.f; }
static inline int opaque(const scene *S, int k, float u, float v) { if (!S->mats) return 1; const mat *m = &S->mats[S->M[k]]; if (m->alpha_cut <= 0 || !m->col.p) return 1; const int *f = S->F + k * 3; float w = 1 - u - v, U = 0, VV = 0; U = S->UV[f[0] * 2] * w + S->UV[f[1] * 2] * u + S->UV[f[2] * 2] * v; VV = S->UV[f[0] * 2 + 1] * w + S->UV[f[1] * 2 + 1] * u + S->UV[f[2] * 2 + 1] * v; float c[4]; texel(&m->col, U, VV, c); return c[3] >= m->alpha_cut; }
static int trace(const scene *S, v3 o, v3 d, float tmin, float *tb, float *ub, float *vb, int any) {
  int st[96], sp = 0, hit = -1; float t = *tb; v3 iv = V(1.f / (fabsf(d.x) < 1e-12f ? 1e-12f : d.x), 1.f / (fabsf(d.y) < 1e-12f ? 1e-12f : d.y), 1.f / (fabsf(d.z) < 1e-12f ? 1e-12f : d.z)); st[sp++] = 0;
  while (sp) { const node *N = &S->nd[st[--sp]]; float x0 = (N->lo.x - o.x) * iv.x, x1 = (N->hi.x - o.x) * iv.x, y0 = (N->lo.y - o.y) * iv.y, y1 = (N->hi.y - o.y) * iv.y, z0 = (N->lo.z - o.z) * iv.z, z1 = (N->hi.z - o.z) * iv.z;
    float a = mx(mx(mn(x0, x1), mn(y0, y1)), mx(mn(z0, z1), tmin)), b = mn(mn(mx(x0, x1), mx(y0, y1)), mn(mx(z0, z1), t)); if (a > b) continue;
    if (N->n) { for (int i = N->left; i < N->left + N->n; i++) { v3 p = cross(d, S->e2[i]); float det = dot(S->e1[i], p); if (fabsf(det) < 1e-18f) continue; float inv = 1.f / det; v3 s = sub(o, S->a[i]); float u = dot(s, p) * inv; if (u < 0 || u > 1) continue; v3 q = cross(s, S->e1[i]); float v = dot(d, q) * inv; if (v < 0 || u + v > 1) continue; float tt = dot(S->e2[i], q) * inv; if (tt <= tmin || tt >= t) continue; int k = S->id[i]; if (!opaque(S, k, u, v)) continue; t = tt; hit = k; *ub = u; *vb = v; if (any) { *tb = t; return hit; } } }
    else { int l = N->left; const node *A = &S->nd[l]; int ax = fabsf(d.x) > fabsf(d.y) ? (fabsf(d.x) > fabsf(d.z) ? 0 : 2) : (fabsf(d.y) > fabsf(d.z) ? 1 : 2); (void)A; float ca = (&S->nd[l].lo.x)[ax] + (&S->nd[l].hi.x)[ax], cb = (&S->nd[l + 1].lo.x)[ax] + (&S->nd[l + 1].hi.x)[ax]; int nearl = ((&d.x)[ax] > 0) == (ca < cb); st[sp++] = nearl ? l + 1 : l; st[sp++] = nearl ? l : l + 1; } }
  *tb = t; return hit;
}
void sc_ray(const scene *S, const float *O, const float *D, int n, float tmin, float tmax, float *t, int *tri, float *uv, int nth) {
#pragma omp parallel for schedule(dynamic, 256) num_threads(nth)
  for (int i = 0; i < n; i++) { float tb = tmax, u = 0, v = 0; tri[i] = trace(S, ((v3 *)O)[i], ((v3 *)D)[i], tmin, &tb, &u, &v, 0); t[i] = tb; uv[i * 2] = u; uv[i * 2 + 1] = v; } }
static inline uint32_t rnd(uint32_t *s) { uint32_t x = *s; x ^= x << 13; x ^= x >> 17; x ^= x << 5; return *s = x; }
static inline float rf(uint32_t *s) { return (rnd(s) >> 8) * (1.f / 16777216.f); }
static void basis(v3 n, v3 *t, v3 *b) { float s = n.z >= 0 ? 1.f : -1.f, a = -1.f / (s + n.z), c = n.x * n.y * a; *t = V(1 + s * n.x * n.x * a, s * c, -s * n.x); *b = V(c, s + n.y * n.y * a, -n.y); }
static v3 cosdir(v3 n, uint32_t *s) { v3 t, b; basis(n, &t, &b); float r = sqrtf(rf(s)), p = 6.2831853f * rf(s), z = sqrtf(mx(0, 1 - r * r)); return norm(add(add(mul(t, r * cosf(p)), mul(b, r * sinf(p))), mul(n, z))); }
void sc_ao(const scene *S, const float *P, const float *N, int n, int spp, float bias, float dist, float *out, int nth) {
#pragma omp parallel for schedule(dynamic, 64) num_threads(nth)
  for (int i = 0; i < n; i++) { uint32_t s = 7919u * (i + 1) ^ 0x9e3779b9u; for (int k = 0; k < 4; k++) rnd(&s); v3 p = ((v3 *)P)[i], nn = norm(((v3 *)N)[i]); float a = 0; for (int k = 0; k < spp; k++) { v3 d = cosdir(nn, &s); float t = dist, u, v; int h = trace(S, add(p, mul(nn, bias)), d, 0, &t, &u, &v, 0); a += h < 0 ? 1.f : powf(t / dist, .7f); } out[i] = a / spp; } }
// closest point on triangle (Ericson)
static v3 cpt(v3 p, v3 a, v3 ab, v3 ac, float *ou, float *ov) { v3 ap = sub(p, a); float d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) { *ou = *ov = 0; return a; } v3 bp = sub(ap, ab); float d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) { *ou = 1; *ov = 0; return add(a, ab); } float vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { float v = d1 / (d1 - d3); *ou = v; *ov = 0; return add(a, mul(ab, v)); } v3 cp = sub(ap, ac); float d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) { *ou = 0; *ov = 1; return add(a, ac); } float vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { float w = d2 / (d2 - d6); *ou = 0; *ov = w; return add(a, mul(ac, w)); } float va = d3 * d6 - d5 * d4; if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { float w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); *ou = 1 - w; *ov = w; return add(add(a, ab), mul(sub(ac, ab), w)); } float dn = 1.f / (va + vb + vc), v = vb * dn, w = vc * dn; *ou = v; *ov = w; return add(a, add(mul(ab, v), mul(ac, w))); }
static float bd2(const node *N, v3 p) { float x = mx(0, mx(N->lo.x - p.x, p.x - N->hi.x)), y = mx(0, mx(N->lo.y - p.y, p.y - N->hi.y)), z = mx(0, mx(N->lo.z - p.z, p.z - N->hi.z)); return x * x + y * y + z * z; }
static int nearest(const scene *S, v3 p, float *d2, v3 *q, float *u, float *v) { int st[96], sp = 0, best = -1; float bd = *d2; st[sp++] = 0; while (sp) { const node *N = &S->nd[st[--sp]]; if (bd2(N, p) >= bd) continue; if (N->n) { for (int i = N->left; i < N->left + N->n; i++) { float uu, vv; v3 c = cpt(p, S->a[i], S->e1[i], S->e2[i], &uu, &vv), e = sub(c, p); float d = dot(e, e); if (d < bd) { bd = d; *q = c; *u = uu; *v = vv; best = S->id[i]; } } } else { int l = N->left; float a = bd2(&S->nd[l], p), b = bd2(&S->nd[l + 1], p); if (a < b) { st[sp++] = l + 1; st[sp++] = l; } else { st[sp++] = l; st[sp++] = l + 1; } } } *d2 = bd; return best; }
void sc_near(const scene *S, const float *P, int n, float maxd, float *Q, int *tri, float *uv, float *dist, int nth) {
#pragma omp parallel for schedule(dynamic, 128) num_threads(nth)
  for (int i = 0; i < n; i++) { float d2 = maxd * maxd; v3 q = ((v3 *)P)[i]; float u = 0, v = 0; tri[i] = nearest(S, ((v3 *)P)[i], &d2, &q, &u, &v); ((v3 *)Q)[i] = q; uv[i * 2] = u; uv[i * 2 + 1] = v; dist[i] = sqrtf(d2); } }
// UV rasteriser: tri index and barycentrics per texel centre; edge texels within `pad` pixels are claimed too (gutter), nearest wins.
void raster_uv(const float *uv, int nt, int W, int H, float pad, int *tri, float *bc, float *dist) {
  for (long i = 0; i < (long)W * H; i++) { tri[i] = -1; dist[i] = 1e9f; }
#pragma omp parallel for schedule(dynamic, 64) num_threads(3)
  for (int band = 0; band < H; band += 32) { int by0 = band, by1 = band + 32 < H ? band + 32 : H;
    for (int k = 0; k < nt; k++) { const float *a = uv + k * 6; v3 A = V(a[0] * W, a[1] * H, 0), B = V(a[2] * W, a[3] * H, 0), C = V(a[4] * W, a[5] * H, 0); float y0 = mn(A.y, mn(B.y, C.y)) - pad, y1 = mx(A.y, mx(B.y, C.y)) + pad; if (y1 < by0 || y0 > by1) continue; float x0 = mn(A.x, mn(B.x, C.x)) - pad, x1 = mx(A.x, mx(B.x, C.x)) + pad; v3 e1 = sub(B, A), e2 = sub(C, A); float ar = fabsf(e1.x * e2.y - e1.y * e2.x); if (ar < 1e-9f) continue;
      for (int y = (int)mx(by0, floorf(y0)); y < by1 && y <= y1; y++) for (int x = (int)mx(0, floorf(x0)); x < W && x <= x1; x++) { float u, v; v3 p = V(x + .5f, y + .5f, 0), q = cpt(p, A, e1, e2, &u, &v), e = sub(q, p); float d = e.x * e.x + e.y * e.y; long i = (long)y * W + x; if (d < dist[i] && d <= pad * pad) { dist[i] = d; tri[i] = k; bc[i * 3] = 1 - u - v; bc[i * 3 + 1] = u; bc[i * 3 + 2] = v; } } } } }
void interp(const int *tri, const float *bc, long n, const float *A, int c, float *out) { // A: nt*3*c corner values
#pragma omp parallel for num_threads(3)
  for (long i = 0; i < n; i++) { int k = tri[i]; if (k < 0) { for (int j = 0; j < c; j++) out[i * c + j] = 0; continue; } const float *a = A + (size_t)k * 3 * c; for (int j = 0; j < c; j++) out[i * c + j] = a[j] * bc[i * 3] + a[c + j] * bc[i * 3 + 1] + a[2 * c + j] * bc[i * 3 + 2]; } }

// ---------------------------------------------------------------- preview renderer
void sc_shade(scene *S, const float *N, const float *UV, const float *T, const int *M, int nm) { S->N = N; S->UV = UV; S->T = T; S->M = M; S->mats = calloc(nm, sizeof(mat)); }
void sc_mat(scene *S, int i, const float *base, float rough, float metal, float cut, float sss, int two, float nscale, int kind) { mat *m = &S->mats[i]; memcpy(m->base, base, 16); m->rough = rough; m->metal = metal; m->alpha_cut = cut; m->sss = sss; m->two = two; m->nscale = nscale; m->kind = kind; }
void sc_tex(scene *S, int i, int slot, int w, int h, uint8_t *p) { tex *t = slot == 0 ? &S->mats[i].col : slot == 1 ? &S->mats[i].nrm : &S->mats[i].orm; t->w = w; t->h = h; t->p = p; }
static float s2l(float c) { return c <= .04045f ? c / 12.92f : powf((c + .055f) / 1.055f, 2.4f); }
typedef struct { v3 alb, n, ng, p; float rough, metal, ao, sss; int kind; } surf;
static surf fetch(const scene *S, int k, float u, float v, v3 o, v3 d, float t) {
  surf s; const int *f = S->F + k * 3; float w = 1 - u - v; const v3 *P = (v3 *)S->P, *N = (v3 *)S->N; const mat *m = &S->mats[S->M[k]]; s.p = add(o, mul(d, t)); s.ng = norm(cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]]))); v3 n = norm(add(add(mul(N[f[0]], w), mul(N[f[1]], u)), mul(N[f[2]], v)));
  float U = S->UV[f[0] * 2] * w + S->UV[f[1] * 2] * u + S->UV[f[2] * 2] * v, VV = S->UV[f[0] * 2 + 1] * w + S->UV[f[1] * 2 + 1] * u + S->UV[f[2] * 2 + 1] * v, c[4]; s.alb = V(m->base[0], m->base[1], m->base[2]); s.rough = m->rough; s.metal = m->metal; s.ao = 1; s.sss = m->sss; s.kind = m->kind;
  if (m->col.p) { texel(&m->col, U, VV, c); s.alb = mulv(s.alb, V(s2l(c[0]), s2l(c[1]), s2l(c[2]))); } if (m->orm.p) { texel(&m->orm, U, VV, c); s.ao = c[0]; s.rough *= c[1]; s.metal *= c[2]; }
  if (dot(s.ng, d) > 0) { s.ng = mul(s.ng, -1); if (m->two) n = mul(n, -1); } if (m->nrm.p && S->T) { const float *T = S->T; v3 tg = V(0, 0, 0); float sg = T[f[0] * 4 + 3]; for (int j = 0; j < 3; j++) { float q = j == 0 ? w : j == 1 ? u : v; tg = add(tg, mul(V(T[f[j] * 4], T[f[j] * 4 + 1], T[f[j] * 4 + 2]), q)); } texel(&m->nrm, U, VV, c); v3 b = mul(cross(n, tg), sg); float nx = (c[0] * 2 - 1) * m->nscale, ny = (c[1] * 2 - 1) * m->nscale, nz = sqrtf(mx(.05f, 1 - nx * nx - ny * ny)); n = norm(add(add(mul(tg, nx), mul(b, ny)), mul(n, nz))); }
  s.n = n; return s;
}
static float ggx(v3 n, v3 v, v3 l, float r, float f0, float *F) { v3 h = norm(add(v, l)); float a = r * r, nh = cl(dot(n, h)), nv = mx(dot(n, v), .02f), nl = mx(dot(n, l), 0), vh = cl(dot(v, h)); float d = a * a / (3.14159f * powf(nh * nh * (a * a - 1) + 1, 2) + 1e-7f), k = a * .5f; float g = 1.f / ((nl * (1 - k) + k) * (nv * (1 - k) + k) * 4 + 1e-6f); *F = f0 + (1 - f0) * powf(1 - vh, 5); return d * g * nl; }
static v3 sky(v3 d, const float *env) { float t = cl(d.z * .5f + .5f); v3 g = V(env[6], env[7], env[8]), s = V(env[0], env[1], env[2]), h = V(env[3], env[4], env[5]); v3 c = t < .5f ? add(mul(g, 1 - t * 2), mul(h, t * 2)) : add(mul(h, 2 - t * 2), mul(s, t * 2 - 1)); v3 k = norm(V(env[9], env[10], env[11])); float q = powf(cl(dot(d, k)), env[13]); return add(c, mul(V(1, .93f, .85f), q * env[12])); }
static float smithl(float x) { return x; }
// cam: eye3 target3 fov(deg) ; lights: nl x (dir3 col3 size) ; env 14 floats
void render(const scene *S, const float *cam, int W, int H, int spp, int nao, const float *L, int nl, const float *env, float *out, int nth) {
  v3 e = V(cam[0], cam[1], cam[2]), f = norm(sub(V(cam[3], cam[4], cam[5]), e)), r = norm(cross(f, V(0, 0, 1))), up = cross(r, f); float th = tanf(cam[6] * .5f * 3.14159265f / 180.f);
#pragma omp parallel for schedule(dynamic, 4) num_threads(nth)
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { uint32_t s = (y * W + x + 1) * 2654435761u; rnd(&s); rnd(&s); v3 acc = V(0, 0, 0); float al = 0;
    for (int i = 0; i < spp; i++) { float px = ((x + (i % 2 + rf(&s)) * .5f) / W * 2 - 1) * th * W / H, py = (1 - (y + ((i / 2) % 2 + rf(&s)) * .5f) / H * 2) * th; v3 d = norm(add(f, add(mul(r, px), mul(up, py)))); float t = 1e9f, u, v; int k = trace(S, e, d, 0, &t, &u, &v, 0); if (k < 0) { acc = add(acc, V(env[14], env[15], env[16])); continue; } al += 1;
      surf q = fetch(S, k, u, v, e, d, t); v3 vv = mul(d, -1), P = add(q.p, mul(q.ng, 2e-4f)), c = V(0, 0, 0); v3 dif = mul(q.alb, 1 - q.metal), f0 = add(mul(V(.04f, .04f, .04f), 1 - q.metal), mul(q.alb, q.metal));
      for (int j = 0; j < nl; j++) { const float *l = L + j * 7; v3 ld = norm(V(l[0], l[1], l[2])), lc = V(l[3], l[4], l[5]), jd = norm(add(ld, mul(V(rf(&s) - .5f, rf(&s) - .5f, rf(&s) - .5f), l[6]))); float ts = 20, a, b; float ndl = dot(q.n, ld); if (ndl < -.4f) continue; float sh = trace(S, P, jd, 0, &ts, &a, &b, 0) < 0 ? 1.f : 0.f; v3 shv = V(sh, sh, sh); if (q.sss > 0 && sh == 0 && ts < .02f) { float g = expf(-ts / .006f) * .5f; shv = V(g, g * .3f, g * .15f); }
        v3 w = q.sss > 0 ? V(cl((ndl + .28f * q.sss) / (1 + .28f * q.sss)), cl((ndl + .1f * q.sss) / (1 + .1f * q.sss)), cl((ndl + .05f * q.sss) / (1 + .05f * q.sss))) : V(cl(ndl), cl(ndl), cl(ndl)); c = add(c, mulv(mulv(dif, w), mulv(lc, shv))); if (sh > 0) { float F, sp = ggx(q.n, vv, ld, mx(q.rough, .06f), 0.f, &F); v3 fr = add(f0, mul(sub(V(1, 1, 1), f0), F)); c = add(c, mul(mulv(fr, lc), mn(sp, 40.f) * 1.0f * 3.14159f)); } }
      v3 amb = V(0, 0, 0); for (int j = 0; j < nao; j++) { v3 ad = cosdir(q.n, &s); if (dot(ad, q.ng) <= 0) continue; float ta = 1e3f, a, b; int h = trace(S, P, ad, 0, &ta, &a, &b, 0); if (h < 0) amb = add(amb, sky(ad, env)); else { const mat *hm = &S->mats[S->M[h]]; amb = add(amb, mul(V(hm->base[0], hm->base[1], hm->base[2]), .05f)); } } if (nao) amb = mul(amb, 1.f / nao); c = add(c, mul(mulv(dif, amb), q.ao));
      { v3 rd = sub(mul(q.n, 2 * dot(q.n, vv)), vv); float a2 = q.rough * q.rough; rd = norm(add(rd, mul(V(rf(&s) - .5f, rf(&s) - .5f, rf(&s) - .5f), a2 * 1.6f))); float ta = 1e3f, a, b; v3 sc = V(.02f, .02f, .02f); if (dot(rd, q.ng) > 0) { int h = trace(S, P, rd, 0, &ta, &a, &b, 0); if (h < 0) sc = sky(rd, env); } float nv = cl(dot(q.n, vv)), fr = powf(1 - nv, 5) * (1 - q.rough * .8f); v3 F = add(f0, mul(sub(V(1, 1, 1), f0), fr)); c = add(c, mul(mulv(F, sc), q.ao)); }
      acc = add(acc, V(mn(c.x, 20), mn(c.y, 20), mn(c.z, 20))); }
    float *o = out + 4 * ((long)y * W + x); o[0] = acc.x / spp; o[1] = acc.y / spp; o[2] = acc.z / spp; o[3] = al / spp; }
}

// ---------------------------------------------------------------- cloth: XPBD with body contact (nearest-surface planes) and particle self contact
void cloth(const scene *S, const float *SN, int n, float *X, const float *w, int ne, const int *E, const float *L0, const float *comp, int frames, int nsub, int iters, float grav, float damp, float thick, float fric, float selfr, const float *wind, const float *target, const float *tk) {
  v3 *x = (v3 *)X, *p = malloc(sizeof(v3) * n), *v = calloc(n, sizeof(v3)), *x0 = malloc(sizeof(v3) * n), *cq = malloc(sizeof(v3) * n), *cn = malloc(sizeof(v3) * n); char *has = malloc(n); memcpy(x0, x, sizeof(v3) * n); float *lam = malloc(sizeof(float) * ne); int cap = n * 24, np = 0, *pair = malloc(sizeof(int) * 2 * cap); int *cell = malloc(sizeof(int) * n), *nxt = malloc(sizeof(int) * n); enum { HN = 1 << 17 }; int *head = malloc(sizeof(int) * HN); float h = 1.f / 60 / nsub;
  // adjacency for self-contact exclusion: rest-pose neighbours within two rings are found by rest distance
  for (int fr = 0; fr < frames; fr++) {
#pragma omp parallel for schedule(dynamic, 128) num_threads(3)
    for (int i = 0; i < n; i++) { float d2 = .05f * .05f, u, vv; v3 q; has[i] = 0; if (w[i] == 0) continue; int k = nearest(S, x[i], &d2, &q, &u, &vv); if (k < 0) continue; const int *f = S->F + k * 3; const v3 *N = (const v3 *)SN; v3 nn = norm(add(add(mul(N[f[0]], 1 - u - vv), mul(N[f[1]], u)), mul(N[f[2]], vv))); has[i] = 1; cq[i] = q; cn[i] = nn; v3 d = sub(x[i], q); float dl = sqrtf(dot(d, d)); if (dot(d, nn) > 0 && dl > 1e-5f) { v3 dd = mul(d, 1 / dl); if (dot(dd, nn) > .3f) cn[i] = dd; } }
    np = 0; if (selfr > 0) { for (int i = 0; i < HN; i++) head[i] = -1; float ic = 1.f / (selfr * 1.5f);
#define HK(a, b, c) (((uint32_t)(a) * 73856093u ^ (uint32_t)(b) * 19349663u ^ (uint32_t)(c) * 83492791u) & (HN - 1))
      for (int i = 0; i < n; i++) { int k = HK((int)floorf(x[i].x * ic), (int)floorf(x[i].y * ic), (int)floorf(x[i].z * ic)); nxt[i] = head[k]; head[k] = i; }
      for (int i = 0; i < n && np < cap - 64; i++) { int a = (int)floorf(x[i].x * ic), b = (int)floorf(x[i].y * ic), c = (int)floorf(x[i].z * ic); for (int q = 0; q < 27; q++) { int k = HK(a + q % 3 - 1, b + q / 3 % 3 - 1, c + q / 9 - 1); for (int j = head[k]; j >= 0; j = nxt[j]) { if (j <= i) continue; v3 d = sub(x[i], x[j]); if (dot(d, d) > selfr * selfr * 2.2f) continue; v3 r = sub(((v3 *)target)[i], ((v3 *)target)[j]); if (dot(r, r) < selfr * selfr * 2.6f) continue; if (np < cap - 1) { pair[np * 2] = i; pair[np * 2 + 1] = j; np++; } } } } }
    for (int s = 0; s < nsub; s++) {
      for (int i = 0; i < n; i++) { p[i] = x[i]; if (w[i] == 0) continue; v3 a = V(wind[0], wind[1], wind[2] - grav); v[i] = add(mul(v[i], 1 - damp * h), mul(a, h)); float vl = sqrtf(dot(v[i], v[i])); if (vl > 3) v[i] = mul(v[i], 3 / vl); x[i] = add(x[i], mul(v[i], h)); }
      memset(lam, 0, sizeof(float) * ne);
      for (int it = 0; it < iters; it++) { for (int e = 0; e < ne; e++) { int i = E[e * 2], j = E[e * 2 + 1]; float wi = w[i], wj = w[j], W = wi + wj; if (W == 0) continue; v3 d = sub(x[i], x[j]); float l = sqrtf(dot(d, d)); if (l < 1e-9f) continue; float C = l - L0[e], a = comp[e] / (h * h); if (a < 0) { if (C <= 0) continue; a = 0; } float dl = (-C - a * lam[e]) / (W + a); lam[e] += dl; d = mul(d, dl / l); x[i] = add(x[i], mul(d, wi)); x[j] = sub(x[j], mul(d, wj)); } }
      for (int q = 0; q < np; q++) { int i = pair[q * 2], j = pair[q * 2 + 1]; float W = w[i] + w[j]; if (W == 0) continue; v3 d = sub(x[i], x[j]); float l2 = dot(d, d); if (l2 >= selfr * selfr || l2 < 1e-12f) continue; float l = sqrtf(l2); d = mul(d, (selfr - l) / l / W * .8f); x[i] = add(x[i], mul(d, w[i])); x[j] = sub(x[j], mul(d, w[j])); }
      for (int i = 0; i < n; i++) { if (w[i] == 0) continue; if (tk[i] > 0) x[i] = add(x[i], mul(sub(((v3 *)target)[i], x[i]), tk[i])); if (has[i]) { float d = dot(sub(x[i], cq[i]), cn[i]); if (d < thick) { x[i] = add(x[i], mul(cn[i], thick - d)); v3 m = sub(x[i], p[i]); v3 t = sub(m, mul(cn[i], dot(m, cn[i]))); x[i] = sub(x[i], mul(t, fric)); } } v[i] = mul(sub(x[i], p[i]), 1 / h); } } }
  free(p); free(v); free(x0); free(cq); free(cn); free(has); free(lam); free(pair); free(nxt); free(head);
}
