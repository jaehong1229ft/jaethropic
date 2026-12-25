// 소리 계산의 기본 부품. 화면이나 브라우저와 무관해서 재생(워클릿), 내보내기(워커), 시험(Node)이 같은 코드를 쓴다.

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const gain = db => db <= -96 ? 0 : Math.pow(10, db / 20);
export const toDb = g => g <= 1.6e-5 ? -96 : 20 * Math.log10(g);
export const freq = p => 440 * Math.pow(2, (p - 69) / 12);
export const TAU = Math.PI * 2;
/** 매번 같은 난수. 드러머와 잡음이 다시 재생할 때마다 달라지지 않게 한다 */
export function rng(seed = 1) { let s = (seed * 2654435761 >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

/** 2차 필터(biquad). 공식은 Robert Bristow-Johnson의 Audio EQ Cookbook */
export class Biquad {
  constructor() { this.b0 = 1; this.b1 = this.b2 = this.a1 = this.a2 = 0; this.reset(); }
  reset() { this.x = this.y = this.u = this.v = 0; }
  set(type, f, sr, q = .7071, g = 0) {
    const w = TAU * clamp(f, 5, sr * .49) / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * Math.max(.05, q)), A = Math.pow(10, g / 40); let b0, b1, b2, a0, a1, a2;
    switch (type) {
      case 'lp': b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
      case 'hp': b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
      case 'bp': b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
      case 'notch': b0 = b2 = 1; b1 = a1 = -2 * c; a0 = 1 + al; a2 = 1 - al; break;
      case 'ap': b0 = 1 - al; b1 = -2 * c; b2 = 1 + al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
      case 'bell': b0 = 1 + al * A; b1 = a1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; break;
      case 'ls': { const r = 2 * Math.sqrt(A) * al; b0 = A * (A + 1 - (A - 1) * c + r); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - r); a0 = A + 1 + (A - 1) * c + r; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - r; break; }
      case 'hs': { const r = 2 * Math.sqrt(A) * al; b0 = A * (A + 1 + (A - 1) * c + r); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - r); a0 = A + 1 - (A - 1) * c + r; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - r; break; }
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0; return this;
  }
  /** 왼쪽과 오른쪽을 제자리에서 거른다 */
  run(L, R, n) {
    const { b0, b1, b2, a1, a2 } = this; let { x, y, u, v } = this;
    for (let i = 0; i < n; i++) { const p = L[i], o = b0 * p + x; x = b1 * p - a1 * o + y; y = b2 * p - a2 * o; L[i] = o; const q = R[i], w = b0 * q + u; u = b1 * q - a1 * w + v; v = b2 * q - a2 * w; R[i] = w; }
    this.x = x + 1e-20; this.y = y; this.u = u + 1e-20; this.v = v;
  }
  one(p) { const o = this.b0 * p + this.x; this.x = this.b1 * p - this.a1 * o + this.y; this.y = this.b2 * p - this.a2 * o; return o; }
  two(p) { const o = this.b0 * p + this.u; this.u = this.b1 * p - this.a1 * o + this.v; this.v = this.b2 * p - this.a2 * o; return o; }
  /** 주파수 f에서 몇 dB인가(화면의 곡선) */
  db(f, sr) { const w = TAU * f / sr, c = Math.cos(w), s = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w), nr = this.b0 + this.b1 * c + this.b2 * c2, ni = this.b1 * s + this.b2 * s2, dr = 1 + this.a1 * c + this.a2 * c2, di = this.a1 * s + this.a2 * s2; return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di) + 1e-20); }
}

/** 신스 필터(TPT 상태 변수). 매 표본마다 주파수를 바꿔도 튀지 않는다 */
export class SVF {
  constructor() { this.a = this.b = this.c = this.d = 0; this.set(.1, .7); }
  reset() { this.a = this.b = this.c = this.d = 0; }
  /** g = tan(π·f/sr), k = 1/Q */
  set(g, k) { this.g = g; this.k = k; this.h = 1 / (1 + g * (g + k)); }
}
export const tanf = (f, sr) => { const x = Math.PI * Math.min(f / sr, .47); return x * (1 + x * x * (1 / 3 + x * x * (2 / 15 + x * x * (17 / 315 + x * x * (62 / 2835 + x * x * .0089))))); };

