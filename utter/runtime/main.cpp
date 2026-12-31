// The program around the game: options, ticking, tests, and writing pictures and sound. It never opens a window.
#include "render.hpp"
#include "rt.hpp"

Pool g_pool;
__thread bool t_in_parallel = false;
double g_time = 0;
float g_timef = 0;
i64 g_ticks = 0;
u8 g_keys[256];

// ---------------------------------------------------------------- threads
static void pool_help() {
  Pool& p = g_pool;
  for (;;) {
    int i = __atomic_fetch_add(&p.next, 1, __ATOMIC_RELAXED);
    if (i >= p.count) return;
    p.fn(p.arg, i);
  }
}
/// Waits until *at differs from `seen`: a short spin, because the next loop usually follows within microseconds, then sleep.
static u32 wait_change(u32* at, u32 seen) {
  for (int i = 0; i < g_pool.spin; i++) {
    u32 v = __atomic_load_n(at, __ATOMIC_ACQUIRE);
    if (v != seen) return v;
    __builtin_ia32_pause();
  }
  for (;;) {
    u32 v = __atomic_load_n(at, __ATOMIC_ACQUIRE);
    if (v != seen) return v;
    os_sleep_on(at, seen);
  }
}
static void pool_main(void*) {
  Pool& p = g_pool;
  t_in_parallel = true;
  for (u32 seen = 0;;) {
    seen = wait_change(&p.epoch, seen);
    pool_help();
    if (__atomic_sub_fetch(&p.running, 1, __ATOMIC_ACQ_REL) == 0) os_wake(&p.running, 1);
  }
}
void pool_start(int n) {
  g_pool.spin = n <= os_cpus() ? 4000 : 0;
  g_pool.nthreads = 1;
  for (int i = 1; i < n && os_thread(pool_main, 0); i++) g_pool.nthreads++;
}
void pool_run(void (*fn)(void*, int), void* arg, int count) {
  Pool& p = g_pool;
  p.fn = fn;
  p.arg = arg;
  p.count = count;
  p.next = 0;
  __atomic_store_n(&p.running, (u32)p.nthreads - 1, __ATOMIC_RELAXED);
  __atomic_add_fetch(&p.epoch, 1, __ATOMIC_RELEASE);
  os_wake(&p.epoch, 1 << 30);
  t_in_parallel = true;
  pool_help();
  t_in_parallel = false;
  for (u32 r = __atomic_load_n(&p.running, __ATOMIC_ACQUIRE); r;) r = wait_change(&p.running, r);
}

