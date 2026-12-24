// 소리 부품: 필터, 이퀄라이저, 압축, 울림, 메아리, 빠르기를 바꾸어도 음높이를 지키는 이어 붙이기(WSOLA), 음량 재기.
// 모두 48kHz 두 채널을 그 자리에서(L, R 배열을 직접 고쳐) 다룬다.

export const SR = 48000;
export const db = x => x <= -96 ? 0 : 10 ** (x / 20), toDb = x => x > 1.6e-5 ? 20 * Math.log10(x) : -96;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** 이차 필터 하나(RBJ 공식). 좌우 상태를 따로 가진다 */
export class Biquad {
  constructor() { this.s = new Float64Array(4); this.k = null; }
  set(type, f, q = .707, gain = 0) {
    const k = type + f + '|' + q + '|' + gain; if (k === this.k) return this; this.k = k; f = clamp(f, 10, SR * .49); const w = 2 * Math.PI * f / SR, c = Math.cos(w), a = Math.sin(w) / (2 * q), A = 10 ** (gain / 40); let b0, b1, b2, a0, a1, a2;
    switch (type) { case 'lp': b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; break; case 'hp': b1 = -(1 + c); b0 = b2 = (1 + c) / 2; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; break; case 'bp': b0 = a; b1 = 0; b2 = -a; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; break; case 'notch': b0 = b2 = 1; b1 = -2 * c; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; break;
      case 'peak': b0 = 1 + a * A; b1 = -2 * c; b2 = 1 - a * A; a0 = 1 + a / A; a1 = -2 * c; a2 = 1 - a / A; break;
      case 'ls': { const s = 2 * Math.sqrt(A) * a; b0 = A * (A + 1 - (A - 1) * c + s); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - s); a0 = A + 1 + (A - 1) * c + s; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - s; break; }
      case 'hs': { const s = 2 * Math.sqrt(A) * a; b0 = A * (A + 1 + (A - 1) * c + s); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - s); a0 = A + 1 - (A - 1) * c + s; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - s; break; } }
    this.c = [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]; return this;
  }
  run(L, R, n) { const [b0, b1, b2, a1, a2] = this.c, s = this.s; let x1 = s[0], x2 = s[1], y1 = s[2], y2 = s[3]; for (let i = 0; i < n; i++) { const x = L[i], y = b0 * x + x1; x1 = b1 * x - a1 * y + x2; x2 = b2 * x - a2 * y; L[i] = y; const u = R[i], z = b0 * u + y1; y1 = b1 * u - a1 * z + y2; y2 = b2 * u - a2 * z; R[i] = z; } for (const v of [x1, x2, y1, y2]) if (!(Math.abs(v) < 1e6)) { s.fill(0); return; } s[0] = Math.abs(x1) < 1e-18 ? 0 : x1; s[1] = Math.abs(x2) < 1e-18 ? 0 : x2; s[2] = Math.abs(y1) < 1e-18 ? 0 : y1; s[3] = Math.abs(y2) < 1e-18 ? 0 : y2; }
}

export const BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
/** 이퀄라이저의 미리 만든 모양. 값은 띠마다의 데시벨 */
export const EQS = { flat: ['그대로', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], voice: ['목소리 또렷하게', [-12, -8, -3, -2, 0, 2, 4, 3, 1, -1]], music: ['음악 풍성하게', [3, 3, 1, 0, -1, 0, 1, 2, 3, 3]], loud: ['크게 들리게', [5, 4, 1, -1, -1, 0, 1, 2, 4, 5]], hum: ['웅웅거림 줄이기', [-18, -14, -6, 0, 0, 0, 0, 0, 0, 0]], bassup: ['저음 올리기', [6, 6, 4, 2, 0, 0, 0, 0, 0, 0]], bassdown: ['저음 내리기', [-9, -8, -5, -2, 0, 0, 0, 0, 0, 0]], trebup: ['고음 올리기', [0, 0, 0, 0, 0, 0, 2, 4, 6, 6]], trebdown: ['고음 내리기', [0, 0, 0, 0, 0, 0, -2, -4, -7, -9]] };
class Eq { constructor() { this.f = BANDS.map(() => new Biquad()); } run(L, R, n, g) { for (let i = 0; i < 10; i++) if (Math.abs(g[i]) > .05 || this.on?.[i]) this.f[i].set(i === 0 ? 'ls' : i === 9 ? 'hs' : 'peak', i === 0 ? 45 : i === 9 ? 11000 : BANDS[i], i === 0 || i === 9 ? .707 : 1.2, g[i]).run(L, R, n); this.on = g.map((x, i) => Math.abs(x) > .05 || this.on?.[i]); } }

