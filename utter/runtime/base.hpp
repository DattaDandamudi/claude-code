// Utter runtime: lanes, math, random numbers, noise, threads.
// Everything is written for 16 logical lanes. clang lowers them to one AVX-512
// register, two AVX2 registers or four NEON registers, so results do not
// depend on the machine's vector width.
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <pthread.h>
#include <time.h>
#include <unistd.h>
#if defined(__AVX512F__) || defined(__AVX2__)
#include <immintrin.h>
#endif

#define UT_INLINE static inline __attribute__((always_inline))
#define UT_W 16
typedef uint32_t u32; typedef uint64_t u64; typedef uint8_t u8; typedef uint16_t u16; typedef int64_t i64;
typedef float vf __attribute__((ext_vector_type(16)));
typedef int32_t vi __attribute__((ext_vector_type(16)));
typedef uint32_t vu __attribute__((ext_vector_type(16)));
typedef int64_t vl __attribute__((ext_vector_type(16)));

// ---------------------------------------------------------------- lanes
UT_INLINE vf F(float x) { return (vf)(x); }
UT_INLINE vi I(int x) { return (vi)(x); }
UT_INLINE vf sel(vi m, vf a, vf b) { return (vf)((m & (vi)a) | (~m & (vi)b)); }
UT_INLINE vi seli(vi m, vi a, vi b) { return (m & a) | (~m & b); }
UT_INLINE vf tof(vi x) { return __builtin_convertvector(x, vf); }
UT_INLINE vi toi(vf x) { return __builtin_convertvector(x, vi); }
UT_INLINE vi iota() { return (vi){0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15}; }
UT_INLINE vf load(const float* p) { vf r; memcpy(&r, p, 64); return r; }
UT_INLINE void store(float* p, vf v) { memcpy(p, &v, 64); }
UT_INLINE vi loadi(const void* p) { vi r; memcpy(&r, p, 64); return r; }
UT_INLINE void storei(void* p, vi v) { memcpy(p, &v, 64); }
UT_INLINE bool any(vi m) { return __builtin_reduce_or(m) != 0; }
UT_INLINE bool all(vi m) { return __builtin_reduce_and(m) != 0; }
UT_INLINE u32 bits(vi m) {
#ifdef __AVX512F__
  return _mm512_movepi32_mask((__m512i)m);
#else
  u32 r = 0; for (int i = 0; i < 16; i++) r |= (u32)(m[i] < 0) << i; return r;
#endif
}
UT_INLINE vf gather(const float* p, vi i) {
#ifdef __AVX512F__
  return (vf)_mm512_i32gather_ps((__m512i)i, p, 4);
#else
  vf r; for (int k = 0; k < 16; k++) r[k] = p[i[k]]; return r;
#endif
}
UT_INLINE vi gatheri(const int* p, vi i) { return (vi)gather((const float*)p, i); }
// Fixed pairwise order: the same sum on every machine.
UT_INLINE float hsum(vf v) {
  float a[16]; store(a, v);
  for (int s = 8; s; s >>= 1) for (int i = 0; i < s; i++) a[i] = a[i] + a[i + s];
  return a[0];
}
UT_INLINE vf vmin(vf a, vf b) { return sel(a < b, a, b); }
UT_INLINE vf vmax(vf a, vf b) { return sel(a > b, a, b); }
UT_INLINE vi vmini(vi a, vi b) { return seli(a < b, a, b); }
UT_INLINE vi vmaxi(vi a, vi b) { return seli(a > b, a, b); }
UT_INLINE vf vabs(vf a) { return (vf)((vi)a & 0x7fffffff); }
UT_INLINE vf vsqrt(vf a) { return __builtin_elementwise_sqrt(vmax(a, F(0))); }
UT_INLINE vf vfloor(vf a) { return __builtin_elementwise_floor(a); }
UT_INLINE vf fract(vf a) { return a - vfloor(a); }
UT_INLINE vf clampv(vf x, float a, float b) { return vmin(vmax(x, F(a)), F(b)); }
UT_INLINE vf sat(vf x) { return clampv(x, 0, 1); }
UT_INLINE vf lerp(vf a, vf b, vf t) { return a + (b - a) * t; }
UT_INLINE vf smooth(vf a, vf b, vf x) { vf t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); }
UT_INLINE vf stepv(vf e, vf x) { return sel(x >= e, F(1), F(0)); }
UT_INLINE vf vmod(vf a, vf b) { return a - b * vfloor(a / b); }

template <class T> UT_INLINE T mn(T a, T b) { return a < b ? a : b; }
template <class T> UT_INLINE T mx(T a, T b) { return a > b ? a : b; }
UT_INLINE float fclamp(float x, float a, float b) { return mn(mx(x, a), b); }
UT_INLINE float fsqrt(float x) { return __builtin_sqrtf(x); }

