// 효과(플러그인). 하나마다 이름, 값 목록(화면의 손잡이와 AI의 설명서가 함께 쓴다), 계산하는 클래스가 있다.
//
// 클래스의 약속: new Fx(sr) → set(p)로 값을 받고 → run(L, R, n, c)로 제자리에서 바꾼다.
//   c = { bpm, beat(곡의 자리, 박), playing, sc([L,R] 또는 null, 다른 트랙의 소리) }
//   latency: 늦게 나오는 표본 수(믹서가 다른 트랙을 그만큼 늦춘다). gr: 줄인 양(dB). info: 화면에 보일 숫자

import { Biquad, SVF, Line, Smooth, Loudness, clamp, gain, toDb, tanf, yin, TAU } from './dsp.js';

/** 값 하나의 설명. t: num(기본), log(주파수처럼 비율로 움직임), pick, bool */
const N = (k, name, min, max, def, unit = '', o = {}) => ({ k, name, min, max, def, unit, ...o }), HZ = (k, name, min, max, def) => N(k, name, min, max, def, 'Hz', { log: true }), PICK = (k, name, def, opts) => ({ k, name, t: 'pick', def, opts }), BOOL = (k, name, def = false) => ({ k, name, t: 'bool', def }), MIX = (def = 100) => N('mix', '섞기', 0, 100, def, '%');
/** 박자에 맞춘 길이(박 단위). 1박 = 4분음표 */
export const RATES = [['4', '1마디'], ['2', '2분'], ['1.5', '점4분'], ['1', '4분'], ['0.6667', '4분 셋잇단'], ['0.75', '점8분'], ['0.5', '8분'], ['0.3333', '8분 셋잇단'], ['0.375', '점16분'], ['0.25', '16분'], ['0.1667', '16분 셋잇단'], ['0.125', '32분']];
const RATE = (k = 'rate', def = '0.5') => PICK(k, '박자', def, RATES);
const T = (n, k = 1) => new Float32Array(Math.max(1, Math.ceil(n * k)));

/* ==================== 음색 ==================== */
export const EQ_BANDS = [['hp', '저음 자르기', 40], ['ls', '낮은 선반', 100], ['bell', '종 1', 250], ['bell', '종 2', 700], ['bell', '종 3', 2000], ['bell', '종 4', 5000], ['hs', '높은 선반', 9000], ['lp', '고음 자르기', 16000]];
const eqParams = EQ_BANDS.flatMap(([t, n, f], i) => { const b = i + 1, cut = t === 'hp' || t === 'lp'; return [BOOL('on' + b, n), HZ('f' + b, n + ' 주파수', 20, 20000, f), cut ? PICK('s' + b, n + ' 기울기', '24', [['12', '12dB'], ['24', '24dB'], ['48', '48dB']]) : N('g' + b, n + ' 양', -24, 24, 0, 'dB'), N('q' + b, n + ' 폭(Q)', .1, 18, t === 'bell' ? 1 : .71, '', { log: true })]; }).concat(N('out', '출력', -18, 18, 0, 'dB'));
/** 켜진 대역의 필터들. 화면의 곡선과 소리가 같은 계산을 쓴다 */
export function eqBank(p, sr) {
  const out = []; EQ_BANDS.forEach(([t], i) => { const b = i + 1; if (!p['on' + b]) return; const f = p['f' + b], q = p['q' + b]; if (t === 'hp' || t === 'lp') { const n = p['s' + b] / 12; for (let k = 0; k < n; k++) out.push(new Biquad().set(t, f, sr, (n === 1 || k === n - 1 ? q / .71 : 1) / (2 * Math.cos(Math.PI * (2 * k + 1) / (4 * n))))); } else if (Math.abs(p['g' + b]) > .01) out.push(new Biquad().set(t, f, sr, q, p['g' + b])); }); return out;
}
class Eq {
  constructor(sr) { this.sr = sr; this.F = []; this.g = new Smooth(1, 12, sr); }
  set(p) { const F = eqBank(p, this.sr); F.forEach((f, i) => { const o = this.F[i]; if (o && F.length === this.F.length) { f.x = o.x; f.y = o.y; f.u = o.u; f.v = o.v; } }); this.F = F; this.g.to(gain(p.out)); }
  run(L, R, n) { for (const f of this.F) f.run(L, R, n); const s = this.g; if (s.t !== 1 || Math.abs(s.v - 1) > 1e-5) for (let i = 0; i < n; i++) { const k = s.next(); L[i] *= k; R[i] *= k; } }
}

class AutoFilter {
  constructor(sr) { this.sr = sr; this.l = new SVF(); this.r = new SVF(); this.ph = 0; this.env = 0; }
  set(p) { this.p = p; this.k = 1 / (.5 + p.res / 100 * 11); }
  run(L, R, n, c) {
    const { p, sr, l, r, k } = this, rate = p.sync ? c.bpm / 60 / +p.rate : p.hz, inc = rate / sr, up = 1 - Math.exp(-1 / (sr * .004)), dn = 1 - Math.exp(-1 / (sr * .14)), mix = p.mix / 100; if (p.sync && c.playing) this.ph = c.beat / +p.rate % 1; let g = l.g;
    for (let i = 0; i < n; i++) {
      const e = Math.max(Math.abs(L[i]), Math.abs(R[i])); this.env += (e - this.env) * (e > this.env ? up : dn); this.ph += inc; if (this.ph >= 1) this.ph -= 1;
      if ((i & 7) === 0) { const t = this.ph, w = p.wave === 'sine' ? Math.sin(TAU * t) : p.wave === 'saw' ? 1 - 2 * t : p.wave === 'square' ? (t < .5 ? 1 : -1) : 1 - 4 * Math.abs(t - .5); g = tanf(clamp(p.freq * Math.pow(2, w * p.depth / 100 * 3 + this.env * p.follow / 100 * 6), 20, 19000), sr); }
      const h = 1 / (1 + g * (g + k)), a = L[i], b = R[i]; let v3 = a - l.b, v1 = h * (l.a + g * v3), v2 = l.b + g * v1; l.a = 2 * v1 - l.a; l.b = 2 * v2 - l.b; const oL = p.type === 'lp' ? v2 : p.type === 'bp' ? v1 * k : a - k * v1 - v2;
      v3 = b - r.b; v1 = h * (r.a + g * v3); v2 = r.b + g * v1; r.a = 2 * v1 - r.a; r.b = 2 * v2 - r.b; const oR = p.type === 'lp' ? v2 : p.type === 'bp' ? v1 * k : b - k * v1 - v2; L[i] = a + (oL - a) * mix; R[i] = b + (oR - b) * mix;
    } l.g = g;
  }
}
class Exciter {
  constructor(sr) { this.sr = sr; this.h = new Biquad(); this.a = T(128); this.b = T(128); }
  set(p) { this.p = p; this.h.set('hp', p.freq, this.sr, .7); this.d = 1 + p.amount / 100 * 9; }
  run(L, R, n) { const { a, b, d } = this, m = this.p.amount / 100 * .6; for (let i = 0; i < n; i++) { a[i] = L[i]; b[i] = R[i]; } this.h.run(a, b, n); for (let i = 0; i < n; i++) { L[i] += Math.tanh(a[i] * d + .12) * m - .1194 * m; R[i] += Math.tanh(b[i] * d + .12) * m - .1194 * m; } }
}

