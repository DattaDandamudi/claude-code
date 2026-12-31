// The same six programs in plain JavaScript (Node).
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const mul = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const v3 = (x, y, z) => ({ x, y, z });
const fib = (n) => (n < 2 ? n : fib(n - 1) + fib(n - 2));
const all = {
  nbody() {
    const mass = 4 * Math.PI * Math.PI;
    const p = [v3(0, 0, 0), v3(4.8414314424647209, -1.16032004402742839, -0.103622044471123109), v3(8.34336671824457987, 4.12479856412430479, -0.403523417114321381), v3(12.894369562139131, -15.1111514016986312, -0.223307578892655734), v3(15.3796971148509165, -25.9193146099879641, 0.179258772950371181)];
    const v = [v3(0, 0, 0), v3(0.606326392995832, 2.81198684491626, -0.0252183616598876), v3(-1.01077434617879, 1.82566237123041, 0.00841576137658415), v3(1.08279100644154, 0.868713018169608, -0.0108326374013636), v3(0.979090732243898, 0.594698998647676, -0.0347559555040781)];
    const m = [mass, 0.0376936749906259, 0.0112863261319688, 0.00172372405705971, 0.00203368686992463];
    for (let s = 0; s < 2000000; s++) {
      for (let i = 0; i < m.length; i++)
        for (let j = i + 1; j < m.length; j++) {
          const d = sub(p[i], p[j]), r = dot(d, d), k = 0.01 / (r * Math.sqrt(r));
          v[i] = sub(v[i], mul(d, m[j] * k));
          v[j] = add(v[j], mul(d, m[i] * k));
        }
      for (let i = 0; i < m.length; i++) p[i] = add(p[i], mul(v[i], 0.01));
    }
    let e = 0;
    for (let i = 0; i < m.length; i++) {
      e += 0.5 * m[i] * dot(v[i], v[i]);
      for (let j = i + 1; j < m.length; j++) {
        const d = sub(p[i], p[j]);
        e -= (m[i] * m[j]) / Math.sqrt(dot(d, d));
      }
    }
    console.log(e.toFixed(9));
  },
  sieve() {
    const limit = 20000000;
    const crossed = new Array(limit + 1).fill(0);
    let count = 0;
    for (let n = 2; n <= limit; n++)
      if (crossed[n] === 0) {
        count++;
        for (let k = n * n; k <= limit; k += n) crossed[k] = 1;
      }
    console.log(count);
  },
  calls() {
    console.log(fib(40));
  },
  matrix() {
    const size = 500, a = [], b = [];
    for (let i = 1; i <= size; i++) {
      const row = [], other = [];
      for (let j = 1; j <= size; j++) row.push((i * j) % 7), other.push((i + j) % 5);
      a.push(row), b.push(other);
    }
    let trace = 0;
    for (let i = 0; i < size; i++) {
      const line = new Array(size).fill(0);
      for (let k = 0; k < size; k++) {
        const f = a[i][k], r = b[k];
        for (let j = 0; j < size; j++) line[j] += f * r[j];
      }
      trace += line[i];
    }
    console.log(trace);
  },
  words() {
    const counts = new Map();
    let n = 1;
    for (let i = 0; i < 5000000; i++) {
      n = (n * 16807) % 2147483647;
      const w = "w" + (n % 200000);
      counts.set(w, (counts.get(w) ?? 0) + 1);
    }
    let most = 0;
    for (const c of counts.values()) most = Math.max(most, c);
    console.log(counts.size + "\n" + most);
  },
  mandel() {
    const size = 1000;
    let inside = 0;
    for (let row = 0; row < size; row++)
      for (let column = 0; column < size; column++) {
        const cx = (column * 3) / size - 2, cy = (row * 3) / size - 1.5;
        let x = 0, y = 0, rounds = 0;
        while (rounds < 200 && x * x + y * y <= 4) {
          const next = x * x - y * y + cx;
          y = 2 * x * y + cy;
          x = next;
          rounds++;
        }
        if (rounds === 200) inside++;
      }
    console.log(inside);
  },
};
all[process.argv[2]]();
