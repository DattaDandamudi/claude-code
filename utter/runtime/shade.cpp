// Light: sky, sun, shadows, lamps, fog, reflections, bloom, and the camera's response.
#include "render.hpp"

float g_tau = 1.0f;
static const float SUN_E = 20.f, LIGHT = .55f, GLOW = .35f;
static float s_night, s_time_of_day;
static f3 s_sun, s_key_dir;
static V3 s_key;
static bool s_key_moon;

// ---------------------------------------------------------------- atmosphere (Hillaire 2020; constants from the author's code),
// in km
struct Lut {
  int w, h;
  Vec<float> c[3];
  void init(int a, int b) {
    w = a;
    h = b;
    for (auto& x : c) x.zero((size_t)w * h + 16);
  }
  V3 at(vf u, vf v) const {
    u = clampv(u * w - .5f, 0, w - 1.001f);
    v = clampv(v * h - .5f, 0, h - 1.001f);
    vf fu = vfloor(u), fv = vfloor(v);
    vi i = toi(fv) * w + toi(fu);
    u -= fu;
    v -= fv;
    vf r[3];
    for (int k = 0; k < 3; k++) {
      const float* p = c[k].d;
      r[k] = lerp(lerp(gather(p, i), gather(p, i + 1), u), lerp(gather(p, i + w), gather(p, i + w + 1), u), v);
    }
    return {r[0], r[1], r[2]};
  }
  void set(int x, int y, V3 v) {
    store(&c[0][(size_t)y * w + x], v.x);
    store(&c[1][(size_t)y * w + x], v.y);
    store(&c[2][(size_t)y * w + x], v.z);
  }
};
static Lut l_trans, l_multi, l_sky;
static const float RG = 6360, RT = 6460;
static float sh[9][3];
static V3 s_sky_mean;
struct Med {
  V3 sr;
  vf sm;
  V3 ext;
};
static Med medium(vf h) {
  h = vmax(h, F(0));
  vf r = vexp(h * (-1 / 8.f)), m = vexp(h * (-1 / 1.2f)), o = vmax(F(0), 1 - vabs(h - 25) * (1 / 15.f));
  Med k;
  k.sr = rgb(5.802e-3f, 13.558e-3f, 33.1e-3f) * r;
  k.sm = 3.996e-3f * m;
  k.ext = k.sr + v3s(4.44e-3f * m) + rgb(.65e-3f, 1.881e-3f, .085e-3f) * o;
  return k;
}
static vf to_top(vf r, vf mu) { return vmax(F(0), -r * mu + vsqrt(r * r * (mu * mu - 1) + RT * RT)); }
static vf to_ground(vf r, vf mu) {
  vf d = r * r * (mu * mu - 1) + RG * RG;
  return sel((d >= 0) & (mu < 0), -r * mu - vsqrt(d), F(-1));
}
static V3 transmit(vf r, vf mu) {
  float H = fsqrt(RT * RT - RG * RG);
  vf rho = vsqrt(r * r - RG * RG), d = to_top(r, mu), a = RT - r, b = rho + H;
  return l_trans.at((d - a) / vmax(b - a, F(1e-3f)), rho / H);
}
static V3 sun_trans(vf r, vf mu) {
  return transmit(r, mu) * smooth(F(-.0065f), F(.0065f), mu + vsqrt(vmax(F(0), 1 - RG * RG / (r * r))));
}
UT_INLINE vf hg(vf c, float g) {
  vf d = 1 + g * g - 2 * g * c;
  return (1 - g * g) / (4 * PI * d * vsqrt(d));
}
static void sky_tables() {
  if (!l_trans.w) {
    l_trans.init(256, 64);
    l_multi.init(32, 32);
    l_sky.init(192, 104);
    parallel(64, [&](int y) {
      for (int x = 0; x < 256; x += 16) {
        vf u = (tof(iota() + x)) / 255.f, v = F(y / 63.f);
        float H = fsqrt(RT * RT - RG * RG);
        vf rho = v * H, r = vsqrt(rho * rho + RG * RG), a = RT - r, b = rho + H, d = a + u * (b - a),
           mu = sel(d < 1e-3f, F(1), clampv((H * H - rho * rho - d * d) / vmax(2 * r * d, F(1e-6f)), -1, 1));
        V3 od = v3s(F(0));
        vf dt = d / 40;
        for (int i = 0; i < 40; i++) {
          vf t = (i + .5f) * dt, rr = vsqrt(r * r + t * t + 2 * r * mu * t);
          od = od + medium(rr - RG).ext * dt;
        }
        l_trans.set(x, y, vexp(-od));
      }
    });
    parallel(32, [&](int y) {
      for (int x = 0; x < 32; x += 16) {
        vf ms = (tof(iota() + x) + .5f) / 32 * 2 - 1, r = F(RG + mx(.01f, (y + .5f) / 32 * (RT - RG)));
        V3 L = v3s(F(0)), f = v3s(F(0));
        for (int k = 0; k < 64; k++) {
          float cz = 1 - 2 * (k + .5f) / 64, sz = fsqrt(1 - cz * cz), ph = k * 2.39996323f;
          vf mu = F(cz), nu = sz * s_cos(ph) * vsqrt(1 - ms * ms) + cz * ms;
          vf tg = to_ground(r, mu), tm = sel(tg > 0, tg, to_top(r, mu)), dt = tm / 20;
          V3 T = v3s(F(1));
          for (int i = 0; i < 20; i++) {
            vf t = (i + .3f) * dt, rr = vsqrt(r * r + t * t + 2 * r * mu * t), sm = (r * ms + t * nu) / rr;
            Med m = medium(rr - RG);
            V3 st = vexp(-m.ext * dt), sc = m.sr + m.sm, in = (1 - st) / m.ext;
            L = L + T * sc * sun_trans(rr, sm) * in * (1 / (4 * PI));
            f = f + T * sc * in;
            T = T * st;
          }
          vf gm = (r * ms + tg * nu) / RG;
          L = L + sel(tg > 0, T * sun_trans(F(RG + .01f), gm) * vmax(gm, F(0)) * (.3f / PI), v3s(F(0)));
        }
        l_multi.set(x, y, L * (1 / 64.f) / (1 - f * (1 / 64.f)));
      }
    });
  }
  V3 s = v3(s_sun);
  vf r0 = F(RG + .06f);
  parallel(104, [&](int y) {
    float v = (y + .5f) / 104 * 2 - 1, el = v * v * (v < 0 ? -1 : 1) * PI / 2;
    for (int x = 0; x < 192; x += 16) {
      vf az = (tof(iota() + x) + .5f) / 192 * 2 * PI;
      V3 d = v3(vsin(az) * s_cos(el), F(s_sin(el)), vcos(az) * s_cos(el));
      vf mu = d.y, ms = s.y, nu = dot(d, s), tg = to_ground(r0, mu), tm = sel(tg > 0, tg, to_top(r0, mu));
      V3 L = v3s(F(0)), T = v3s(F(1));
      vf pr = 3 / (16 * PI) * (1 + nu * nu), pm = hg(nu, .8f), prev = F(0);
      for (int i = 0; i < 32; i++) {
        vf t1 = tm * ((i + 1) / 32.f) * ((i + 1) / 32.f), dt = t1 - prev, t = prev + dt * .5f;
        prev = t1;
        vf rr = vsqrt(r0 * r0 + t * t + 2 * r0 * mu * t), sm = (r0 * ms + t * nu) / rr;
        Med m = medium(rr - RG);
        V3 st = vexp(-m.ext * dt), ps = l_multi.at(sm * .5f + .5f, (rr - RG) / (RT - RG));
        L = L + T * (sun_trans(rr, sm) * (m.sr * pr + m.sm * pm) + ps * (m.sr + m.sm)) * ((1 - st) / m.ext);
        T = T * st;
      }
      l_sky.set(x, y, L * F(SUN_E));
    }
  });
}
static V3 sky_lut(V3 d) {
  vf az = vatan2(d.x, d.z) * (.5f / PI);
  az = fract(az);
  vf el = vatan2(d.y, vsqrt(d.x * d.x + d.z * d.z)) * (2 / PI);
  vf v = vsqrt(vabs(el));
  v = sel(d.y < 0, -v, v) * .5f + .5f;
  V3 a = l_sky.at(clampv(az, .5f / 192, 1 - .5f / 192), v);
  return a + rgb(.0016f, .0021f, .0042f) * F(s_night);
}