/* ==================== 다이내믹 ==================== */
class Comp {
  constructor(sr) { this.sr = sr; this.e = 0; this.slow = 0; this.h = new Biquad(); this.gr = 0; this.a = T(128); this.b = T(128); }
  set(p) {
    this.p = p; const sr = this.sr, M = { clean: [1, 1, 0, 0], fet: [.35, .7, .22, 0], opto: [2.2, 1.6, .06, .6], bus: [1.3, 1, .1, .25] }[p.mode] || [1, 1, 0, 0]; this.at = Math.exp(-1 / (sr * Math.max(.05, p.attack * M[0]) / 1000)); this.re = Math.exp(-1 / (sr * Math.max(5, p.release * M[1]) / 1000)); this.sat = M[2]; this.prog = M[3];
    this.mk = gain(p.makeup + (p.auto ? -(p.thr * (1 - 1 / p.ratio)) * .45 : 0)); this.h.set('hp', Math.max(20, p.schp), sr, .7);
  }
  run(L, R, n, c) {
    const { p, a, b, at, re, mk, sat } = this, K = c.sc, kL = K ? K[0] : L, kR = K ? K[1] : R, knee = p.knee, sl = 1 - 1 / p.ratio, mix = p.mix / 100; for (let i = 0; i < n; i++) { a[i] = kL[i]; b[i] = kR[i]; } if (p.schp > 21) this.h.run(a, b, n); let e = this.e, slow = this.slow, top = 0;
    for (let i = 0; i < n; i++) {
      const x = Math.max(Math.abs(a[i]), Math.abs(b[i])), db = x > 1e-6 ? 8.685889638 * Math.log(x) : -120, o = db - p.thr; let t = 2 * o < -knee ? 0 : 2 * Math.abs(o) <= knee && knee > 0 ? sl * (o + knee / 2) ** 2 / (2 * knee) : sl * o; if (t < 0) t = 0;
      if (this.prog) { slow += (t - slow) * 2e-5; t = Math.max(t, slow * this.prog); } e = t > e ? at * e + (1 - at) * t : re * e + (1 - re) * t; if (e > top) top = e; const g = Math.exp(-e * .1151292546) * mk; let l = L[i] * g, r = R[i] * g;
      if (sat) { l = l * (1 - sat) + Math.tanh(l * 1.4) / 1.4 * sat; r = r * (1 - sat) + Math.tanh(r * 1.4) / 1.4 * sat; } L[i] += (l - L[i]) * mix; R[i] += (r - R[i]) * mix;
    } this.e = e < 1e-6 ? 0 : e; this.slow = slow; this.gr = top;
  }
}
class Limiter {
  constructor(sr) { this.sr = sr; this.W = Math.round(sr * .002); this.latency = this.W - 1; this.l = new Line(this.W + 130); this.r = new Line(this.W + 130); this.q = new Float32Array(this.W); this.avg = new Float32Array(this.W).fill(1); this.sum = this.W; this.i = 0; this.dq = new Int32Array(this.W + 2); this.dv = new Float32Array(this.W + 2); this.hd = this.tl = 0; this.t = 0; this.rel = 1; this.gr = 0; }
  set(p) { this.in = gain(p.gain); this.ceil = gain(p.ceil); this.k = 1 - Math.exp(-1 / (this.sr * p.release / 1000)); }
  run(L, R, n) {
    const W = this.W, N1 = W + 2; let low = 1;
    for (let i = 0; i < n; i++) {
      const a = L[i] * this.in, b = R[i] * this.in, pk = Math.max(Math.abs(a), Math.abs(b)), want = pk > this.ceil ? this.ceil / pk : 1, t = this.t++; this.l.put(a); this.r.put(b);
      while (this.hd !== this.tl && this.dv[(this.tl + N1 - 1) % N1] >= want) this.tl = (this.tl + N1 - 1) % N1; this.dq[this.tl] = t; this.dv[this.tl] = want; this.tl = (this.tl + 1) % N1; if (this.dq[this.hd] <= t - W) this.hd = (this.hd + 1) % N1;
      const m = this.dv[this.hd]; this.rel = m < this.rel ? m : Math.min(m, this.rel + (1 - this.rel) * this.k + 1e-7); const j = this.i; this.sum += this.rel - this.avg[j]; this.avg[j] = this.rel; this.i = (j + 1) % W; let g = this.sum / W; if (g > 1) g = 1; if (g < low) low = g;
      const c = this.ceil, x = this.l.at(W - 1) * g, y = this.r.at(W - 1) * g; L[i] = x > c ? c : x < -c ? -c : x; R[i] = y > c ? c : y < -c ? -c : y;
    } this.gr = -toDb(low); if (this.t > 1e9) { this.t = 0; this.hd = this.tl = 0; }
  }
}
class Gate {
  constructor(sr) { this.sr = sr; this.g = 0; this.e = 0; this.hold = 0; this.open = false; this.gr = 0; }
  set(p) { this.p = p; const k = ms => 1 - Math.exp(-1 / (this.sr * Math.max(.05, ms) / 1000)); this.ka = k(p.attack); this.kr = k(p.release / 2.5); this.on = gain(p.thr); this.off = gain(p.thr - p.hyst); this.fl = gain(-p.range); }
  run(L, R, n, c) { const K = c.sc, l = K ? K[0] : L, r = K ? K[1] : R, de = 1 - Math.exp(-1 / (this.sr * .008)); for (let i = 0; i < n; i++) { const x = Math.max(Math.abs(l[i]), Math.abs(r[i])); this.e = x > this.e ? x : this.e + (x - this.e) * de; if (this.e > this.on) { this.open = true; this.hold = this.sr * this.p.hold / 1000; } else if (this.e < this.off && --this.hold <= 0) this.open = false; const t = this.open ? 1 : this.fl; this.g += (t - this.g) * (t > this.g ? this.ka : this.kr); L[i] *= this.g; R[i] *= this.g; } this.gr = -toDb(Math.max(this.g, 1e-4)); }
}
class DeEss {
  constructor(sr) { this.sr = sr; this.h = new Biquad(); this.a = T(128); this.b = T(128); this.e = 0; this.gr = 0; }
  set(p) { this.p = p; this.h.set('hp', p.freq, this.sr, .8); this.ka = 1 - Math.exp(-1 / (this.sr * .001)); this.kr = 1 - Math.exp(-1 / (this.sr * .06)); }
  run(L, R, n) { const { a, b, p } = this; for (let i = 0; i < n; i++) { a[i] = L[i]; b[i] = R[i]; } this.h.run(a, b, n); let top = 0; for (let i = 0; i < n; i++) { const x = Math.max(Math.abs(a[i]), Math.abs(b[i])), o = toDb(x) - p.thr, t = o > 0 ? Math.min(p.max, o * .8) : 0; this.e += (t - this.e) * (t > this.e ? this.ka : this.kr); if (this.e > top) top = this.e; const g = gain(-this.e) - 1; L[i] += a[i] * g; R[i] += b[i] * g; } this.gr = top; }
}
class Multi {
  constructor(sr) { this.sr = sr; this.f = Array.from({ length: 10 }, () => new Biquad()); this.lo = [T(128), T(128)]; this.mi = [T(128), T(128)]; this.e = [0, 0, 0]; this.gr = 0; this.info = [0, 0, 0]; }
  set(p) { this.p = p; const f = this.f, sr = this.sr; f[0].set('lp', p.f1, sr); f[1].set('lp', p.f1, sr); f[2].set('hp', p.f1, sr); f[3].set('hp', p.f1, sr); f[4].set('lp', p.f2, sr); f[5].set('lp', p.f2, sr); f[6].set('hp', p.f2, sr); f[7].set('hp', p.f2, sr); f[8].set('ap', p.f2, sr, .7071); this.ka = 1 - Math.exp(-1 / (sr * p.attack / 1000)); this.kr = 1 - Math.exp(-1 / (sr * p.release / 1000)); }
  run(L, R, n) {
    const { f, lo, mi, p } = this; for (let i = 0; i < n; i++) { lo[0][i] = L[i]; lo[1][i] = R[i]; } f[0].run(lo[0], lo[1], n); f[1].run(lo[0], lo[1], n); f[2].run(L, R, n); f[3].run(L, R, n); for (let i = 0; i < n; i++) { mi[0][i] = L[i]; mi[1][i] = R[i]; } f[4].run(mi[0], mi[1], n); f[5].run(mi[0], mi[1], n); f[6].run(L, R, n); f[7].run(L, R, n); f[8].run(lo[0], lo[1], n); let top = 0;
    const B = [lo, mi, [L, R]]; for (let b = 0; b < 3; b++) { const [x, y] = B[b], th = p['t' + (b + 1)], sl = 1 - 1 / p['r' + (b + 1)], mk = gain(p['g' + (b + 1)]); let e = this.e[b]; for (let i = 0; i < n; i++) { const v = Math.max(Math.abs(x[i]), Math.abs(y[i])), o = (v > 1e-6 ? 8.6859 * Math.log(v) : -120) - th, t = o > 0 ? o * sl : 0; e += (t - e) * (t > e ? this.ka : this.kr); const g = Math.exp(-e * .11512925) * mk; x[i] *= g; y[i] *= g; } this.e[b] = e; this.info[b] = e; if (e > top) top = e; }
    for (let i = 0; i < n; i++) { L[i] += lo[0][i] + mi[0][i]; R[i] += lo[1][i] + mi[1][i]; } this.gr = top;
  }
}

