// Virtualized geometry: meshes become a DAG of 128-triangle clusters.
// Groups of clusters are simplified together with their outer border locked, so
// neighbouring groups always agree on shared edges. Each cluster knows the error
// of itself and of the group that replaces it; both grow monotonically towards
// the root, so the test "my error is fine and my parent's is not" picks exactly
// one crack-free cut, and every cluster can decide alone.
#pragma once
#include "base.hpp"

struct Mesh {  // raw triangles, vertices welded by position
  Vec<f3> v;
  Vec<u32> idx;
  Vec<u8> mat;
  void tri(u32 a, u32 b, u32 c, u8 m) {
    idx.push(a);
    idx.push(b);
    idx.push(c);
    mat.push(m);
  }
  void drop() {
    v.drop();
    idx.drop();
    mat.drop();
  }
};
struct Sphere {
  float x, y, z, r;
};
struct Cluster {
  u32 voff, toff;
  u16 nv, nt;
  float err, perr;
  Sphere lod, plod, cull;
};
#define NODE_LANES 16
struct Node {  // 16 clusters tested at once
  alignas(64) float err[16], perr[16], lx[16], ly[16], lz[16], lr[16], px[16], py[16], pz[16], pr[16], cx[16], cy[16], cz[16],
      cr[16];
  u32 first;
  u32 count;
  float maxperr;
  Sphere plod, cull;
};
struct Geo {
  Vec<float> vx, vy, vz;
  Vec<u8> tri;
  Vec<u8> mat;
  Vec<Cluster> cl;
  Vec<Node> nodes;
  Sphere bound;
  f3 lo, hi;
  u32 src_tris;
  int levels;
};
void weld(Mesh& m);
void build_geo(Mesh& m, Geo& g);  // consumes m
void mesh_from_field(int kind, float reach, Mesh& m, u8 mat);
void mesh_heightfield(float half, int n, Mesh& m, u8 mat);