static float s_sky_clock = 0;  // the time the sky is drawn for: exact in the picture, stepped when averaged into ambient light
static vf cloud_density(vf x, vf z, float cover) {
  vf wx = x + s_sky_clock * .004f;
  vf n = fbm2(wx * .42f, z * .42f, 6) + .22f * noise2(wx * .11f + 9, z * .11f);
  float th = .34f - .72f * cover;
  return smooth(F(th), F(th + .34f), n);
}
static V3 sky(V3 d, bool full) {
  V3 L = sky_lut(d);
  vf mu = d.y;
  V3 kd = v3(s_key_dir);
  if (full) {
    vf nu = dot(d, v3(s_sun));
    V3 T = sun_trans(F(RG + .06f), vmax(mu, F(-.02f)));
    L = L + sel(mu > -.01f, T * (smooth(F(.99995f), F(.99999f), nu) * F(SUN_E * 400)), v3s(F(0)));
    if (s_night > .3f) {
      V3 q = d * F(180);
      V3 c = vfloor(q);
      vf h = lattice(toi(c.x), toi(c.y), toi(c.z));
      vf r = len(q - c - F(.5f));
      L = L + v3s(sel((h > .965f) & (mu > 0), vmax(F(0), 1 - r * 3.2f) * (h - .96f) * 2.2f * (s_night - .3f), F(0)));
      if (s_key_moon) {
        vf m = dot(d, kd);
        L = L + rgb(.6f, .65f, .7f) * (smooth(F(.99988f), F(.99992f), m) * 1.4f + vpow(sat(m), F(600)) * .03f);
      }
    }
  }
  if (g_info.clouds > 0) {
    vf t = 2.4f / vmax(mu, F(.02f));
    vf x = d.x * t, z = d.z * t, den = cloud_density(x, z, g_info.clouds) * smooth(F(.015f), F(.14f), mu);
    if (any(den > 0)) {
      vf sx = x + kd.x * .55f, sz = z + kd.z * .55f;
      vf od = cloud_density(sx, sz, g_info.clouds) * 1.6f + den * 1.1f;
      vf nu = dot(d, kd);
      V3 key = s_key * (vexp(-od * 1.5f) * (hg(nu, .7f) * 5 + .32f) + vexp(-od * .35f) * .12f);
      V3 c = key * F(.75f) + s_sky_mean * F(.75f);
      L = lerp(L, c, 1 - vexp(-den * 3.2f));
    }
  }
  return L;
}
static void sky_light() {
  double acc[9][3] = {};
  V3 bounce = v3s(F(0));
  double mean[3] = {}, mw = 0;
  for (int pass = 0; pass < 2; pass++) {
    if (pass == 1) {
      double e0[3];
      for (int c = 0; c < 3; c++) e0[c] = mean[c] / mw * PI;
      V3 k = s_key * F(mx(0.f, s_key_dir.y));
      bounce = v3(F(e0[0]) + k.x, F(e0[1]) + k.y, F(e0[2]) + k.z) * rgb(.16f, .155f, .15f) * F(1 / PI);
      s_sky_mean = rgb(mean[0] / mw, mean[1] / mw, mean[2] / mw);
    }
    for (int i = 0; i < 1024; i += 16) {
      vf k = tof(iota() + i) + .5f, y = 1 - 2 * k / 1024, r = vsqrt(1 - y * y), a = k * 2.39996323f;
      V3 d = v3(r * vcos(a), y, r * vsin(a));
      V3 L = sel(y > 0, sky(d, false), bounce);
      if (pass == 0) {
        for (int l = 0; l < 16; l++)
          if (y[l] > 0) {
            mean[0] += L.x[l];
            mean[1] += L.y[l];
            mean[2] += L.z[l];
            mw++;
          }
        continue;
      }
      vf b[9] = {F(.282095f),
                 .488603f * d.y,
                 .488603f * d.z,
                 .488603f * d.x,
                 1.092548f * d.x * d.y,
                 1.092548f * d.y * d.z,
                 .315392f * (3 * d.z * d.z - 1),
                 1.092548f * d.x * d.z,
                 .546274f * (d.x * d.x - d.y * d.y)};
      for (int j = 0; j < 9; j++) {
        acc[j][0] += hsum(L.x * b[j]);
        acc[j][1] += hsum(L.y * b[j]);
        acc[j][2] += hsum(L.z * b[j]);
      }
    }
  }
  const float A[9] = {3.141593f, 2.094395f, 2.094395f, 2.094395f, .785398f, .785398f, .785398f, .785398f, .785398f};
  for (int j = 0; j < 9; j++)
    for (int c = 0; c < 3; c++) sh[j][c] = (float)(acc[j][c] * 4 * PI / 1024 * A[j] / PI);
}
static V3 ambient(V3 n) {
  vf b[9] = {F(.282095f),
             .488603f * n.y,
             .488603f * n.z,
             .488603f * n.x,
             1.092548f * n.x * n.y,
             1.092548f * n.y * n.z,
             .315392f * (3 * n.z * n.z - 1),
             1.092548f * n.x * n.z,
             .546274f * (n.x * n.x - n.y * n.y)};
  vf r[3];
  for (int c = 0; c < 3; c++) {
    r[c] = F(0);
    for (int j = 0; j < 9; j++) r[c] += b[j] * sh[j][c];
  }
  return vmax(V3{r[0], r[1], r[2]}, v3s(F(0)));
}

// ---------------------------------------------------------------- shadows: four nested maps around the camera, plus a height map
// from above
static const int NC = 4, SM = 2048, HM = 512;
// The still scenery of each map is kept and redrawn only when the camera or the sun crosses a grid step, so a picture never
// depends on the pictures before it. Moving things are drawn over a copy, and only the tiles they touched are put back.
struct Casc {
  Cam cam;
  Target t;
  Vec<float> still;
  Vec<u8> dirty;
  u32 things = 0;
};
static Casc casc[NC];
static Casc top;
static bool same_cam(const Cam& a, const Cam& b) {
  return a.w == b.w && a.px_per_m == b.px_per_m && len(a.p - b.p) == 0 && len(a.f - b.f) == 0;
}
static void shadow_map(Casc& k, const Cam& c, float tau, RasterStats& st) {
  int n = g_static.n, tw = (c.w + 63) / 64, th = (c.h + 63) / 64;
  RasterStats s = {};
  if (k.things != g_static.n || !same_cam(k.cam, c)) {
    k.cam = c;
    k.things = g_static.n;
    raster(c, k.t, 0, 0, tau, s, true, 0, n);
    k.still.resize(k.t.z.n);
    parallel(c.h, [&](int y) { memcpy(&k.still[(size_t)y * k.t.stride], &k.t.z[(size_t)y * k.t.stride], c.w * 4); });
    k.dirty.zero(tw * th);
  } else
    parallel(tw * th, [&](int q) {
      if (!k.dirty[q]) return;
      k.dirty[q] = 0;
      int x = q % tw * 64, w = mn(64, c.w - x);
      for (int y = q / tw * 64; y < mn(q / tw * 64 + 64, c.h); y++)
        memcpy(&k.t.z[(size_t)y * k.t.stride + x], &k.still[(size_t)y * k.t.stride + x], w * 4);
    });
  if (g_inst.n > g_static.n) raster(c, k.t, 0, 0, tau, s, true, n, -1, &k.dirty);
  st.clusters += s.clusters;
  st.tris += s.tris;
  st.src_tris += s.src_tris;
}
static void shadow_maps(f3 eye, f3 fwd, RasterStats& st) {
  const float R[NC] = {28, 100, 360, 1300};
  f3 f = s_key_dir * -1, r = norm(cross(f, mx(f.y, -f.y) > .99f ? f3{0, 0, 1} : f3{0, 1, 0})), u = cross(r, f);
  auto snap = [](float v, float s) { return __builtin_floorf(v / s + .5f) * s; };
  for (int i = 0; i < NC; i++) {
    Cam c;
    c.ortho = true;
    c.w = c.h = SM;
    c.px_per_m = SM / (2 * R[i]);
    c.fx = 0;
    c.cx = c.cy = SM / 2;
    c.r = r;
    c.u = u;
    c.f = f;
    c.znear = 0;
    c.zrange = 3000;
    f3 p = eye + fwd * (R[i] * .6f);
    float g = R[i] / 4;
    c.p = r * snap(dot(p, r), g) + u * snap(dot(p, u), g) + f * snap(dot(p, f), g);
    shadow_map(casc[i], c, 1.5f, st);
  }
  Cam c;
  c.ortho = true;
  c.w = c.h = HM;
  c.px_per_m = .8f;
  c.fx = 0;
  c.cx = c.cy = HM / 2;
  c.r = {1, 0, 0};
  c.u = {0, 0, 1};
  c.f = {0, -1, 0};
  c.znear = 0;
  c.zrange = 1000;
  c.p = {snap(eye.x + fwd.x * 160, 40), 0, snap(eye.z + fwd.z * 160, 40)};
  RasterStats s = {};
  shadow_map(top, c, 1.f, s);
}
static vf shadow(V3 p, V3 n, vf noise, int taps) {
  vf lit = F(1);
  vi todo = I(-1);
  vf rot = noise * (2 * PI);
  for (int i = 0; i < NC && any(todo); i++) {
    const Cam& c = casc[i].cam;
    float tx = 1 / c.px_per_m;
    V3 q = p + n * F(tx * 1.6f) - v3(c.p);
    vf x = dot(q, v3(c.r)) * c.px_per_m + c.cx, y = c.cy - dot(q, v3(c.u)) * c.px_per_m,
       z = 1 - (dot(q, v3(c.f)) + c.zrange) / (2 * c.zrange);
    vi in = todo & (x > 6) & (y > 6) & (x < (float)(SM - 6)) & (y < (float)(SM - 6));
    if (!any(in)) continue;
    todo &= ~in;
    vf bias = F(tx * 1.2f / (2 * c.zrange)), s = F(0);
    for (int k = 0; k < taps; k++) {
      vf ang = rot + k * 2.39996f, rad = vsqrt((k + noise) / (float)taps) * (i == 0 ? 2.6f : 1.8f);
      vi sx = toi(x + vcos(ang) * rad), sy = toi(y + vsin(ang) * rad);
      s += sel(gather(casc[i].t.z.d, seli(in, sy * casc[i].t.stride + sx, I(0))) > z + bias, F(0), F(1));
    }
    lit = sel(in, s / (float)taps, lit);
  }
  return lit;
}
UT_INLINE vf roof_height(vf x, vf z) {
  const Cam& c = top.cam;
  vf px = (x - c.p.x) * c.px_per_m + c.cx, py = c.cy - (z - c.p.z) * c.px_per_m;
  vi in = (px >= 0) & (py >= 0) & (px < (float)HM) & (py < (float)HM);
  vf d = gather(top.t.z.d, seli(in, toi(py) * top.t.stride + toi(px), I(0)));
  return sel(in & (d > 0), (2 * d - 1) * c.zrange, F(-1000));
}
// How much of the light from the sky and from the ground reaches a point past the roofs around it. The ground is as
// bright as the sky above it is open.
static vf sky_seen(V3 p, V3 n, vf noise) {
  vf got = F(0), full = F(1e-4f), open = F(0);
  const int A = 6;
  for (int a = 0; a < A; a++) {
    vf t = (a + noise) * (2 * PI / A), dx = vcos(t), dz = vsin(t), h = F(0);
    for (float d = 1.6f; d < 130; d *= 2.3f) {
      vf q = roof_height(p.x + n.x * .5f + dx * d, p.z + n.z * .5f + dz * d) - p.y - .15f;
      h = vmax(h, q / d);
    }
    vf ang = vatan2(h, F(1)), c = vcos(ang), s = vsin(ang), nh = n.x * dx + n.z * dz;
    got += vmax(F(0), n.y * c * c * .5f + nh * ((PI / 2 - ang) * .5f - s * c * .5f));
    full += vmax(F(0), n.y * .5f + nh * (PI / 4));
    open += c * c / A;
  }
  vf ground = (1 - n.y) * (A * .1f);
  return sat((got + ground * open) / (full + ground));
}