// ---------------------------------------------------------------- PNG with a small LZ77 and fixed Huffman codes
struct Bits {
  Vec<u8> o;
  u64 b = 0;
  int n = 0;
  void put(u32 v, int k) {
    b |= (u64)v << n;
    n += k;
    while (n >= 8) {
      o.push((u8)b);
      b >>= 8;
      n -= 8;
    }
  }
  void rev(u32 v, int k) {
    u32 r = 0;
    for (int i = 0; i < k; i++) r |= (v >> i & 1) << (k - 1 - i);
    put(r, k);
  }
};
static void lit(Bits& b, int v) {
  if (v < 144)
    b.rev(0x30 + v, 8);
  else if (v < 256)
    b.rev(0x190 + v - 144, 9);
  else if (v < 280)
    b.rev(v - 256, 7);
  else
    b.rev(0xc0 + v - 280, 8);
}
static u32 crc(u32 c, const u8* p, size_t n) {
  static u32 t[256];
  if (!t[1])
    for (u32 i = 0; i < 256; i++) {
      u32 k = i;
      for (int j = 0; j < 8; j++) k = k & 1 ? 0xedb88320u ^ k >> 1 : k >> 1;
      t[i] = k;
    }
  c = ~c;
  while (n--) c = t[(c ^ *p++) & 255] ^ c >> 8;
  return ~c;
}
static bool chunk(int f, const char* t, const u8* p, u32 n) {
  u8 h[8] = {(u8)(n >> 24), (u8)(n >> 16), (u8)(n >> 8), (u8)n, (u8)t[0], (u8)t[1], (u8)t[2], (u8)t[3]};
  bool ok = os_write(f, h, 8) && os_write(f, p, n);
  u32 c = crc(crc(0, h + 4, 4), p, n);
  u8 e[4] = {(u8)(c >> 24), (u8)(c >> 16), (u8)(c >> 8), (u8)c};
  return ok && os_write(f, e, 4);
}
static int away(int x) { return x < 0 ? -x : x; }
static bool write_png(const char* path, const u8* px, int w, int h) {
  int f = os_open(path, true);
  if (f < 0) {
    complain("%s: %s\n", path, os_error(f));
    return false;
  }
  size_t row = (size_t)w * 3;
  Vec<u8> raw;
  raw.reserve((row + 1) * h + 16);
  u32 a = 1, b2 = 0;
  for (int y = 0; y < h; y++) {
    const u8* c = px + y * row;
    const u8* u = y ? c - row : 0;
    raw.push(4);
    for (size_t x = 0; x < row; x++) {
      int l = x >= 3 ? c[x - 3] : 0, up = u ? u[x] : 0, ul = u && x >= 3 ? u[x - 3] : 0, p = l + up - ul, pa = away(p - l),
          pb = away(p - up), pc = away(p - ul);
      raw.push((u8)(c[x] - (pa <= pb && pa <= pc ? l : pb <= pc ? up : ul)));
    }
  }
  for (size_t i = 0; i < raw.n; i++) {
    a = (a + raw[i]) % 65521;
    b2 = (b2 + a) % 65521;
  }
  Bits o;
  o.put(0x78, 8);
  o.put(1, 8);
  o.put(1, 1);
  o.put(1, 2);
  static int head[1 << 15];
  memset(head, -1, sizeof head);
  size_t n = raw.n, i = 0;
  raw.reserve(n + 8);
  static const u16 LB[29] = {3,  4,  5,  6,  7,  8,  9,  10, 11,  13,  15,  17,  19,  23, 27,
                             31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258};
  static const u8 LE[29] = {0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0};
  static const u16 DB[30] = {1,   2,   3,   4,   5,   7,    9,    13,   17,   25,   33,   49,   65,    97,    129,
                             193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577};
  while (i < n) {
    int best = 0, dist = 0;
    if (i + 4 <= n) {
      u32 v;
      memcpy(&v, &raw[i], 4);
      u32 k = v * 2654435761u >> 17;
      int j = head[k];
      head[k] = (int)i;
      if (j >= 0 && i - j <= 32768) {
        int m = 0;
        while (m < 258 && i + m < n && raw[j + m] == raw[i + m]) m++;
        if (m >= 4) {
          best = m;
          dist = (int)i - j;
        }
      }
    }
    if (best) {
      int l = 28;
      while (LB[l] > best) l--;
      lit(o, 257 + l);
      o.put(best - LB[l], LE[l]);
      int d = 29;
      while (DB[d] > dist) d--;
      o.rev(d, 5);
      o.put(dist - DB[d], d < 2 ? 0 : d / 2 - 1);
      i += best;
    } else
      lit(o, raw[i++]);
  }
  lit(o, 256);
  if (o.n) o.put(0, 8 - o.n);
  u32 ad = b2 << 16 | a;
  for (int k = 3; k >= 0; k--) o.o.push((u8)(ad >> (k * 8)));
  bool ok = os_write(f, "\x89PNG\r\n\x1a\n", 8);
  u8 ih[13] = {
      (u8)(w >> 24), (u8)(w >> 16), (u8)(w >> 8), (u8)w, (u8)(h >> 24), (u8)(h >> 16), (u8)(h >> 8), (u8)h, 8, 2, 0, 0, 0};
  u8 sr = 0;
  ok =
      ok && chunk(f, "IHDR", ih, 13) && chunk(f, "sRGB", &sr, 1) && chunk(f, "IDAT", o.o.d, (u32)o.o.n) && chunk(f, "IEND", 0, 0);
  if (!os_close(f)) ok = false;
  o.o.drop();
  raw.drop();
  if (!ok) complain("%s: write failed\n", path);
  return ok;
}
static bool write_wav(const char* path, float seconds) {
  int f = os_open(path, true);
  if (f < 0) {
    complain("%s: %s\n", path, os_error(f));
    return false;
  }
  const u32 R = 48000;
  u32 n = (u32)(seconds * R + 15) & ~15u, b = n * 2;
  u32 h[11] = {0x46464952, 36 + b, 0x45564157, 0x20746d66, 16, 0x00010001, R, R * 2, 0x00100002, 0x61746164, b};
  bool ok = os_write(f, h, 44);
  Vec<int16_t> s;
  s.resize(n);
  parallel((n + 4095) / 4096, [&](int c) {
    for (u32 i = c * 4096; i < mn(n, (u32)(c + 1) * 4096); i += 16) {
      vi v = toi(clampv(g_sound((tof(iota() + (int)i)) / (float)R), -1, 1) * 32767);
      for (int k = 0; k < 16; k++) s[i + k] = (int16_t)v[k];
    }
  });
  ok = os_write(f, s.d, (size_t)n * 2) && ok;
  return os_close(f) && ok;
}

