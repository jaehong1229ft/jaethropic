// 악기. 하나마다 이름, 값 목록, 계산하는 클래스가 있다.
//
// 클래스의 약속: new Inst(sr) → set(p) → on(음, 세기 1~127) / off(음) / bend(반음) / wheel(0~1) / pedal(켬) → run(L, R, n, c)로 더해 넣는다.
//   zones(이름 → 소리 조각)은 샘플러만 쓴다. all()은 모든 음을 놓고, hush()는 즉시 끊는다.

import { Env, SVF, Biquad, Line, Smooth, clamp, gain, freq, blep, tanf, rng, TAU } from './dsp.js';
import { RATES } from './fx.js';

const N = (k, name, min, max, def, unit = '', o = {}) => ({ k, name, min, max, def, unit, ...o }), HZ = (k, name, min, max, def) => N(k, name, min, max, def, 'Hz', { log: true }), PICK = (k, name, def, opts) => ({ k, name, t: 'pick', def, opts }), BOOL = (k, name, def = false) => ({ k, name, t: 'bool', def });
const SEC = (k, name, def, max = 10) => N(k, name, .001, max, def, '초', { log: true }), G = (g, L) => L.map(p => ({ ...p, g }));
const SINE = new Float32Array(4097); for (let i = 0; i < 4097; i++) SINE[i] = Math.sin(TAU * i / 4096);
/** 표에서 읽는 사인. t는 0~1 바퀴 */
const sin = t => { t = (t - Math.floor(t)) * 4096; const i = t | 0; return SINE[i] + (t - i) * (SINE[i + 1] - SINE[i]); };

/** 음을 나눠 맡는 틀. 비어 있는 목소리를 주고, 없으면 가장 오래된 것을 쓴다 */
class Poly {
  constructor(sr, n, V) { this.sr = sr; this.V = Array.from({ length: n }, (_, i) => new V(sr, i)); this.t = 0; this.b = 0; this.w = 0; this.held = false; this.keys = []; }
  free() { let old = null; for (const v of this.V) { if (!v.live) return v; if (!old || (v.gone && !old.gone) || (v.gone === old.gone && v.t < old.t)) old = v; } return old; }
  on(p, vel) { const v = this.free(); v.t = ++this.t; v.key = p; v.live = true; v.gone = v.kept = false; v.start(p, vel, this); return v; }
  off(p) { for (const v of this.V) if (v.live && v.key === p && !v.gone && !v.kept) { if (this.held) v.kept = true; else { v.gone = true; v.stop(); } } }
  pedal(on) { this.held = on; if (!on) for (const v of this.V) if (v.live && v.kept) { v.kept = false; v.gone = true; v.stop(); } }
  all() { this.held = false; this.keys.length = 0; for (const v of this.V) if (v.live && !v.gone) { v.gone = true; v.kept = false; v.stop(); } }
  hush() { this.held = false; this.keys.length = 0; for (const v of this.V) v.live = false; }
  bend(s) { this.b = s; } wheel(w) { this.w = w; }
  run(L, R, n, c) { for (const v of this.V) if (v.live) v.run(L, R, n, this, c); }
  get count() { let k = 0; for (const v of this.V) if (v.live) k++; return k; }
}