// ---------------------------------------------------------------- lamps, in a grid that follows the view
struct Lamp {
  f3 p;
  float range;
  f3 c;
};
static Vec<Lamp> lamps;
static const int LX = 40, LY = 24, LZ = 20, LMAX = 40;
static Vec<u16> lcount;
static Vec<u16> llist;
static const float LNEAR = 1.f, LFAR = 450.f;
UT_INLINE float lslice(float z) { return z <= LNEAR ? 0 : s_log2(z / LNEAR) * (LZ / 8.8138f); }
static void gather_lamps(const Cam& cam) {
  lamps.clear();
  auto add = [&](f3 p, float range, f3 c) {
    if (!(dot(p, p) < 1e18f)) return;
    f3 d = p - cam.p;
    float z = dot(d, cam.f);
    if (z < -range || z > LFAR + range || c.x + c.y + c.z <= 0 || lamps.n >= 65000) return;
    float x = dot(d, cam.r), y = dot(d, cam.u), zz = mx(z, 0.f) + range;
    if ((x < 0 ? -x : x) > zz * cam.w * .5f / cam.fx + range * 1.4f ||
        (y < 0 ? -y : y) > zz * cam.h * .5f / cam.fx + range * 1.4f)
      return;
    float fade = fclamp((LFAR - len(d)) / 120, 0, 1);
    lamps.push({p, range, c * fade});
  };
  if (s_night > .02f)
    for (u32 i = 0; i < g_static.n; i++) {
      const Inst& in = g_static[i];
      const Geo& g = *g_geos[in.geo];
      if (!g.mat.n || g.mat[0] != M_LAMP) continue;
      f3 o = {1.95f, 7.95f, 0};
      float w = .85f + .3f * unit(in.rnd);
      add(in.p + f3{o.x * in.c, o.y, -o.x * in.s}, 26, f3{1.f, .62f * w, .28f * w} * (22 * s_night));
    }
  for (int k = 0; k < g_info.kinds; k++) {
    const KindInfo& K = g_kinds[k];
    if (!K.light) continue;
    for (int i = 0; i < K.count; i += 16) {
      V3 c = v3s(F(0));
      g_light(k, i, c);
      for (int l = 0; l < 16 && i + l < K.count; l++)
        if (K.alive[i + l] > 0) add({K.px[i + l], K.py[i + l], K.pz[i + l]}, K.light_range, f3{c.x[l], c.y[l], c.z[l]} * 8.f);
    }
  }
  lcount.zero(LX * LY * LZ);
  llist.resize(LX * LY * LZ * LMAX);
  for (u32 i = 0; i < lamps.n; i++) {
    f3 d = lamps[i].p - cam.p;
    float r = lamps[i].range, z = dot(d, cam.f), x = dot(d, cam.r), y = dot(d, cam.u);
    int z0 = (int)lslice(z - r), z1 = mn(LZ - 1, (int)lslice(z + r));
    for (int s = z0; s <= z1; s++) {
      float zn = LNEAR * s_pow(2, s * 8.8138f / LZ), zf = LNEAR * s_pow(2, (s + 1) * 8.8138f / LZ);
      if (s == 0) zn = .1f;
      auto span = [&](float c, float half, int n, int& a, int& b) {
        float lo = mn((c - r) / zn, (c - r) / zf), hi = mx((c + r) / zn, (c + r) / zf);
        a = mx(0, (int)((lo * cam.fx + half) / (2 * half) * n));
        b = mn(n - 1, (int)__builtin_floorf((hi * cam.fx + half) / (2 * half) * n));
      };
      int x0, x1, y0, y1;
      span(x, cam.w * .5f, LX, x0, x1);
      span(-y, cam.h * .5f, LY, y0, y1);
      for (int b = y0; b <= y1; b++)
        for (int a = x0; a <= x1; a++) {
          int c = (s * LY + b) * LX + a;
          if (lcount[c] < LMAX) llist[c * LMAX + lcount[c]++] = i;
        }
    }
  }
}
UT_INLINE vi lcell(vf sx, vf sy, vf z, const Cam& c) {
  vi x = vmini(toi(vmax(sx, F(0)) * ((float)LX / c.w)), I(LX - 1)), y = vmini(toi(vmax(sy, F(0)) * ((float)LY / c.h)), I(LY - 1)),
     s = vmini(toi(vmax(vlog2(vmax(z, F(LNEAR)) / LNEAR) * (LZ / 8.8138f), F(0))), I(LZ - 1));
  return (s * LY + y) * LX + x;
}
template <class L>
UT_INLINE void each_lamp(vi cell, vi act, L body) {
  u16 seen[256];
  int n = 0;
  int last = -1;
  for (int l = 0; l < 16; l++) {
    if (!act[l] || cell[l] == last) continue;
    last = cell[l];
    for (int k = 0; k < lcount[last]; k++) {
      u16 id = llist[last * LMAX + k];
      bool dup = false;
      for (int q = 0; q < n && !dup; q++) dup = seen[q] == id;
      if (dup || n == 256) continue;
      seen[n++] = id;
      body(lamps[id]);
    }
  }
}

// ---------------------------------------------------------------- fog
static const int FX = 160, FY = 90, FZ = 64;
static Vec<float> fogv[4];
static const float FN = .5f, FF = 2600;
static float s_fog_sigma, s_fog_h;
UT_INLINE float fslice(float k) { return FN * s_pow(FF / FN, k / FZ); }
static void fog(const Cam& cam, float jitter) {
  s_fog_sigma = 3.912f / (g_info.fog_vis > 0 ? g_info.fog_vis : 30000.f);
  s_fog_h = g_info.fog_deep > 0 ? g_info.fog_deep : (g_info.fog_vis > 0 ? 90.f : 900.f);
  for (auto& f : fogv) f.resize(FX * FY * FZ + 16);
  parallel(FY, [&](int y) {
    for (int x = 0; x < FX; x += 16) {
      vf sx = (tof(iota() + x) + .5f) * ((float)cam.w / FX);
      float sy = (y + .5f) * cam.h / FY;
      V3 d = v3(cam.f) + v3(cam.r) * ((sx - cam.cx) / cam.fx) + v3(cam.u) * F((cam.cy - sy) / cam.fx);
      vf dl = len(d);
      vf nu = dot(d, v3(s_key_dir)) / dl;
      vf ph = hg(nu, .72f) * .75f + .25f / (4 * PI);
      V3 acc = v3s(F(0));
      vf T = F(1);
      float zp = 0;
      for (int k = 0; k < FZ; k++) {
        float z1 = fslice(k + 1), zc = zp + (z1 - zp) * fract(F(jitter + (y * 7 + k * 3) * .618034f))[0];
        V3 p = v3(cam.p) + d * F(zc);
        vf den = s_fog_sigma * vexp(-vmax(p.y, F(0)) / s_fog_h);
        if (g_info.fog_vis > 0 && zc < 400)
          den *= .75f + .5f * vmax(F(-1), noise(v3(p.x * .045f + g_timef * .12f, p.y * .09f, p.z * .045f)));
        V3 S = s_key * (ph * shadow(p, v3s(F(0)), F(.5f), 1)) + s_sky_mean * F(.8f);
        if (zc < LFAR && lamps.n) {
          vi cell = lcell(sx, F(sy), F(zc), cam);
          each_lamp(cell, I(-1), [&](const Lamp& L) {
            V3 q = v3(L.p) - p;
            vf d2 = dot(q, q), w = sat(1 - d2 * d2 / (L.range * L.range * L.range * L.range));
            S = S + v3(L.c) * (w * w / (d2 + 1.2f) * (LIGHT / (4 * PI)));
          });
        }
        vf od = den * (z1 - zp) * dl, tr = vexp(-od), in = T * sel(od < 1e-2f, od * (1 - od * .5f + od * od * (1 / 6.f)), 1 - tr);
        acc = acc + S * in;
        T *= tr;
        zp = z1;
        size_t o = ((size_t)k * FY + y) * FX + x;
        store(&fogv[0][o], acc.x);
        store(&fogv[1][o], acc.y);
        store(&fogv[2][o], acc.z);
        store(&fogv[3][o], T);
      }
    }
  });
}
static void apply_fog(V3& c, vf sx, vf sy, vf z, const Cam& cam) {
  vf u = clampv(sx * ((float)FX / cam.w) - .5f, 0, FX - 1.001f), v = clampv(sy * ((float)FY / cam.h) - .5f, 0, FY - 1.001f),
     w = clampv(vlog2(vmax(z, F(FN)) / FN) * (FZ / 12.3443f) - 1, 0, FZ - 1.001f);
  vf fu = vfloor(u), fv = vfloor(v), fw = vfloor(w);
  vi i = (toi(fw) * FY + toi(fv)) * FX + toi(fu);
  u -= fu;
  v -= fv;
  w -= fw;
  vf r[4];
  for (int k = 0; k < 4; k++) {
    const float* p = fogv[k].d;
    vf a = lerp(lerp(gather(p, i), gather(p, i + 1), u), lerp(gather(p, i + FX), gather(p, i + FX + 1), u), v);
    vi j = i + FX * FY;
    vf b = lerp(lerp(gather(p, j), gather(p, j + 1), u), lerp(gather(p, j + FX), gather(p, j + FX + 1), u), v);
    r[k] = lerp(a, b, w);
  }
  c = c * r[3] + V3{r[0], r[1], r[2]};
}