// ---------------------------------------------------------------- elementary functions
// Own polynomials: libm differs between systems, which would break lockstep.
static const float PI = 3.14159265358979f;
UT_INLINE vf vsin(vf x) {
  vf k = vfloor(x * 0.318309886183791f + 0.5f);
  vf r = ((x - k * 3.140625f) - k * 0.0009670257568359375f) - k * 6.277114152908325e-7f;
  vf s = r * r;
  vf p = r + r * s * (-0.166666597127914f + s * (0.00833307858556509f + s * (-0.000198106907191686f + s * 2.6083159809786593e-6f)));
  return (vf)((vi)p ^ (toi(k) << 31));
}
UT_INLINE vf vcos(vf x) { return vsin(x + 1.5707963267949f); }
UT_INLINE vf vexp2(vf x) {
  x = clampv(x, -126, 126);
  vf f = vfloor(x), r = x - f;
  vf p = 1 + r * (0.693147180559945f + r * (0.240226506959101f + r * (0.0555041086648216f + r * (0.00961812910762848f + r * (0.00133335581464284f + r * 0.000154035303933816f)))));
  return p * (vf)((toi(f) + 127) << 23);
}
UT_INLINE vf vexp(vf x) { return vexp2(x * 1.44269504088896f); }
UT_INLINE vf vlog2(vf x) {
  vi b = (vi)vmax(x, F(1e-37f));
  vi e = ((b - 0x3f3504f3) >> 23);
  vf m = (vf)(b - (e << 23));
  vf t = (m - 1) / (m + 1), s = t * t;
  return tof(e) + t * (2.88539008177793f + s * (0.961796693925976f + s * (0.577078016355585f + s * (0.412198583111132f + s * 0.4f))));
}
UT_INLINE vf vpow(vf a, vf b) { return sel(a <= 0, F(0), vexp2(b * vlog2(a))); }
UT_INLINE vf vatan2(vf y, vf x) {
  vf ax = vabs(x), ay = vabs(y);
  vf a = vmin(ax, ay) / vmax(vmax(ax, ay), F(1e-30f)), s = a * a;
  vf r = a * (0.99999934f + s * (-0.33329856f + s * (0.19946536f + s * (-0.13908534f + s * (0.09642004f + s * (-0.05590983f + s * (0.02186123f - s * 0.00405406f)))))));
  r = sel(ay > ax, 1.5707963267949f - r, r);
  r = sel(x < 0, PI - r, r);
  return sel(y < 0, -r, r);
}
UT_INLINE float s_sin(float x) { return vsin(F(x))[0]; }
UT_INLINE float s_cos(float x) { return vcos(F(x))[0]; }
UT_INLINE float s_exp(float x) { return vexp(F(x))[0]; }
UT_INLINE float s_pow(float a, float b) { return vpow(F(a), F(b))[0]; }
UT_INLINE float s_log2(float a) { return vlog2(F(a))[0]; }