/* ==================== 신스 ==================== */
const WAVES = [['saw', '톱니'], ['square', '네모'], ['tri', '삼각'], ['sine', '사인'], ['warm', '따뜻한'], ['glass', '유리'], ['vox', '목소리']];
/** 배음을 더해 만든 파형 표 */
const TABLE = { warm: [1, .5, .22, .14, .06, .04, .02], glass: [1, 0, .32, 0, 0, .22, 0, .12, 0, 0, .06], vox: [1, .62, .7, .28, .1, .22, .3, .16, .05, .03] };
for (const k in TABLE) { const h = TABLE[k], a = new Float32Array(2049); let m = 0; for (let i = 0; i < 2049; i++) { for (let j = 0; j < h.length; j++) a[i] += h[j] * Math.sin(TAU * (j + 1) * i / 2048); m = Math.max(m, Math.abs(a[i])); } for (let i = 0; i < 2049; i++) a[i] /= m; TABLE[k] = a; }
const wave = (type, t, dt, pw) => {
  switch (type) {
    case 'saw': return 2 * t - 1 - blep(t, dt); case 'square': { let y = t < pw ? 1 : -1; y += blep(t, dt); let u = t - pw; if (u < 0) u += 1; return y - blep(u, dt); }
    case 'tri': return 1 - 4 * Math.abs(t - .5); case 'sine': return sin(t); default: { const T = TABLE[type], x = t * 2048, i = x | 0; return T[i] + (x - i) * (T[i + 1] - T[i]); }
  }
};
class SynthVoice {
  constructor(sr, i) { this.sr = sr; this.a = new Env(sr); this.f = new Env(sr); this.l = new SVF(); this.r = new SVF(); this.l2 = new SVF(); this.r2 = new SVF(); this.p1 = new Float32Array(7); this.p2 = new Float32Array(7); this.ps = 0; this.lf = 0; this.rnd = rng(i + 7); this.A = new Float32Array(128); this.B = new Float32Array(128); this.pit = 60; }
  start(p, vel, S, slide) {
    const q = S.p; this.vel = 1 - q.vel / 100 * (1 - (vel / 127) ** 1.5); this.vf = vel / 127; this.to = p; if (!slide) { this.pit = q.glide > .002 && S.last != null ? S.last : p; for (let i = 0; i < 7; i++) { this.p1[i] = q.uni > 1 || q.free ? this.rnd() : 0; this.p2[i] = q.uni > 1 || q.free ? this.rnd() : 0; } this.ps = 0; this.lf = q.lfree ? S.lph : 0; this.l.reset(); this.r.reset(); this.l2.reset(); this.r2.reset(); this.lage = 0; }
    S.last = p; this.a.set(q.a, q.d, q.s / 100, q.r); this.f.set(q.fa, q.fd, q.fs / 100, q.fr); if (!slide || q.retrig) { this.a.on(slide); this.f.on(slide); } this.z = slide ? this.z : 0;
  }
  stop() { this.a.off(); this.f.off(); }
  run(L, R, n, S, c) {
    const q = S.p, sr = this.sr, A = this.A, B = this.B, U = q.uni | 0, det = q.det / 100, spr = q.spread / 100, gl = q.glide > .002 ? 1 - Math.exp(-n / (sr * q.glide / 3)) : 1; this.pit += (this.to - this.pit) * gl; this.lage += n / sr;
    const lr = q.lsync ? c.bpm / 60 / +q.lrate : q.lhz, lp = this.lf, t = lp % 1, lw = (q.lwave === 'sine' ? sin(t) : q.lwave === 'tri' ? 1 - 4 * Math.abs(t - .5) : q.lwave === 'saw' ? 1 - 2 * t : q.lwave === 'square' ? (t < .5 ? 1 : -1) : (this.sh = Math.floor(lp) !== this.shn ? (this.shn = Math.floor(lp), this.rnd() * 2 - 1) : this.sh || 0)) * (q.lfade > .01 ? Math.min(1, this.lage / q.lfade) : 1); this.lf += lr * n / sr;
    const vib = lw * q.lpitch / 100 + S.w * .35 * sin(S.vph) + S.b, base = this.pit + vib + (q.penv ? q.penv * this.f.v : 0), f1 = freq(base + q.oct1 * 12 + q.semi1 + q.fine1 / 100), f2 = freq(base + q.oct2 * 12 + q.semi2 + q.fine2 / 100), g1 = Math.cos(q.mix / 100 * Math.PI / 2), g2 = Math.sin(q.mix / 100 * Math.PI / 2), pw = clamp(q.pw / 100 + lw * q.lpw / 200, .04, .96), fm = q.fm / 100 * 1.6, nz = q.noise / 100 * .6, norm = 1 / Math.sqrt(U);
    A.fill(0, 0, n); B.fill(0, 0, n);
    for (let u = 0; u < U; u++) {
      const k = U > 1 ? u / (U - 1) * 2 - 1 : 0, m = Math.pow(2, k * det * .5 / 12), i1 = f1 * m / sr, i2 = f2 * (U > 1 ? Math.pow(2, -k * det * .5 / 12) : 1) / sr, pan = k * spr, gl = norm * (1 - Math.max(0, pan)), gr = norm * (1 + Math.min(0, pan)), w1 = q.w1, w2 = q.w2; let a = this.p1[u], b = this.p2[u];
      for (let i = 0; i < n; i++) { const y = g2 > .001 || fm ? wave(w2, b, i2, pw) : 0; let t = a; if (fm) { t += y * fm; t -= Math.floor(t); } const x = wave(w1, t, i1, pw) * g1 + y * g2; A[i] += x * gl; B[i] += x * gr; a += i1; if (a >= 1) a -= 1; b += i2; if (b >= 1) b -= 1; }
      this.p1[u] = a; this.p2[u] = b;
    }
    const sub = q.sub / 100 * .9, is = f1 / 2 / sr; if (sub > .001) for (let i = 0; i < n; i++) { const y = (q.subw === 'square' ? (this.ps < .5 ? .7 : -.7) : sin(this.ps)) * sub; A[i] += y; B[i] += y; this.ps += is; if (this.ps >= 1) this.ps -= 1; }
    if (nz > .001) for (let i = 0; i < n; i++) { A[i] += (this.rnd() * 2 - 1) * nz; B[i] += (this.rnd() * 2 - 1) * nz; }
    const k = 1 / (.55 + (q.res / 100) ** 2 * 14), dr = 1 + q.drive / 100 * 6, dn = 1 / Math.sqrt(dr), type = q.ftype, deep = q.slope === '24', amp = this.vel * S.g, tr = 1 - q.lamp / 100 * (.5 - .5 * lw), pn = lw * q.lpan / 100, pl = amp * tr * (1 - Math.max(0, pn)), pr = amp * tr * (1 + Math.min(0, pn)), { l, r, l2, r2, a: ea, f: ef } = this;
    for (let i = 0; i < n;) {
      const e = Math.min(n, i + 16); for (let j = i; j < e; j++) ef.next(); const g = tanf(clamp(q.cut * Math.pow(2, (ef.v * q.fenv / 100 * 7) + (this.pit - 60) / 12 * q.track / 100 + (this.vf - .7) * q.fvel / 100 * 4 + lw * q.lcut / 100 * 3 + S.w * q.wcut / 100 * 3), 18, 20000), sr), h = 1 / (1 + g * (g + k));
      for (; i < e; i++) {
        let x = A[i], y = B[i]; if (dr > 1.01) { x = Math.tanh(x * dr) * dn; y = Math.tanh(y * dr) * dn; }
        let v3 = x - l.b, v1 = h * (l.a + g * v3), v2 = l.b + g * v1; l.a = 2 * v1 - l.a; l.b = 2 * v2 - l.b; x = type === 'lp' ? v2 : type === 'bp' ? v1 * k : type === 'hp' ? x - k * v1 - v2 : x - k * v1;
        v3 = y - r.b; v1 = h * (r.a + g * v3); v2 = r.b + g * v1; r.a = 2 * v1 - r.a; r.b = 2 * v2 - r.b; y = type === 'lp' ? v2 : type === 'bp' ? v1 * k : type === 'hp' ? y - k * v1 - v2 : y - k * v1;
        if (deep) { const K = 1.3, H = 1 / (1 + g * (g + K)); v3 = x - l2.b; v1 = H * (l2.a + g * v3); v2 = l2.b + g * v1; l2.a = 2 * v1 - l2.a; l2.b = 2 * v2 - l2.b; x = type === 'hp' ? x - K * v1 - v2 : type === 'bp' ? v1 * K : v2; v3 = y - r2.b; v1 = H * (r2.a + g * v3); v2 = r2.b + g * v1; r2.a = 2 * v1 - r2.a; r2.b = 2 * v2 - r2.b; y = type === 'hp' ? y - K * v1 - v2 : type === 'bp' ? v1 * K : v2; }
        const v = ea.next(); L[i] += x * v * pl; R[i] += y * v * pr;
      }
    }
    if (ea.done) this.live = false;
  }
}
class Synth extends Poly {
  constructor(sr) { super(sr, 20, SynthVoice); this.lph = 0; this.vph = 0; this.last = null; }
  set(p) { this.p = p; this.g = gain(p.vol) * .34; }
  on(p, vel) { if (this.p.mode === 'poly') return super.on(p, vel); this.keys = this.keys.filter(k => k[0] !== p); this.keys.push([p, vel]); const v = this.V.find(v => v.live && !v.gone); if (v) { v.key = p; v.start(p, vel, this, true); } else super.on(p, vel); }
  off(p) { if (this.p.mode === 'poly') return super.off(p); this.keys = this.keys.filter(k => k[0] !== p); const k = this.keys.at(-1), v = this.V.find(v => v.live && !v.gone); if (k && v) { if (v.key === p) { v.key = k[0]; v.start(k[0], k[1], this, true); } } else super.off(p); }
  run(L, R, n, c) { const q = this.p; this.lph += (q.lsync ? c.bpm / 60 / +q.lrate : q.lhz) * n / this.sr; this.vph += 5.4 * n / this.sr; super.run(L, R, n, c); }
}
const synthParams = [
  ...G('오실레이터', [PICK('w1', '파형 1', 'saw', WAVES), N('oct1', '옥타브 1', -3, 3, 0, '', { step: 1 }), N('semi1', '반음 1', -12, 12, 0, '', { step: 1 }), N('fine1', '미세 1', -100, 100, 0, '센트'), PICK('w2', '파형 2', 'saw', WAVES), N('oct2', '옥타브 2', -3, 3, 0, '', { step: 1 }), N('semi2', '반음 2', -12, 12, 0, '', { step: 1 }), N('fine2', '미세 2', -100, 100, 7, '센트'), N('mix', '1과 2 섞기', 0, 100, 40, '%'), N('pw', '네모 폭', 5, 95, 50, '%'), N('fm', '2로 1 흔들기(FM)', 0, 100, 0, '%'), N('sub', '아래 옥타브', 0, 100, 0, '%'), PICK('subw', '아래 파형', 'sine', [['sine', '사인'], ['square', '네모']]), N('noise', '잡음', 0, 100, 0, '%')]),
  ...G('겹치기', [N('uni', '겹 수', 1, 7, 1, '', { step: 1 }), N('det', '벌리기', 0, 100, 18, '%'), N('spread', '좌우 넓이', 0, 100, 60, '%'), PICK('mode', '음 수', 'poly', [['poly', '여러 음'], ['mono', '한 음']]), N('glide', '미끄러지기', 0, 2, 0, '초'), BOOL('retrig', '이어 칠 때 다시 시작'), BOOL('free', '위상 제각각', true)]),
  ...G('필터', [PICK('ftype', '종류', 'lp', [['lp', '저음 통과'], ['bp', '가운데 통과'], ['hp', '고음 통과'], ['notch', '가운데 자르기']]), PICK('slope', '기울기', '24', [['12', '12dB'], ['24', '24dB']]), HZ('cut', '컷오프', 20, 20000, 4000), N('res', '공명', 0, 100, 15, '%'), N('drive', '드라이브', 0, 100, 0, '%'), N('fenv', '엔벨로프 양', -100, 100, 25, '%'), N('track', '음 따라가기', 0, 100, 35, '%'), N('fvel', '세기 따라가기', 0, 100, 30, '%'), SEC('fa', '필터 어택', .002), SEC('fd', '필터 디케이', .5), N('fs', '필터 서스테인', 0, 100, 30, '%'), SEC('fr', '필터 릴리스', .4)]),
  ...G('음량', [SEC('a', '어택', .004), SEC('d', '디케이', .6), N('s', '서스테인', 0, 100, 80, '%'), SEC('r', '릴리스', .25), N('vel', '세기 반응', 0, 100, 60, '%'), N('vol', '음량', -36, 12, 0, 'dB')]),
  ...G('LFO', [PICK('lwave', '모양', 'sine', [['sine', '사인'], ['tri', '삼각'], ['saw', '톱니'], ['square', '네모'], ['rand', '무작위']]), BOOL('lsync', '박자 맞춤'), PICK('lrate', '박자', '0.5', RATES), N('lhz', '속도', .05, 20, 4.5, 'Hz', { log: true }), BOOL('lfree', '이어서 돌기', true), N('lfade', '서서히', 0, 5, 0, '초'), N('lpitch', '음높이로', 0, 1200, 0, '센트'), N('lcut', '필터로', -100, 100, 0, '%'), N('lamp', '음량으로', 0, 100, 0, '%'), N('lpan', '좌우로', 0, 100, 0, '%'), N('lpw', '네모 폭으로', 0, 100, 0, '%'), N('penv', '엔벨로프를 음높이로', -48, 48, 0, '반음'), N('wcut', '휠을 필터로', -100, 100, 0, '%')]),
];