// ---------------------------------------------------------------- surfaces
struct Px {
  V3 p, wp, n, ng, v;
  vf foot, rnd, dist;
  vi irnd;
  V3 alb;
  vf rough, metal;
  V3 emit;
  vf thin;
};  // v: towards the eye, world; foot: metres per pixel
static vf h1(vi a, int s) { return unit(mix((vu)a + (u32)s * 0x9e3779b1u)); }
static V3 pal(vf t, V3 a, V3 b, V3 c, V3 d) { return sel(t < .25f, a, sel(t < .5f, b, sel(t < .75f, c, d))); }
static V3 obj_dir(V3 d, vf s, vf c) { return {d.x * c - d.z * s, d.y, d.x * s + d.z * c}; }
UT_INLINE vf line(vf x, vf width, vf foot) { return 1 - smooth(width, width + foot, vabs(x)); }

static void m_glass(Px& q, vi m, V3 no, V3 dobj, bool shop) {  // rooms behind the pane (interior mapping)
  vi side = vabs(no.x) > .5f;
  vf u = sel(side, q.p.z, q.p.x), du = sel(side, dobj.z, dobj.x), dn = vmax(vabs(sel(side, dobj.x, dobj.z)), F(.02f)),
     dy = dobj.y;
  float RW = shop ? 9.6f : 4.8f, RH = 3.3f, RD = shop ? 8.f : 5.f;
  vf cu = vfloor(u / RW), cy = vfloor(q.p.y / RH);
  vi rid = toi(cu) * 7919 + toi(cy) * 104729 + q.irnd +
           toi(sel(side, F(3), F(0)) + sel(sel(side, no.x, no.z) > 0, F(1), F(0))) * 31337;
  vf fu = u - cu * RW, fy = q.p.y - cy * RH;
  vf tb = RD / dn, tu = sel(du > 0, RW - fu, fu) / vmax(vabs(du), F(1e-4f)),
     ty = sel(dy > 0, RH - fy, fy) / vmax(vabs(dy), F(1e-4f)), t = vmin(tb, vmin(tu, ty));
  vf hu = fu + du * t, hy = fy + dy * t, hz = dn * t;
  vf a = h1(rid, 1), b = h1(rid, 2), on = h1(rid, 3);
  V3 wall = lerp(rgb(.62f, .55f, .45f), rgb(.45f, .52f, .56f), a) * (.7f + .5f * b);
  vi ceil = (t == ty) & (dy > 0), flo = (t == ty) & (dy <= 0);
  wall = sel(ceil, rgb(.75f, .73f, .7f), sel(flo, rgb(.24f, .16f, .1f), wall));
  vf pic = stepv(F(.3f), a) * stepv(vabs(hu - RW * .5f), F(.9f)) * stepv(vabs(hy - 1.7f), F(.45f));
  wall = sel((t == tb) & (pic > 0), pal(b, rgb(.5f, .12f, .1f), rgb(.1f, .25f, .4f), rgb(.55f, .45f, .15f), rgb(.12f, .3f, .18f)),
             wall);
  vf fur = stepv(hy, .5f + 1.1f * a) * stepv(vabs(hu - RW * (.25f + .5f * b)), F(.8f)) * stepv(F(RD * .45f), hz);
  wall = sel(fur > 0, wall * F(.3f), wall);
  vf litp = shop ? F(.8f) : F(.2f + .32f * s_night), lit = sel(on < litp, F(1), F(0)) * F(.15f + .85f * s_night);
  V3 tint = lerp(rgb(1, .62f, .3f), rgb(.85f, .92f, 1), stepv(F(.68f), h1(rid, 4)));
  vf fall = 1 / (1 + ((hu - RW * .5f) * (hu - RW * .5f) + (hy - RH) * (hy - RH) + (hz - RD * .5f) * (hz - RD * .5f)) * .12f);
  V3 in = wall * (tint * (lit * fall * (shop ? .62f : .34f)) + s_sky_mean * (vexp(-hz * .35f) * .5f));
  vf cur = h1(rid, 5);
  vf drape = sel(
      shop ? I(0) : cur > .55f,
      stepv(vabs(fu - RW * .5f), F(RW * .5f)) * (stepv(fu, RW * .5f * (cur - .3f)) + stepv(RW * (1.f - .5f * (cur - .3f)), fu)),
      F(0));
  in = sel(drape > 0, (tint * (lit * .13f) + s_sky_mean * F(.12f)) * (.8f + .2f * vsin(fu * 26)), in);
  q.emit = sel(m, in * F(.92f), q.emit);
  q.alb = sel(m, rgb(.012f, .014f, .016f), q.alb);
  q.rough = sel(m, F(.03f), q.rough);
}
static void m_ground(Px& q, vi m) {
  vf x = q.wp.x, z = q.wp.z, f = q.foot;
  V3 alb;
  vf rough = F(.92f);
  float H = g_city_half;
  vf rx = x - vfloor(x / PITCH + .5f) * PITCH, rz = z - vfloor(z / PITCH + .5f) * PITCH;
  vi town = (H > 0) ? ((vabs(x) < H + ROAD / 2) & (vabs(z) < H + ROAD / 2)) : I(0);
  {
    vf n = fbm2(x * .035f, z * .035f, 4), k = fbm2(x * .9f, z * .9f, 3) * smooth(F(1.2f), F(.2f), f), slope = 1 - q.n.y;
    V3 grass = lerp(rgb(.055f, .095f, .026f), rgb(.13f, .135f, .05f), sat(n + .5f)) * (1 + k * .8f),
       rock = rgb(.21f, .185f, .16f) * (.8f + .5f * n + k * .5f), sand = rgb(.42f, .35f, .24f) * (1 + k * .25f);
    alb = lerp(grass, rock, smooth(F(.12f), F(.3f), slope + k * .06f));
    if (g_info.has_water) alb = lerp(sand, alb, smooth(F(g_info.water + 1.2f), F(g_info.water + 3.5f), q.wp.y + n * 2));
    V3 c = alb;
    g_ground_color(q.wp, q.n, c);
    alb = c;
  }
  if (any(town & m)) {
    vf ax = vabs(rx), az = vabs(rz);
    vi cross = (ax < ROAD / 2) & (az < ROAD / 2), ns = ax < ROAD / 2;
    vf off = sel(ns, rx, rz), along = sel(ns, z, x), ao = vabs(off), dend = sel(ns, az, ax) - ROAD / 2;
    float hw = ROAD / 2;
    vf n = fbm2(x * .22f, z * .22f, 4), g = noise2(x * 23, z * 23) * smooth(F(.08f), F(.01f), f),
       track = vexp(-(vabs(ao - 2.7f)) * 1.6f) * .15f + vexp(-(vabs(ao - 5.2f)) * 1.6f) * .15f;
    V3 as = rgb(.052f, .052f, .056f) * (1 + n * .7f + g * .35f - track);
    vf crack = line(noise2(x * .55f + n * 2, z * .55f), F(.012f), f * .4f + .006f) * .45f * smooth(F(.1f), F(.02f), f);
    as = as * (1 - crack);
    vf wear = sat(.86f + .6f * fbm2(x * 1.7f, z * 1.7f, 3));
    vf yel = (line(ao - .2f, F(.055f), f)) * sel(cross | (dend < 4.6f), F(0), F(1)),
       dash = line(ao - 4.4f, F(.06f), f) * smooth(F(-.02f), F(.02f) + f * .5f, vsin(along * (PI / 4.5f)) - .1f) *
              sel(cross | (dend < 9), F(0), F(1));
    vf zeb = sel(~cross & (dend > .9f) & (dend < 3.7f) & (ao < hw - .5f),
                 smooth(-f, f, vabs(fract(off * .8f) - .5f) * 1.25f - .3f), F(0)),
       stop = sel(~cross & (dend > 4.4f) & (dend < 4.85f) & ((sel(ns, -off, off) * sel(sel(ns, rz, rx) > 0, F(1), F(-1))) > 0) &
                      (ao < hw - .5f),
                  F(1), F(0));
    as = lerp(as, rgb(.58f, .4f, .06f), yel * wear);
    as = lerp(as, rgb(.62f, .62f, .6f), vmax(dash, vmax(zeb, stop)) * wear);
    vf rr = F(.82f);
    if (g_info.wet > 0) {
      vf pud =
          smooth(F(.28f - .62f * g_info.wet), F(.42f - .62f * g_info.wet), fbm2(x * .13f + 3, z * .13f, 4) + ao * .022f - .05f);
      as = as * (1 - .5f * g_info.wet);
      rr = lerp(F(.82f - .42f * g_info.wet), F(.045f), pud);
      vf rip = (1 - pud) * .05f;
      q.n = sel(m & town,
                norm(v3(noise2(x * 9, z * 9) * rip * smooth(F(.3f), F(.05f), f), F(1),
                        noise2(x * 9 + 40, z * 9) * rip * smooth(F(.3f), F(.05f), f))),
                q.n);
    }
    alb = sel(town, as, alb);
    rough = sel(town, rr, rough);
  }
  q.alb = sel(m, alb, q.alb);
  q.rough = sel(m, rough, q.rough);
}
static void surface(Px& q, const u8* mats, vi mat, vi kinds, vi ents, V3 no, V3 dobj) {
  u64 have = 0;
  for (int l = 0; l < 16; l++) have |= 1ull << (mats[l] & 63);
  vf f = q.foot;
  (void)kinds;
  vi side = vabs(no.x) > .5f;
  vf u = sel(side, q.p.z, q.p.x), y = q.p.y;
  auto is = [&](int k) { return mat == k; };
  if (have >> M_GROUND & 1) m_ground(q, is(M_GROUND));
  if (have >> M_WALL & 1) {
    vi m = is(M_WALL);
    vf t = h1(q.irnd, 7), t2 = h1(q.irnd, 8);
    V3 c = sel(t2 < .5f, pal(t, rgb(.72f, .66f, .56f), rgb(.68f, .48f, .38f), rgb(.55f, .64f, .62f), rgb(.74f, .7f, .66f)),
               pal(t, rgb(.42f, .2f, .14f), rgb(.62f, .58f, .52f), rgb(.7f, .52f, .5f), rgb(.36f, .33f, .31f)));
    vf st = fbm(v3(u * .35f, y * .1f, q.rnd * 50)) * .35f;
    vi br = m & (t2 >= .5f) & (t < .25f);
    if (any(br)) {
      vf row = vfloor(y / .075f), bx = u / .22f + fract(row * .5f), fd = smooth(F(.05f), F(.012f), f);
      vf mor = vmax(line(fract(y / .075f) - .5f + .5f, F(.09f), f / .075f), line(fract(bx), F(.035f), f / .22f));
      vf var = lattice(toi(vfloor(bx)), toi(row), I(3)) * .22f;
      c = sel(br, lerp(c, lerp(c * (1 + var), rgb(.5f, .47f, .43f), mor), fd), c);
    }
    q.alb = sel(m, c * (1 + st), q.alb);
    q.rough = sel(m, F(.85f), q.rough);
  }
  if (have >> M_GLASS & 1) m_glass(q, is(M_GLASS), no, dobj, false);
  if (have >> M_SHOP & 1) m_glass(q, is(M_SHOP), no, dobj, true);
  if (have >> M_FRAME & 1) {
    vi m = is(M_FRAME);
    q.alb = sel(m, sel(h1(q.irnd, 9) < .5f, rgb(.05f, .05f, .055f), rgb(.6f, .6f, .58f)), q.alb);
    q.rough = sel(m, F(.45f), q.rough);
  }
  if (have >> M_CONCRETE & 1) {
    vi m = is(M_CONCRETE);
    q.alb = sel(m, rgb(.46f, .44f, .41f) * (1 + .4f * fbm(q.p * F(.8f)) + .12f * (h1(q.irnd, 10) - .5f)), q.alb);
    q.rough = sel(m, F(.88f), q.rough);
  }
  if (have >> M_ROOF & 1) {
    vi m = is(M_ROOF);
    q.alb = sel(m, rgb(.2f, .19f, .18f) * (1 + .5f * fbm(q.p * F(.6f))), q.alb);
    q.rough = sel(m, F(.95f), q.rough);
  }
  if (have >> M_METAL & 1) {
    vi m = is(M_METAL);
    q.alb = sel(m, rgb(.5f, .51f, .52f), q.alb);
    q.metal = sel(m, F(.7f), q.metal);
    q.rough = sel(m, F(.42f), q.rough);
  }
  if (have >> M_WALK & 1) {
    vi m = is(M_WALK);
    vf x = q.wp.x, z = q.wp.z,
       gr = vmax(line(fract(x / 1.5f) - .5f, F(.008f), f / 1.5f), line(fract(z / 1.5f) - .5f, F(.008f), f / 1.5f)) *
            smooth(F(.25f), F(.04f), f);
    vf slabv = lattice(toi(vfloor(x / 1.5f + .5f)), I(1), toi(vfloor(z / 1.5f + .5f))) * .09f;
    q.alb = sel(
        m, rgb(.36f, .35f, .335f) * (1 + .35f * fbm2(x * .6f, z * .6f, 4) + slabv) * (1 - .55f * gr) * F(1 - .4f * g_info.wet),
        q.alb);
    q.rough = sel(m, F(.85f - .5f * g_info.wet) + .1f * noise2(x, z), q.rough);
  }
  if (have >> M_WATER & 1) {
    vi m = is(M_WATER);
    vf x = q.wp.x, z = q.wp.z, dx = F(0), dz = F(0);
    float a = .6f, k = .055f;
    for (int i = 0; i < 7; i++) {
      float th = i * 2.1f + .4f, cx = s_cos(th), cz = s_sin(th);
      vf fd = smooth(F(1.6f / k), F(.3f / k), f),
         ph = (x * cx + z * cz) * k + g_timef * fsqrt(9.8f * k) + noise2(x * k * .3f, z * k * .3f) * 3,
         c = vcos(ph) * (a * k * fd);
      dx += c * cx;
      dz += c * cz;
      k *= 1.85f;
      a *= .56f;
    }
    q.n = sel(m, norm(v3(-dx, F(1), -dz)), q.n);
    q.alb = sel(m, rgb(.008f, .03f, .035f), q.alb);
    q.rough = sel(m, F(.06f) + sat(f * .02f) * .25f, q.rough);
  }
  if (have >> M_NEON & 1) {
    vi m = is(M_NEON);
    q.emit = sel(m,
                 pal(h1(q.irnd, 12), rgb(1, .08f, .38f), rgb(.05f, .75f, 1), rgb(1, .42f, .06f), rgb(.45f, .12f, 1)) *
                     F(.08f + 1.7f * s_night),
                 q.emit);
    q.alb = sel(m, rgb(.1f, .1f, .1f), q.alb);
  }
  if (have >> M_LAMP & 1) {
    vi m = is(M_LAMP);
    q.alb = sel(m, rgb(.05f, .055f, .05f), q.alb);
    q.rough = sel(m, F(.5f), q.rough);
  }
  if (have >> M_BULB & 1) {
    vi m = is(M_BULB);
    q.emit = sel(m, rgb(1, .66f, .34f) * F(.05f + 5.5f * s_night), q.emit);
    q.alb = sel(m, rgb(.7f, .7f, .65f), q.alb);
  }
  if (have >> M_TRUNK & 1) {
    vi m = is(M_TRUNK);
    q.alb = sel(m, rgb(.2f, .15f, .1f) * (1 + .5f * noise(v3(q.p.x * 9, y * 14, q.p.z * 9))), q.alb);
  }
  if (have >> M_LEAF & 1) {
    vi m = is(M_LEAF);
    q.alb = sel(m, lerp(rgb(.07f, .14f, .03f), rgb(.16f, .2f, .05f), h1(toi(q.p.x * 3) + toi(q.p.z * 3) * 71, 1)), q.alb);
    q.rough = sel(m, F(.55f), q.rough);
    q.thin = sel(m, F(.6f), q.thin);
  }
  if (have >> 32)
    for (int k = 0; k < g_info.kinds; k++) {
      if (!(have >> ((M_ENTITY + k) & 63) & 1)) continue;
      vi m = is(M_ENTITY + k);
      if (!any(m)) continue;
      vf e = vmax(f, F(.004f));
      auto d = [&](float a, float b, float c) { return g_shape(k, q.p + v3(e * a, e * b, e * c)); };
      vf d0 = d(1, -1, -1), d1 = d(-1, -1, 1), d2 = d(-1, 1, -1), d3 = d(1, 1, 1);
      V3 n = norm(v3(d0 - d1 - d2 + d3, d2 + d3 - d0 - d1, d1 + d3 - d0 - d2));
      n = sel(dot(n, no) > .1f, n, no);
      Surf s = {q.p, q.wp, n, seli(m, ents, I(0)), rgb(.6f, .6f, .6f), F(.6f), F(0), v3s(F(0))};
      g_surface(k, s);
      q.alb = sel(m, s.albedo, q.alb);
      q.rough = sel(m, clampv(s.rough, .02f, 1), q.rough);
      q.metal = sel(m, sat(s.metal), q.metal);
      q.emit = sel(m, s.emit * F(GLOW * 6), q.emit);
      q.n = sel(m, n, q.n);
      q.thin = sel(m, F(-1), q.thin);
    }
}