/* ==================== 찌그러뜨리기 ==================== */
/** 표본 수를 두 배로 늘려 계산하고 되돌린다. 찌그러뜨릴 때 생기는 거친 소리를 줄인다 */
const HB = [.0063, 0, -.0486, 0, .2922, .5, .2922, 0, -.0486, 0, .0063];
class Over {
  constructor() { this.a = new Float32Array(16); this.b = new Float32Array(16); this.i = 0; this.j = 0; }
  run(X, n, fn) { const { a, b } = this; for (let i = 0; i < n; i++) { let o = 0; for (let k = 0; k < 2; k++) { this.i = (this.i + 1) & 15; a[this.i] = k ? 0 : X[i] * 2; let s = 0; for (let t = 0; t < 11; t++) s += HB[t] * a[(this.i - t) & 15]; this.j = (this.j + 1) & 15; b[this.j] = fn(s); if (k) for (let t = 0; t < 11; t++) o += HB[t] * b[(this.j - t) & 15]; } X[i] = o; } }
}
const SHAPE = { tape: x => Math.tanh(x * .9 + .05) / .9 - .0555, tube: x => x > 0 ? 1 - Math.exp(-x * 1.1) : -.82 * (1 - Math.exp(x * 1.25)), over: x => { const y = clamp(x, -1.5, 1.5); return y - y * y * y * .148; }, dist: x => clamp(Math.tanh(x * 1.6) * 1.15, -.92, .92), fuzz: x => Math.sign(x) * (1 - Math.exp(-Math.abs(x * 3))) * .8 };
class Drive {
  constructor(sr) { this.sr = sr; this.ol = new Over(); this.or = new Over(); this.lp = new Biquad(); this.dc = new Biquad().set('hp', 18, sr); this.a = T(128); this.b = T(128); this.hl = this.hr = 0; this.c = 0; }
  set(p) { this.p = p; this.in = gain(p.drive); this.out = gain(p.out - p.drive * .42); this.lp.set('lp', p.tone, this.sr, .7); this.f = SHAPE[p.type] || SHAPE.tape; this.st = Math.pow(2, 1 + (1 - p.drive / 40) * 13); this.hold = 1 + Math.round(p.drive / 40 * 18); }
  run(L, R, n) {
    const { a, b, p, out } = this, m = p.mix / 100, g = this.in; for (let i = 0; i < n; i++) { a[i] = L[i] * g; b[i] = R[i] * g; }
    if (p.type === 'crush') { const s = this.st; for (let i = 0; i < n; i++) { if (this.c++ % this.hold === 0) { this.hl = Math.round(L[i] * s) / s; this.hr = Math.round(R[i] * s) / s; } a[i] = this.hl; b[i] = this.hr; } } else { this.ol.run(a, n, this.f); this.or.run(b, n, this.f); }
    this.lp.run(a, b, n); this.dc.run(a, b, n); const o = p.type === 'crush' ? gain(p.out) : out; for (let i = 0; i < n; i++) { L[i] += (a[i] * o - L[i]) * m; R[i] += (b[i] * o - R[i]) * m; }
  }
}
class Amp {
  constructor(sr) { this.sr = sr; this.ol = new Over(); this.or = new Over(); this.F = Array.from({ length: 10 }, () => new Biquad()); }
  set(p) {
    this.p = p; const sr = this.sr, F = this.F, M = { clean: [6, 90, 5600, 1.5], crunch: [20, 110, 5000, 3], lead: [34, 130, 4600, 4], bass: [10, 35, 3600, 1] }[p.model] || [6, 90, 5600, 1.5]; this.in = gain(M[0] * (.35 + p.gain / 100 * 1.3)); this.out = gain(p.out - M[0] * .42 - 2); this.lead = p.model === 'lead';
    F[0].set('hp', M[1], sr, .7); F[1].set('bell', 700, sr, .6, p.model === 'lead' ? 5 : 1); F[2].set('ls', 160, sr, .7, (p.bass - 50) * .24); F[3].set('bell', 620, sr, .7, (p.mid - 50) * .24 - (p.model === 'clean' ? 3 : 0)); F[4].set('hs', 2400, sr, .7, (p.treble - 50) * .26); F[5].set('hp', M[1] * .8, sr, .9); F[6].set('bell', M[1] * 1.6, sr, 1.1, 3); F[7].set('bell', 2600, sr, 1.2, M[3]); F[8].set('lp', M[2], sr, .75); F[9].set('lp', M[2] * 1.15, sr, .7);
  }
  run(L, R, n) { const F = this.F, g = this.in; F[0].run(L, R, n); F[1].run(L, R, n); for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; } this.ol.run(L, n, SHAPE.tube); this.or.run(R, n, SHAPE.tube); for (let k = 2; k < 5; k++) F[k].run(L, R, n); if (this.lead) for (let i = 0; i < n; i++) { L[i] = Math.tanh(L[i] * 1.8); R[i] = Math.tanh(R[i] * 1.8); } if (this.p.cab) for (let k = 5; k < 10; k++) F[k].run(L, R, n); const o = this.out; for (let i = 0; i < n; i++) { L[i] *= o; R[i] *= o; } }
}