/* ==================== FM ==================== */
const ALGO = { a: [[1, 0], [3, 2]], b: [[1, 0], [2, 1], [3, 2]], c: [[1, 0], [2, 0], [3, 0]], d: [[3, 0], [3, 1], [3, 2]], e: [] }, CARRY = { a: [0, 2], b: [0], c: [0], d: [0, 1, 2], e: [0, 1, 2, 3] };
class FmVoice {
  constructor(sr) { this.sr = sr; this.e = [0, 1, 2, 3].map(() => new Env(sr)); this.ph = new Float64Array(4); this.o = new Float32Array(4); this.lv = new Float32Array(4); }
  start(p, vel, S) { const q = S.p; this.pit = p; this.vf = vel / 127; this.car = CARRY[q.algo]; this.mods = [[], [], [], []]; for (const [m, t] of ALGO[q.algo]) this.mods[t].push(m); this.v = 1 - q.vel / 100 * (1 - this.vf ** 1.4); for (let k = 0; k < 4; k++) { const i = k + 1, sc = Math.pow(2, -(p - 60) / 12 * q.kscale / 100); this.e[k].set(q['a' + i], q['d' + i] * sc, q['s' + i] / 100, this.car.includes(k) ? q.rel : q.rel * 1.3); this.e[k].on(); const l = q['l' + i] / 100; this.lv[k] = this.car.includes(k) ? l : l * l * (1 - q.vmod / 100 + q.vmod / 100 * this.vf * 1.25) * 1.5 * Math.pow(2, -(p - 60) / 36); this.ph[k] = 0; } this.fb = 0; }
  stop() { this.e.forEach(e => e.off()); }
  run(L, R, n, S) {
    const q = S.p, { e, ph, o, lv, mods, sr } = this, f = freq(this.pit + S.b + S.w * .3 * sin(S.vph)) / sr, inc = [f * q.r1, f * q.r2, f * q.r3, f * q.r4], fb = q.fb / 100 * .9, g = S.g * this.v / Math.sqrt(this.car.length), C = this.car, pan = clamp((this.pit - 60) / 60 * q.spread / 100, -.8, .8), gl = g * (1 - Math.max(0, pan)), gr = g * (1 + Math.min(0, pan));
    for (let i = 0; i < n; i++) { for (let k = 3; k >= 0; k--) { let m = 0; const M = mods[k]; for (let j = 0; j < M.length; j++) m += o[M[j]]; if (k === 3) m += this.fb * fb; o[k] = sin(ph[k] + m) * e[k].next() * lv[k]; ph[k] += inc[k]; if (ph[k] >= 1) ph[k] -= Math.floor(ph[k]); } this.fb = o[3]; let s = 0; for (let j = 0; j < C.length; j++) s += o[C[j]]; L[i] += s * gl; R[i] += s * gr; }
    if (C.every(k => e[k].done)) this.live = false;
  }
}
class Fm extends Poly { constructor(sr) { super(sr, 24, FmVoice); this.vph = 0; } set(p) { this.p = p; this.g = gain(p.vol) * .34; } run(L, R, n, c) { this.vph += 5.2 * n / this.sr; super.run(L, R, n, c); } }
const fmParams = [...G('구조', [PICK('algo', '연결', 'a', [['a', '둘씩 두 줄'], ['b', '한 줄로 넷'], ['c', '셋이 하나로'], ['d', '하나가 셋으로'], ['e', '넷 나란히(오르간)']]), N('fb', '되먹임', 0, 100, 10, '%'), N('vel', '세기 반응', 0, 100, 60, '%'), N('vmod', '세기로 밝기', 0, 100, 60, '%'), N('kscale', '높은 음 짧게', 0, 100, 40, '%'), N('spread', '건반 넓이', 0, 100, 30, '%'), SEC('rel', '릴리스', .3), N('vol', '음량', -36, 12, 0, 'dB')]),
  ...[1, 2, 3, 4].flatMap(i => G('연산자 ' + i, [N('r' + i, '배수', .25, 16, i === 2 ? 14 : 1, '배'), N('l' + i, '크기', 0, 100, i === 1 || i === 3 ? 90 : 30, '%'), SEC('a' + i, '어택', .002), SEC('d' + i, '디케이', i % 2 ? 2.5 : .5, 20), N('s' + i, '서스테인', 0, 100, 0, '%')]))];