// ---------------------------------------------------------------- the picture
UT_INLINE vf d_ggx(vf nh, vf a) {
  vf d = nh * nh * (a * a - 1) + 1;
  return a * a / (PI * d * d + 1e-7f);
}
UT_INLINE vf v_smith(vf nl, vf nv, vf a) {
  vf a2 = a * a;
  return .5f / (nl * vsqrt(nv * nv * (1 - a2) + a2) + nv * vsqrt(nl * nl * (1 - a2) + a2) + 1e-5f);
}
static V3 env_brdf(V3 f0, vf r, vf nv) {
  vf a = 1 - r, q = vmin(a * a, vexp2(-9.28f * nv)) * a + (1 - r * -.0275f - 1) * 0 + (-.0275f * r + .0425f),
     b = -.572f * r + 1.04f;
  vf A = -1.04f * q + b, B = 1.04f * q + (.022f * r - .04f);
  return vmax(f0 * A + v3s(B), v3s(F(0)));
}  // Karis' fit, folded
struct Buf {
  Vec<float> n[3], rough, ks[3], ss[3];
};
static Buf gb;
static Target s_view;
static Vec<Vis> s_vis;
static HiZ s_hiz;
static vf ign(int x, int y, float s) {
  vf v = (tof(iota() + x) + s * 5.588238f) * .06711056f + (y + s * 5.588238f) * .00583715f;
  return fract(52.9829189f * fract(v));
}