// ---------------------------------------------------------------- vectors
struct V3 { vf x, y, z; };
struct f3 { float x, y, z; };
UT_INLINE V3 v3(vf x, vf y, vf z) { return V3{x, y, z}; }
UT_INLINE V3 v3(f3 a) { return V3{F(a.x), F(a.y), F(a.z)}; }
UT_INLINE V3 v3s(vf x) { return V3{x, x, x}; }
UT_INLINE V3 rgb(float r, float g, float b) { return V3{F(r), F(g), F(b)}; }
UT_INLINE V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
UT_INLINE V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
UT_INLINE V3 operator*(V3 a, V3 b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
UT_INLINE V3 operator/(V3 a, V3 b) { return {a.x / b.x, a.y / b.y, a.z / b.z}; }
UT_INLINE V3 operator+(V3 a, vf b) { return {a.x + b, a.y + b, a.z + b}; }
UT_INLINE V3 operator+(vf b, V3 a) { return {a.x + b, a.y + b, a.z + b}; }
UT_INLINE V3 operator-(V3 a, vf b) { return {a.x - b, a.y - b, a.z - b}; }
UT_INLINE V3 operator-(vf b, V3 a) { return {b - a.x, b - a.y, b - a.z}; }
UT_INLINE V3 operator*(V3 a, vf b) { return {a.x * b, a.y * b, a.z * b}; }
UT_INLINE V3 operator*(vf b, V3 a) { return {a.x * b, a.y * b, a.z * b}; }
UT_INLINE V3 operator/(V3 a, vf b) { return {a.x / b, a.y / b, a.z / b}; }
UT_INLINE V3 operator/(vf b, V3 a) { return {b / a.x, b / a.y, b / a.z}; }
UT_INLINE V3 operator-(V3 a) { return {-a.x, -a.y, -a.z}; }
UT_INLINE vf dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
UT_INLINE V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
UT_INLINE vf len(V3 a) { return vsqrt(dot(a, a)); }
UT_INLINE vf len(vf a) { return vabs(a); }
UT_INLINE V3 norm(V3 a) { vf l = len(a); return a * sel(l > 1e-12f, 1 / vmax(l, F(1e-12f)), F(0)); }
UT_INLINE vf norm(vf a) { return sel(a > 0, F(1), sel(a < 0, F(-1), F(0))); }
UT_INLINE V3 sel(vi m, V3 a, V3 b) { return {sel(m, a.x, b.x), sel(m, a.y, b.y), sel(m, a.z, b.z)}; }
UT_INLINE V3 lerp(V3 a, V3 b, vf t) { return a + (b - a) * t; }
UT_INLINE V3 vmin(V3 a, V3 b) { return {vmin(a.x, b.x), vmin(a.y, b.y), vmin(a.z, b.z)}; }
UT_INLINE V3 vmax(V3 a, V3 b) { return {vmax(a.x, b.x), vmax(a.y, b.y), vmax(a.z, b.z)}; }
UT_INLINE V3 vabs(V3 a) { return {vabs(a.x), vabs(a.y), vabs(a.z)}; }
UT_INLINE V3 vfloor(V3 a) { return {vfloor(a.x), vfloor(a.y), vfloor(a.z)}; }
UT_INLINE V3 fract(V3 a) { return {fract(a.x), fract(a.y), fract(a.z)}; }
UT_INLINE V3 vmod(V3 a, vf b) { return {vmod(a.x, b), vmod(a.y, b), vmod(a.z, b)}; }
UT_INLINE V3 vmod(V3 a, V3 b) { return {vmod(a.x, b.x), vmod(a.y, b.y), vmod(a.z, b.z)}; }
UT_INLINE V3 vsin(V3 a) { return {vsin(a.x), vsin(a.y), vsin(a.z)}; }
UT_INLINE V3 vcos(V3 a) { return {vcos(a.x), vcos(a.y), vcos(a.z)}; }
UT_INLINE V3 vsqrt(V3 a) { return {vsqrt(a.x), vsqrt(a.y), vsqrt(a.z)}; }
UT_INLINE V3 vexp(V3 a) { return {vexp(a.x), vexp(a.y), vexp(a.z)}; }
UT_INLINE vf lum(V3 c) { return c.x * 0.2126f + c.y * 0.7152f + c.z * 0.0722f; }
UT_INLINE vf hmax3(V3 a) { return vmax(a.x, vmax(a.y, a.z)); }
UT_INLINE f3 operator+(f3 a, f3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
UT_INLINE f3 operator-(f3 a, f3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
UT_INLINE f3 operator*(f3 a, float b) { return {a.x * b, a.y * b, a.z * b}; }
UT_INLINE float dot(f3 a, f3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
UT_INLINE f3 cross(f3 a, f3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
UT_INLINE float len(f3 a) { return fsqrt(dot(a, a)); }
UT_INLINE f3 norm(f3 a) { float l = len(a); return l > 1e-20f ? a * (1 / l) : f3{0, 0, 0}; }
UT_INLINE f3 lane0(V3 a) { return {a.x[0], a.y[0], a.z[0]}; }

// ---------------------------------------------------------------- random numbers and noise
UT_INLINE vu mix(vu h) { h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16; return h; }
UT_INLINE u32 mix(u32 h) { h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16; return h; }
UT_INLINE vf unit(vu h) { return tof((vi)(h >> 8)) * (1.0f / 16777216.0f); }
UT_INLINE float unit(u32 h) { return (float)(h >> 8) * (1.0f / 16777216.0f); }
struct Rng { u32 s; float f() { s = s * 747796405u + 2891336453u; return unit(mix(s)); }
  float f(float a, float b) { return a + (b - a) * f(); } int i(int a, int b) { return a + (int)(f() * (b - a + 1)); } };

UT_INLINE vf lattice(vi x, vi y, vi z) {
  vu h = (vu)x * 0x9e3779b1u ^ (vu)y * 0x85ebca77u ^ (vu)z * 0xc2b2ae3du;
  h = (h ^ (h >> 15)) * 0x2c1b3c6du; h ^= h >> 13;
  return tof((vi)(h >> 8)) * (1.0f / 8388608.0f) - 1.0f;
}
// Smooth value noise in [-1, 1].
UT_INLINE vf noise(V3 p) {
  V3 f = vfloor(p), r = p - f;
  vi x = toi(f.x), y = toi(f.y), z = toi(f.z);
  V3 u = r * r * r * (r * (r * F(6) - F(15)) + F(10));
  vf a = lerp(lattice(x, y, z), lattice(x + 1, y, z), u.x), b = lerp(lattice(x, y + 1, z), lattice(x + 1, y + 1, z), u.x);
  vf c = lerp(lattice(x, y, z + 1), lattice(x + 1, y, z + 1), u.x), d = lerp(lattice(x, y + 1, z + 1), lattice(x + 1, y + 1, z + 1), u.x);
  return lerp(lerp(a, b, u.y), lerp(c, d, u.y), u.z);
}
UT_INLINE vf noise2(vf px, vf pz) {
  vf fx = vfloor(px), fz = vfloor(pz), rx = px - fx, rz = pz - fz;
  vi x = toi(fx), z = toi(fz), k = I(7);
  vf ux = rx * rx * rx * (rx * (rx * 6 - 15) + 10), uz = rz * rz * rz * (rz * (rz * 6 - 15) + 10);
  return lerp(lerp(lattice(x, k, z), lattice(x + 1, k, z), ux), lerp(lattice(x, k, z + 1), lattice(x + 1, k, z + 1), ux), uz);
}
__attribute__((noinline)) static vf fbm(V3 p) {
  vf s = F(0); float a = 0.5f;
  for (int i = 0; i < 5; i++) {
    s += a * noise(p); a *= 0.5f;
    p = v3(p.x * 1.6f + p.z * 1.2f + 13.7f, p.y * 2.03f + 7.1f, p.z * 1.6f - p.x * 1.2f + 3.3f);
  }
  return s;
}
UT_INLINE vf fbm2(vf x, vf z, int oct) {
  vf s = F(0); float a = 0.5f;
  for (int i = 0; i < oct; i++) { s += a * noise2(x, z); a *= 0.5f; vf t = x * 1.6f + z * 1.2f + 13.7f; z = z * 1.6f - x * 1.2f + 3.3f; x = t; }
  return s;
}

// ---------------------------------------------------------------- containers
template <class T> struct Vec {
  T* d = 0; size_t n = 0, cap = 0;
  T& operator[](size_t i) { return d[i]; }
  const T& operator[](size_t i) const { return d[i]; }
  void reserve(size_t c) {
    if (c <= cap) return;
    size_t nc = cap * 2 > c ? cap * 2 : c; if (nc < 16) nc = 16;
    T* p = (T*)aligned_alloc(64, (nc * sizeof(T) + 63) & ~(size_t)63);
    if (!p) { fprintf(stderr, "out of memory\n"); exit(3); }
    if (n) memcpy((void*)p, (void*)d, n * sizeof(T));
    free(d); d = p; cap = nc;
  }
  void push(const T& x) { if (n == cap) { T t = x; reserve(n + 1); d[n++] = t; } else d[n++] = x; }
  void resize(size_t m) { reserve(m); n = m; }
  void fill(size_t m, T v) { resize(m); for (size_t i = 0; i < m; i++) d[i] = v; }
  void zero(size_t m) { resize(m); memset((void*)d, 0, m * sizeof(T)); }
  void clear() { n = 0; }
  void drop() { free(d); d = 0; n = cap = 0; }
};
template <class T, class L> static void sort(T* a, i64 n, L less) {
  while (n > 24) {
    T p = a[n / 2]; i64 i = 0, j = n - 1;
    for (;;) { while (less(a[i], p)) i++; while (less(p, a[j])) j--; if (i >= j) break; T t = a[i]; a[i] = a[j]; a[j] = t; i++; j--; }
    sort(a, i, less); a += i; n -= i;
  }
  for (i64 i = 1; i < n; i++) { T t = a[i]; i64 j = i; while (j && less(t, a[j - 1])) { a[j] = a[j - 1]; j--; } a[j] = t; }
}

// ---------------------------------------------------------------- threads
// One pool. A parallel loop hands out fixed chunks, so which chunk exists never
// depends on the thread count; only who runs it does.
struct Pool {
  int nthreads = 1; pthread_mutex_t mu = PTHREAD_MUTEX_INITIALIZER; pthread_cond_t go = PTHREAD_COND_INITIALIZER, idle = PTHREAD_COND_INITIALIZER;
  void (*fn)(void*, int) = 0; void* arg = 0; int count = 0; int next = 0, running = 0; u64 epoch = 0;
};
extern Pool g_pool;
extern __thread bool t_in_parallel;
void pool_start(int n);
void pool_run(void (*fn)(void*, int), void* arg, int count);
template <class L> static void parallel(int count, L body) {
  if (count <= 0) return;
  if (count == 1 || g_pool.nthreads == 1 || t_in_parallel) { for (int i = 0; i < count; i++) body(i); return; }
  pool_run([](void* a, int i) { (*(L*)a)(i); }, &body, count);
}
UT_INLINE double now_ms() { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec * 1e-6; }
