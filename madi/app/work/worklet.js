// 소리를 스피커로 보낸다. 재생 작업자(play.js)가 섞어 둔 소리를 함께 쓰는 메모리에서 꺼내 온다.
// 여기서 꺼낸 표본의 수가 곧 재생 시계다. 그림은 이 시계를 따라가므로 소리와 어긋나지 않는다.
//   ctl  0 재생 중  1 세대(자리를 옮길 때마다 +1)  2 쓴 양  3 읽은 양  4 모자란 횟수  5 다 씀  6 읽는 쪽이 본 세대

const N = 1 << 17;
class Out extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) { super(); this.c = new Int32Array(o.ctl); this.L = new Float32Array(o.buf, 0, N); this.R = new Float32Array(o.buf, N * 4, N); this.r = 0; this.gen = -1; this.a = this.b = this.da = this.db = 0; }
  process(_, [out]) {
    const c = this.c, L = out[0], R = out[1] || L, n = L.length, gen = Atomics.load(c, 1), on = Atomics.load(c, 0); if (gen !== this.gen) { this.gen = gen; this.r = 0; Atomics.store(c, 3, 0); Atomics.store(c, 6, gen); }
    const have = on ? Math.max(0, Atomics.load(c, 2) - this.r) : 0, m = Math.min(n, have);
    // 소리가 갑자기 끊기거나 이어질 때 딸깍거리지 않게, 어긋난 만큼을 더했다가 빠르게 줄인다
    for (let i = 0; i < n; i++) { let x = 0, y = 0; if (i < m) { const p = (this.r + i) & (N - 1); x = this.L[p]; y = this.R[p]; } if ((i === 0 && !this.flow) || i === m) { this.da = this.a - x; this.db = this.b - y; } this.da *= .985; this.db *= .985; if (Math.abs(this.da) < 1e-6) this.da = 0; if (Math.abs(this.db) < 1e-6) this.db = 0; L[i] = this.a = x + this.da; if (R !== L) R[i] = this.b = y + this.db; }
    this.flow = m === n; this.r += m; Atomics.store(c, 3, this.r); if (on && m < n && !Atomics.load(c, 5)) Atomics.add(c, 4, 1); return true;
  }
}
registerProcessor('madi-out', Out);
