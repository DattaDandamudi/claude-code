// Every version of a mesh that a camera can choose must be closed: each edge is used once in each direction.
#include "../runtime/mesh.cpp"
Game g_game;
Pool g_pool;
__thread bool t_in_parallel = true;
void pool_run(void (*fn)(void*, int), void* arg, int count) {
  for (int i = 0; i < count; i++) fn(arg, i);
}
vf ground_height(V3) { return F(0); }
static vf box(V3 p, f3 s) {
  vf x = vabs(p.x) - s.x, y = vabs(p.y) - s.y, z = vabs(p.z) - s.z, o = F(0);
  vf a = vmax(x, o), b = vmax(y, o), c = vmax(z, o);
  return vsqrt(a * a + b * b + c * c) + vmin(vmax(x, vmax(y, z)), o);
}
static vf ball(V3 p, float r) { return vsqrt(p.x * p.x + p.y * p.y + p.z * p.z) - r; }
static void shape(i64 kind, const V3* q, vf* d) {
  V3 p = *q;
  const float C = 0.76604444f, N = 0.64278761f;
  V3 t = v3(p.x * C - p.z * N, p.y, p.x * N + p.z * C);
  if (kind == 0) *d = box(t, {.5f, .75f, 1.2f});
  if (kind == 1) *d = ball(p, 1);
  if (kind == 2) *d = vmin(box(t, {1, .1f, .1f}), vmin(ball(v3(p.x - .5f, p.y, p.z), .4f), box(v3(p.x, p.y - .6f, p.z), {.9f, .02f, .5f})));
  if (kind == 3) *d = vmax(box(p, {1, 1, 1}), -ball(p, 1.25f));
  if (kind == 4) {  // many loose parts
    V3 r = v3(p.x - vfloor(p.x * 3 + .5f) / 3, p.y - vfloor(p.y * 3 + .5f) / 3, p.z - vfloor(p.z * 3 + .5f) / 3);
    *d = vmax(ball(r, .12f), ball(p, 1.1f));
  }
}
struct Edge {
  u64 k;
  int way;
};
static int holes(const Geo& g, const Vec<u32>& id, const Vec<u8>& on) {
  Vec<Edge> e;
  for (u32 c = 0; c < g.cl.n; c++) {
    if (!on[c]) continue;
    const Cluster& k = g.cl[c];
    for (u32 t = 0; t < k.nt; t++)
      for (int j = 0; j < 3; j++) {
        u32 a = id[k.voff + g.tri[(k.toff + t) * 3 + j]], b = id[k.voff + g.tri[(k.toff + t) * 3 + (j + 1) % 3]];
        e.push({a < b ? (u64)a << 32 | b : (u64)b << 32 | a, a < b ? 1 : -1});
      }
  }
  sort(e.d, e.n, [](const Edge& a, const Edge& b) { return a.k < b.k; });
  int bad = 0;
  for (size_t i = 0; i < e.n;) {
    int s = 0;
    size_t j = i;
    for (; j < e.n && e[j].k == e[i].k; j++) s += e[j].way;
    bad += s != 0;
    i = j;
  }
  e.drop();
  return bad;
}
// The argument picks one shape; without it all are checked.
int main(int argc, char** argv) {
  g_game.shape = shape;
  int failed = 0;
  for (int kind = 0; kind < 5; kind++) {
    if (argc > 1 && argv[1][0] - '0' != kind) continue;
    Mesh m;
    Geo g;
    memset((void*)&m, 0, sizeof m);
    memset((void*)&g, 0, sizeof g);
    mesh_from_field(kind, 2, m, 0);
    build_geo(m, g);
    // Corners at the same place are the same corner.
    struct At {
      float x, y, z;
      u32 i;
    };
    Vec<At> v;
    for (u32 i = 0; i < g.vx.n; i++) v.push({g.vx[i], g.vy[i], g.vz[i], i});
    auto less = [](const At& a, const At& b) { return a.x < b.x || (a.x == b.x && (a.y < b.y || (a.y == b.y && a.z < b.z))); };
    sort(v.d, v.n, less);
    Vec<u32> id;
    id.resize(v.n);
    for (u32 i = 0, n = 0; i < v.n; i++) {
      if (i && less(v[i - 1], v[i])) n++;
      id[v[i].i] = n;
    }
    Vec<u8> on;
    on.zero(g.cl.n);
    int cuts = 0, open = 0;
    u32 seed = 1;
    for (int k = 0; k < 400; k++) {
      // A camera at a random place accepts errors in proportion to the distance; every fourth accepts the same everywhere.
      auto r = [&] { return (float)((seed = seed * 1664525u + 1013904223u) >> 8) / 16777216.f; };
      f3 eye = {r() * 8 - 4, r() * 8 - 4, r() * 8 - 4};
      float e = g.lo.x == g.hi.x ? 0 : vexp2(F(-14 + 14 * r()))[0];
      auto seen = [&](float err, const Sphere& s) {
        float dx = s.x - eye.x, dy = s.y - eye.y, dz = s.z - eye.z, d = fsqrt(dx * dx + dy * dy + dz * dz) - s.r;
        return k % 4 ? err / mx(d, .01f) : err;
      };
      for (u32 c = 0; c < g.cl.n; c++) on[c] = seen(g.cl[c].err, g.cl[c].lod) <= e && seen(g.cl[c].perr, g.cl[c].plod) > e;
      cuts++;
      open += holes(g, id, on) > 0;
    }
    print("shape %d: %d triangles, %d clusters, %d levels, %d of %d versions have holes\n", kind, (int)g.src_tris, (int)g.cl.n,
          g.levels, open, cuts);
    failed += open;
  }
  return failed != 0;
}