/* ==================== 흔들기 ==================== */
class Mod { // 코러스와 플랜저: 조금 늦은 사본을 흔들어 섞는다
  constructor(sr) { this.sr = sr; this.l = new Line(sr * .06); this.r = new Line(sr * .06); this.ph = 0; }
  set(p) { this.p = p; }
  run(L, R, n) { const { p, sr, l, r } = this, base = p.delay / 1000 * sr, dep = Math.min(base - 2, p.depth / 100 * base * .92), inc = p.speed / sr, fb = p.fb / 100 * .94, m = p.mix / 100, V = p.voices || 1; for (let i = 0; i < n; i++) { this.ph += inc; if (this.ph >= 1) this.ph -= 1; let a = 0, b = 0; for (let v = 0; v < V; v++) { const q = this.ph + v / V; a += l.lerp(base + dep * Math.sin(TAU * q)); b += r.lerp(base + dep * Math.sin(TAU * (q + .25))); } a /= Math.sqrt(V); b /= Math.sqrt(V); l.put(L[i] + a * fb); r.put(R[i] + b * fb); L[i] = L[i] * (1 - m * .5) + a * m * .8; R[i] = R[i] * (1 - m * .5) + b * m * .8; } }
}
class Phaser {
  constructor(sr) { this.sr = sr; this.s = new Float32Array(24); this.ph = 0; this.fl = this.fr = 0; }
  set(p) { this.p = p; }
  run(L, R, n) { const { p, s, sr } = this, K = p.stages, inc = p.speed / sr, fb = p.fb / 100 * .9, m = p.mix / 100; let cl = 0, cr = 0; for (let i = 0; i < n; i++) { this.ph += inc; if (this.ph >= 1) this.ph -= 1; if ((i & 7) === 0) { const f = q => { const w = tanf(p.freq * Math.pow(2, Math.sin(TAU * q) * p.depth / 100 * 2), sr); return (w - 1) / (w + 1); }; cl = f(this.ph); cr = f(this.ph + .2); } let a = L[i] + this.fl * fb, b = R[i] + this.fr * fb; for (let k = 0; k < K; k++) { const y = cl * a + s[k]; s[k] = a - cl * y; a = y; const z = cr * b + s[k + 12]; s[k + 12] = b - cr * z; b = z; } this.fl = a; this.fr = b; L[i] += (a - L[i]) * m * .5; R[i] += (b - R[i]) * m * .5; } }
}
class Trem {
  constructor(sr) { this.sr = sr; this.ph = 0; this.v = 0; }
  set(p) { this.p = p; }
  run(L, R, n, c) { const { p, sr } = this, inc = (p.sync ? c.bpm / 60 / +p.rate : p.hz) / sr, d = p.depth / 100, k = 1 - Math.exp(-1 / (sr * .002)); if (p.sync && c.playing) this.ph = c.beat / +p.rate % 1; for (let i = 0; i < n; i++) { this.ph += inc; if (this.ph >= 1) this.ph -= 1; const t = this.ph, w = p.wave === 'square' ? (t < .5 ? 1 : -1) : p.wave === 'saw' ? 1 - 2 * t : Math.sin(TAU * t); this.v += (w - this.v) * k; if (p.pan) { const a = (this.v * d + 1) * Math.PI / 4; L[i] *= Math.cos(a) * 1.4142; R[i] *= Math.sin(a) * 1.4142; } else { const g = 1 - d * (.5 - .5 * this.v); L[i] *= g; R[i] *= g; } } }
}
class Rotary {
  constructor(sr) { this.sr = sr; this.x = new Biquad().set('lp', 800, sr); this.h = new Line(sr * .02); this.d = new Line(sr * .02); this.a = this.b = 0; this.va = this.vb = 1; }
  set(p) { this.p = p; }
  run(L, R, n) { const { p, sr, h, d } = this, fast = p.fast, ta = fast ? 6.7 : .8, tb = fast ? 5.9 : .7, m = p.mix / 100, dr = 1 + p.drive / 100 * 5; for (let i = 0; i < n; i++) { this.va += (ta - this.va) * (1.2 / sr); this.vb += (tb - this.vb) * (.5 / sr); this.a = (this.a + this.va / sr) % 1; this.b = (this.b + this.vb / sr) % 1; const x = Math.tanh((L[i] + R[i]) * .5 * dr) / Math.sqrt(dr), lo = this.x.one(x), hi = x - lo; h.put(hi); d.put(lo); const s = Math.sin(TAU * this.a), q = Math.cos(TAU * this.a), u = Math.sin(TAU * this.b), l = h.lerp(sr * .0009 * (1 + .8 * s) + 2) * (1 + .5 * q) + d.lerp(sr * .001 * (1 + .4 * u) + 2) * (1 + .25 * u), r = h.lerp(sr * .0009 * (1 - .8 * s) + 2) * (1 - .5 * q) + d.lerp(sr * .001 * (1 - .4 * u) + 2) * (1 - .25 * u); L[i] += (l - L[i]) * m; R[i] += (r - R[i]) * m; } }
}
class StepFx {
  constructor(sr) { this.sr = sr; this.g = 1; this.l = new SVF(); this.r = new SVF(); this.pos = 0; }
  set(p) { this.p = p; this.S = String(p.steps).split(',').map(Number); this.k = 1 - Math.exp(-1 / (this.sr * (.0008 + p.smooth / 100 * .05))); }
  run(L, R, n, c) { const { p, S, l, r, sr } = this, d = p.depth / 100, per = 60 / c.bpm * +p.rate * sr; let b = c.playing ? c.beat / +p.rate * per : this.pos; for (let i = 0; i < n; i++) { const v = S[Math.floor(b / per) % S.length] ?? 1; b++; this.g += (v - this.g) * this.k; if (p.mode === 'filter') { const f = 120 * Math.pow(2, (1 - d + d * this.g) * 7.2), g = tanf(Math.min(f, 18000), sr), k = .7, h = 1 / (1 + g * (g + k)); let v3 = L[i] - l.b, v1 = h * (l.a + g * v3), v2 = l.b + g * v1; l.a = 2 * v1 - l.a; l.b = 2 * v2 - l.b; L[i] = v2; v3 = R[i] - r.b; v1 = h * (r.a + g * v3); v2 = r.b + g * v1; r.a = 2 * v1 - r.a; r.b = 2 * v2 - r.b; R[i] = v2; } else { const g = 1 - d + d * this.g; L[i] *= g; R[i] *= g; } } this.pos = b; }
}

