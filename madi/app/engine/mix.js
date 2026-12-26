// 소리 섞기. 어떤 구간에 소리가 나는 클립을 모두 찾아 원본을 읽고, 다듬고, 크기를 곱해 더한다.
// 자리는 모두 48kHz 표본 번호로 적는다. 1표본은 14,700flick이라 시간과 딱 맞는다.
// 재생과 내보내기가 같은 코드를 쓰므로 들은 그대로 파일이 된다.

import { sounds } from '../model/eval.js';
import { layout } from '../model/seq.js';
import { toSrc } from '../model/speed.js';
import { val } from '../model/keys.js';
import { SEC } from '../model/time.js';
import { roleOf } from '../model/roles.js';
import { RATE, BLOCK, fileOf, resample } from './media.js';
import { AFX, Polish, Wsola, db } from './dsp.js';
import { defaults } from './fxdefs.js';

export const PER = SEC / RATE;                                             // 표본 하나의 길이(flick)
const PRE = 2400, STEP = 32, CUT = 144, MAXN = 8192, H = Math.PI / 2;      // 앞서 돌려 두는 길이, 크기를 계산하는 간격, 딸깍 막기(3ms)

/** 잡음 제거(RNNoise). 480개씩 처리하므로 그만큼 소리가 늦는다. 늦는 양은 lag에 적어 두고 앞당겨 읽는다 */
let rn = null, rnJob = null;
export const nrReady = () => rn ? null : rnJob ||= import('../vendor/rnnoise.js').then(m => m.Rnnoise.load()).then(r => { rn = r; });
const NR = 480 + 480;
class Quiet {
  constructor() { this.s = []; this.n = 0; this.i = [new Float32Array(480), new Float32Array(480)]; this.o = [new Float32Array(480), new Float32Array(480)]; this.d = [new Float32Array(480), new Float32Array(480)]; this.f = new Float32Array(480); }
  run(L, R, n, amt) { const wet = Math.min(1, amt / 100), dry = 1 - wet; for (let k = 0; k < n; k++) { const j = this.n; this.i[0][j] = L[k]; this.i[1][j] = R[k]; L[k] = this.o[0][j]; R[k] = this.o[1][j]; if (++this.n === 480) { this.n = 0; let mono = true; for (let q = 0; q < 480; q += 7) if (Math.abs(this.i[0][q] - this.i[1][q]) > 1e-5) { mono = false; break; } for (let c = 0; c < 2; c++) { if (c && mono) { this.o[1].set(this.o[0]); this.d[1].set(this.i[0]); break; } const x = this.i[c], o = this.o[c], f = this.f, D = this.d[c]; for (let q = 0; q < 480; q++) f[q] = x[q] * 32768; (this.s[c] ||= rn.createDenoiseState()).processFrame(f); for (let q = 0; q < 480; q++) o[q] = f[q] / 32768 * wet + D[q] * dry; D.set(x); } } } }
  close() { for (const s of this.s) s?.destroy(); this.s = []; }
}

/** 컴파운드 클립(또는 타임라인 전체)의 소리. 0.5초 묶음으로 섞어 두고 파일의 소리처럼 읽는다 */
export class Sub {
  constructor(mx, S, lib, key) { Object.assign(this, { mx, S, lib, key, rev: mx.rev }); this.map = new Map(); this.q = Promise.resolve(); this.len = Math.ceil(layout(S).end / PER); }
  has(a, b) { for (let i = Math.floor(a / BLOCK); i <= Math.floor((b - 1) / BLOCK); i++) if (i >= 0 && i * BLOCK < this.len && !this.map.has(i)) return false; return true; }
  load(a, b) { if (this.has(a, b)) return null; return this.q = this.q.catch(() => {}).then(async () => { const lo = Math.max(0, Math.floor(a / BLOCK)), hi = Math.min(Math.floor((b - 1) / BLOCK), Math.floor((this.len - 1) / BLOCK)); for (let i = lo; i <= hi; i++) { if (this.map.has(i)) continue; await this.mx.load(this.S, this.lib, i * BLOCK, (i + 1) * BLOCK, this.key); const L = new Float32Array(BLOCK), R = new Float32Array(BLOCK); for (let o = 0; o < BLOCK; o += 4000) this.mx.mix(this.S, this.lib, i * BLOCK + o, 4000, L.subarray(o, o + 4000), R.subarray(o, o + 4000), this.key); this.map.set(i, [L, R]); } for (const k of this.map.keys()) { if (this.map.size <= 120) break; if (k < lo || k > hi) this.map.delete(k); } }); }
  read(a, n, L, R) { for (let i = 0; i < n;) { const p = a + i, b = Math.floor(p / BLOCK), o = p - b * BLOCK, m = Math.min(n - i, BLOCK - o), B = this.map.get(b); if (B) { L.set(B[0].subarray(o, o + m), i); R.set(B[1].subarray(o, o + m), i); } else { L.fill(0, i, i + m); R.fill(0, i, i + m); } i += m; } }
}