/** 지연선. 길이는 2의 거듭제곱으로 올려 잡는다 */
export class Line {
  constructor(n) { let s = 1; while (s < n + 4) s <<= 1; this.buf = new Float32Array(s); this.m = s - 1; this.w = 0; }
  reset() { this.buf.fill(0); }
  put(x) { this.buf[this.w = (this.w + 1) & this.m] = x; }
  at(d) { return this.buf[(this.w - d) & this.m]; }
  /** 소수 자리까지 읽기 */
  lerp(d) { const i = d | 0, f = d - i, a = this.buf[(this.w - i) & this.m]; return a + f * (this.buf[(this.w - i - 1) & this.m] - a); }
}

/** 부드럽게 따라가는 값 */
export class Smooth { constructor(v = 0, ms = 12, sr = 48000) { this.v = this.t = v; this.k = 1 - Math.exp(-1 / (sr * ms / 1000)); } to(t) { this.t = t; } snap(t) { this.v = this.t = t; } next() { return this.v += (this.t - this.v) * this.k; } }

/** ADSR. 지수 곡선이고 0이 되면 done */
export class Env {
  constructor(sr) { this.sr = sr; this.v = 0; this.s = 4; }
  set(a, d, s, r) { const k = t => 1 - Math.exp(-1 / (this.sr * Math.max(.0004, t) / 3)); this.ka = 1 - Math.exp(-1 / (this.sr * Math.max(.0004, a) / 1.6)); this.kd = k(d); this.kr = k(r); this.sus = s; }
  on(keep) { if (!keep) this.v = 0; this.s = 0; } off() { if (this.s < 3) this.s = 3; } get done() { return this.s === 4; }
  next() {
    switch (this.s) {
      case 0: this.v += (1.25 - this.v) * this.ka; if (this.v >= 1) { this.v = 1; this.s = 1; } break;
      case 1: this.v += (this.sus - this.v) * this.kd; if (Math.abs(this.v - this.sus) < 1e-4) { this.v = this.sus; this.s = this.sus > 1e-4 ? 2 : 4; } break;
      case 3: this.v += (-1e-4 - this.v) * this.kr; if (this.v <= 1e-5) { this.v = 0; this.s = 4; } break;
      case 4: this.v = 0;
    }
    return this.v;
  }
}

/** 톱니·네모파의 꺾인 자리를 다듬어 거친 소리(aliasing)를 줄인다 */
export const blep = (t, dt) => { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; };

/** 빠른 푸리에 변환. n은 2의 거듭제곱 */
export class FFT {
  constructor(n) { this.n = n; this.cos = new Float64Array(n / 2); this.sin = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos(TAU * i / n); this.sin[i] = Math.sin(TAU * i / n); } this.rev = new Uint32Array(n); const bits = Math.log2(n); for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & 1 << b) r |= 1 << bits - 1 - b; this.rev[i] = r; } }
  run(re, im, inv) {
    const { n, cos, sin, rev } = this;
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= n; size *= 2) { const h = size / 2, st = n / size; for (let i = 0; i < n; i += size) for (let j = i, k = 0; j < i + h; j++, k += st) { const c = cos[k], s = inv ? sin[k] : -sin[k], a = re[j + h], b = im[j + h], tr = a * c - b * s, ti = a * s + b * c; re[j + h] = re[j] - tr; im[j + h] = im[j] - ti; re[j] += tr; im[j] += ti; } }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
}
export const hann = n => { const w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = .5 - .5 * Math.cos(TAU * i / n); return w; };

