// Sample-rate loops that numpy cannot vectorise: a time-varying state variable filter, a one-pole follower, a waveguide string and a bank of damped modes.
#include <math.h>
#include <stdlib.h>
// mode 0 low 1 band (unity peak) 2 high 3 notch
void svf(const double *x, const double *f, const double *q, double *y, int n, double sr, int mode) {
  double a = 0, b = 0;
  for (int i = 0; i < n; i++) {
    double fc = f[i]; if (fc > sr * 0.47) fc = sr * 0.47; if (fc < 5) fc = 5;
    double g = tan(M_PI * fc / sr), k = 1 / q[i], d = 1 / (1 + g * (g + k)), v3 = x[i] - b, v1 = d * a + g * d * v3, v2 = b + g * d * a + g * g * d * v3; a = 2 * v1 - a; b = 2 * v2 - b;
    y[i] = mode == 0 ? v2 : mode == 1 ? k * v1 : mode == 2 ? x[i] - k * v1 - v2 : x[i] - k * v1;
  }
}
void follow(const double *x, double *y, int n, double up, double down) { double e = 0; for (int i = 0; i < n; i++) { double v = fabs(x[i]); e += (v > e ? up : down) * (v - e); y[i] = e; } }
// excitation x into modes f,t60,a : two-pole resonators, peak gain set by a
void modes(const double *x, double *y, int n, const double *f, const double *t, const double *a, int m, double sr) {
  for (int j = 0; j < m; j++) { double w = 2 * M_PI * f[j] / sr; if (w >= M_PI * 0.95) continue; double r = exp(-6.9078 / (t[j] * sr)), c1 = 2 * r * cos(w), c2 = -r * r, g = a[j] * sin(w), y1 = 0, y2 = 0;
    for (int i = 0; i < n; i++) { double v = g * x[i] + c1 * y1 + c2 * y2; y2 = y1; y1 = v; y[i] += v; } }
}
void string_(const double *x, double *y, int n, double f, double damp, double bright, double sr) {
  double D = sr / f - 0.5; int L = (int)D + 2; double fr = D - (int)D, *b = calloc(L, 8), lp = 0; int w = 0;
  for (int i = 0; i < n; i++) { int r = (w - (int)D + 2 * L) % L, r1 = (r - 1 + L) % L; double v = b[r] * (1 - fr) + b[r1] * fr; lp += bright * (v - lp); double o = x[i] + damp * lp; b[w] = o; w = (w + 1) % L; y[i] = o; } free(b);
}