/* ==================== 공간 ==================== */
class Delay {
  constructor(sr) { this.sr = sr; this.l = new Line(sr * 4.2); this.r = new Line(sr * 4.2); this.t = 0; this.f1 = new Biquad(); this.f2 = new Biquad(); this.a = T(1); this.b = T(1); this.ph = 0; this.dk = 0; }
  set(p) { this.p = p; this.f1.set('lp', p.high, this.sr, .6); this.f2.set('hp', p.low, this.sr, .6); }
  run(L, R, n, c) { const { p, sr, l, r, a, b } = this, want = Math.min(sr * 4, p.sync ? 60 / c.bpm * +p.rate * sr : p.ms / 1000 * sr); if (!this.t) this.t = want; const k = 1 - Math.exp(-1 / (sr * .06)), fb = p.fb / 100, m = p.mix / 100, w = p.width / 100; for (let i = 0; i < n; i++) { this.t += (want - this.t) * k; this.ph += .7 / sr; const wob = p.wob / 100 * sr * .0012 * (1 + Math.sin(TAU * this.ph)), dl = l.lerp(this.t + wob), dr = r.lerp(this.t + wob), x = Math.max(Math.abs(L[i]), Math.abs(R[i])); this.dk += (x - this.dk) * (x > this.dk ? .004 : 6e-5); if (p.ping) { a[0] = (L[i] + R[i]) * .5 + dr * fb; b[0] = dl * fb; } else { a[0] = L[i] + dl * fb; b[0] = R[i] + dr * fb; } this.f1.run(a, b, 1); this.f2.run(a, b, 1); l.put(Math.tanh(a[0] * .8) * 1.25); r.put(Math.tanh(b[0] * .8) * 1.25); const g = m * (1 - Math.min(1, this.dk * 5) * p.duck / 100), mid = (dl + dr) * .5, sd = (dl - dr) * .5 * w; L[i] = L[i] * Math.min(1, 2 - 2 * m) + (mid + sd) * g * 1.2; R[i] = R[i] * Math.min(1, 2 - 2 * m) + (mid - sd) * g * 1.2; } this.ph %= 1; }
}
const ROOMS = { room: [[1.0, 1.21, 1.37, 1.53, 1.71, 1.93, 2.13, 2.39], 13, .5], chamber: [[1, 1.13, 1.29, 1.47, 1.63, 1.81, 2.07, 2.29], 21, .62], hall: [[1, 1.17, 1.31, 1.43, 1.61, 1.79, 1.97, 2.23], 36, .66], plate: [[1, 1.09, 1.19, 1.33, 1.47, 1.59, 1.73, 1.89], 17, .74], space: [[1, 1.23, 1.41, 1.59, 1.83, 2.03, 2.21, 2.57], 58, .72] };
class Reverb { // 되먹임 지연망(FDN) 8줄
  constructor(sr) { this.sr = sr; this.L = Array.from({ length: 8 }, () => new Line(sr * .42)); this.D = Array.from({ length: 8 }, () => new Line(sr * .03)); this.pl = new Line(sr * .3); this.pr = new Line(sr * .3); this.z = new Float32Array(8); this.lo = new Float32Array(8); this.o = new Float32Array(8); this.len = new Float32Array(8); this.g = new Float32Array(8); this.ph = 0; this.hc = [new Biquad(), new Biquad()]; }
  set(p) { this.p = p; const [r, ms, df] = ROOMS[p.type] || ROOMS.hall, sr = this.sr, s = .45 + p.size / 100 * 1.35; this.df = df; for (let i = 0; i < 8; i++) { this.len[i] = Math.min(sr * .4, Math.round(ms / 1000 * sr * r[i] * s) | 1); this.g[i] = Math.pow(10, -3 * this.len[i] / sr / Math.max(.1, p.decay)); } this.damp = Math.exp(-TAU * p.damp / sr); this.hc[0].set('hp', p.low, sr, .6); this.hc[1].set('lp', 14000, sr, .6); this.pre = p.pre / 1000 * sr; this.A = this.A || [T(128), T(128)]; this.er = ms / 1000 * sr * s; }
  run(L, R, n) {
    const { p, sr, len, g, z, o, damp, df, A } = this, X = this.L, D = this.D, m = p.mix / 100, dry = Math.min(1, 2 - 2 * m), w = p.width / 100, md = p.mod / 100 * sr * .0006, DD = [.0047, .0036, .0127, .0093, .0051, .0039, .0131, .0089];
    for (let i = 0; i < n; i++) { this.pl.put(L[i]); this.pr.put(R[i]); A[0][i] = this.pl.at(this.pre | 0); A[1][i] = this.pr.at(this.pre | 0); } this.hc[0].run(A[0], A[1], n); this.hc[1].run(A[0], A[1], n);
    for (let i = 0; i < n; i++) {
      let a = A[0][i], b = A[1][i]; for (let k = 0; k < 4; k++) { const d = D[k], e = D[k + 4], x = d.at(DD[k] * sr | 0), y = e.at(DD[k + 4] * sr | 0), u = a - df * x, v = b - df * y; d.put(u); e.put(v); a = x + df * u; b = y + df * v; }
      this.ph += .9 / sr; let sum = 0; for (let k = 0; k < 8; k++) { const q = k < 4 && md > 0 ? X[k].lerp(len[k] - md * (1 + Math.sin(TAU * (this.ph + k * .25)))) : X[k].at(len[k] - 1); z[k] = q + (z[k] - q) * damp; o[k] = z[k] * g[k]; sum += o[k]; } sum *= -.25; for (let k = 0; k < 8; k++) X[k].put(o[k] + sum + (k & 1 ? b : a) * .5);
      const l = (o[0] + o[2] - o[4] + o[6]) * .62 + a * .16, r = (o[1] + o[3] - o[5] + o[7]) * .62 + b * .16, mid = (l + r) * .5, sd = (l - r) * .5 * w; L[i] = L[i] * dry + (mid + sd) * m * 1.35; R[i] = R[i] * dry + (mid - sd) * m * 1.35;
    } this.ph %= 1;
  }
}
class Width {
  constructor(sr) { this.sr = sr; this.h = new Biquad(); this.a = T(128); this.b = T(128); }
  set(p) { this.p = p; this.h.set('hp', p.mono, this.sr, .7); }
  run(L, R, n) { const { a, b, p } = this, w = p.width / 100; for (let i = 0; i < n; i++) { a[i] = (L[i] + R[i]) * .5; b[i] = (L[i] - R[i]) * .5 * w; } if (p.mono > 21) { this.b.set(b); const t = this.a2 ||= T(128); this.h.run(b, t, n); } for (let i = 0; i < n; i++) { L[i] = a[i] + b[i]; R[i] = a[i] - b[i]; } }
}
class Gain {
  constructor(sr) { this.g = new Smooth(1, 10, sr); }
  set(p) { this.p = p; this.g.to(p.mute ? 0 : gain(p.gain)); }
  run(L, R, n) { const { p, g } = this, a = (p.pan / 100 + 1) * Math.PI / 4, l = Math.cos(a) * 1.41421 * (p.invL ? -1 : 1), r = Math.sin(a) * 1.41421 * (p.invR ? -1 : 1); for (let i = 0; i < n; i++) { const k = g.next(); let x = L[i], y = R[i]; if (p.mono) x = y = (x + y) * .5; if (p.swap) { const t = x; x = y; y = t; } L[i] = x * l * k; R[i] = y * r * k; } }
}