// ---------------------------------------------------------------- recorded input: "SECONDS + KEY" presses, "SECONDS - KEY"
// releases
struct Ev {
  double t;
  u8 k, down;
};
static Vec<Ev> s_events;
static u32 s_next_event = 0;
static u8 key_code(const char* s) {
  const char* n[] = {"up", "down", "left", "right", "space"};
  const u8 c[] = {1, 2, 3, 4, 32};
  for (int i = 0; i < 5; i++)
    if (same_word(s, n[i], true)) return c[i];
  return s[0] >= 'A' && s[0] <= 'Z' ? s[0] + 32 : s[0];
}
static bool read_keys(const char* path) {
  int f = os_open(path, false);
  if (f < 0) {
    complain("%s: %s\n", path, os_error(f));
    return false;
  }
  Vec<char> t;
  for (;;) {
    t.reserve(t.n + 65536);
    i64 r = os_read(f, t.d + t.n, 65535);
    if (r <= 0) break;
    t.n += r;
  }
  os_close(f);
  t.push(0);
  int line = 1;
  for (char* p = t.d; *p; line++) {
    char* w[3];
    int n = 0;
    bool more = true;
    while (more) {
      while (*p == ' ' || *p == '\t' || *p == '\r') p++;
      if (!*p || *p == '\n') break;
      char* a = p;
      while (*p && *p != ' ' && *p != '\t' && *p != '\r' && *p != '\n') p++;
      more = *p && *p != '\n';
      if (n < 3) w[n] = a;
      n++;
      if (!more) {
        bool end = !*p;
        *p = 0;
        if (!end) p++;
        goto done;
      }
      *p++ = 0;
    }
    if (*p) p++;
  done:
    double at;
    if (!n) continue;
    if (n != 3 || !parse_number(w[0], at) || (w[1][0] != '+' && w[1][0] != '-')) {
      complain("%s:%d: expected a line like: 0.5 + W\n", path, line);
      return false;
    }
    s_events.push({at, key_code(w[2]), (u8)(w[1][0] == '+')});
  }
  sort(s_events.d, s_events.n, [](const Ev& a, const Ev& b) { return a.t < b.t; });
  return true;
}

// ---------------------------------------------------------------- ticks and checks
static int s_failed = 0;
static double s_worst_tick = 0, s_sum_tick = 0;
static Vec<u8> s_state;  // per check: 0 open, 1 passed, 2 failed
static void step(bool test) {
  while (s_next_event < s_events.n && s_events[s_next_event].t <= g_time + 1e-5) {
    g_keys[s_events[s_next_event].k] = s_events[s_next_event].down;
    s_next_event++;
  }
  double a = now_ms();
  g_game.tick();
  g_ticks++;
  g_time = (double)g_ticks / 60;
  g_timef = g_ticks * TICK;
  double d = now_ms() - a;
  s_worst_tick = mx(s_worst_tick, d);
  s_sum_tick += d;
  if (!test) return;
  for (int k = 0; k < g_info.checks; k++) {
    float at = g_game.check_time[k];
    if (s_state[k]) continue;
    if (at < 0) {
      if (g_game.check(k)) continue;
      s_state[k] = 2;
      s_failed++;
      print("FAIL  %s\n      broken at %.3f s (tick %ld)\n", g_game.check_text[k], g_time, g_ticks);
    } else if (g_ticks == mx<i64>(1, (i64)(at / TICK + .5f))) {
      bool ok = g_game.check(k);
      s_state[k] = ok ? 1 : 2;
      s_failed += !ok;
      print("%s  %s\n", ok ? "pass" : "FAIL", g_game.check_text[k]);
    }
  }
}
static u64 state_hash() {
  u64 h = 0xcbf29ce484222325ull;
  for (i64 k = 0; k < g_game.nparts; k++) {
    const u32* a = (const u32*)g_game.parts[k].data;
    for (i64 i = 0; i < g_game.parts[k].bytes / 4; i++) h = (h ^ a[i]) * 0x100000001b3ull;
  }
  return h;
}