static void shade_row(const Cam& cam, Image& out, int x, int y, float seed) {
  size_t o = (size_t)y * s_view.stride + x;
  vi id = loadi(&s_view.id[o]);
  vf sx = tof(iota() + x) + .5f, sy = F(y + .5f);
  V3 d = v3(cam.f) + v3(cam.r) * ((sx - cam.cx) / cam.fx) + v3(cam.u) * ((cam.cy - sy) / cam.fx);
  vf dl = len(d);
  V3 dir = d / dl;
  vi hit = id != 0;
  V3 L = v3s(F(0));
  store(&gb.rough[o], F(1));
  if (!all(hit)) L = sky(dir, true);
  if (any(hit)) {
    alignas(64) float a[9][16], ip[8][16];
    alignas(64) int mt[16], kd[16], en[16], ir[16];
    u8 mats[16];
    int src = __builtin_ctz(bits(hit));
    for (int l = 0; l < 16; l++) {
      u32 v = (u32)id[l];
      if (!v) v = (u32)id[src];
      const Vis& vs = s_vis[(v >> 7) - 1];
      const Inst& in = g_inst[vs.inst];
      const Geo& g = *g_geos[in.geo];
      const Cluster& c = g.cl[vs.cl];
      u32 t = c.toff + (v & 127);
      for (int k = 0; k < 3; k++) {
        u32 q = c.voff + g.tri[t * 3 + k];
        a[k * 3][l] = g.vx[q];
        a[k * 3 + 1][l] = g.vy[q];
        a[k * 3 + 2][l] = g.vz[q];
      }
      mats[l] = g.mat[t];
      mt[l] = mats[l];
      ip[0][l] = in.p.x - cam.p.x;
      ip[1][l] = in.p.y - cam.p.y;
      ip[2][l] = in.p.z - cam.p.z;
      ip[3][l] = in.s;
      ip[4][l] = in.c;
      ip[5][l] = in.scale;
      kd[l] = in.kind;
      en[l] = in.ent;
      ir[l] = in.rnd >> 1;
    }
    vf is = load(ip[3]), ic = load(ip[4]), sc = load(ip[5]);
    V3 ti = {load(ip[0]), load(ip[1]), load(ip[2])};
    V3 p0 = {load(a[0]), load(a[1]), load(a[2])}, p1 = {load(a[3]), load(a[4]), load(a[5])},
       p2 = {load(a[6]), load(a[7]), load(a[8])};
    V3 no = norm(cross(p1 - p0, p2 - p0));
    V3 od = obj_dir(d, is, ic), oo = obj_dir(-ti, is, ic) / sc;
    vf den = dot(no, od);
    vf t = dot(no, p0 - oo) / sel(vabs(den) < 1e-6f, F(-1e-6f), den) * sc;
    vf zb = 1 / vmax(load(&s_view.z[o]), F(1e-9f));
    t = sel((t > zb * .9f) & (t < zb * 1.1f), t, zb);
    Px q;
    V3 rel = d * t;
    q.wp = v3(cam.p) + rel;
    q.p = oo + od * (t / sc);
    vf bk = sel(den > 0, F(-1), F(1));
    no = no * bk;
    q.ng = v3(no.x * ic + no.z * is, no.y, no.z * ic - no.x * is);
    q.n = q.ng;
    q.v = -dir;
    q.dist = t * dl;
    q.foot = t / cam.fx / vmax(vabs(dot(dir, q.ng)), F(.18f));
    q.irnd = loadi(ir);
    q.rnd = h1(q.irnd, 77);
    q.alb = rgb(.5f, .5f, .5f);
    q.rough = F(.9f);
    q.metal = F(0);
    q.emit = v3s(F(0));
    q.thin = F(0);
    vi mat = loadi(mt);
    vi gnd = mat == (int)M_GROUND;
    if (g_info.has_ground && any(gnd)) {
      vf e = vmax(F(.4f), q.foot);
      vf hx = ground_height(q.wp + v3(e, F(0), F(0))) - ground_height(q.wp - v3(e, F(0), F(0))),
         hz = ground_height(q.wp + v3(F(0), F(0), e)) - ground_height(q.wp - v3(F(0), F(0), e));
      q.n = sel(gnd, norm(v3(-hx, 2 * e, -hz)), q.n);
      q.ng = sel(gnd, q.n, q.ng);
    }
    V3 dob = od / dl;
    surface(q, mats, mat, loadi(kd), loadi(en), no, dob);
    vi ent = q.thin < 0;
    q.n = sel(ent, v3(q.n.x * ic + q.n.z * is, q.n.y, q.n.z * ic - q.n.x * is), q.n);
    q.thin = vmax(q.thin, F(0));
    vf noise = ign(x, y, seed), nv = vmax(dot(q.n, q.v), F(.02f));
    vf r2 = vmax(q.rough, F(.03f)), al = r2 * r2;
    V3 f0 = lerp(v3s(F(.04f)), q.alb, q.metal), dif = q.alb * (1 - q.metal);
    // Screen-space contact shade, short range.
    vf ao = F(0);
    {
      vf rad = clampv(cam.fx * .9f / t, 3, 60);
      for (int k = 0; k < 8; k++) {
        vf an = noise * (2 * PI) + k * 2.39996f, rr = rad * ((k + .5f) / 8);
        vf ax = sx + vcos(an) * rr, ay = sy + vsin(an) * rr;
        vi ok = (ax > 0) & (ay > 0) & (ax < cam.w) & (ay < cam.h);
        vf iz = gather(s_view.z.d, seli(ok, toi(ay) * s_view.stride + toi(ax), I(0)));
        vf z = 1 / vmax(iz, F(1e-9f));
        V3 w = (v3(cam.f) + v3(cam.r) * ((ax - cam.cx) / cam.fx) + v3(cam.u) * ((cam.cy - ay) / cam.fx)) * z - rel;
        vf dd = dot(w, w);
        ao += sel(ok & (iz > 0), vmax(F(0), dot(w, q.ng) - .012f * t * .1f - .01f) / (dd + .04f) * sat(1.6f - dd), F(0));
      }
      ao = 1 / (1 + ao * .42f);
    }
    vf see = sky_seen(q.wp, q.ng, noise) * ao;
    V3 amb = ambient(q.n) * see + ambient(v3(F(0), F(1), F(0))) * ((1 - see) * ao * .16f);
    L = dif * amb + q.emit;
    {
      V3 l = v3(s_key_dir);
      vf nl = dot(q.n, l), g = dot(q.ng, l);
      vi act = hit & ((nl > 0) | (q.thin > 0));
      if (any(act)) {
        vf sh = shadow(q.wp, q.ng, noise, 8);
        V3 h = norm(l + q.v);
        vf nh = sat(dot(q.n, h)), vh = sat(dot(q.v, h)), k = vpow(1 - vh, F(5));
        vf ap = vmax(al, F(.012f));
        V3 sp = (f0 + (1 - f0) * k) * (d_ggx(nh, ap) * v_smith(sat(nl), nv, ap));
        L = L + s_key * sh *
                    (dif * (sat(nl) * smooth(F(-.02f), F(.05f), g) / PI + q.thin * sat(-nl) * (.6f / PI)) +
                     vmin(sp, v3s(F(60))) * sat(nl));
      }
    }
    if (lamps.n) {
      vi act = hit & (t < LFAR);
      if (any(act))
        each_lamp(lcell(sx, sy, t, cam), act, [&](const Lamp& P) {
          V3 l = v3(P.p) - q.wp;
          vf d2 = dot(l, l);
          vi in = act & (d2 < P.range * P.range);
          if (!any(in)) return;
          vf w = sat(1 - d2 * d2 / (P.range * P.range * P.range * P.range));
          w = w * w / (d2 + .35f);
          l = l / vsqrt(d2 + 1e-6f);
          vf nl = sat(dot(q.n, l));
          V3 h = norm(l + q.v);
          vf vh = sat(dot(q.v, h));
          V3 sp = (f0 + (1 - f0) * vpow(1 - vh, F(5))) *
                  vmin(d_ggx(sat(dot(q.n, h)), vmax(al, F(.02f))) * v_smith(nl, nv, vmax(al, F(.02f))), F(40));
          L = L + sel(in, v3(P.c) * F(LIGHT) * ((dif * F(1 / PI) + sp) * (nl * w) + dif * (q.thin * w * .1f)), v3s(F(0)));
        });
    }
    // Mirror light: sky now, replaced by what is on screen in the next pass.
    V3 r = q.v * F(-1) + q.n * (2 * dot(q.n, q.v));
    r.y = vmax(r.y, F(.005f));
    r = norm(r);
    V3 ks = env_brdf(f0, r2, nv), sk = lerp(sky(r, false), s_sky_mean, sat(r2 * 1.4f - .25f));
    vf so = sat(see * 1.5f + .02f);
    V3 ss = ks * sk * so;
    L = L + ss;
    store(&gb.n[0][o], q.n.x);
    store(&gb.n[1][o], q.n.y);
    store(&gb.n[2][o], q.n.z);
    store(&gb.rough[o], sel(hit, q.rough, F(1)));
    store(&gb.ks[0][o], ks.x);
    store(&gb.ks[1][o], ks.y);
    store(&gb.ks[2][o], ks.z);
    store(&gb.ss[0][o], ss.x);
    store(&gb.ss[1][o], ss.y);
    store(&gb.ss[2][o], ss.z);
    if (!all(hit)) L = sel(hit, L, sky(dir, true));
  }
  size_t e = (size_t)y * out.s + x;
  store(&out.c[0][e], L.x);
  store(&out.c[1][e], L.y);
  store(&out.c[2][e], L.z);
}
static void reflect_row(const Cam& cam, const Image& in, Image& out, int x, int y, float seed) {
  size_t o = (size_t)y * s_view.stride + x, e = (size_t)y * in.s + x;
  V3 L = {load(&in.c[0][e]), load(&in.c[1][e]), load(&in.c[2][e])};
  vf iz = load(&s_view.z[o]), sx = tof(iota() + x) + .5f, sy = F(y + .5f), rough = load(&gb.rough[o]);
  vi hit = iz > 0, act = hit & (rough < .42f);
  vf z = 1 / vmax(iz, F(1e-9f));
  V3 dv = v3((sx - cam.cx) / cam.fx, (cam.cy - sy) / cam.fx, F(1));
  if (any(act)) {
    V3 n = {load(&gb.n[0][o]), load(&gb.n[1][o]), load(&gb.n[2][o])};
    vf nz = ign(x, y, seed + 3), n2 = ign(x + 37, y + 17, seed + 9);
    vf a = rough * rough * .5f, an = n2 * 2 * PI, rr = a * vsqrt(nz / vmax(1 - nz, F(.02f)));
    n = norm(n + v3(vcos(an) * rr, vsin(an * 1.7f) * rr * .3f, vsin(an) * rr));
    V3 nv = {dot(n, v3(cam.r)), dot(n, v3(cam.u)), dot(n, v3(cam.f))}, p = dv * z, vd = norm(p), r = vd - nv * (2 * dot(nv, vd));
    p = p + nv * (z * .002f + .01f);
    vf t = z * .01f + .05f, pt = F(0), st = z * .012f + .06f;
    vi live = act, found = I(0);
    vf hu = F(0), hv = F(0);
    t = t * (.6f + .8f * nz);
    for (int i = 0; i < 44 && any(live); i++) {
      V3 q = p + r * t;
      vf qi = 1 / vmax(q.z, F(.05f)), u = cam.cx + cam.fx * q.x * qi, v = cam.cy - cam.fx * q.y * qi;
      live &= (q.z > .05f) & (u > 0) & (v > 0) & (u < cam.w) & (v < cam.h);
      vf si = gather(s_view.z.d, seli(live, toi(v) * s_view.stride + toi(u), I(0)));
      vf sz = 1 / vmax(si, F(1e-9f));
      vi h = live & (si > qi) & (q.z - sz < st * 2 + sz * .04f + .3f);
      if (any(h)) {
        vf lo = pt, hi = t;
        for (int k = 0; k < 5; k++) {
          vf mid = (lo + hi) * .5f;
          V3 w = p + r * mid;
          vf wi = 1 / vmax(w.z, F(.05f)), a1 = cam.cx + cam.fx * w.x * wi, b1 = cam.cy - cam.fx * w.y * wi;
          vi c =
              gather(
                  s_view.z.d,
                  seli(h, vmini(vmaxi(toi(b1), I(0)), I(cam.h - 1)) * s_view.stride + vmini(vmaxi(toi(a1), I(0)), I(cam.w - 1)),
                       I(0))) > wi;
          hi = sel(c, mid, hi);
          lo = sel(c, lo, mid);
          hu = sel(h, a1, hu);
          hv = sel(h, b1, hv);
        }
        found |= h;
        live &= ~h;
      }
      pt = t;
      t += st;
      st *= 1.16f;
    }
    if (any(found)) {
      vi i = seli(found, vmini(vmaxi(toi(hv), I(0)), I(cam.h - 1)) * in.s + vmini(vmaxi(toi(hu), I(0)), I(cam.w - 1)), I(0));
      V3 c = {gather(in.c[0].d, i), gather(in.c[1].d, i), gather(in.c[2].d, i)};
      vf ex = vmin(hu, cam.w - hu) / (cam.w * .06f), ey = vmin(hv, cam.h - hv) / (cam.h * .06f),
         w = sat(vmin(ex, ey)) * smooth(F(.42f), F(.25f), rough);
      V3 ks = {load(&gb.ks[0][o]), load(&gb.ks[1][o]), load(&gb.ks[2][o])},
         ss = {load(&gb.ss[0][o]), load(&gb.ss[1][o]), load(&gb.ss[2][o])};
      L = L + sel(found, (ks * vmin(c, v3s(F(40))) - ss) * w, v3s(F(0)));
    }
  }
  apply_fog(L, sx, sy, sel(hit, z, F(FF)), cam);
  L = vmax(L, v3s(F(0)));
  store(&out.c[0][e], load(&out.c[0][e]) + L.x);
  store(&out.c[1][e], load(&out.c[1][e]) + L.y);
  store(&out.c[2][e], load(&out.c[2][e]) + L.z);
}

