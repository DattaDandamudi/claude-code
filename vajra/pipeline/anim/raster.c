// Small software rasteriser for contact sheets: gcc -O3 -march=native -shared -fPIC raster.c -o <scratch>/raster.so -lm
#include <math.h>
// tri: nt*9 screen-space positions (x right, y down, z depth), nor: nt*9 view-space normals, col: nt*3. img: h*w*3 float, zb: h*w float
void tris(int nt, const float *tri, const float *nor, const float *col, int w, int h, float *img, float *zb, const float *L, float amb, int flat_) {
  for (int t = 0; t < nt; t++) {
    const float *p = tri + 9 * t, *n = nor + 9 * t, *c = col + 3 * t; float x0 = p[0], y0 = p[1], x1 = p[3], y1 = p[4], x2 = p[6], y2 = p[7], A = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (fabsf(A) < 1e-9f) continue;
    int ax = (int)floorf(fminf(x0, fminf(x1, x2))), bx = (int)ceilf(fmaxf(x0, fmaxf(x1, x2))), ay = (int)floorf(fminf(y0, fminf(y1, y2))), by = (int)ceilf(fmaxf(y0, fmaxf(y1, y2))); if (ax < 0) ax = 0; if (ay < 0) ay = 0; if (bx >= w) bx = w - 1; if (by >= h) by = h - 1;
    for (int y = ay; y <= by; y++) for (int x = ax; x <= bx; x++) {
      float px = x + .5f, py = y + .5f, b1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / A, b2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / A, b0 = 1 - b1 - b2; if (b0 < 0 || b1 < 0 || b2 < 0) continue;
      float z = b0 * p[2] + b1 * p[5] + b2 * p[8]; int k = y * w + x; if (z >= zb[k]) continue; zb[k] = z; float *o = img + 3 * k; if (flat_) { for (int i = 0; i < 3; i++) o[i] = c[i]; continue; }
      float nx = b0 * n[0] + b1 * n[3] + b2 * n[6], ny = b0 * n[1] + b1 * n[4] + b2 * n[7], nz = b0 * n[2] + b1 * n[5] + b2 * n[8], l = 1 / (sqrtf(nx * nx + ny * ny + nz * nz) + 1e-9f); nx *= l; ny *= l; nz *= l; if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      float d = nx * L[0] + ny * L[1] + nz * L[2], r = 1 - nz; if (d < 0) d = 0; float s = amb * (.75f + .25f * ny) + d * .8f + .22f * r * r * r; for (int i = 0; i < 3; i++) o[i] = c[i] * s;
    }
  }
}
