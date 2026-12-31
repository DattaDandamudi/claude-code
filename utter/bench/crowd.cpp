// The reference for bench/run.sh: the rule of crowd.utter written by hand in plain C++ — same grid, same counting sort,
// same number of threads, structure-of-arrays, -O3 -march=native. No intrinsics.
#include <algorithm>
#include <barrier>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <thread>
#include <vector>
using V = std::vector<float>;
int main(int c, char** v) {
  int n = atoi(v[1]), T = atoi(v[2]); float half = atof(v[3]); const int ticks = 31; const float R = 5, dt = 1 / 60.f; if (c < 4) return 1;
  V p[3], q[3], s[6]; for (int k = 0; k < 3; k++) { p[k].resize(n); q[k].resize(n); } for (auto& a : s) a.resize(n); std::mt19937 g(5); auto rnd = [&](float a, float b) { return std::uniform_real_distribution<float>(a, b)(g); };
  for (int i = 0; i < n; i++) { p[0][i] = rnd(-half, half); p[1][i] = rnd(0, 10); p[2][i] = rnd(-half, half); q[0][i] = rnd(-2, 2); q[1][i] = 0; q[2][i] = rnd(-2, 2); }
  std::vector<int> cell(n), start, id(n); double total = 0; long long seen = 0; std::vector<long long> cnt(T * 8);
  float x0 = 0, z0 = 0; int nx = 1, nz = 1; std::barrier<> go(T), done(T);
  auto work = [&](int t) { int lo = (long long)n * t / T, hi = (long long)n * (t + 1) / T; long long m = 0;
    for (int i = lo; i < hi; i++) { float x = p[0][i], y = p[1][i], z = p[2][i]; float ux = 0, uy = 0, uz = 0, vx = 0, vy = 0, vz = 0, ax = 0, ay = 0, az = 0; int k = 0; int cx = (x - x0) / R, cz = (z - z0) / R;
      for (int gz = std::max(0, cz - 1); gz <= std::min(nz - 1, cz + 1); gz++) { int a = start[gz * nx + std::max(0, cx - 1)], b = start[gz * nx + std::min(nx - 1, cx + 1) + 1];
        for (int j = a; j < b; j++) { float dx = s[0][j] - x, dy = s[1][j] - y, dz = s[2][j] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= R * R || id[j] == i) continue; float w = 1 / std::max(d2, 1e-4f); ux -= dx * w; uy -= dy * w; uz -= dz * w; ax += s[0][j]; ay += s[1][j]; az += s[2][j]; vx += s[3][j]; vy += s[4][j]; vz += s[5][j]; k++; } }
      float f = k ? 1.f / k : 0; if (!k) { vx = q[0][i]; vy = q[1][i]; vz = q[2][i]; ax = x; ay = y; az = z; f = 1; } m += k;
      float nxv = q[0][i] + ux * .01f, nyv = q[1][i] + uy * .01f, nzv = q[2][i] + uz * .01f; nxv += (vx * f - nxv) * .05f; nyv += (vy * f - nyv) * .05f; nzv += (vz * f - nzv) * .05f; q[0][i] = nxv + (ax * f - x) * .002f; q[1][i] = nyv + (ay * f - y) * .002f; q[2][i] = nzv + (az * f - z) * .002f; }
    for (int k = 0; k < 3; k++) for (int i = lo; i < hi; i++) p[k][i] += q[k][i] * dt; cnt[t * 8] += m; };
  std::vector<std::thread> th; for (int t = 1; t < T; t++) th.emplace_back([&, t] { for (int k = 0; k < ticks; k++) { go.arrive_and_wait(); work(t); done.arrive_and_wait(); } });
  for (int k = 0; k < ticks; k++) { auto a = std::chrono::steady_clock::now();
    x0 = *std::min_element(p[0].begin(), p[0].end()); z0 = *std::min_element(p[2].begin(), p[2].end()); nx = (*std::max_element(p[0].begin(), p[0].end()) - x0) / R + 1; nz = (*std::max_element(p[2].begin(), p[2].end()) - z0) / R + 1; start.assign((size_t)nx * nz + 2, 0);
    for (int i = 0; i < n; i++) { cell[i] = (int)((p[2][i] - z0) / R) * nx + (int)((p[0][i] - x0) / R); start[cell[i] + 2]++; } for (size_t i = 2; i < start.size(); i++) start[i] += start[i - 1];
    for (int i = 0; i < n; i++) { int d = start[cell[i] + 1]++; id[d] = i; s[0][d] = p[0][i]; s[1][d] = p[1][i]; s[2][d] = p[2][i]; s[3][d] = q[0][i]; s[4][d] = q[1][i]; s[5][d] = q[2][i]; }
    go.arrive_and_wait(); work(0); done.arrive_and_wait(); total += std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - a).count(); }
  for (auto& t : th) t.join(); for (int t = 0; t < T; t++) seen += cnt[t * 8]; printf("%.3f %.1f\n", total / ticks, (double)seen / n / ticks);
}