UT_INLINE vf tap4(const Image& a, int k, vi x, int y) {  // mean of the 2x2 texels whose corner is (x, y)
  vi x0 = vmini(vmaxi(x, I(0)), I(a.w - 1)), x1 = vmini(vmaxi(x + 1, I(0)), I(a.w - 1));
  const float* r0 = &a.c[k][(size_t)mx(0, mn(y, a.h - 1)) * a.s];
  const float* r1 = &a.c[k][(size_t)mx(0, mn(y + 1, a.h - 1)) * a.s];
  return (gather(r0, x0) + gather(r0, x1) + gather(r1, x0) + gather(r1, x1)) * .25f;
}
static void down(const Image& a, Image& b, bool first) {  // 13 bilinear taps grouped in five boxes (Jimenez 2014)
  b.size(mx(1, a.w / 2), mx(1, a.h / 2));
  parallel(b.h, [&](int y) {
    for (int x = 0; x < b.w; x += 16) {
      vi X = (iota() + x) * 2;
      int Y = y * 2;
      V3 t[5][5], in[4];
      auto T = [&](int i, int j) { return V3{tap4(a, 0, X + i, Y + j), tap4(a, 1, X + i, Y + j), tap4(a, 2, X + i, Y + j)}; };
      for (int j = 0; j < 5; j += 2)
        for (int i = 0; i < 5; i += 2) t[j][i] = T(i - 2, j - 2);
      for (int k = 0; k < 4; k++) in[k] = T(k & 1 ? 1 : -1, k & 2 ? 1 : -1);
      V3 box[5] = {(in[0] + in[1] + in[2] + in[3]) * F(.25f), (t[0][0] + t[0][2] + t[2][0] + t[2][2]) * F(.25f),
                   (t[0][2] + t[0][4] + t[2][2] + t[2][4]) * F(.25f), (t[2][0] + t[2][2] + t[4][0] + t[4][2]) * F(.25f),
                   (t[2][2] + t[2][4] + t[4][2] + t[4][4]) * F(.25f)};
      V3 s = v3s(F(0));
      vf w = F(0);
      for (int k = 0; k < 5; k++) {
        vf q = F(k ? .125f : .5f);
        if (first) q = q / (1 + lum(box[k]));
        s = s + box[k] * q;
        w += q;
      }
      s = s / w;
      size_t o = (size_t)y * b.s + x;
      store(&b.c[0][o], s.x);
      store(&b.c[1][o], s.y);
      store(&b.c[2][o], s.z);
    }
  });
}
static void up_add(const Image& a, Image& b, float wa) {  // 3x3 tent on the small image, then bilinear
  static Image t;
  t.size(a.w, a.h);
  parallel(a.h, [&](int y) {
    for (int k = 0; k < 3; k++) {
      const float* r[3];
      for (int j = 0; j < 3; j++) r[j] = &a.c[k][(size_t)mx(0, mn(y + j - 1, a.h - 1)) * a.s];
      for (int x = 0; x < a.w; x += 16) {
        vi c = iota() + x, l = vmaxi(c - 1, I(0)), q = vmini(c + 1, I(a.w - 1));
        c = vmini(c, I(a.w - 1));
        l = vmini(l, c);
        vf s = F(0);
        for (int j = 0; j < 3; j++) s += (gather(r[j], l) + 2 * gather(r[j], c) + gather(r[j], q)) * (j == 1 ? 2.f : 1.f);
        store(&t.c[k][(size_t)y * t.s + x], s * (1 / 16.f));
      }
    }
  });
  parallel(b.h, [&](int y) {
    float fy = fclamp((y + .5f) * a.h / b.h - .5f, 0, a.h - 1);
    int y0 = (int)fy, y1 = mn(y0 + 1, a.h - 1);
    fy -= y0;
    for (int x = 0; x < b.w; x += 16) {
      vf fx = clampv((tof(iota() + x) + .5f) * ((float)a.w / b.w) - .5f, 0, a.w - 1);
      vi x0 = toi(fx), x1 = vmini(x0 + 1, I(a.w - 1));
      fx -= tof(x0);
      for (int k = 0; k < 3; k++) {
        const float* p = &t.c[k][(size_t)y0 * t.s];
        const float* q = &t.c[k][(size_t)y1 * t.s];
        vf v = lerp(lerp(gather(p, x0), gather(p, x1), fx), lerp(gather(q, x0), gather(q, x1), fx), F(fy));
        float* o = &b.c[k][(size_t)y * b.s + x];
        store(o, load(o) * (1 - wa) + v * wa);
      }
    }
  });
}
static V3 agx(V3 c) {
  V3 x = {.5448f * c.x + .3738f * c.y + .0814f * c.z, .1404f * c.x + .7541f * c.y + .1054f * c.z,
          .0888f * c.x + .1789f * c.y + .7323f * c.z};
  auto e = [](vf v) {
    v = sat((vlog2(vmax(v, F(1e-10f))) + 12.47393f) / 16.5f);
    vf r = (((((15.5f * v - 40.14f) * v + 31.96f) * v - 6.868f) * v + .4298f) * v + .1191f) * v - .00232f;
    return r;
  };
  x = {e(x.x), e(x.y), e(x.z)};
  vf l = lum(x);
  x = v3s(l) + (x - l) * F(1.28f);
  x = {vpow(vmax(x.x, F(0)), F(1.16f)) * 1.06f, vpow(vmax(x.y, F(0)), F(1.16f)) * 1.06f, vpow(vmax(x.z, F(0)), F(1.16f)) * 1.06f};
  x = {1.1271f * x.x - .1106f * x.y - .0165f * x.z, -.1413f * x.x + 1.1578f * x.y - .0165f * x.z,
       -.1413f * x.x - .1106f * x.y + 1.2519f * x.z};
  auto g = [](vf v) { return vpow(vmax(v, F(0)), F(2.2f)); };
  x = {g(x.x), g(x.y), g(x.z)};
  return {sat(1.6605f * x.x - .5876f * x.y - .0728f * x.z), sat(-.1246f * x.x + 1.1329f * x.y - .0083f * x.z),
          sat(-.0182f * x.x - .1006f * x.y + 1.1187f * x.z)};
}

