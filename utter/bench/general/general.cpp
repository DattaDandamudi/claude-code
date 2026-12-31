// The same six programs in plain C++20 with the standard library.
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include <unordered_map>
#include <vector>
using namespace std;
struct V { double x, y, z; };
static V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static V operator*(V a, double k) { return {a.x * k, a.y * k, a.z * k}; }
static double dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static void nbody() {
  double mass = 4 * M_PI * M_PI;
  vector<V> p{{0, 0, 0}, {4.84143144246472090, -1.16032004402742839, -0.103622044471123109}, {8.34336671824457987, 4.12479856412430479, -0.403523417114321381}, {12.8943695621391310, -15.1111514016986312, -0.223307578892655734}, {15.3796971148509165, -25.9193146099879641, 0.179258772950371181}};
  vector<V> v{{0, 0, 0}, {0.606326392995832, 2.81198684491626, -0.0252183616598876}, {-1.01077434617879, 1.82566237123041, 0.00841576137658415}, {1.08279100644154, 0.868713018169608, -0.0108326374013636}, {0.979090732243898, 0.594698998647676, -0.0347559555040781}};
  vector<double> m{mass, 0.0376936749906259, 0.0112863261319688, 0.00172372405705971, 0.00203368686992463};
  for (int s = 0; s < 2000000; s++) {
    for (size_t i = 0; i < m.size(); i++)
      for (size_t j = i + 1; j < m.size(); j++) {
        V d = p[i] - p[j];
        double r = dot(d, d), k = 0.01 / (r * sqrt(r));
        v[i] = v[i] - d * (m[j] * k);
        v[j] = v[j] + d * (m[i] * k);
      }
    for (size_t i = 0; i < m.size(); i++) p[i] = p[i] + v[i] * 0.01;
  }
  double e = 0;
  for (size_t i = 0; i < m.size(); i++) {
    e += 0.5 * m[i] * dot(v[i], v[i]);
    for (size_t j = i + 1; j < m.size(); j++) e -= m[i] * m[j] / sqrt(dot(p[i] - p[j], p[i] - p[j]));
  }
  printf("%.9f\n", e);
}
static void sieve() {
  long limit = 20000000, count = 0;
  vector<double> crossed(limit + 1);
  for (long n = 2; n <= limit; n++)
    if (crossed[n] == 0) {
      count++;
      for (long k = n * n; k <= limit; k += n) crossed[k] = 1;
    }
  printf("%ld\n", count);
}
static double fib(double n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }
static void matrix() {
  int size = 500;
  vector<vector<double>> a, b;
  for (int i = 1; i <= size; i++) {
    vector<double> row, other;
    for (int j = 1; j <= size; j++) row.push_back(i * j % 7), other.push_back((i + j) % 5);
    a.push_back(row), b.push_back(other);
  }
  double trace = 0;
  for (int i = 0; i < size; i++) {
    vector<double> line(size);
    for (int k = 0; k < size; k++) {
      double f = a[i][k];
      for (int j = 0; j < size; j++) line[j] += f * b[k][j];
    }
    trace += line[i];
  }
  printf("%.0f\n", trace);
}
static void words() {
  unordered_map<string, double> counts;
  long n = 1;
  for (int i = 0; i < 5000000; i++) {
    n = n * 16807 % 2147483647;
    counts["w" + to_string(n % 200000)] += 1;
  }
  double most = 0;
  for (auto& c : counts) most = max(most, c.second);
  printf("%zu\n%.0f\n", counts.size(), most);
}
static void mandel() {
  int size = 1000, inside = 0;
  for (int row = 0; row < size; row++)
    for (int column = 0; column < size; column++) {
      double cx = column * 3.0 / size - 2, cy = row * 3.0 / size - 1.5, x = 0, y = 0;
      int rounds = 0;
      while (rounds < 200 && x * x + y * y <= 4) {
        double next = x * x - y * y + cx;
        y = 2 * x * y + cy;
        x = next;
        rounds++;
      }
      inside += rounds == 200;
    }
  printf("%d\n", inside);
}
int main(int, char** a) {
  string s = a[1];
  s == "nbody" ? nbody() : s == "sieve" ? sieve() : s == "matrix" ? matrix() : s == "words" ? words() : s == "mandel" ? mandel() : (void)printf("%.0f\n", fib(40));
}
