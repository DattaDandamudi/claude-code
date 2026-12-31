// Everything standing in the world, made from rules: ground, streets, buildings,
// trees, street lamps, and the shapes the program describes.
#include "render.hpp"

Vec<Geo*> g_geos;
Vec<Inst> g_static, g_inst;
Vec<int> g_kind_geo;
float g_city_half = 0;

UT_INLINE vf city_flat(vf x, vf z) {
  vf h = F(g_city_half);
  return smooth(h + 30, h + 260, vmax(vabs(x), vabs(z)));
}
vf ground_height(V3 p) {
  if (!g_info.has_ground) return F(0);
  vf g = g_ground(v3(p.x, F(0), p.z));
  return g_city_half > 0 ? g * city_flat(p.x, p.z) : g;
}
// The middle of the nearest lane whose traffic goes the way `heading` points (keep right).
V3 street_near(V3 p, vf heading) {
  vf s = vsin(heading), c = vcos(heading);
  vi ew = vabs(s) > vabs(c);
  float lane = ROAD * 0.25f - 0.6f;
  vf rx = vfloor(p.x / PITCH + 0.5f) * PITCH, rz = vfloor(p.z / PITCH + 0.5f) * PITCH;
  vf x = sel(ew, p.x, rx + sel(c > 0, F(-lane), F(lane))), z = sel(ew, rz + sel(s > 0, F(lane), F(-lane)), p.z);
  return {x, ground_height(v3(x, F(0), z)), z};
}