/* ==================== 오르간 ==================== */
const BARS = [['16', .5], ['5⅓', 1.4983], ['8', 1], ['4', 2], ['2⅔', 2.9966], ['2', 4], ['1⅗', 5.0397], ['1⅓', 5.9932], ['1', 8]];
class OrganVoice {
  constructor(sr, i) { this.sr = sr; this.ph = new Float64Array(9); this.g = 0; this.rnd = rng(i + 31); }
  start(p, vel, S) { this.pit = p; this.g = 0; this.t = 1; this.pe = S.count <= 1 ? 1 : 0; this.ck = 1; for (let i = 0; i < 9; i++) this.ph[i] = this.rnd(); }
  stop() { this.t = 0; }
  run(L, R, n, S) { const { ph, sr } = this, q = S.p, f = freq(this.pit + S.b) / sr, B = S.bars, k = 1 - Math.exp(-1 / (sr * .0035)), pd = Math.exp(-1 / (sr * .22)), cd = Math.exp(-1 / (sr * .004)), pc = q.perc / 100 * .5, ck = q.click / 100 * .25; for (let i = 0; i < n; i++) { this.g += (this.t - this.g) * k; let s = 0; for (let j = 0; j < 9; j++) { const b = B[j]; if (!b) { ph[j] += f * BARS[j][1]; continue; } s += sin(ph[j]) * b; ph[j] += f * BARS[j][1]; if (ph[j] >= 1) ph[j] -= Math.floor(ph[j]); } if (pc) { s += sin(ph[4]) * this.pe * pc; this.pe *= pd; } s += (this.rnd() - .5) * this.ck * ck; this.ck *= cd; s *= this.g * S.g; L[i] += s; R[i] += s; } if (!this.t && this.g < 1e-4) this.live = false; }
}
class Organ extends Poly { constructor(sr) { super(sr, 24, OrganVoice); this.bars = new Float32Array(9); } set(p) { this.p = p; this.g = gain(p.vol) * .15; for (let i = 0; i < 9; i++) this.bars[i] = p['b' + i] / 8; } }
const organParams = [...G('드로바', BARS.map(([n], i) => N('b' + i, n + '′', 0, 8, [8, 8, 8, 0, 0, 0, 0, 0, 0][i], '', { step: 1 }))), ...G('소리', [N('perc', '타건음', 0, 100, 30, '%'), N('click', '키 클릭', 0, 100, 25, '%'), N('vol', '음량', -36, 12, 0, 'dB')])];

