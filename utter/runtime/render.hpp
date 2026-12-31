// Shared state of the renderer.
#pragma once
#include "mesh.hpp"
#include "game.hpp"

enum Mat : u8 {
  M_WALL,
  M_GLASS,
  M_FRAME,
  M_CONCRETE,
  M_ROOF,
  M_METAL,
  M_NEON,
  M_ROAD,
  M_WALK,
  M_WATER,
  M_GROUND,
  M_TRUNK,
  M_LEAF,
  M_LAMP,
  M_BULB,
  M_SHOP,
  M_ENTITY = 32
};

struct Inst {
  f3 p;
  float s, c, scale;
  u32 geo, ent;
  int kind;
  u32 rnd;
};  // yaw only: sin, cos
extern Vec<Geo*> g_geos;
extern Vec<Inst> g_static, g_inst;
extern Vec<int> g_kind_geo;
extern float g_city_half;
static const float PITCH = 100, ROAD = 18, WALK = 4;
void world_build();
void world_dynamic();  // refresh instances of moving things

struct Cam {
  f3 p, r, u, f;
  float fx, cx, cy;
  int w, h;
  bool ortho;
  float px_per_m, znear, zrange;
};
struct Vis {
  u32 inst, cl;
};  // a visible cluster
struct Target {
  int w = 0, h = 0, stride = 0;
  Vec<float> z;
  Vec<u32> id;
};  // z: larger is closer
struct RasterStats {
  u64 src_tris, clusters, tris;
};
struct HiZ {
  int w = 0, h = 0;
  Vec<float> z;
  Cam cam;
  bool valid = false;
};  // farthest depth per 8x8 block
// Draws things from..to (to < 0: all). With `dirty`, adds to what is already in the target and marks the 64-pixel tiles it
// touched.
void raster(const Cam& cam, Target& t, Vec<Vis>* vis, HiZ* hiz, float tau, RasterStats& st, bool cast_only, int from = 0,
            int to = -1, Vec<u8>* dirty = 0);

struct Image {
  int w = 0, h = 0, s = 0;
  Vec<float> c[3];
  void size(int a, int b) {
    w = a;
    h = b;
    s = (a + 15) & ~15;
    for (auto& x : c) x.resize((size_t)s * b + 16);
  }
  void drop() {
    for (auto& x : c) x.drop();
  }
};
struct FrameStats {
  double cull_raster, shadow, fog, light, reflect, post, total;
  RasterStats view, shad;
  int lights;
};
void frame_render(int w, int h, int samples, Vec<u8>& rgb, FrameStats& st);
extern float g_tau;
