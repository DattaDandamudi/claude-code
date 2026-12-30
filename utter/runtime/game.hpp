// The contract between generated code and the runtime.
#pragma once
#include "base.hpp"

struct Surf { V3 p, wp, n; vi ent; V3 albedo; vf rough, metal; V3 emit; };  // p: object space, wp: world space

// ---- provided by the generated program
struct KindInfo { int count; float reach; bool shape, light; float light_range; float *px, *py, *pz, *heading, *size, *alive; };
struct GameInfo {
  const char* title; u32 seed; float hour, city, tall, fog_vis, fog_deep, wet, bloom, exposure, clouds; bool has_water; float water;
  bool has_ground; float fov; float frame_ms, max_mb; int kinds; int nglobals; int checks; bool has_sound; float world_half;
};
extern const GameInfo g_info;
extern KindInfo g_kinds[];
extern float g_globals[];
extern const char* const g_check_text[];
extern const float g_check_time[];                     // seconds; <0 means "always"
vf g_shape(int kind, V3 p);
vf g_ground(V3 p);
void g_ground_color(V3 p, V3 n, V3& c);
void g_surface(int kind, Surf& s);
void g_light(int kind, int i, V3& color);              // color for lanes i..i+15
void g_camera(f3& pos, f3& at);
void g_start();
void g_tick();
bool g_check(int k);
vf g_sound(vf t);
u64 g_state_hash();

// ---- provided by the runtime
extern float g_time;                                   // seconds since start
extern u32 g_ticks;
extern u8 g_keys[256];
static const float TICK = 1.0f / 60.0f;
vf ground_height(V3 p);
V3 street_near(V3 p, vf heading);