/* ==================== 음정과 재기 ==================== */
export const SCALES = { chromatic: ['반음 모두', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]], major: ['장조', [0, 2, 4, 5, 7, 9, 11]], minor: ['자연 단조', [0, 2, 3, 5, 7, 8, 10]], harm: ['화성 단조', [0, 2, 3, 5, 7, 8, 11]], dorian: ['도리안', [0, 2, 3, 5, 7, 9, 10]], mixo: ['믹솔리디안', [0, 2, 4, 5, 7, 9, 10]], pentM: ['장음계 펜타토닉', [0, 2, 4, 7, 9]], pentm: ['단음계 펜타토닉', [0, 3, 5, 7, 10]], blues: ['블루스', [0, 3, 5, 6, 7, 10]] };
export const ROOTS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
/** 음계 안의 가장 가까운 음 */
export const snapTo = (p, root, scale) => { const S = (SCALES[scale] || SCALES.chromatic)[1]; let best = p, d = 99; const o = Math.floor((p - root) / 12); for (let k = -1; k <= 1; k++) for (const s of S) { const q = root + (o + k) * 12 + s, e = Math.abs(q - p); if (e < d) { d = e; best = q; } } return best; };
const BASE = 1100, AHEAD = 780;
class Tune { // 노래 음정을 음계에 맞춘다. 한 주기씩 잘라 새 간격으로 이어 붙인다(PSOLA)
  constructor(sr) { this.sr = sr; this.latency = BASE + AHEAD; this.l = new Line(8000); this.r = new Line(8000); this.t = 0; this.next = 0; this.mark = 0; this.ol = new Float32Array(8192); this.or = new Float32Array(8192); this.per = 240; this.sh = 0; this.w = new Float32Array(1600); this.d = new Float32Array(1000); this.info = [0, 0, 0]; this.sil = 0; }
  set(p) { this.p = p; this.k = 1 - Math.exp(-512 / (this.sr * Math.max(.5, p.speed) / 1000)); }
  /** 지금 음을 재고, 옮길 반음 수를 정한다. 소리가 없거나 음이 없는 곳은 그대로 둔다 */
  listen() {
    const { p, sr, l, r, w } = this; for (let k = 0; k < 1600; k++) w[k] = l.at(1599 - k) + r.at(1599 - k); const q = yin(w, 0, 1600, sr, 70, 900, .16, this.d);
    if (q.f && q.c > .6) { this.per = sr / q.f; const m = 69 + 12 * Math.log2(q.f / 440), to = snapTo(m, +p.root, p.scale) + p.shift; this.sh += ((to - m) * p.amount / 100 - this.sh) * (this.sil > 1 ? 1 : this.k); this.info[0] = m; this.info[1] = to; this.sil = 0; }
    else if (++this.sil > 2) { this.sh = 0; this.per = 240; this.info[0] = 0; }
  }
  run(L, R, n) {
    const { l, r, ol, or } = this, M = 8191;
    for (let i = 0; i < n; i++) {
      l.put(L[i]); r.put(R[i]); const t = this.t++; if ((t & 511) === 0) this.listen();
      if (t >= this.next) {
        const per = this.per, P = Math.round(per), ratio = Math.pow(2, this.sh / 12); while (this.mark + per / 2 < t - BASE) this.mark += per; const d = Math.round(t - this.mark), a = 1 / ratio;
        for (let k = -P; k < P; k++) { const g = (.5 + .5 * Math.cos(Math.PI * k / P)) * a, j = (t + AHEAD + k) & M; ol[j] += l.at(d - k) * g; or[j] += r.at(d - k) * g; } this.next += per / ratio; if (this.next < t) this.next = t;
      }
      const j = t & M; L[i] = ol[j]; R[i] = or[j]; ol[j] = or[j] = 0;
    }
  }
}
class Tuner { constructor(sr) { this.sr = sr; this.l = new Float32Array(4096); this.i = 0; this.info = [0, 0, 0]; this.d = new Float32Array(2100); } set(p) { this.p = p; } run(L, R, n) { for (let i = 0; i < n; i++) { this.l[this.i++] = L[i] + R[i]; if (this.i === 4096) { const q = yin(this.l, 0, 4096, this.sr, 30, 1200, .12, this.d); this.info[0] = q.f && q.c > .7 ? 69 + 12 * Math.log2(q.f / this.p.ref) : 0; this.info[1] = q.f; this.l.copyWithin(0, 2048); this.i = 2048; } } if (this.p.quiet) { L.fill(0, 0, n); R.fill(0, 0, n); } } }
class Meter { constructor(sr) { this.m = new Loudness(sr); this.info = [-70, -70, -70, -96]; } set() {} reset() { this.m.reset(); } run(L, R, n) { const m = this.m; m.run(L, R, n); this.info[0] = m.m; this.info[1] = m.s; this.info[2] = m.i; this.info[3] = toDb(m.peak); } }