class Comp {                                                          // 큰 소리를 눌러 크기를 고르게 한다
  constructor() { this.e = 0; this.gr = 0; }
  run(L, R, n, p) { const T = p.thr, r = 1 - 1 / Math.max(1, p.ratio), aa = Math.exp(-1 / (SR * Math.max(.0002, p.att / 1000))), ar = Math.exp(-1 / (SR * Math.max(.005, p.rel / 1000))), mk = db(p.gain || 0), K = p.knee ?? 6; let e = this.e; for (let i = 0; i < n; i++) { const x = Math.max(Math.abs(L[i]), Math.abs(R[i])), d = x > 1e-6 ? 20 * Math.log10(x) - T : -120, o = d <= -K / 2 ? 0 : d >= K / 2 ? d * r : r * (d + K / 2) ** 2 / (2 * K); e = o > e ? aa * e + (1 - aa) * o : ar * e + (1 - ar) * o; const g = 10 ** (-e / 20) * mk; L[i] *= g; R[i] *= g; } this.e = e; }
}
/** 앞을 5ms 내다보는 리미터. 소리가 그만큼 늦으므로 부르는 쪽에서 앞당겨 읽는다 */
class Limit { constructor() { this.N = 240; this.l = new Float32Array(240); this.r = new Float32Array(240); this.i = 0; this.g = 1; this.q = []; } run(L, R, n, p) { const c = db(p.ceil), rel = Math.exp(-1 / (SR * .08)); for (let k = 0; k < n; k++) { const x = Math.max(Math.abs(L[k]), Math.abs(R[k])), t = x > c ? c / x : 1, i = this.i; const l = this.l[i], r = this.r[i]; this.l[i] = L[k]; this.r[i] = R[k]; this.i = (i + 1) % this.N; this.hold = t < (this.t ?? 1) ? (this.left = this.N, t) : this.left-- > 0 ? this.t : 1; this.t = this.hold; const w = this.t < this.g ? .035 : 0; this.g = w ? this.g + (this.t - this.g) * w : 1 - (1 - this.g) * rel; if (this.t < 1 && this.g < this.t) this.g = Math.max(this.g, Math.min(this.t, 1)); L[k] = clamp(l * this.g, -c, c); R[k] = clamp(r * this.g, -c, c); } } }
class Gate { constructor() { this.e = 0; this.g = 0; } run(L, R, n, p) { const T = db(p.thr), a = Math.exp(-1 / (SR * .002)), r = Math.exp(-1 / (SR * Math.max(.01, p.rel / 1000))), d = Math.exp(-1 / (SR * .01)); for (let i = 0; i < n; i++) { const x = Math.max(Math.abs(L[i]), Math.abs(R[i])); this.e = Math.max(x, this.e * d); const t = this.e > T ? 1 : db(-(p.range ?? 60)); this.g = t > this.g ? a * this.g + (1 - a) * t : r * this.g + (1 - r) * t; L[i] *= this.g; R[i] *= this.g; } } }
class Deess { constructor() { this.f = new Biquad(); this.e = 0; } run(L, R, n, p) { const l = L.slice(0, n), r = R.slice(0, n); this.f.set('bp', 6800, .8).run(l, r, n); const T = db(-18 - p.amt * .28), a = Math.exp(-1 / (SR * .001)), q = Math.exp(-1 / (SR * .05)); for (let i = 0; i < n; i++) { const x = Math.max(Math.abs(l[i]), Math.abs(r[i])); this.e = x > this.e ? a * this.e + (1 - a) * x : q * this.e + (1 - q) * x; const g = this.e > T ? 1 - (T / this.e) ** (p.amt / 100) : 0; L[i] -= l[i] * g; R[i] -= r[i] * g; } } }
class Filter { constructor() { this.a = [new Biquad(), new Biquad()]; this.b = [new Biquad(), new Biquad()]; } run(L, R, n, p) { if (p.lo > 21) { this.a[0].set('hp', p.lo, .54).run(L, R, n); this.a[1].set('hp', p.lo, 1.31).run(L, R, n); } if (p.hi < 19900) { this.b[0].set('lp', p.hi, .54).run(L, R, n); this.b[1].set('lp', p.hi, 1.31).run(L, R, n); } } }
/** 울림. 서로 섞이는 지연 여덟 개(FDN)와 앞쪽 짧은 반사 */
class Reverb {
  constructor() { const B = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797]; this.B = B; this.d = B.map(() => new Float32Array(16384)); this.i = 0; this.lp = new Float64Array(8); this.pre = new Float32Array(16384); this.ap = [[142, 0], [379, 0], [107, 0], [277, 0]].map(([n]) => ({ n, b: new Float32Array(1024) })); }
  run(L, R, n, p) {
    const K = { room: [.55, .55, 400, .55], hall: [1.35, 2.2, 1300, .35], church: [2.4, 4.8, 2400, .28], plate: [.8, 1.6, 120, .12], small: [.32, .28, 90, .5] }[p.kind] || [.55, .55, 400, .55], size = K[0] * (.5 + p.size / 100), T = K[1] * (.4 + p.size / 100 * 1.2), damp = K[3], wet = p.mix / 100, dry = 1 - wet * .5, len = this.B.map(b => Math.min(16000, Math.round(b * size) | 1)), g = len.map(l => 10 ** (-3 * l / SR / T)), M = 16383, pre = Math.round(K[2] * (.5 + p.size / 200)), x = new Float64Array(8);
    for (let k = 0; k < n; k++) { const i = this.i = (this.i + 1) & M, s = (L[k] + R[k]) * .35; this.pre[i] = s; let u = this.pre[(i - pre) & M]; for (const a of this.ap) { const j = i & 1023, z = a.b[(j - a.n) & 1023], y = z - .6 * u; a.b[j] = u + .6 * y; u = y; } let sum = 0; for (let j = 0; j < 8; j++) { const v = this.d[j][(i - len[j]) & M]; this.lp[j] += (v - this.lp[j]) * (1 - damp); x[j] = this.lp[j] * g[j]; sum += x[j]; } sum *= .25; for (let j = 0; j < 8; j++) this.d[j][i] = u + x[j] - sum + 1e-20; L[k] = L[k] * dry + (x[0] + x[2] - x[5] + x[7]) * wet * .9; R[k] = R[k] * dry + (x[1] + x[3] - x[4] + x[6]) * wet * .9; }
  }
}
class Echo { constructor() { this.l = new Float32Array(1 << 17); this.r = new Float32Array(1 << 17); this.i = 0; this.a = 0; this.b = 0; } run(L, R, n, p) { const M = (1 << 17) - 1, d = clamp(Math.round(p.time / 1000 * SR), 1, M), f = Math.min(.95, p.fb / 100), w = p.mix / 100; for (let k = 0; k < n; k++) { const i = this.i = (this.i + 1) & M, l = this.l[(i - d) & M], r = this.r[(i - d) & M]; this.a += (l - this.a) * .45; this.b += (r - this.b) * .45; this.l[i] = L[k] + (p.pp ? this.b : this.a) * f + 1e-20; this.r[i] = (p.pp ? 0 : R[k]) + (p.pp ? this.a : this.b) * f + 1e-20; L[k] += l * w; R[k] += r * w; } } }
class Chorus { constructor() { this.l = new Float32Array(8192); this.r = new Float32Array(8192); this.i = 0; this.t = 0; } run(L, R, n, p) { const w = p.mix / 100, dp = p.depth / 100 * 260; for (let k = 0; k < n; k++) { const i = this.i = (this.i + 1) & 8191; this.t += p.rate * 2 * Math.PI / SR; this.l[i] = L[k]; this.r[i] = R[k]; const rd = (b, d) => { const x = i - d, j = Math.floor(x), f = x - j; return b[j & 8191] * (1 - f) + b[(j + 1) & 8191] * f; }; const a = rd(this.l, 700 + dp * Math.sin(this.t)), b = rd(this.r, 900 + dp * Math.sin(this.t + 1.9)); L[k] = L[k] * (1 - w * .3) + a * w * .8; R[k] = R[k] * (1 - w * .3) + b * w * .8; } } }
class Dist { run(L, R, n, p) { const g = db(p.drive * .4), o = 1 / Math.tanh(Math.min(3, g * .5)) * .5, w = p.mix / 100; for (let i = 0; i < n; i++) { L[i] = L[i] * (1 - w) + Math.tanh(L[i] * g) * o * w; R[i] = R[i] * (1 - w) + Math.tanh(R[i] * g) * o * w; } } }
class Phone { constructor() { this.a = new Biquad(); this.b = new Biquad(); this.c = new Biquad(); this.d = new Biquad(); this.e = new Biquad(); } run(L, R, n, p) { const [lo, hi, dr, pk] = { phone: [350, 3200, 3, 1400], radio: [180, 5200, 5, 2200], mega: [500, 4200, 9, 1700], wall: [20, 480, 1, 200], water: [20, 620, 1, 420] }[p.kind] || [350, 3200, 3, 1400], w = p.mix / 100, l = L.slice(0, n), r = R.slice(0, n); for (let i = 0; i < n; i++) l[i] = r[i] = (l[i] + r[i]) * .5; this.a.set('hp', lo, .8).run(l, r, n); this.c.set('lp', hi, .8).run(l, r, n); this.d.set('lp', hi, .8).run(l, r, n); this.e.set('peak', pk, 1.1, dr > 1 ? 6 : 0).run(l, r, n); if (dr > 1) for (let i = 0; i < n; i++) l[i] = r[i] = Math.tanh(l[i] * dr) / Math.tanh(dr) * .55; for (let i = 0; i < n; i++) { L[i] = L[i] * (1 - w) + l[i] * w; R[i] = R[i] * (1 - w) + r[i] * w; } } }
class Width { run(L, R, n, p) { const w = p.w / 100; for (let i = 0; i < n; i++) { const m = (L[i] + R[i]) * .5, s = (L[i] - R[i]) * .5 * w; L[i] = m + s; R[i] = m - s; } } }
class Trem { constructor() { this.t = 0; } run(L, R, n, p) { const d = p.depth / 100; for (let i = 0; i < n; i++) { this.t += p.rate * 2 * Math.PI / SR; const s = Math.sin(this.t), a = 1 - d * (.5 + .5 * s), b = p.pan ? 1 - d * (.5 - .5 * s) : a; L[i] *= a; R[i] *= b; } } }