static const char* HELP =
    "options:\n"
    "  --out NAME      picture file; with several frames, NAME_0001.png and so on (default out.png)\n"
    "  --size WxH      picture size (default 1280x720)\n"
    "  --at SECONDS    run the game this long before the first picture\n"
    "  --frames N      number of pictures, 60 per second of game time (default 1)\n"
    "  --quality N     samples per pixel (default 8; 1 is fastest)\n"
    "  --stream        write raw RGB frames to standard output instead of files\n"
    "  --keys FILE     recorded input, lines like: 0.5 + W\n"
    "  --sound FILE    write the sound as a WAV file (length follows --at and --frames, at least 1 s)\n"
    "  --test          run the program's checks and budgets, no pictures\n"
    "  --bench         time frames and ticks\n"
    "  --hash          print the state of the world after --at seconds\n"
    "  --detail PX     allowed geometric error in pixels (default 1; 0 draws every triangle)\n"
    "  --threads N     threads to use (default: all)\n";
struct Options {
  const char *out = "out.png", *keys = 0, *sound = 0;
  int w = 1280, h = 720, frames = 1, quality = 8, threads = os_cpus();
  double at = 0;
  bool stream = false, test = false, bench = false, hash = false, drawn = false;
};
static void read_options(int argc, char** argv, Options& o) {
  auto wrong = [](const char* n, const char* want) {
    complain("%s needs %s\n", n, want);
    os_exit(2);
  };
  for (int i = 1; i < argc; i++) {
    const char* a = argv[i];
    auto is = [&](const char* s) { return same_word(a, s); };
    auto val = [&]() -> const char* {
      if (i + 1 >= argc) wrong(a, "a value");
      return argv[++i];
    };
    auto num = [&](double lo, double hi) {
      double v;
      const char* t = val();
      if (!parse_number(t, v) || v < lo || v > hi) wrong(a, hi > 1e8 ? "a number that is not negative" : "a sensible number");
      return v;
    };
    if (is("--out")) {
      o.out = val();
      o.drawn = true;
    } else if (is("--size")) {
      char t[32];
      const char* s = val();
      int x = -1, n = 0;
      for (; s[n] && n < 31; n++) {
        t[n] = s[n];
        if (s[n] == 'x') {
          x = n;
          t[n] = 0;
        }
      }
      t[n] = 0;
      double w = 0, h = 0;
      if (x < 0 || !parse_number(t, w) || !parse_number(t + x + 1, h) || w < 16 || h < 16 || w > 16384 || h > 16384)
        wrong(a, "WIDTHxHEIGHT, 16 to 16384");
      o.w = (int)w;
      o.h = (int)h;
    } else if (is("--at"))
      o.at = num(0, 1e9);
    else if (is("--frames"))
      o.frames = (int)num(1, 1e8);
    else if (is("--quality"))
      o.quality = (int)num(1, 4096);
    else if (is("--stream"))
      o.stream = true;
    else if (is("--keys"))
      o.keys = val();
    else if (is("--sound"))
      o.sound = val();
    else if (is("--test"))
      o.test = true;
    else if (is("--bench"))
      o.bench = true;
    else if (is("--hash"))
      o.hash = true;
    else if (is("--detail"))
      g_tau = (float)num(0, 1000);
    else if (is("--threads"))
      o.threads = (int)num(1, 256);
    else if (is("--help")) {
      print("%s", HELP);
      os_exit(0);
    } else {
      complain("unknown option %s\n%s", a, HELP);
      os_exit(2);
    }
  }
}
static int bench(const Options& o, double built) {
  u64 placed = 0, made = 0;
  for (u32 i = 0; i < g_inst.n; i++) placed += g_geos[g_inst[i].geo]->src_tris;
  for (u32 i = 0; i < g_geos.n; i++) made += g_geos[i]->src_tris;
  int n = mx(o.frames, 12);
  double tot = 0, worst = 0;
  FrameStats st, sum = {};
  Vec<u8> rgb;
  frame_render(o.w, o.h, 1, rgb, st);
  for (int i = 0; i < n; i++) {
    double a = now_ms();
    step(false);
    world_dynamic();
    frame_render(o.w, o.h, 1, rgb, st);
    double d = now_ms() - a;
    tot += d;
    worst = mx(worst, d);
    sum.cull_raster += st.cull_raster;
    sum.shadow += st.shadow;
    sum.fog += st.fog;
    sum.light += st.light;
    sum.reflect += st.reflect;
    sum.post += st.post;
  }
  print("world: %.0f ms to build; %lu triangles made, %lu placed in %lu objects\n", built, made, placed, (u64)g_inst.n);
  print("frame %dx%d, 1 sample, %d threads: %.1f ms average, %.1f ms worst ", o.w, o.h, g_pool.nthreads, tot / n, worst);
  print("(view %.1f, shadows %.1f, fog %.1f, light %.1f, reflections %.1f, bloom+tone %.1f)\n", sum.cull_raster / n,
        sum.shadow / n, sum.fog / n, sum.light / n, sum.reflect / n, sum.post / n);
  print("drawn: %lu clusters, %lu triangles; %d lamps\n", (u64)st.view.clusters, (u64)st.view.tris, st.lights);
  print("tick: %.3f ms average, %.3f ms worst\n", g_ticks ? s_sum_tick / (double)g_ticks : 0, s_worst_tick);
  if (o.test && g_info.frame_ms > 0) {
    bool ok = tot / n <= g_info.frame_ms;
    print("%s  frame budget: %.1f ms of %.1f ms on this machine\n", ok ? "pass" : "FAIL", tot / n, g_info.frame_ms);
    s_failed += !ok;
  }
  return s_failed ? 1 : 0;
}
int main(int argc, char** argv) {
  rt_begin(argc, argv);
  if (g_info.script) {
    g_game.start();
    return 0;
  }
  Options o;
  read_options(argc, argv, o);
  pool_start(o.threads);
  if (o.keys && !read_keys(o.keys)) return 2;
  s_state.zero(g_info.checks + 1);
  g_game.start();
  if (o.test) {
    float last = 1;
    for (int k = 0; k < g_info.checks; k++) last = mx(last, g_game.check_time[k] < 0 ? 5.f : g_game.check_time[k]);
    i64 n = (i64)(last / TICK + 1.5f);
    for (i64 i = 0; i < n; i++) step(true);
    for (int k = 0; k < g_info.checks; k++)
      if (g_game.check_time[k] < 0 && !s_state[k]) print("pass  %s\n", g_game.check_text[k]);
    if (g_info.frame_ms <= 0) {
      print("%d of %d checks failed; %ld ticks, %.3f ms each, %.3f ms at worst\n", s_failed, g_info.checks, n,
            s_sum_tick / (double)n, s_worst_tick);
      return s_failed ? 1 : 0;
    }
    o.bench = true;
  } else {
    for (i64 i = 0, n = (i64)(o.at * 60 + .5); i < n; i++) step(false);
    if (o.hash) {
      print("%016lx\n", state_hash());
      if (!o.drawn && !o.bench) return 0;
    }
    if (o.sound) {
      if (!write_wav(o.sound, mx(1.f, (float)o.at + o.frames * TICK))) return 1;
      if (!o.drawn && !o.stream && !o.bench) return 0;
    }
  }
  double t0 = now_ms();
  world_build();
  double built = now_ms() - t0;
  if (o.bench) return bench(o, built);
  Vec<u8> rgb;
  FrameStats st;
  for (int i = 0; i < o.frames; i++) {
    if (i) {
      step(false);
      world_dynamic();
    }
    frame_render(o.w, o.h, o.quality, rgb, st);
    if (o.stream) {
      print_flush();
      if (!os_write(1, rgb.d, (size_t)o.w * o.h * 3)) return 1;
      continue;
    }
    char name[1024];
    int dot = -1;
    for (int k = 0; o.out[k]; k++) dot = o.out[k] == '.' ? k : o.out[k] == '/' ? -1 : dot;
    char stem[900];
    format(stem, sizeof stem, "%s", o.out);
    if (dot >= 0 && dot < 900) stem[dot] = 0;
    if (o.frames == 1)
      format(name, sizeof name, "%s", o.out);
    else
      format(name, sizeof name, "%s_%04d%s", stem, i + 1, dot >= 0 ? o.out + dot : ".png");
    if (!write_png(name, rgb.d, o.w, o.h)) return 1;
  }
  if (!o.stream) {
    u64 placed = 0;
    for (u32 i = 0; i < g_inst.n; i++) placed += g_geos[g_inst[i].geo]->src_tris;
    complain("world %.0f ms, last picture %.0f ms; %lu triangles placed, %lu drawn\n", built, st.total, placed,
             (u64)st.view.tris);
  }
  return 0;
}
