// 마이크로 들어온 소리를 모아 화면 쪽으로 보낸다. 재생 시계(worklet.js의 ctl)를 같은 소리 장치에서 함께 읽어서,
// 받은 소리가 타임라인의 어디쯤인지 알려 준다. zero는 재생이 시작된 순간의 표본 번호다.

const B = 2400;                                   // 한 번에 보내는 표본 수(0.05초)
class Ear extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) { super(); this.c = new Int32Array(o.ctl); this.n = 0; this.b = [new Float32Array(B), new Float32Array(B)]; this.live = true; this.port.onmessage = () => { this.live = false; }; }
  process([inp]) {
    const c = this.c, r = Atomics.load(c, 3), zero = Atomics.load(c, 0) && r > 0 ? currentFrame - r : null, L = inp[0], R = inp[1] || L, m = L ? L.length : 128;
    if (!this.n) this.f = currentFrame; if (zero != null) this.zero = zero;
    for (let i = 0; i < m; i++) { this.b[0][this.n] = L ? L[i] : 0; this.b[1][this.n] = R ? R[i] : 0; if (++this.n === B) { this.port.postMessage({ f: this.f, zero: this.zero ?? null, ch: [this.b[0].slice(), this.b[1].slice()] }); this.n = 0; this.f = currentFrame + i + 1; this.zero = null; } }
    return this.live;
  }
}
registerProcessor('madi-ear', Ear);