const N = (l, d, a, b, u) => [l, 'n', d, a, b, u], O = (l, d, L) => [l, 'o', d, L], B = (l, d = false) => [l, 'b', d];
/** 소리 효과. 항목 적는 법은 fxdefs.js와 같다 */
export const AFX = {
  comp: { name: '컴프레서', cat: '크기', make: Comp, p: { thr: N('기준', -20, -60, 0, 'dB'), ratio: N('비율', 3, 1, 20, ':1'), att: N('반응', 8, .1, 200, 'ms'), rel: N('풀림', 140, 10, 1500, 'ms'), gain: N('올리기', 4, -12, 30, 'dB') } },
  limit: { name: '리미터', cat: '크기', make: Limit, lag: 240, p: { ceil: N('최대', -1, -24, 0, 'dB') } }, gate: { name: '노이즈 게이트', cat: '크기', make: Gate, p: { thr: N('기준', -45, -80, 0, 'dB'), rel: N('닫힘', 150, 10, 1500, 'ms'), range: N('줄이는 양', 60, 3, 90, 'dB') } },
  deess: { name: '치찰음 줄이기', cat: '목소리', make: Deess, p: { amt: N('양', 50, 0, 100) } }, phone: { name: '전화기와 라디오', cat: '목소리', make: Phone, p: { kind: O('모양', 'phone', [['phone', '전화기'], ['radio', '라디오'], ['mega', '확성기'], ['wall', '벽 너머'], ['water', '물속']]), mix: N('섞기', 100, 0, 100, '%') } },
  filter: { name: '저음·고음 자르기', cat: '음색', make: Filter, p: { lo: N('아래 자르기', 80, 20, 8000, 'Hz'), hi: N('위 자르기', 20000, 200, 20000, 'Hz') } }, dist: { name: '디스토션', cat: '음색', make: Dist, p: { drive: N('세기', 40, 0, 100), mix: N('섞기', 100, 0, 100, '%') } },
  reverb: { name: '공간 울림', cat: '공간', make: Reverb, p: { kind: O('공간', 'room', [['small', '작은 방'], ['room', '방'], ['hall', '공연장'], ['church', '성당'], ['plate', '금속판']]), size: N('크기', 50, 0, 100), mix: N('섞기', 25, 0, 100, '%') } }, echo: { name: '메아리', cat: '공간', make: Echo, p: { time: N('간격', 320, 10, 2500, 'ms'), fb: N('되풀이', 35, 0, 95, '%'), mix: N('섞기', 35, 0, 100, '%'), pp: B('좌우로 번갈아') } },
  chorus: { name: '코러스', cat: '움직임', make: Chorus, p: { rate: N('빠르기', .8, .05, 8, 'Hz'), depth: N('깊이', 50, 0, 100), mix: N('섞기', 50, 0, 100, '%') } }, trem: { name: '떨림', cat: '움직임', make: Trem, p: { rate: N('빠르기', 5, .1, 20, 'Hz'), depth: N('깊이', 60, 0, 100), pan: B('좌우로 흔들기') } }, width: { name: '스테레오 폭', cat: '공간', make: Width, p: { w: N('폭', 140, 0, 300, '%') } },
};
for (const k in AFX) AFX[k].id = k;
export const AFX_CATS = ['목소리', '크기', '음색', '공간', '움직임'];

