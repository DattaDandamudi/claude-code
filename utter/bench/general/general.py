"""The same six programs in plain Python."""
import math
import sys


def nbody():
    mass = 4 * math.pi * math.pi
    p = [[0.0, 0.0, 0.0], [4.84143144246472090, -1.16032004402742839, -0.103622044471123109], [8.34336671824457987, 4.12479856412430479, -0.403523417114321381], [12.8943695621391310, -15.1111514016986312, -0.223307578892655734], [15.3796971148509165, -25.9193146099879641, 0.179258772950371181]]
    v = [[0.0, 0.0, 0.0], [0.606326392995832, 2.81198684491626, -0.0252183616598876], [-1.01077434617879, 1.82566237123041, 0.00841576137658415], [1.08279100644154, 0.868713018169608, -0.0108326374013636], [0.979090732243898, 0.594698998647676, -0.0347559555040781]]
    m = [mass, 0.0376936749906259, 0.0112863261319688, 0.00172372405705971, 0.00203368686992463]
    for _ in range(2000000):
        for i in range(5):
            a, va = p[i], v[i]
            for j in range(i + 1, 5):
                b, vb = p[j], v[j]
                x, y, z = a[0] - b[0], a[1] - b[1], a[2] - b[2]
                r = x * x + y * y + z * z
                k = 0.01 / (r * math.sqrt(r))
                q = m[j] * k
                va[0] -= x * q
                va[1] -= y * q
                va[2] -= z * q
                q = m[i] * k
                vb[0] += x * q
                vb[1] += y * q
                vb[2] += z * q
        for a, b in zip(p, v):
            a[0] += b[0] * 0.01
            a[1] += b[1] * 0.01
            a[2] += b[2] * 0.01
    e = 0.0
    for i in range(5):
        e += 0.5 * m[i] * sum(c * c for c in v[i])
        for j in range(i + 1, 5):
            e -= m[i] * m[j] / math.dist(p[i], p[j])
    print("%.9f" % e)


def sieve():
    limit, count = 20000000, 0
    crossed = [0] * (limit + 1)
    for n in range(2, limit + 1):
        if crossed[n] == 0:
            count += 1
            for k in range(n * n, limit + 1, n):
                crossed[k] = 1
    print(count)


def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)


def matrix():
    size = 500
    a = [[i * j % 7 for j in range(1, size + 1)] for i in range(1, size + 1)]
    b = [[(i + j) % 5 for j in range(1, size + 1)] for i in range(1, size + 1)]
    trace = 0
    for i in range(size):
        line = [0] * size
        for k in range(size):
            f, r = a[i][k], b[k]
            for j in range(size):
                line[j] += f * r[j]
        trace += line[i]
    print(trace)


def words():
    counts, n = {}, 1
    for _ in range(5000000):
        n = n * 16807 % 2147483647
        w = "w" + str(n % 200000)
        counts[w] = counts.get(w, 0) + 1
    print(len(counts))
    print(max(counts.values()))


def mandel():
    size, inside = 1000, 0
    for row in range(size):
        for column in range(size):
            cx, cy = column * 3 / size - 2, row * 3 / size - 1.5
            x = y = 0.0
            rounds = 0
            while rounds < 200 and x * x + y * y <= 4:
                x, y = x * x - y * y + cx, 2 * x * y + cy
                rounds += 1
            inside += rounds == 200
    print(inside)


{"nbody": nbody, "sieve": sieve, "calls": lambda: print(fib(40)), "matrix": matrix, "words": words, "mandel": mandel}[sys.argv[1]]()