// ---------------------------------------------------------------- building blocks
static void vert(Mesh& m, f3 p) { m.v.push(p); }
static void quad(Mesh& m, f3 a, f3 b, f3 c, f3 d, u8 mat) {
  u32 i = m.v.n;
  vert(m, a);
  vert(m, b);
  vert(m, c);
  vert(m, d);
  m.tri(i, i + 1, i + 2, mat);
  m.tri(i, i + 2, i + 3, mat);
}
struct Fr {
  f3 o, r, n;
  f3 at(float x, float y, float z) const { return o + r * x + f3{0, y, 0} + n * z; }
};  // wall frame: right, up, outward
static void slab(Mesh& m, const Fr& f, float x0, float x1, float y0, float y1, float z0, float z1, u8 mat) {
  auto p = [&](float x, float y, float z) { return f.at(x, y, z); };
  quad(m, p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), mat);
  quad(m, p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), mat);
  quad(m, p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), mat);
  quad(m, p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), mat);
  quad(m, p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), mat);
  quad(m, p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), mat);
}
static void ring(Mesh& m, const Fr& f, float X0, float X1, float Y0, float Y1, float x0, float x1, float y0, float y1, float z,
                 u8 mat) {  // wall with a hole
  quad(m, f.at(X0, Y0, z), f.at(X1, Y0, z), f.at(x1, y0, z), f.at(x0, y0, z), mat);
  quad(m, f.at(X1, Y0, z), f.at(X1, Y1, z), f.at(x1, y1, z), f.at(x1, y0, z), mat);
  quad(m, f.at(X1, Y1, z), f.at(X0, Y1, z), f.at(x0, y1, z), f.at(x1, y1, z), mat);
  quad(m, f.at(X0, Y1, z), f.at(X0, Y0, z), f.at(x0, y0, z), f.at(x0, y1, z), mat);
}
static void reveal(Mesh& m, const Fr& f, float x0, float x1, float y0, float y1, float a, float b, u8 mat) {  // sides of a hole
  quad(m, f.at(x0, y0, a), f.at(x1, y0, a), f.at(x1, y0, b), f.at(x0, y0, b), mat);
  quad(m, f.at(x1, y0, a), f.at(x1, y1, a), f.at(x1, y1, b), f.at(x1, y0, b), mat);
  quad(m, f.at(x1, y1, a), f.at(x0, y1, a), f.at(x0, y1, b), f.at(x1, y1, b), mat);
  quad(m, f.at(x0, y1, a), f.at(x0, y0, a), f.at(x0, y0, b), f.at(x0, y1, b), mat);
}
struct Style {
  int kind;
  float bay, floor, win_w, win_y0, win_y1, depth;
  bool sill, balcony, fins, ledge;
  int mull;
};
static void bay(Mesh& m, const Fr& f, const Style& s, float x, float y, bool ground, bool corner, Rng& r) {
  float X0 = x, X1 = x + s.bay, Y1 = y + s.floor, w = s.bay * s.win_w, x0 = x + (s.bay - w) / 2, x1 = x0 + w,
        y0 = y + s.floor * s.win_y0, y1 = y + s.floor * s.win_y1;
  float d = -s.depth;
  u8 glass = M_GLASS;
  if (ground) {
    x0 = X0 + .25f;
    x1 = X1 - .25f;
    y0 = y + .35f;
    y1 = Y1 - .9f;
    glass = M_SHOP;
    d = -.35f;
  }
  ring(m, f, X0, X1, y, Y1, x0, x1, y0, y1, 0, ground ? M_CONCRETE : M_WALL);
  reveal(m, f, x0, x1, y0, y1, 0, d, ground ? M_CONCRETE : M_WALL);
  quad(m, f.at(x0, y0, d), f.at(x1, y0, d), f.at(x1, y1, d), f.at(x0, y1, d), glass);
  float t = .06f;
  slab(m, f, x0, x0 + t, y0, y1, d, d + .07f, M_FRAME);
  slab(m, f, x1 - t, x1, y0, y1, d, d + .07f, M_FRAME);
  slab(m, f, x0, x1, y0, y0 + t, d, d + .07f, M_FRAME);
  slab(m, f, x0, x1, y1 - t, y1, d, d + .07f, M_FRAME);
  for (int i = 1; i <= s.mull; i++) {
    float c = x0 + (x1 - x0) * i / (s.mull + 1);
    slab(m, f, c - t / 2, c + t / 2, y0, y1, d, d + .06f, M_FRAME);
  }
  if (!ground && s.sill) slab(m, f, x0 - .08f, x1 + .08f, y0 - .1f, y0, -.02f, .12f, M_CONCRETE);
  if (!ground && s.balcony && !corner) {
    slab(m, f, X0 + .1f, X1 - .1f, y - .12f, y + .04f, 0, 1.25f, M_CONCRETE);
    slab(m, f, X0 + .1f, X1 - .1f, y + 1.02f, y + 1.08f, 1.17f, 1.23f, M_METAL);
    int n = (int)(s.bay / .16f);
    for (int i = 0; i <= n; i++) {
      float c = X0 + .14f + (s.bay - .28f) * i / n;
      slab(m, f, c - .012f, c + .012f, y + .04f, y + 1.02f, 1.19f, 1.215f, M_METAL);
    }
  } else if (!ground && s.kind == 1 && r.f() < .18f) {
    float c = (x0 + x1) / 2;
    slab(m, f, c - .4f, c + .4f, y0 - .65f, y0 - .12f, 0, .42f, M_METAL);
    for (int i = 0; i < 6; i++) slab(m, f, c - .36f, c + .36f, y0 - .6f + i * .08f, y0 - .57f + i * .08f, .42f, .44f, M_FRAME);
  }
  if (s.fins && !ground) slab(m, f, X0 - .07f, X0 + .07f, y, Y1, 0, .32f, M_METAL);
}
static void roof_junk(Mesh& m, float w, float d, float y, Rng& r) {
  int n = 2 + r.i(0, 4);
  for (int i = 0; i < n; i++) {
    float x = r.f(-w * .35f, w * .35f), z = r.f(-d * .35f, d * .35f), a = r.f(.8f, 2.2f), b = r.f(.8f, 1.8f), h = r.f(.8f, 1.7f);
    Fr f{{x, y, z}, {1, 0, 0}, {0, 0, 1}};
    slab(m, f, -a, a, .15f, h, -b, b, M_METAL);
    for (int k = 0; k < 8; k++)
      slab(m, f, -a * .9f, a * .9f, .25f + k * (h - .4f) / 8, .25f + (k + .5f) * (h - .4f) / 8, b, b + .03f, M_FRAME);
  }
  if (r.f() < .5f) {
    Fr f{{r.f(-w * .2f, w * .2f), y, r.f(-d * .2f, d * .2f)}, {1, 0, 0}, {0, 0, 1}};
    const int S = 20;
    float R = 1.6f;
    for (int i = 0; i < S; i++) {
      float a0 = i * 2 * PI / S, a1 = (i + 1) * 2 * PI / S;
      auto P = [&](float a, float rr, float yy) { return f.at(s_cos(a) * rr, yy, s_sin(a) * rr); };
      quad(m, P(a1, R, 2.2f), P(a0, R, 2.2f), P(a0, R, 5.4f), P(a1, R, 5.4f), M_TRUNK);
      quad(m, P(a1, R, 5.4f), P(a0, R, 5.4f), P(a0, .01f, 6.4f), P(a1, .01f, 6.4f), M_ROOF);
      quad(m, P(a0, R, 2.2f), P(a1, R, 2.2f), P(a1, .01f, 2.2f), P(a0, .01f, 2.2f), M_TRUNK);
    }
    for (int k = 0; k < 4; k++) {
      float sx = k & 1 ? 1.f : -1.f, sz = k & 2 ? 1.f : -1.f;
      slab(m, f, sx - .08f, sx + .08f, 0, 2.2f, sz - .08f, sz + .08f, M_METAL);
    }
  }
  if (r.f() < .4f) {
    Fr f{{r.f(-3, 3), y, r.f(-3, 3)}, {1, 0, 0}, {0, 0, 1}};
    slab(m, f, -.05f, .05f, 0, 9, -.05f, .05f, M_METAL);
    slab(m, f, -.09f, .09f, 9, 9.2f, -.09f, .09f, M_BULB);
  }
}
static void tower(Mesh& m, float w, float d, float y0, int floors, const Style& s, bool ground, Rng& r) {
  int nx = (int)(w / s.bay + .5f), nz = (int)(d / s.bay + .5f);
  w = nx * s.bay;
  d = nz * s.bay;
  float top = y0 + floors * s.floor;
  const Fr side[4] = {{{-w / 2, 0, d / 2}, {1, 0, 0}, {0, 0, 1}},
                      {{w / 2, 0, d / 2}, {0, 0, -1}, {1, 0, 0}},
                      {{w / 2, 0, -d / 2}, {-1, 0, 0}, {0, 0, -1}},
                      {{-w / 2, 0, -d / 2}, {0, 0, 1}, {-1, 0, 0}}};
  for (int k = 0; k < 4; k++) {
    int n = k & 1 ? nz : nx;
    for (int y = 0; y < floors; y++)
      for (int x = 0; x < n; x++) bay(m, side[k], s, x * s.bay, y0 + y * s.floor, ground && y == 0, x == 0 || x == n - 1, r);
    if (s.ledge)
      for (int y = ground; y <= floors; y += (y == 0 ? 1 : 4))
        slab(m, side[k], -.18f, n * s.bay + .18f, y0 + y * s.floor - .14f, y0 + y * s.floor + .1f, 0, .2f, M_CONCRETE);
    slab(m, side[k], -.1f, n * s.bay + .1f, top, top + 1.05f, -.25f, .1f, M_CONCRETE);
    if (ground && k == 0) {
      slab(m, side[k], .4f, n * s.bay - .4f, y0 + s.floor - .75f, y0 + s.floor - .6f, .02f, 1.5f, M_METAL);
      slab(m, side[k], .6f, n * s.bay - .6f, y0 + s.floor - .55f, y0 + s.floor - .42f, .22f, .3f, M_NEON);
    }
  }
  quad(m, {-w / 2, top, d / 2}, {w / 2, top, d / 2}, {w / 2, top, -d / 2}, {-w / 2, top, -d / 2}, M_ROOF);
}
static void building(Mesh& m, float w, float d, float tall, int kind, u32 seed) {
  Rng r{seed};
  Style s;
  s.kind = kind;
  if (kind == 0)
    s = {0, 1.5f, 3.8f, .94f, .06f, .96f, .1f, false, false, r.f() < .7f, false, 0};  // glass tower
  else if (kind == 1)
    s = {1, 3.2f, 3.3f, r.f(.42f, .6f), .27f, .82f, .22f, true, false, false, true, 1};  // brick and stone
  else
    s = {2, 3.9f, 3.1f, .74f, .05f, .84f, .3f, false, true, false, r.f() < .4f, 2};  // apartments with balconies
  int fl = mx(2, (int)(tall / s.floor));
  bool set = fl > 14 && kind != 2;
  if (set) {
    int a = (int)(fl * r.f(.45f, .7f));
    tower(m, w, d, 0, a, s, true, r);
    tower(m, w * .72f, d * .72f, a * s.floor, fl - a, s, false, r);
    roof_junk(m, w * .6f, d * .6f, fl * s.floor, r);
  } else {
    tower(m, w, d, 0, fl, s, true, r);
    roof_junk(m, w * .8f, d * .8f, fl * s.floor, r);
  }
}
static void tube(Mesh& m, f3 a, f3 b, float ra, float rb, int n, u8 mat) {
  f3 d = norm(b - a), u = norm(cross(d, mx(d.x, -d.x) < .8f ? f3{1, 0, 0} : f3{0, 0, 1})), v = cross(d, u);
  for (int i = 0; i < n; i++) {
    float t0 = i * 2 * PI / n, t1 = (i + 1) * 2 * PI / n;
    f3 e0 = u * s_cos(t0) + v * s_sin(t0), e1 = u * s_cos(t1) + v * s_sin(t1);
    quad(m, a + e0 * ra, a + e1 * ra, b + e1 * rb, b + e0 * rb, mat);
  }
}
static void palm(Mesh& m, u32 seed) {
  Rng r{seed};
  float H = r.f(7, 11);
  f3 p = {0, 0, 0};
  float lean = r.f(.2f, 1.2f), la = r.f(0, 6.28f);
  const int N = 28;
  for (int i = 0; i < N; i++) {
    float t = (i + 1.f) / N;
    f3 q = {s_cos(la) * lean * t * t, H * t, s_sin(la) * lean * t * t};
    float ra = .2f - .07f * t;
    tube(m, p, q, ra + .035f, ra, 12, M_TRUNK);
    p = q;
  }
  int nf = 20;
  for (int i = 0; i < nf; i++) {
    float a = i * 2.39996f, up = .9f - 1.5f * i / nf, L = r.f(2.6f, 3.4f);
    f3 dir = {s_cos(a), 0, s_sin(a)}, side = {-dir.z, 0, dir.x};
    f3 q = p;
    float slope = up;
    const int S = 26;
    for (int k = 0; k < S; k++) {
      float t = (float)k / S;
      f3 n = q + dir * (L / S * fsqrt(1 / (1 + slope * slope))) + f3{0, L / S * slope * fsqrt(1 / (1 + slope * slope)), 0};
      slope -= .075f;
      tube(m, q, n, .025f * (1 - t) + .006f, .025f * (1 - t) + .004f, 4, M_LEAF);
      float w = .62f * s_sin(PI * (t * .88f + .1f));
      for (int sd = -1; sd <= 1; sd += 2) {
        f3 tip = q + side * (sd * w) + dir * (w * .55f) + f3{0, -w * .42f, 0};
        f3 b0 = q, b1 = q + (n - q) * .72f;
        u32 v0 = m.v.n;
        vert(m, b0);
        vert(m, b1);
        vert(m, tip);
        if (sd > 0)
          m.tri(v0, v0 + 1, v0 + 2, M_LEAF);
        else
          m.tri(v0 + 1, v0, v0 + 2, M_LEAF);
      }
      q = n;
    }
  }
}
static void lamp(Mesh& m) {
  tube(m, {0, 0, 0}, {0, .5f, 0}, .16f, .11f, 14, M_LAMP);
  tube(m, {0, .5f, 0}, {0, 7.4f, 0}, .085f, .06f, 12, M_LAMP);
  f3 p = {0, 7.4f, 0};
  for (int i = 0; i < 8; i++) {
    float a = (i + 1) * PI / 16;
    f3 q = {s_sin(a) * 1.f + a * .55f, 7.4f + (1 - s_cos(a)) * .7f, 0};
    tube(m, p, q, .055f, .05f, 10, M_LAMP);
    p = q;
  }
  Fr f{p, {1, 0, 0}, {0, 0, 1}};
  slab(m, f, -.1f, .75f, -.06f, .06f, -.15f, .15f, M_LAMP);
  slab(m, f, .05f, .68f, -.075f, -.06f, -.11f, .11f, M_BULB);
}
static void block(Mesh& m) {  // raised pavement with a rounded curb
  float h = (PITCH - ROAD) / 2;
  const float prof[5][2] = {{0, 0}, {0, .1f}, {.015f, .135f}, {.05f, .15f}, {.35f, .15f}};
  f3 c[4] = {{-1, 0, 1}, {1, 0, 1}, {1, 0, -1}, {-1, 0, -1}};
  for (int s = 0; s < 4; s++)
    for (int k = 0; k < 4; k++) {
      f3 a = c[s], b = c[(s + 1) % 4];
      auto P = [&](f3 e, int i) { return f3{e.x * (h - prof[i][0]), prof[i][1], e.z * (h - prof[i][0])}; };
      const int D = 24;
      for (int d = 0; d < D; d++) {
        float t0 = (float)d / D, t1 = (d + 1.f) / D;
        f3 a0 = P(a, k), b0 = P(b, k), a1 = P(a, k + 1), b1 = P(b, k + 1);
        quad(m, a0 + (b0 - a0) * t0, a0 + (b0 - a0) * t1, a1 + (b1 - a1) * t1, a1 + (b1 - a1) * t0, M_WALK);
      }
    }
  float q = h - .35f;
  const int D = 24;
  for (int z = 0; z < D; z++)
    for (int x = 0; x < D; x++) {
      auto P = [&](int i, int j) { return f3{-q + 2 * q * i / D, .15f, -q + 2 * q * j / D}; };
      quad(m, P(x, z + 1), P(x + 1, z + 1), P(x + 1, z), P(x, z), M_WALK);
    }
}