/* ==================== 퉁긴 줄 ==================== */
class PluckVoice { // 카플러스-스트롱: 짧은 잡음을 되돌려 줄의 떨림을 만든다
  constructor(sr, i) { this.sr = sr; this.d = new Line(sr / 24); this.rnd = rng(i + 91); this.g = 0; }
  start(p, vel, S) { const q = S.p, sr = this.sr; this.f = freq(p); const N = Math.min(sr / 25, sr / this.f), v = vel / 127, br = clamp(q.bright / 100 * (.35 + v * .8), .04, 1); this.d.reset(); let lp = 0; const pos = Math.max(1, Math.round(N * q.pick / 100)), x = new Float32Array(Math.ceil(N) + 2); for (let i = 0; i < x.length; i++) { lp += (this.rnd() * 2 - 1 - lp) * br; x[i] = lp; } let e = 0; for (let i = 0; i < x.length; i++) e = Math.max(e, Math.abs(x[i])); for (let i = 0; i < x.length; i++) this.d.put((x[i] - (i >= pos ? x[i - pos] : 0) * .9) / (e || 1)); this.N = N; this.z = 0; this.ap = 0; this.ax = 0; this.v = (.25 + .75 * v) * S.g; this.fb = Math.pow(10, -3 / (this.f * Math.max(.05, q.decay * Math.pow(2, -(p - 52) / 24)))); this.dmp = .5 - q.damp / 100 * .49; this.rel = 1; this.gone2 = false; this.q = q; this.e = 1; this.pan = (p - 60) / 60 * q.spread / 100; }
  stop() { this.gone2 = true; this.rk = Math.exp(-1 / (this.sr * Math.max(.02, this.q.rel) / 4)); }
  run(L, R, n, S) { const { d } = this, N = this.sr / (this.f * Math.pow(2, (S.b + S.w * .2 * sin(S.vph)) / 12)) - .5 - (1 - this.dmp) * .3; const gl = this.v * (1 - Math.max(0, this.pan)), gr = this.v * (1 + Math.min(0, this.pan)); let top = 0; for (let i = 0; i < n; i++) { const y = d.lerp(Math.max(2, N - 1)); this.z += (y - this.z) * (1 - (1 - this.dmp) * .62); const o = this.z * this.fb; d.put(o); if (this.gone2) this.rel *= this.rk; const s = y * this.rel; L[i] += s * gl; R[i] += s * gr; const a = Math.abs(s); if (a > top) top = a; } if (top < 2e-4) this.live = false; }
}
class Pluck extends Poly { constructor(sr) { super(sr, 20, PluckVoice); this.vph = 0; this.F = [new Biquad(), new Biquad()]; this.ta = new Float32Array(128); this.tb = new Float32Array(128); } set(p) { this.p = p; this.g = gain(p.vol) * .6; this.F[0].set('bell', p.body, this.sr, 1.2, p.bodyg); this.F[1].set('bell', p.body * 2.3, this.sr, 1.6, p.bodyg * .5); } run(L, R, n, c) { this.vph += 5 * n / this.sr; const { ta: a, tb: b } = this; a.fill(0, 0, n); b.fill(0, 0, n); super.run(a, b, n, c); this.F[0].run(a, b, n); this.F[1].run(a, b, n); for (let i = 0; i < n; i++) { L[i] += a[i]; R[i] += b[i]; } } }
const pluckParams = [...G('줄', [N('decay', '울림', .1, 12, 3, '초', { log: true }), N('bright', '밝기', 2, 100, 60, '%'), N('damp', '고음 사그라짐', 0, 100, 40, '%'), N('pick', '퉁기는 자리', 2, 50, 14, '%'), SEC('rel', '손 뗀 뒤', .25, 4)]), ...G('몸통', [HZ('body', '울림통', 60, 900, 190), N('bodyg', '울림통 양', 0, 15, 5, 'dB'), N('spread', '건반 넓이', 0, 100, 30, '%'), N('vol', '음량', -36, 12, 0, 'dB')])];

