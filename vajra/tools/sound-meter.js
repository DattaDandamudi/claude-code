// An AudioWorklet that listens to seven stereo buses and posts, every 0.1 s, the K-weighted energy and the peak of each (and the first bus as 16-bit sound when asked). Used by sound.mjs in the page and sound-replay.mjs in Node.
const BUS = 7, BL = 4800; // K-weighting at 48 kHz (ITU-R BS.1770)
class M extends AudioWorkletProcessor {
  constructor(o) { super(); this.z = Array.from({ length: BUS * 2 }, () => new Float64Array(4)); this.n = 0; this.e = new Float64Array(BUS); this.p = new Float64Array(BUS); this.rows = []; this.wav = o.processorOptions.wav; this.pcm = []; }
  process(I, O) {
    const N = 128; for (let b = 0; b < BUS; b++) { const inp = I[b]; for (let c = 0; c < 2; c++) { const x = inp[c] || (inp.length === 1 ? inp[0] : null), z = this.z[b * 2 + c]; if (!x) continue; let e = 0, p = this.p[b];
      for (let i = 0; i < N; i++) { const v = Number.isFinite(x[i]) ? x[i] : 0, A = Math.abs(v); if (A > p) p = A;
        const w = v + 1.69065929318241 * z[0] - 0.73248077421585 * z[1], y = 1.53512485958697 * w - 2.69169618940638 * z[0] + 1.19839281085285 * z[1]; z[1] = z[0]; z[0] = w;
        const u = y + 1.99004745483398 * z[2] - 0.99007225036621 * z[3], r = u - 2 * z[2] + z[3]; z[3] = z[2]; z[2] = u; e += r * r; }
      this.e[b] += e; this.p[b] = p; } }
    if (this.wav) { const L = I[0][0], R = I[0][1] || L, o = new Int16Array(256); if (L) for (let i = 0; i < 128; i++) { o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; } this.pcm.push(o); }
    this.n += N; if (this.n >= BL) { this.rows.push([+currentTime.toFixed(3), ...Array.from(this.e, (v) => v / this.n), ...this.p]); this.n = 0; this.e.fill(0); this.p.fill(0); if (this.rows.length >= 10) { const m = { rows: this.rows }; if (this.wav) { const o = new Int16Array(this.pcm.length * 256); this.pcm.forEach((x, i) => o.set(x, i * 256)); m.pcm = o; this.pcm = []; } this.port.postMessage(m); this.rows = []; } } return true;
  }
}
registerProcessor('meter', M);