/** 클립의 소리 향상: 웅웅거림 없애기, 이퀄라이저, 고른 음량 */
export class Polish {
  constructor() { this.hum = []; this.eq = new Eq(); this.lev = new Comp(); this.hp = new Biquad(); }
  run(L, R, n, a) {
    if (a.hum) { const f = a.hum === 50 ? 50 : 60; for (let i = 0; i < 5; i++) (this.hum[i] ||= new Biquad()).set('notch', f * (i + 1), 18).run(L, R, n); }
    if (a.eq?.length === 10) this.eq.run(L, R, n, a.eq); if (a.loud > 0) { const k = a.loud / 100; this.lev.run(L, R, n, { thr: -14 - 20 * k, ratio: 1.6 + 3.4 * (a.uni ?? 50) / 100 * (0.5 + k), att: 6, rel: 180, gain: 2 + 12 * k, knee: 10 }); for (let i = 0; i < n; i++) { L[i] = soft(L[i]); R[i] = soft(R[i]); } }
  }
}
const soft = x => { const a = Math.abs(x); return a < .8 ? x : Math.sign(x) * (.8 + .19 * Math.tanh((a - .8) / .19)); };

/** 길이만 바꾸고 음높이는 지키는 이어 붙이기. pos(k)는 결과의 k번째 표본이 원본의 어디인지, read(a, n, L, R)는 원본 읽기 */
export class Wsola {
  constructor() { this.N = 2048; this.H = 1024; this.w = new Float32Array(2048); for (let i = 0; i < 2048; i++) this.w[i] = .5 - .5 * Math.cos(2 * Math.PI * (i + .5) / 2048); this.next = null; this.L = new Float32Array(2048); this.R = new Float32Array(2048); this.tl = new Float32Array(1024); this.tr = new Float32Array(1024); this.a = new Float32Array(6144); this.b = new Float32Array(6144); }
  /** 결과의 [c, c+n)을 만든다 */
  run(c, n, pos, read, L, R) {
    const { H } = this; let g = Math.floor(c / H); if (this.grid !== g || this.at !== c) { if (!(this.at === c && this.have === g)) { this.prev = null; this.tl.fill(0); this.tr.fill(0); this.grain(g - 1, pos, read); this.grain(g, pos, read); } }
    for (let i = 0; i < n;) { g = Math.floor((c + i) / H); if (this.have !== g) this.grain(g, pos, read); const o = c + i - g * H, m = Math.min(n - i, H - o); L.set(this.ol.subarray(o, o + m), i); R.set(this.or.subarray(o, o + m), i); i += m; } this.at = c + n; this.grid = Math.floor((c + n) / H);
  }
  /** g번째 칸(길이 H)을 만든다. 앞 조각의 뒷부분과 새 조각의 앞부분을 겹친다 */
  grain(g, pos, read) {
    const { N, H, w, L, R } = this, p = pos(g * H), v = pos(g * H + H) - p, dir = v < 0 ? -1 : 1; let at = Math.round(p); const S = 480; this.ol ||= new Float32Array(H); this.or ||= new Float32Array(H);
    if (Math.abs(v) < H * .02) { L.fill(0); R.fill(0); this.prev = null; }
    else {
      if (this.prev && this.prev.dir === dir) { const want = this.prev.at + dir * H; if (Math.abs(want - at) > 2) { const T = 1024, A = this.a, B = this.b; read(dir > 0 ? want : want - T + 1, T, A, B); const ref = new Float32Array(T / 4); for (let i = 0; i < T / 4; i++) { const j = dir > 0 ? i * 4 : T - 1 - i * 4; ref[i] = A[j] + B[j]; } const len = T + 2 * S, C = this.a, D = this.b; read(dir > 0 ? at - S : at - S - T + 1, len, C, D); let best = -Infinity, bo = 0; const score = o => { let s = 0, e = 1e-9; for (let i = 0; i < T / 4; i++) { const j = dir > 0 ? o + S + i * 4 : o + S + T - 1 - i * 4, x = C[j] + D[j]; s += x * ref[i]; e += x * x; } return s / Math.sqrt(e) - Math.abs(o) * 1e-6; }; for (let o = -S; o <= S; o += 6) { const s = score(o); if (s > best) { best = s; bo = o; } } const c0 = bo; for (let o = Math.max(-S, c0 - 5); o <= Math.min(S, c0 + 5); o++) { const s = score(o); if (s > best) { best = s; bo = o; } } at += bo; } else at = want; }
      if (dir > 0) read(at, N, L, R); else { read(at - N + 1, N, L, R); L.reverse(); R.reverse(); } this.prev = { at, dir };
    }
    const { ol, or, tl, tr } = this; for (let i = 0; i < H; i++) { ol[i] = tl[i] + L[i] * w[i]; or[i] = tr[i] + R[i] * w[i]; tl[i] = L[i + H] * w[i + H]; tr[i] = R[i + H] * w[i + H]; } this.have = g;
  }
}