static void set_sun() {  // sunrise at 6, sunset at 20; the sun crosses the southern sky
  static float done = -1;
  float now = __builtin_floorf(g_timef / 10) * 10; /* the sun steps every 10 seconds, 0.04 degrees */
  s_sky_clock = g_timef;
  if (now == done) return;
  done = s_sky_clock = now;
  float h = g_info.hour + now / 3600;
  h -= 24 * __builtin_floorf(h / 24);
  s_time_of_day = h;
  float t = (h - 6) / 14, el, az;
  if (t >= 0 && t <= 1) {
    el = s_sin(t * PI) * 1.05f - .015f;
    az = (t - .5f) * PI;
  } else {
    float n = t > 1 ? (h - 20) / 10 : (h + 4) / 10;
    el = -s_sin(n * PI) * .7f - .015f;
    az = PI / 2 + n * PI;
  }
  s_sun = norm(f3{s_sin(az) * s_cos(el), s_sin(el), s_cos(az) * s_cos(el)});
  s_night = fclamp((.09f - s_sun.y) / .17f, 0, 1);
  sky_tables();
  s_key_moon = s_sun.y < -.035f;
  if (s_key_moon) {
    s_key_dir = norm(f3{-.45f, .62f, .5f});
    s_key = rgb(.022f, .028f, .042f) * F(fclamp((-.035f - s_sun.y) / .1f, 0, 1));
  } else {
    s_key_dir = s_sun;
    if (s_key_dir.y < .02f) s_key_dir = norm(f3{s_sun.x, .02f, s_sun.z});
    s_key = sun_trans(F(RG + .06f), F(s_sun.y)) * F(SUN_E);
    s_key = {F(s_key.x[0]), F(s_key.y[0]), F(s_key.z[0])};
  }
  s_sky_mean = v3s(F(0));
  sky_light();
  sky_light();
  s_sky_clock = g_timef;
}
void frame_render(int w, int h, int samples, Vec<u8>& rgb8, FrameStats& st) {
  static Image hdr, acc, mip[7];
  double t0 = now_ms();
  st = {};
  set_sun();
  f3 pos, at;
  g_camera(pos, at);
  if (g_info.has_ground || g_info.city > 0) {
    float gy = ground_height(v3(pos))[0] + .25f;
    if (pos.y < gy) pos.y = gy;
  }
  Cam c;
  c.ortho = false;
  c.w = w;
  c.h = h;
  c.f = norm(at - pos);
  if (len(at - pos) < 1e-4f) c.f = {0, 0, 1};
  c.r = norm(cross(c.f, mx(c.f.y, -c.f.y) > .999f ? f3{0, 0, 1} : f3{0, 1, 0}));
  c.u = cross(c.r, c.f);
  c.p = pos;
  c.fx = w * .5f * s_cos(g_info.fov * .5f) / s_sin(g_info.fov * .5f);
  c.znear = .1f;
  c.zrange = 0;
  c.px_per_m = 0;
  hdr.size(w, h);
  acc.size(w, h);
  for (auto& a : acc.c) memset(a.d, 0, a.n * 4);
  size_t N = (size_t)hdr.s * h + 64;
  for (auto& a : gb.n) a.resize(N);
  for (auto& a : gb.ks) a.resize(N);
  for (auto& a : gb.ss) a.resize(N);
  gb.rough.resize(N);
  double t1 = now_ms();
  shadow_maps(pos, c.f, st.shad);
  double t2 = now_ms();
  st.shadow = t2 - t1;
  gather_lamps(c);
  st.lights = lamps.n;
  for (int s = 0; s < samples; s++) {
    float jx = 0, jy = 0;
    if (samples > 1) {
      u32 i = s + 1;
      float a = 0, f = .5f;
      for (u32 k = i; k; k >>= 1, f *= .5f) a += f * (k & 1);
      jx = a - .5f;
      a = 0;
      f = 1 / 3.f;
      for (u32 k = i; k; k /= 3, f /= 3) a += f * (k % 3);
      jy = a - .5f;
    }
    c.cx = w * .5f + jx;
    c.cy = h * .5f + jy;
    double a = now_ms();
    RasterStats rs = {};
    raster(c, s_view, &s_vis, &s_hiz, g_tau, rs, false);
    st.view = rs;
    double b = now_ms();
    st.cull_raster += b - a;
    fog(c, s * .7548777f + .5f);
    double b1 = now_ms();
    st.fog += b1 - b;
    const int T = 32;
    int tw = (w + T - 1) / T, th = (h + T - 1) / T;
    parallel(tw * th, [&](int q) {
      int x0 = q % tw * T, y0 = q / tw * T;
      for (int y = y0; y < mn(y0 + T, h); y++)
        for (int x = x0; x < mn(x0 + T, w); x += 16) shade_row(c, hdr, x, y, (float)s);
    });
    double b2 = now_ms();
    st.light += b2 - b1;
    parallel(tw * th, [&](int q) {
      int x0 = q % tw * T, y0 = q / tw * T;
      for (int y = y0; y < mn(y0 + T, h); y++)
        for (int x = x0; x < mn(x0 + T, w); x += 16) reflect_row(c, hdr, acc, x, y, (float)s);
    });
    st.reflect += now_ms() - b2;
  }
  double t3 = now_ms();
  double ls = 0;
  int ln = 0;
  float inv = 1.f / samples;
  for (int y = 4; y < h; y += 8)
    for (int x = 0; x + 16 <= w; x += 32) {
      size_t e = (size_t)y * acc.s + x;
      vf l = lum(V3{load(&acc.c[0][e]), load(&acc.c[1][e]), load(&acc.c[2][e])}) * inv;
      ls += hsum(vlog2(clampv(l, 1e-4f, 30)));
      ln += 16;
    }
  float avg = s_pow(2, (float)(ls / mx(ln, 1))), ex = .21f * s_pow(avg, -.82f) * g_info.exposure * inv;
  for (int k = 0; k < 3; k++) {
    float* p = acc.c[k].d;
    parallel(h, [&](int y) {
      for (int x = 0; x < w; x += 16) store(p + (size_t)y * acc.s + x, vmin(load(p + (size_t)y * acc.s + x) * ex, F(200)));
    });
  }
  float bl = g_info.bloom;
  if (bl > 0) {
    int L = 6;
    while (L > 1 && (mn(w, h) >> L) < 4) L--;
    down(acc, mip[0], true);
    for (int i = 1; i < L; i++) down(mip[i - 1], mip[i], false);
    for (int i = L - 1; i > 0; i--) up_add(mip[i], mip[i - 1], .62f);
    up_add(mip[0], acc, fclamp(.075f * bl, 0, .8f));
  }
  rgb8.resize((size_t)w * h * 3 + 64);
  parallel(h, [&](int y) {
    for (int x = 0; x < w; x += 16) {
      size_t e = (size_t)y * acc.s + x;
      vf vx = (tof(iota() + x) + .5f) / w - .5f;
      float vy = (y + .5f) / h - .5f;
      vf vg = 1 - (vx * vx + vy * vy) * .42f;
      V3 c = agx(V3{load(&acc.c[0][e]), load(&acc.c[1][e]), load(&acc.c[2][e])} * vg);
      vf dn = (ign(x, y, 11) - .5f);
      vf o[3] = {c.x, c.y, c.z};
      for (int k = 0; k < 3; k++) {
        vf s = sel(o[k] <= .0031308f, o[k] * 12.92f, 1.055f * vpow(o[k], F(1 / 2.4f)) - .055f);
        vi b = toi(clampv(s * 255 + .5f + dn, 0, 255));
        for (int l = 0; l < 16 && x + l < w; l++) rgb8[((size_t)y * w + x + l) * 3 + k] = (u8)b[l];
      }
    }
  });
  st.post = now_ms() - t3;
  st.total = now_ms() - t0;
  s_view.w = w;
}