/* ==================== 드럼 신스 ==================== */
/** 일반 MIDI 드럼 자리. 드럼 편집기와 드러머도 이 표를 쓴다 */
export const DRUMS = [[36, '킥'], [38, '스네어'], [37, '림샷'], [39, '박수'], [42, '하이햇 닫힘'], [44, '하이햇 페달'], [46, '하이햇 열림'], [41, '낮은 탐'], [45, '가운데 탐'], [48, '높은 탐'], [49, '크래시'], [51, '라이드'], [54, '탬버린'], [56, '카우벨'], [70, '셰이커'], [63, '콩가']];
const PIECE = p => p <= 36 ? 'kick' : p === 37 ? 'rim' : p === 38 || p === 40 ? 'snare' : p === 39 ? 'clap' : p === 42 || p === 44 ? 'hat' : p === 46 ? 'open' : [41, 43, 45, 47, 48, 50].includes(p) ? 'tom' : [49, 52, 55, 57].includes(p) ? 'crash' : [51, 53, 59].includes(p) ? 'ride' : p === 54 ? 'tamb' : p === 56 ? 'bell' : [69, 70, 82].includes(p) ? 'shake' : p >= 60 && p <= 68 ? 'conga' : 'perc';
const METAL = [2, 3, 4.16, 5.43, 6.79, 8.21];
class DrumVoice {
  constructor(sr, i) { this.sr = sr; this.rnd = rng(i + 201); this.f1 = new Biquad(); this.f2 = new Biquad(); this.m = new Float32Array(6); }
  start(p, vel, S) { const q = S.p, v = vel / 127; this.kind = PIECE(p); this.v = v ** 1.3; this.t = 0; this.ph = 0; this.ph2 = 0; this.f1.reset(); this.f2.reset(); this.pit = p; this.n = 0; const sr = this.sr, K = this.kind, sm = { kick: 'k', snare: 's', rim: 's', clap: 's', hat: 'h', open: 'h', crash: 'c', ride: 'c', tamb: 'h', shake: 'h' }[K] || 't'; this.g = S.g * gain(q['v' + sm]) * this.v; this.pan = { hat: .22, open: .22, crash: -.35, ride: .4, tamb: -.3, shake: .35, bell: -.2, conga: .3, tom: (47 - p) * -.06 }[K] || 0; const tn = Math.pow(2, q.tune / 12);
    if (K === 'hat' || K === 'open' || K === 'tamb') { this.f1.set('hp', 6200 + q.hbright * 45, sr, .9); this.f2.set('bp', 9500 * tn, sr, .6); if (K === 'hat') for (const o of S.V) if (o !== this && o.live && o.kind === 'open') o.choke = true; } else if (K === 'crash' || K === 'ride') { this.f1.set('hp', K === 'ride' ? 5200 : 3200, sr, .7); this.f2.set('bell', 4200, sr, 1, 3); } else if (K === 'snare') { this.f1.set('hp', 900, sr, .7); this.f2.set('lp', 5000 + q.snap * 90, sr, .7); } else if (K === 'clap') { this.f1.set('bp', 1300, sr, 1.1); this.f2.set('hp', 700, sr, .7); } else { this.f1.set('hp', 5000, sr, .7); this.f2.set('lp', 14000, sr, .7); } this.choke = false; this.tn = tn; }
  stop() {}
  run(L, R, n, S) {
    const q = S.p, sr = this.sr, K = this.kind, dt = 1 / sr, gl = this.g * (1 - Math.max(0, this.pan)), gr = this.g * (1 + Math.min(0, this.pan)); let t = this.t, top = 0;
    for (let i = 0; i < n; i++, t += dt) {
      let y = 0, e = 0; const w = this.rnd() * 2 - 1;
      if (K === 'kick') { const d = q.kdec, f = (q.kpitch * this.tn) * (1 + q.kpunch / 100 * 5.5 * Math.exp(-t / .018)) + 160 * q.kpunch / 100 * Math.exp(-t / .004); this.ph += f * dt; e = Math.exp(-t / (d * .42)); y = Math.sin(TAU * this.ph) * e; const dr = 1 + q.kdrive / 100 * 5; y = Math.tanh(y * dr) / Math.tanh(dr) * 1.25 + w * Math.exp(-t / .0022) * q.kclick / 100 * .55; }
      else if (K === 'snare') { const f = q.spitch * this.tn; this.ph += f * (1 + .5 * Math.exp(-t / .01)) * dt; this.ph2 += f * 1.52 * dt; const b = Math.exp(-t / .075), s = Math.exp(-t / (q.sdec * .3)); e = Math.max(b, s); y = (Math.sin(TAU * this.ph) * .62 + Math.sin(TAU * this.ph2) * .34) * b * (1 - q.snap / 160) + this.f2.one(this.f1.one(w)) * s * (.35 + q.snap / 100 * .75); }
      else if (K === 'clap') { const k = t < .036 ? Math.exp(-(t % .012) / .004) : Math.exp(-(t - .036) / (q.sdec * .32)); e = t < .036 ? 1 : k; y = this.f2.one(this.f1.one(w)) * k * 2.6; }
      else if (K === 'rim') { e = Math.exp(-t / .016); this.ph += 1720 * this.tn * dt; y = (Math.sin(TAU * this.ph) + w * .4) * e * .8; }
      else if (K === 'hat' || K === 'open' || K === 'crash' || K === 'ride' || K === 'tamb') { let s = 0; const f = (K === 'ride' ? 298 : K === 'crash' ? 236 : 266) * this.tn; for (let j = 0; j < 6; j++) { this.m[j] += f * METAL[j] * dt; if (this.m[j] >= 1) this.m[j] -= 1; s += this.m[j] < .5 ? 1 : -1; } const d = K === 'hat' ? q.hdec : K === 'open' ? q.odec : K === 'tamb' ? .12 : K === 'ride' ? 1.1 : 1.6; e = Math.exp(-t / (d * .45)) * (this.choke ? (this.cv = (this.cv ?? 1) * .997) : (this.cv = 1)); const mt = q.metal / 100; y = this.f1.one(s * .16 * mt + w * (1 - mt * .72) * .55) * e; if (K === 'crash') y = this.f2.one(y + w * .2 * e) * 1.05; if (K === 'ride') y += Math.sin(TAU * (this.ph += 4180 * dt)) * Math.exp(-t / .3) * .16; }
      else if (K === 'tom' || K === 'conga') { const f = (K === 'conga' ? [330, 262, 220, 240, 200, 180, 170, 160, 150][this.pit - 60] || 220 : { 41: 82, 43: 98, 45: 118, 47: 140, 48: 165, 50: 196 }[this.pit]) * this.tn; this.ph += f * (1 + .55 * Math.exp(-t / .03)) * dt; e = Math.exp(-t / (K === 'conga' ? .11 : q.tdec * .4)); y = Math.sin(TAU * this.ph) * e * 1.05 + w * Math.exp(-t / .004) * .22; }
      else if (K === 'bell') { this.ph += 562 * this.tn * dt; this.ph2 += 845 * this.tn * dt; e = Math.exp(-t / .09) * .7 + Math.exp(-t / .012) * .3; y = ((this.ph % 1 < .5 ? 1 : -1) + (this.ph2 % 1 < .5 ? 1 : -1)) * .3 * e; }
      else if (K === 'shake') { e = t < .018 ? t / .018 : Math.exp(-(t - .018) / .03); y = this.f1.one(w) * e * .85; }
      else { e = Math.exp(-t / .05); this.ph += freq(this.pit + 12) * dt; y = Math.sin(TAU * this.ph) * e * .6; }
      L[i] += y * gl; R[i] += y * gr; if (e > top) top = e;
    } this.t = t; if (top < 4e-4) this.live = false;
  }
}
class Drums extends Poly { constructor(sr) { super(sr, 24, DrumVoice); } set(p) { this.p = p; this.g = gain(p.vol) * .82; } off() {} pedal() {} all() {} }
const drumParams = [...G('킥', [N('kpitch', '음높이', 30, 90, 48, 'Hz'), N('kdec', '길이', .08, 2, .45, '초', { log: true }), N('kpunch', '때리는 느낌', 0, 100, 55, '%'), N('kclick', '클릭', 0, 100, 30, '%'), N('kdrive', '찌그러짐', 0, 100, 15, '%'), N('vk', '음량', -36, 12, 0, 'dB')]), ...G('스네어·박수', [N('spitch', '음높이', 100, 320, 185, 'Hz'), N('sdec', '길이', .05, 1.2, .3, '초', { log: true }), N('snap', '잔떨림', 0, 100, 55, '%'), N('vs', '음량', -36, 12, -2, 'dB')]), ...G('하이햇·심벌', [N('hdec', '닫힘 길이', .02, .4, .07, '초', { log: true }), N('odec', '열림 길이', .1, 2, .5, '초', { log: true }), N('hbright', '밝기', 0, 100, 40, '%'), N('metal', '쇳소리', 0, 100, 60, '%'), N('vh', '하이햇 음량', -36, 12, -6, 'dB'), N('vc', '심벌 음량', -36, 12, -8, 'dB')]), ...G('탐·타악과 전체', [N('tdec', '탐 길이', .1, 1.5, .5, '초', { log: true }), N('vt', '탐·타악 음량', -36, 12, -3, 'dB'), N('tune', '전체 조율', -12, 12, 0, '반음'), N('vol', '음량', -36, 12, 0, 'dB')])];