/** 음량 재기(ITU-R BS.1770). whole()은 전체 LUFS, short()는 최근 3초 */
export class Loudness {
  constructor() { this.a = new Biquad(); this.b = new Biquad(); this.a.c = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, .73248077421585]; this.b.c = [1, -2, 1, -1.99004745483398, .99007225036621]; this.n = 0; this.e = 0; this.B = []; this.peak = 0; }
  run(L, R, n) { const l = L.slice(0, n), r = R.slice(0, n); for (let i = 0; i < n; i++) { const p = Math.max(Math.abs(l[i]), Math.abs(r[i])); if (p > this.peak) this.peak = p; } this.a.run(l, r, n); this.b.run(l, r, n); for (let i = 0; i < n; i++) { this.e += l[i] * l[i] + r[i] * r[i]; if (++this.n === 4800) { this.B.push(this.e / 4800); this.e = 0; this.n = 0; } } }
  gate() { const Q = []; for (let i = 3; i < this.B.length; i++) Q.push((this.B[i] + this.B[i - 1] + this.B[i - 2] + this.B[i - 3]) / 4); return Q; }
  whole() { const lu = x => x > 0 ? -.691 + 10 * Math.log10(x) : -Infinity, mean = Q => Q.reduce((s, x) => s + x, 0) / Q.length; let Q = this.gate().filter(x => lu(x) > -70); if (!Q.length) return -Infinity; const t = lu(mean(Q)) - 10; Q = Q.filter(x => lu(x) > t); return Q.length ? lu(mean(Q)) : -Infinity; }
  short() { const Q = this.B.slice(-30); return Q.length ? -.691 + 10 * Math.log10(Q.reduce((s, x) => s + x, 0) / Q.length || 1e-12) : -Infinity; }
}

/** 고속 푸리에 변환(제자리, 길이는 2의 거듭제곱) */
export class FFT {
  constructor(n) { this.n = n; this.c = new Float32Array(n / 2); this.s = new Float32Array(n / 2); for (let i = 0; i < n / 2; i++) { this.c[i] = Math.cos(2 * Math.PI * i / n); this.s[i] = -Math.sin(2 * Math.PI * i / n); } this.r = new Uint32Array(n); const b = Math.log2(n); for (let i = 0; i < n; i++) { let x = 0; for (let j = 0; j < b; j++) if (i >> j & 1) x |= 1 << (b - 1 - j); this.r[i] = x; } }
  run(re, im) { const { n, c, s, r } = this; for (let i = 0; i < n; i++) { const j = r[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } } for (let z = 2; z <= n; z <<= 1) { const h = z >> 1, st = n / z; for (let i = 0; i < n; i += z) for (let j = 0, k = 0; j < h; j++, k += st) { const a = i + j, b = a + h, x = re[b] * c[k] - im[b] * s[k], y = re[b] * s[k] + im[b] * c[k]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } } }
}
export const hann = n => Float32Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n));