/** 음높이 알아내기(YIN). 찾지 못하면 f가 0. x의 at부터 n표본을 본다. 한 칸 걸러 어림한 뒤 그 둘레만 촘촘히 다시 잰다 */
export function yin(x, at, n, sr, lo = 60, hi = 1100, th = .15, scratch) {
  const min = Math.max(4, Math.floor(sr / hi)), max = Math.min(Math.floor(n / 2) - 4, Math.ceil(sr / lo)), w = Math.floor(n / 2), d = scratch || new Float32Array(max + 6); let sum = 0, best = -1, prev = 0;
  for (let t = 1; t <= max; t++) { let s = 0; for (let i = 0; i < w; i += 2) { const q = x[at + i] - x[at + i + t]; s += q * q; } sum += (s + prev) / 2; d[t] = sum > 0 ? (s + prev) / 2 * t / sum : 1; prev = s; }
  for (let t = min; t < max; t++) if (d[t] < th) { let m = t; for (let k = t + 1; k < Math.min(max, t + t * .12 + 4); k++) if (d[k] < d[m]) m = k; best = m; break; }
  if (best < 0) { let m = 1; for (let t = min; t < max; t++) if (d[t] < m) { m = d[t]; best = t; } if (m > .38) return { f: 0, c: 0 }; }
  const fine = t => { let s = 0; for (let i = 0; i < w; i++) { const q = x[at + i] - x[at + i + t]; s += q * q; } return s; }; const c = 1 - d[best]; let k = Math.max(3, best - 3), bv = Infinity, bk = k; for (; k <= best + 3; k++) { const v = fine(k); if (v < bv) { bv = v; bk = k; } }
  const a = fine(bk - 1), e = fine(bk + 1), q = a - 2 * bv + e; return { f: sr / (bk + (q > 0 ? .5 * (a - e) / q : 0)), c };
}

/** 음량(LUFS, ITU-R BS.1770). 5초마다가 아니라 100ms마다 갱신한다 */
export class Loudness {
  constructor(sr) {
    this.sr = sr; const a = this.a = new Biquad(), b = this.b = new Biquad(); { const K = Math.tan(Math.PI * 1681.974450955533 / sr), Q = .7071752369554196, V = Math.pow(10, 3.999843853973347 / 20), W = Math.pow(V, .4996667741545416), d = 1 + K / Q + K * K; a.b0 = (V + W * K / Q + K * K) / d; a.b1 = 2 * (K * K - V) / d; a.b2 = (V - W * K / Q + K * K) / d; a.a1 = 2 * (K * K - 1) / d; a.a2 = (1 - K / Q + K * K) / d; }
    { const K = Math.tan(Math.PI * 38.13547087602444 / sr), Q = .5003270373238773, d = 1 + K / Q + K * K; b.b0 = b.b2 = 1; b.b1 = -2; b.a1 = 2 * (K * K - 1) / d; b.a2 = (1 - K / Q + K * K) / d; }
    this.hop = Math.round(sr * .1); this.reset();
  }
  reset() { this.a.reset(); this.b.reset(); this.n = 0; this.sum = 0; this.ring = new Float64Array(30); this.k = 0; this.hist = []; this.m = this.s = this.i = -70; this.peak = 0; }
  run(L, R, n) {
    for (let i = 0; i < n; i++) { const l = this.b.one(this.a.one(L[i])), r = this.b.two(this.a.two(R[i])); this.sum += l * l + r * r; const p = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (p > this.peak) this.peak = p; if (++this.n >= this.hop) this.tick(); }
  }
  tick() {
    this.ring[this.k % 30] = this.sum / this.n; this.k++; this.sum = 0; this.n = 0; const mean = c => { let s = 0; const m = Math.min(c, this.k); for (let i = 1; i <= m; i++) s += this.ring[(this.k - i) % 30]; return s / m; }, db = v => v > 0 ? -.691 + 10 * Math.log10(v) : -70;
    const v = mean(4); this.m = Math.max(-70, db(v)); this.s = Math.max(-70, db(mean(30))); if (this.k >= 4 && this.m > -70) { this.hist.push(v); if (this.hist.length > 36000) this.hist.shift(); if (this.k % 5 === 0) this.whole(); }
  }
  /** 곡 전체 음량: 조용한 구간을 빼고 평균한다 */
  whole() { const h = this.hist; if (!h.length) return this.i = -70; let s = 0; for (const v of h) s += v; const th = s / h.length * .1; let t = 0, c = 0; for (const v of h) if (v > th) { t += v; c++; } return this.i = c ? -.691 + 10 * Math.log10(t / c) : -70; }
}