export class Mixer {
  constructor({ open } = {}) { this.open = open || (m => fileOf(m).sound()); this.st = new Map(); this.subs = new WeakMap(); this.tick = 0; this.rev = 0; this.off = new Set(); this.solo = new Set(); this.errors = new Map(); this.l = new Float32Array(MAXN); this.r = new Float32Array(MAXN); this.x = new Float32Array(MAXN * 12); this.y = new Float32Array(MAXN * 12); }
  /** 끈 역할과 홀로 듣는 클립 */
  roles(off = [], solo = []) { this.off = new Set(off); this.solo = new Set(solo); this.rev++; }
  silent(it, lib, top) { return !!it.a?.mute || this.off.has(roleOf(it, lib, 'a')) || (top && this.solo.size > 0 && !this.solo.has(it.id)); }
  src(it, lib) {
    if (it.comp) { const S = lib.clips[it.comp]; return S ? this.sub(S, lib, 'c' + it.comp + '/') : null; }
    const m = lib.media[it.media]; if (!m || m.gone || m.audio?.ok === false || this.errors.has(m.id)) return null; const s = this.open(m); s.mid ||= m.id; return s;
  }
  sub(S, lib, key) { let c = this.subs.get(S); if (!c || c.lib.media !== lib.media || c.lib.clips !== lib.clips || c.rev !== this.rev) this.subs.set(S, c = new Sub(this, S, lib, key)); return c; }
  lag(it) { let n = it.a?.nr > 0 ? NR : 0; for (const f of it.afx || []) if (!f.off) n += AFX[f.kind]?.lag || 0; return n; }
  /** 타임라인의 [a, b)에 필요한 원본 표본의 범위 */
  span(e, a, b) {
    const it = e.it; if (!it.ret) { const o = Math.round((it.start - e.abs) / PER); return [a + o, b + o]; } let lo = Infinity, hi = -Infinity; const f = i => { const p = toSrc(it, it.start + i * PER - e.abs) / PER; if (p < lo) lo = p; if (p > hi) hi = p; }; for (let k = 0; k <= 24; k++) f(a + (b - a) * k / 24); let p = 0; for (const s of it.ret.seg) { p += s.d; const i = (p - it.start + e.abs) / PER; if (i > a && i < b) f(i); } return [Math.floor(lo) - 4200, Math.ceil(hi) + 4200];
  }
  *parts(S, lib, a, b, key) { for (const e of sounds(S, lib)) { if (e.from >= b * PER) break; if (e.to <= a * PER || this.silent(e.it, lib, key === '' || key === 'r/')) continue; const s = this.src(e.it, lib); if (!s) continue; const g = this.lag(e.it), i0 = Math.max(a, Math.ceil(e.from / PER)), i1 = Math.min(b, Math.ceil(e.to / PER)), old = this.st.get(key + e.it.id); yield [s, ...this.span(e, i0 - (old?.next === i0 ? 0 : PRE), i1 + g), e]; } }
  /** 그 구간의 원본이 모두 풀려 있는지 */
  ready(S, lib, a, b, key = '') { for (const [s, x, y, e] of this.parts(S, lib, a, b, key)) if (!s.has(x, y) || (e.it.a?.nr > 0 && !rn)) return false; return true; }
  async load(S, lib, a, b, key = '') { const J = []; for (const [s, x, y, e] of this.parts(S, lib, a, b, key)) { if (e.it.a?.nr > 0 && !rn) J.push(nrReady()); if (!s.has(x, y)) J.push(Promise.resolve(s.load(x, y)).catch(err => { this.errors.set(s.mid, err); this.onError?.(lib.media[s.mid], err); })); } await Promise.all(J); }
  /** 표본 a부터 n개를 섞는다 */
  mix(S, lib, a, n, L, R, key = '') {
    L.fill(0, 0, n); R.fill(0, 0, n); const t0 = a * PER, t1 = (a + n) * PER; this.tick++; for (const e of sounds(S, lib)) { if (e.from >= t1) break; if (e.to <= t0 || this.silent(e.it, lib, key === '' || key === 'r/')) continue; const s = this.src(e.it, lib); if (s) this.one(e, s, a, n, L, R, key); }
    if (this.tick % 512 === 0) for (const [k, s] of this.st) if (s.tick < this.tick - 1500) { s.nr?.close(); this.st.delete(k); }
  }
  one(e, src, a, n, L, R, key) {
    const it = e.it, i0 = Math.max(a, Math.ceil(e.from / PER)), i1 = Math.min(a + n, Math.ceil(e.to / PER)), m = i1 - i0; if (m <= 0) return; const l = this.l, r = this.r, A = it.a || {}, fx = (it.afx || []).filter(f => !f.off && AFX[f.kind]), need = A.nr > 0 || A.hum || A.eq || A.loud > 0 || fx.length, k = key + it.id; let s = this.st.get(k); if (!s) this.st.set(k, s = { fx: new Map() }); s.tick = this.tick;
    const g = this.lag(it), sig = (A.nr > 0) + '|' + fx.map(f => f.id + f.kind); if (need && (s.next !== i0 || s.sig !== sig)) { s.nr?.close(); s.nr = null; s.fx.clear(); s.pol = null; s.sig = sig; for (let p = i0 + g - PRE; p < i0 + g; p += 1200) { this.read(e, src, p, 1200, l, r, s); this.shape(s, A, fx, l, r, 1200, it, e, p - g); } }
    this.read(e, src, i0 + g, m, l, r, s); if (need) this.shape(s, A, fx, l, r, m, it, e, i0); s.next = i1;
    // 크기, 좌우, 페이드. 32표본마다 계산해 사이를 곧게 잇는다. 칸은 타임라인 자리로 정해, 어디서 끊어 섞어도 값이 같다
    const o = i0 - a; let q = Math.floor(i0 / STEP) * STEP, [gl, gr] = this.gain(e, A, q); while (q < i1) { const [hl, hr] = this.gain(e, A, q + STEP), dl = (hl - gl) / STEP, dr = (hr - gr) / STEP, u = Math.max(q, i0), v = Math.min(q + STEP, i1); for (let i = u; i < v; i++) { const j = i - i0, x = i - q; L[o + j] += l[j] * (gl + dl * x); R[o + j] += r[j] * (gr + dr * x); } gl = hl; gr = hr; q += STEP; }
  }
  gain(e, A, i) {
    const it = e.it, t = i * PER, lt = it.start + t - e.abs; let g = db(val(A.vol, lt, 0)); const f = x => x <= 0 ? 0 : x >= 1 ? 1 : Math.sin(x * H); if (A.fi) g *= f((t - e.from) / A.fi); if (A.fo) g *= f((e.to - t) / A.fo); if (e.xin) g *= f((t - e.xin[0]) / (e.xin[1] - e.xin[0])); if (e.xout) g *= f((e.xout[1] - t) / (e.xout[1] - e.xout[0])); if (e.cutL && !e.xin) g *= Math.min(1, Math.max(0, (t - e.from) / (CUT * PER))); if (e.cutR && !e.xout) g *= Math.min(1, Math.max(0, (e.to - t) / (CUT * PER)));
    const p = val(A.pan, lt, 0) / 100; return p ? [g * (p > 0 ? Math.cos(p * H) : 1), g * (p < 0 ? Math.cos(-p * H) : 1)] : [g, g];
  }
  /** 클립의 소리를 타임라인 자리 i부터 n개 읽는다. 속도를 바꾼 클립은 늘이거나 줄여서 읽는다 */
  read(e, src, i, n, l, r, s) {
    const it = e.it; if (!it.ret) src.read(i + Math.round((it.start - e.abs) / PER), n, l, r);
    else { const pos = k => toSrc(it, it.start + k * PER - e.abs) / PER; if (it.ret.pitch !== false) (s.ws ||= new Wsola()).run(i, n, pos, (a, c, x, y) => src.read(a, c, x, y), l, r); else this.vary(src, pos, i, n, l, r); }
    const c = it.a?.ch; if (c) for (let k = 0; k < n; k++) { const a = l[k], b = r[k]; if (c === 'left') r[k] = a; else if (c === 'right') l[k] = b; else if (c === 'mono') l[k] = r[k] = (a + b) * .5; else if (c === 'swap') { l[k] = b; r[k] = a; } }
  }
  /** 테이프처럼: 빨라지면 음도 높아진다 */
  vary(src, pos, i, n, l, r) { for (let k = 0; k < n; k += 256) { const m = Math.min(256, n - k), p = pos(i + k), st = (pos(i + k + m) - p) / m; if (Math.abs(st) < .02) { l.fill(0, k, k + m); r.fill(0, k, k + m); continue; } const lo = Math.floor(Math.min(p, p + st * m)) - 40, len = Math.min(this.x.length, Math.ceil(Math.abs(st) * m) + 82); src.read(lo, len, this.x, this.y); resample(this.x.subarray(0, len), l.subarray(k, k + m), p - lo, st, m); resample(this.y.subarray(0, len), r.subarray(k, k + m), p - lo, st, m); } }
  shape(s, A, fx, l, r, n, it, e, i) {
    if (A.nr > 0 && rn) (s.nr ||= new Quiet()).run(l, r, n, A.nr); if (A.hum || A.eq || A.loud > 0) (s.pol ||= new Polish()).run(l, r, n, A); const lt = it.start + i * PER - e.abs;
    for (const f of fx) { let x = s.fx.get(f.id); if (!x) s.fx.set(f.id, x = { m: new AFX[f.kind].make(), d: defaults(AFX[f.kind]) }); const p = { ...x.d }; for (const k in f.p || {}) p[k] = val(f.p[k], lt); x.m.run(l, r, n, p); }
  }
}