/* ==================== 샘플러 ==================== */
/** 소리 조각(zone): { L, R(없으면 모노), lo, hi, vlo, vhi, root(음, 소수 가능), track(1이면 건반 따라감), start, end, ls, le, loop(0 없음, 1 계속, 2 놓기 전까지), rate(원래 표본수/엔진 표본수), g, pan, env:[지연,어택,유지,디케이,서스테인(0~1),릴리스], fc, q, mf(모듈 엔벨로프→필터, 센트), mp(→음높이, 센트), me:[…], vib:[늦춤, Hz, 센트], ex(함께 끊는 묶음), rev } */
class Dahdsr { constructor(sr) { this.sr = sr; } set([dl, a, h, d, s, r]) { const sr = this.sr; this.n = dl * sr; this.a = 1 / Math.max(1, a * sr); this.h = h * sr; this.dk = Math.exp(-6.9 / Math.max(1, d * sr)); this.s = s; this.rk = Math.exp(-6.9 / Math.max(48, r * sr)); this.v = 0; this.st = 0; return this; } off(r) { if (r) this.rk = Math.exp(-6.9 / Math.max(48, r * this.sr)); this.st = 5; } next() { switch (this.st) { case 0: if (--this.n <= 0) this.st = 1; break; case 1: this.v += this.a; if (this.v >= 1) { this.v = 1; this.st = 2; } break; case 2: if (--this.h <= 0) this.st = 3; break; case 3: this.v *= this.dk; if (this.v <= this.s) { this.v = this.s; this.st = 4; } break; case 5: this.v *= this.rk; if (this.v < 2e-5) { this.v = 0; this.st = 6; } } return this.v; } get done() { return this.st === 6 || (this.st >= 3 && this.v < 2e-5); } }
class SampleVoice {
  constructor(sr) { this.sr = sr; this.e = new Dahdsr(sr); this.m = new Dahdsr(sr); this.f = new Biquad(); }
  start(p, vel, S) { const z = this.zone = S.next; this.pit = p; this.pos = z.rev ? z.end - 2 : z.start; const v = vel / 127, q = S.p; this.g = z.g * S.g * (1 - (q.vel ?? 100) / 100 * (1 - v * v)); this.e.set(z.env); if (z.me) this.m.set(z.me); this.f.reset(); this.fc = z.fc ? z.fc * Math.pow(2, (v - 1) * (z.vf ?? .9)) : 0; this.inc = z.rate * Math.pow(2, (p - z.root) * z.track / 12) * (z.rev ? -1 : 1); this.age = 0; this.sus = z.loop; const pn = clamp(z.pan + (S.spread ? (p - 60) / 60 * S.spread : 0), -1, 1); this.pl = Math.cos((pn + 1) * Math.PI / 4) * 1.4142; this.pr = Math.sin((pn + 1) * Math.PI / 4) * 1.4142; }
  stop() { if (this.zone.hold) return; this.e.off(); this.m.off(); if (this.sus === 2) this.sus = 0; }
  run(L, R, n, S) {
    const z = this.zone, X = z.L, Y = z.R, { e, m, f, sr } = this, vib = z.vib && this.age > z.vib[0] ? z.vib[2] * sin((this.age - z.vib[0]) * z.vib[1]) / 100 : 0, me = z.me ? m.v : 0, inc = this.inc * Math.pow(2, (S.b + vib + S.w * .35 * sin(S.vph) + me * (z.mp || 0) / 100 + S.tune) / 12), end = z.end - 2, ls = z.ls, le = z.le, len = le - ls, g = this.g; let pos = this.pos, filt = this.fc && this.fc < 19000;
    if (filt || S.cut < 19900) { const fc = Math.min(this.fc || 20000, 20000) * Math.pow(2, me * (z.mf || 0) / 1200), h = Math.min(fc, S.cut); f.set('lp', h, sr, z.q || .707); filt = h < 19000; }
    for (let i = 0; i < n; i++) {
      if (this.sus && len > 2) { while (pos >= le) pos -= len; } else if (pos >= end || pos < z.start) { this.live = false; break; }
      const j = pos | 0, t = pos - j, a = X[j > 0 ? j - 1 : 0], b = X[j]; let c = X[j + 1], d = X[j + 2]; if (this.sus && len > 2) { if (j + 1 >= le) c = X[j + 1 - len]; if (j + 2 >= le) d = X[j + 2 - len]; }
      let x = b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))), y = x; if (Y) { const a = Y[j > 0 ? j - 1 : 0], b = Y[j], c = Y[j + 1], d = Y[j + 2]; y = b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); }
      if (filt) { x = f.one(x); y = Y ? f.two(y) : x; } const v = e.next() * g; if (z.me) m.next(); L[i] += x * v * this.pl; R[i] += y * v * this.pr; pos += inc;
    } this.pos = pos; this.age += n / sr; if (e.done) this.live = false;
  }
}
class Sampler extends Poly {
  constructor(sr) { super(sr, 48, SampleVoice); this.Z = []; this.vph = 0; this.tune = 0; this.cut = 20000; }
  set(p) { this.p = p; this.g = gain(p.vol) * 1.1; this.tune = (p.tune || 0) + (p.fine || 0) / 100; this.cut = p.cut ?? 20000; this.spread = (p.spread || 0) / 100; }
  zones(Z) { this.Z = Z || []; }
  on(p, vel) { this.off(p); for (const z of this.Z) if (p >= z.lo && p <= z.hi && vel >= z.vlo && vel <= z.vhi) { if (z.ex) for (const v of this.V) if (v.live && v.zone.ex === z.ex && v.key !== p) { v.gone = true; v.e.off(.012); } this.next = z; super.on(p, vel); } }
  run(L, R, n, c) { this.vph += 5.3 * n / this.sr; super.run(L, R, n, c); }
}
const sfParams = [{ k: 'bank', name: '묶음', t: 'hidden', def: 0 }, { k: 'prog', name: '번호', t: 'hidden', def: 0 }, ...G('소리', [HZ('cut', '밝기', 200, 20000, 20000), N('vel', '세기 반응', 0, 100, 90, '%'), N('tune', '옮기기', -24, 24, 0, '반음', { step: 1 }), N('fine', '미세 조율', -100, 100, 0, '센트'), N('spread', '건반 넓이', 0, 100, 0, '%'), N('atk', '어택 늘리기', 0, 3, 0, '초'), N('rel', '릴리스 늘리기', 0, 6, 0, '초'), N('vol', '음량', -36, 12, 0, 'dB')])];
const samplerParams = [{ k: 'asset', name: '소리', t: 'hidden', def: '' }, ...G('방식', [PICK('mode', '방식', 'classic', [['classic', '건반으로 연주'], ['oneshot', '끝까지 재생'], ['slice', '잘라서 건반에']]), N('root', '원래 음', 0, 127, 60, '', { step: 1, note: true }), BOOL('loop', '되풀이'), BOOL('rev', '거꾸로'), N('start', '시작', 0, 100, 0, '%'), N('end', '끝', 0, 100, 100, '%'), N('ls', '되풀이 시작', 0, 100, 20, '%'), N('le', '되풀이 끝', 0, 100, 90, '%'), { k: 'cuts', name: '자른 자리', t: 'hidden', def: '' }]), ...G('소리', [HZ('cut', '밝기', 200, 20000, 20000), SEC('a', '어택', .002), SEC('d', '디케이', 2), N('s', '서스테인', 0, 100, 100, '%'), SEC('r', '릴리스', .12), N('vel', '세기 반응', 0, 100, 70, '%'), N('tune', '옮기기', -24, 24, 0, '반음', { step: 1 }), N('fine', '미세 조율', -100, 100, 0, '센트'), N('vol', '음량', -36, 12, 0, 'dB')])];
/** 샘플러 설정과 소리로 조각 목록을 만든다 */
export function samplerZones(p, A, sr) {
  if (!A) return []; const L = A.ch[0], R = A.ch[1] || null, n = L.length, a = Math.round(n * Math.min(p.start, p.end - .1) / 100), b = Math.round(n * p.end / 100), base = { L, R, vlo: 1, vhi: 127, rate: A.sr / sr, g: .8, pan: 0, fc: 0, rev: !!p.rev, ex: 0, loop: 0, ls: 0, le: 0, env: [0, p.a, 0, p.d, p.s / 100, p.r] };
  if (p.mode === 'slice') { const C = [a, ...String(p.cuts || '').split(',').filter(Boolean).map(x => Math.round(+x * n)).filter(x => x > a && x < b), b]; return C.slice(0, -1).map((s, i) => ({ ...base, lo: 36 + i, hi: 36 + i, root: 36 + i, track: 0, start: s, end: C[i + 1], hold: true, env: [0, p.a, 0, 60, 1, p.r] })); }
  return [{ ...base, lo: 0, hi: 127, root: p.root, track: 1, start: a, end: b, hold: p.mode === 'oneshot', loop: p.loop && p.mode !== 'oneshot' ? 1 : 0, ls: Math.round(n * p.ls / 100), le: Math.min(b, Math.round(n * p.le / 100)) }];
}

export const INST = {
  synth: { name: '신스', make: Synth, params: synthParams }, fm: { name: 'FM 건반', make: Fm, params: fmParams }, organ: { name: '오르간', make: Organ, params: organParams }, pluck: { name: '퉁긴 줄', make: Pluck, params: pluckParams }, drums: { name: '드럼 신스', make: Drums, params: drumParams, drum: true },
  sf: { name: '실제 악기', make: Sampler, params: sfParams }, sampler: { name: '샘플러', make: Sampler, params: samplerParams },
};