// ---------------------------------------------------------------- the world
static void put(Vec<Inst>& v, int geo, f3 p, float yaw, float scale, u32 rnd) {
  v.push({p, s_sin(yaw), s_cos(yaw), scale, (u32)geo, 0, -1, rnd});
}
void world_build() {
  struct Job {
    int type;
    float w, d, h;
    int k;
    u32 seed;
  };
  Vec<Job> jobs;
  Rng r{g_info.seed * 7919u + 17};
  float C = g_info.city;
  int nb = 0;
  if (C > 0) {
    int n = mx(2, (int)(C / PITCH / 2 + .5f) * 2);
    g_city_half = n * PITCH / 2;
  }
  bool city = C > 0;
  const float W[4] = {24, 30, 36, 30}, D[4] = {24, 24, 30, 36};
  float T = mx(8.f, g_info.tall);
  if (city) {
    for (int i = 0; i < 28; i++) {
      float u = (i + .5f) / 28;
      float h = 9 + (T - 9) * u * u * u;
      int k = h > 55 ? (i % 3 == 0 ? 1 : 0) : (i % 5 < 2 ? 1 : i % 5 < 4 ? 2 : 0);
      jobs.push({0, W[i & 3], D[i & 3], h, k, r.s + i * 977});
      nb++;
    }
    jobs.push({1, 0, 0, 0, 0, 0});
    jobs.push({2, 0, 0, 0, 0, 0});
    for (int i = 0; i < 3; i++) jobs.push({3, 0, 0, 0, 0, (u32)i * 31 + 5});
  }
  int gb = jobs.n;
  jobs.push({4, 0, 0, 0, 0, 0});
  if (g_info.has_water) jobs.push({5, 0, 0, 0, 0, 0});
  g_kind_geo.clear();
  for (int k = 0; k < g_info.kinds; k++) {
    g_kind_geo.push(g_kinds[k].shape ? (int)jobs.n : -1);
    if (g_kinds[k].shape) jobs.push({6, g_kinds[k].reach, 0, 0, k, 0});
  }
  float far = mx(g_city_half + 1500, 3000.f);
  Vec<Mesh> ms;
  ms.zero(jobs.n);
  g_geos.resize(jobs.n);
  auto make = [&](int i) {
    const Job& j = jobs[i];
    Mesh& m = ms[i];
    switch (j.type) {
      case 0:
        building(m, j.w, j.d, j.h, j.k, j.seed);
        break;
      case 1:
        block(m);
        break;
      case 2:
        lamp(m);
        break;
      case 3:
        palm(m, j.seed);
        break;
      case 4:
        if (g_info.has_ground)
          mesh_heightfield(far, 768, m, M_GROUND);
        else
          mesh_heightfield(far * 3, 16, m, M_GROUND);
        break;
      case 5: {
        float h = 24000;
        const int G = 16;
        for (int z = 0; z < G; z++)
          for (int x = 0; x < G; x++) {
            auto P = [&](int a, int b) { return f3{-h + 2 * h * a / G, 0, -h + 2 * h * b / G}; };
            quad(m, P(x, z + 1), P(x + 1, z + 1), P(x + 1, z), P(x, z), M_WATER);
          }
      } break;
      case 6:
        mesh_from_field(j.k, j.w, m, (u8)(M_ENTITY + j.k));
        break;
    }
    Geo* g = (Geo*)os_alloc(sizeof(Geo));
    memset((void*)g, 0, sizeof(Geo));
    if (m.mat.n)
      build_geo(m, *g);
    else {
      g->src_tris = 0;
      g->bound = {0, 0, 0, 0};
      g->levels = 0;
    }
    g_geos[i] = g;
  };
  // Big meshes use all threads inside; small ones run side by side.
  parallel(jobs.n, [&](int i) {
    if (jobs[i].type != 4) make(i);
  });
  for (u32 i = 0; i < jobs.n; i++)
    if (jobs[i].type == 4) make(i);
  put(g_static, gb, {0, 0, 0}, 0, 1, 0);
  if (g_info.has_water) put(g_static, gb + 1, {0, g_info.water, 0}, 0, 1, 0);
  if (city) {
    int n = (int)(g_city_half * 2 / PITCH + .5f);
    float L = (PITCH - ROAD) / 2;
    for (int bz = 0; bz < n; bz++)
      for (int bx = 0; bx < n; bx++) {
        f3 c = {-g_city_half + (bx + .5f) * PITCH, 0, -g_city_half + (bz + .5f) * PITCH};
        put(g_static, nb, c, 0, 1, mix(r.s += 91));
        float e = mx(c.x < 0 ? -c.x : c.x, c.z < 0 ? -c.z : c.z) / g_city_half, core = fclamp(1.15f - e * 1.25f, 0, 1);
        bool park = r.f() < .07f;
        for (int q = 0; q < 4; q++) {
          f3 p = c + f3{(q & 1 ? 1 : -1) * (L - WALK - 17), .15f, (q & 2 ? 1 : -1) * (L - WALK - 17)};
          if (park) {
            for (int t = 0; t < 7; t++)
              put(g_static, nb + 2 + r.i(0, 2), p + f3{r.f(-15, 15), 0, r.f(-15, 15)}, r.f(0, 6), r.f(.7f, 1.2f), 0);
            continue;
          }
          float u = fclamp(r.f() * .55f + core * .55f - .12f, 0, .999f);
          int b = (int)(u * nb);
          int yaw = r.i(0, 3);
          if (q < 2 && yaw == 0) yaw = 2;
          put(g_static, b, p, yaw * PI / 2, 1, mix(r.s ^ 0x5bd1e995));
        }
        for (int s = 0; s < 4; s++)
          for (int t = 0; t < 3; t++) {
            float a = s * PI / 2, o = (t - 1) * 27.f + 6;
            f3 dir = {s_cos(a), 0, s_sin(a)}, out = {-dir.z, 0, dir.x};
            put(g_static, nb + 1, c + dir * o + out * (L - .7f) + f3{0, .15f, 0}, -a - PI / 2, 1, mix(r.s += 7));
            put(g_static, nb + 2 + r.i(0, 2), c + dir * (o + 13) + out * (L - 1.6f) + f3{0, .15f, 0}, r.f(0, 6.28f),
                r.f(.75f, 1.05f), 0);
          }
      }
  }
  jobs.drop();
  ms.drop();
  world_dynamic();
}
void world_dynamic() {
  g_inst.resize(g_static.n);
  memcpy((void*)g_inst.d, g_static.d, g_static.n * sizeof(Inst));
  for (int k = 0; k < g_info.kinds; k++) {
    if (g_kind_geo[k] < 0) continue;
    const KindInfo& K = g_kinds[k];
    for (int i = 0; i < K.count; i += 16) {
      vf h = load(K.heading + i), s = vsin(h), c = vcos(h);
      for (int l = 0; l < 16 && i + l < K.count; l++)
        if (K.alive[i + l] > 0)
          g_inst.push(
              {{K.px[i + l], K.py[i + l], K.pz[i + l]}, s[l], c[l], K.size[i + l], (u32)g_kind_geo[k], (u32)(i + l), k, 0});
    }
  }
}