/* ==================== 목록 ==================== */
export const FX = {
  eq: { name: '채널 EQ', cat: '음색', make: Eq, params: eqParams },
  autofilter: { name: '오토 필터', cat: '음색', make: AutoFilter, params: [PICK('type', '종류', 'lp', [['lp', '저음 통과'], ['bp', '가운데 통과'], ['hp', '고음 통과']]), HZ('freq', '주파수', 40, 16000, 900), N('res', '공명', 0, 100, 30, '%'), N('depth', '흔들기', 0, 100, 40, '%'), PICK('wave', '모양', 'sine', [['sine', '사인'], ['tri', '삼각'], ['saw', '톱니'], ['square', '네모']]), BOOL('sync', '박자 맞춤', true), RATE('rate', '1'), HZ('hz', '속도', .05, 20, 1), N('follow', '세기 따라가기', -100, 100, 0, '%'), MIX()] },
  exciter: { name: '고음 살리기', cat: '음색', make: Exciter, params: [HZ('freq', '주파수', 1000, 12000, 4000), N('amount', '양', 0, 100, 25, '%')] },
  comp: { name: '컴프레서', cat: '다이내믹', make: Comp, side: true, params: [PICK('mode', '방식', 'clean', [['clean', '깨끗함'], ['fet', '빠르고 거친'], ['opto', '부드러운'], ['bus', '묶음용']]), N('thr', '기준', -60, 0, -20, 'dB'), N('ratio', '비율', 1, 20, 3, ':1', { log: true }), N('attack', '어택', .1, 200, 12, 'ms', { log: true }), N('release', '릴리스', 5, 2000, 120, 'ms', { log: true }), N('knee', '무릎', 0, 24, 6, 'dB'), N('makeup', '보정', -12, 24, 0, 'dB'), BOOL('auto', '자동 보정', true), HZ('schp', '저음 무시', 20, 500, 20), MIX()] },
  limiter: { name: '리미터', cat: '다이내믹', make: Limiter, params: [N('gain', '밀어 올리기', -6, 24, 0, 'dB'), N('ceil', '천장', -12, 0, -1, 'dB'), N('release', '릴리스', 5, 1000, 120, 'ms', { log: true })] },
  gate: { name: '노이즈 게이트', cat: '다이내믹', make: Gate, side: true, params: [N('thr', '여는 기준', -80, 0, -42, 'dB'), N('hyst', '닫는 차이', 0, 20, 5, 'dB'), N('attack', '어택', .1, 100, 1, 'ms', { log: true }), N('hold', '유지', 0, 1000, 60, 'ms'), N('release', '릴리스', 5, 2000, 120, 'ms', { log: true }), N('range', '줄이는 양', 0, 90, 80, 'dB')] },
  deess: { name: '치찰음 줄이기', cat: '다이내믹', make: DeEss, params: [HZ('freq', '주파수', 2500, 12000, 6000), N('thr', '기준', -60, 0, -32, 'dB'), N('max', '최대로 줄이기', 1, 24, 9, 'dB')] },
  multi: { name: '3대역 컴프레서', cat: '다이내믹', make: Multi, params: [HZ('f1', '저음 경계', 60, 600, 180), HZ('f2', '고음 경계', 1000, 10000, 3000), N('t1', '저음 기준', -60, 0, -22, 'dB'), N('r1', '저음 비율', 1, 10, 2.5, ':1'), N('g1', '저음 보정', -12, 12, 0, 'dB'), N('t2', '중음 기준', -60, 0, -22, 'dB'), N('r2', '중음 비율', 1, 10, 2, ':1'), N('g2', '중음 보정', -12, 12, 0, 'dB'), N('t3', '고음 기준', -60, 0, -24, 'dB'), N('r3', '고음 비율', 1, 10, 2, ':1'), N('g3', '고음 보정', -12, 12, 0, 'dB'), N('attack', '어택', .5, 100, 12, 'ms', { log: true }), N('release', '릴리스', 10, 1000, 140, 'ms', { log: true })] },
  drive: { name: '드라이브', cat: '질감', make: Drive, params: [PICK('type', '종류', 'tape', [['tape', '테이프'], ['tube', '진공관'], ['over', '오버드라이브'], ['dist', '디스토션'], ['fuzz', '퍼즈'], ['crush', '비트 줄이기']]), N('drive', '세기', 0, 40, 10, 'dB'), HZ('tone', '밝기', 400, 20000, 12000), N('out', '출력', -24, 12, 0, 'dB'), MIX()] },
  amp: { name: '기타 앰프', cat: '질감', make: Amp, params: [PICK('model', '앰프', 'crunch', [['clean', '클린'], ['crunch', '크런치'], ['lead', '리드'], ['bass', '베이스']]), N('gain', '게인', 0, 100, 50, '%'), N('bass', '저음', 0, 100, 50, '%'), N('mid', '중음', 0, 100, 50, '%'), N('treble', '고음', 0, 100, 50, '%'), BOOL('cab', '스피커', true), N('out', '출력', -24, 12, 0, 'dB')] },
  chorus: { name: '코러스', cat: '흔들기', make: Mod, params: [N('speed', '속도', .05, 8, .6, 'Hz', { log: true }), N('depth', '깊이', 0, 100, 35, '%'), N('delay', '늦춤', 5, 40, 16, 'ms'), N('voices', '겹 수', 1, 4, 2, '', { step: 1 }), N('fb', '되먹임', 0, 60, 0, '%'), MIX(50)] },
  flanger: { name: '플랜저', cat: '흔들기', make: Mod, params: [N('speed', '속도', .02, 5, .25, 'Hz', { log: true }), N('depth', '깊이', 0, 100, 70, '%'), N('delay', '늦춤', .5, 10, 3, 'ms'), N('fb', '되먹임', -95, 95, 55, '%'), MIX(60)] },
  phaser: { name: '페이저', cat: '흔들기', make: Phaser, params: [N('speed', '속도', .02, 8, .4, 'Hz', { log: true }), N('depth', '깊이', 0, 100, 60, '%'), HZ('freq', '가운데', 100, 5000, 800), N('stages', '단계', 2, 12, 6, '', { step: 2 }), N('fb', '되먹임', 0, 95, 40, '%'), MIX(100)] },
  trem: { name: '트레몰로·오토 팬', cat: '흔들기', make: Trem, params: [BOOL('pan', '좌우로'), N('depth', '깊이', 0, 100, 50, '%'), PICK('wave', '모양', 'sine', [['sine', '사인'], ['square', '네모'], ['saw', '톱니']]), BOOL('sync', '박자 맞춤', true), RATE(), N('hz', '속도', .1, 20, 5, 'Hz', { log: true })] },
  rotary: { name: '회전 스피커', cat: '흔들기', make: Rotary, params: [BOOL('fast', '빠르게'), N('drive', '찌그러짐', 0, 100, 15, '%'), MIX()] },
  step: { name: '스텝 게이트', cat: '흔들기', make: StepFx, params: [PICK('mode', '바꿀 것', 'gate', [['gate', '음량'], ['filter', '밝기']]), RATE('rate', '0.25'), { k: 'steps', name: '단계', t: 'steps', def: '1,0,1,1,0,1,1,0,1,0,1,1,0,1,1,0' }, N('depth', '깊이', 0, 100, 100, '%'), N('smooth', '부드럽게', 0, 100, 15, '%')] },
  delay: { name: '딜레이', cat: '공간', make: Delay, params: [BOOL('sync', '박자 맞춤', true), RATE('rate', '0.75'), N('ms', '시간', 1, 2000, 350, 'ms', { log: true }), N('fb', '되풀이', 0, 100, 35, '%'), BOOL('ping', '좌우 번갈아'), HZ('low', '저음 자르기', 20, 2000, 150), HZ('high', '고음 자르기', 500, 20000, 7000), N('width', '넓이', 0, 200, 100, '%'), N('wob', '테이프 흔들림', 0, 100, 10, '%'), N('duck', '비켜 주기', 0, 100, 0, '%'), MIX(25)] },
  reverb: { name: '리버브', cat: '공간', make: Reverb, params: [PICK('type', '공간', 'hall', [['room', '방'], ['chamber', '울림방'], ['hall', '홀'], ['plate', '플레이트'], ['space', '넓은 우주']]), N('size', '크기', 0, 100, 50, '%'), N('decay', '길이', .1, 20, 2.2, '초', { log: true }), N('pre', '처음 늦춤', 0, 200, 18, 'ms'), HZ('damp', '고음 사그라짐', 800, 20000, 6500), HZ('low', '저음 자르기', 20, 1000, 180), N('mod', '흔들림', 0, 100, 25, '%'), N('width', '넓이', 0, 150, 100, '%'), MIX(25)] },
  width: { name: '스테레오 넓이', cat: '공간', make: Width, params: [N('width', '넓이', 0, 200, 120, '%'), HZ('mono', '이 아래는 가운데로', 20, 500, 20)] },
  tune: { name: '음정 보정', cat: '음정', make: Tune, params: [PICK('root', '으뜸음', '0', ROOTS.map((r, i) => [String(i), r])), PICK('scale', '음계', 'chromatic', Object.entries(SCALES).map(([k, v]) => [k, v[0]])), N('speed', '따라가는 시간', 0, 400, 30, 'ms'), N('amount', '양', 0, 100, 100, '%'), N('shift', '옮기기', -12, 12, 0, '반음', { step: 1 })] },
  gain: { name: '유틸리티', cat: '도구', make: Gain, params: [N('gain', '음량', -96, 24, 0, 'dB'), N('pan', '좌우', -100, 100, 0, ''), BOOL('mono', '모노로'), BOOL('swap', '좌우 바꾸기'), BOOL('invL', '왼쪽 위상 뒤집기'), BOOL('invR', '오른쪽 위상 뒤집기'), BOOL('mute', '소리 끄기')] },
  tuner: { name: '튜너', cat: '도구', make: Tuner, params: [N('ref', '기준음 A', 415, 466, 440, 'Hz', { step: 1 }), BOOL('quiet', '소리 내지 않기', true)] },
  meter: { name: '음량 측정기', cat: '도구', make: Meter, params: [] },
};
/** 정해진 값으로 채운 설정 */
export const defaults = params => Object.fromEntries(params.map(p => [p.k, p.def]));
export const CATS = ['음색', '다이내믹', '질감', '흔들기', '공간', '음정', '도구'];
