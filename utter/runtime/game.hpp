// The contract between a compiled Utter program and the runtime. The compiler fills in g_game when it writes
// the executable; src/link.rs holds the same layout.
#pragma once
#include "base.hpp"

struct Surf {
  V3 p, wp, n;
  vi ent;
  V3 albedo;
  vf rough, metal;
  V3 emit;
};  // p: object space, wp: world space

struct KindInfo {
  i64 count;
  float reach, light_range;
  i64 shape, light;
  float *px, *py, *pz, *heading, *size, *alive;
};
struct GameInfo {
  const char* title;
  u32 seed;
  float hour, city, tall, fog_vis, fog_deep, wet, bloom, exposure, clouds, water, fov, frame_ms, world_half;
  int has_water, has_ground, has_sound, kinds, checks, script;
};
struct HashPart {
  const void* data;
  i64 bytes;
};
struct Game {
  GameInfo info;
  KindInfo* kinds;
  const char* const* check_text;
  const float* check_time;  // seconds; <0 means "always"
  const HashPart* parts;
  i64 nparts;
  const void* words[2];  // "yes" and "no" in the program's language
  void (*shape)(i64 kind, const V3* p, vf* d);
  void (*ground)(const V3* p, vf* h);
  void (*ground_color)(const V3* p, const V3* n, V3* c);
  void (*surface)(i64 kind, Surf* s);
  void (*light)(i64 kind, i64 first, V3* color);  // color for things first..first+15
  void (*camera)(double* six);
  void (*start)();
  void (*tick)();
  i64 (*check)(i64 k);
  void (*sound)(const vf* t, vf* out);
};
extern Game g_game;
#define g_info g_game.info
#define g_kinds g_game.kinds
UT_INLINE vf g_shape(int kind, V3 p) {
  vf r;
  g_game.shape(kind, &p, &r);
  return r;
}
UT_INLINE vf g_ground(V3 p) {
  vf r;
  g_game.ground(&p, &r);
  return r;
}
UT_INLINE void g_ground_color(V3 p, V3 n, V3& c) { g_game.ground_color(&p, &n, &c); }
UT_INLINE void g_surface(int kind, Surf& s) { g_game.surface(kind, &s); }
UT_INLINE void g_light(int kind, int i, V3& color) { g_game.light(kind, i, &color); }
UT_INLINE void g_camera(f3& pos, f3& at) {
  double c[6];
  g_game.camera(c);
  pos = {(float)c[0], (float)c[1], (float)c[2]};
  at = {(float)c[3], (float)c[4], (float)c[5]};
}
UT_INLINE vf g_sound(vf t) {
  vf r;
  g_game.sound(&t, &r);
  return r;
}

// ---- state shared with compiled programs
extern "C" {
extern double g_time;  // seconds since start
extern i64 g_ticks;
extern u8 g_keys[256];
}
static const float TICK = 1.0f / 60.0f;
extern float g_timef;
vf ground_height(V3 p);
V3 street_near(V3 p, vf heading);
