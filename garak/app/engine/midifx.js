// MIDI 효과. 악기에 닿기 전의 음을 바꾼다. 하나마다 on, off를 받고 send로 다음에 넘긴다.
import { SCALES, ROOTS, snapTo, RATES } from './fx.js';
import { rng, clamp } from './dsp.js';

const N = (k, name, min, max, def, unit = '', o = {}) => ({ k, name, min, max, def, unit, ...o }), PICK = (k, name, def, opts) => ({ k, name, t: 'pick', def, opts }), BOOL = (k, name, def = false) => ({ k, name, t: 'bool', def });
class Base {
  constructor(sr) { this.sr = sr; this.Q = []; this.next = null; }
  set(p) { this.p = p; } reset() { this.Q.length = 0; }
  send(on, p, v, o) { if (p >= 0 && p < 128) this.next(on, p, clamp(Math.round(v), 1, 127), o); }
  later(d, on, p, v) { this.Q.push({ d, on, p, v }); }
  tick(n) { if (!this.Q.length) return; const k = []; for (const e of this.Q) if (e.d < n) this.send(e.on, e.p, e.v, Math.max(0, e.d | 0)); else { e.d -= n; k.push(e); } this.Q = k; }
}
class Arp extends Base {
  constructor(sr) { super(sr); this.held = []; this.i = 0; this.r = rng(77); this.play = []; }
  reset() { super.reset(); this.held = []; this.i = 0; this.play = []; }
  on(p, v) { if (this.p.hold && this.rel) { this.held = []; this.rel = false; } if (!this.held.length) { this.i = 0; this.first = true; } if (!this.held.some(h => h.p === p)) this.held.push({ p, v }); this.down = (this.down || 0) + 1; }
  off(p) { this.down = Math.max(0, (this.down || 0) - 1); if (this.p.hold) { if (!this.down) this.rel = true; } else this.held = this.held.filter(h => h.p !== p); }
  tick(n, c) {
    super.tick(n, c); const q = this.p, step = +q.rate, b0 = c.beat, b1 = c.beat + n / c.spb; if (!this.held.length) return;
    let k = Math.ceil(b0 / step - 1e-9); if (this.first && !c.playing) { this.first = false; this.fire(0, c, step); this.lastk = k; return; } this.first = false;
    for (; k * step < b1 + step; k++) { const at = k * step + (k & 1 ? step * q.swing / 100 * .66 : 0); if (at >= b1) break; if (at >= b0 - 1e-9 && k !== this.lastk) { this.lastk = k; this.fire(Math.max(0, Math.round((at - b0) * c.spb)), c, step); } }
  }
  fire(o, c, step) {
    const q = this.p; let S = [...this.held]; if (q.mode !== 'played') S.sort((a, b) => a.p - b.p); let A = []; for (let k = 0; k < q.oct; k++) for (const s of S) A.push({ p: s.p + 12 * k, v: s.v }); const L = A.length, len = Math.max(48, step * c.spb * q.gate / 100), go = s => { this.send(1, s.p, q.vel ? q.velv : s.v, Math.min(o, 127)); this.later(o + len, 0, s.p, 0); };
    if (q.mode === 'chord') { S.forEach(go); return; } let i = this.i++; if (q.mode === 'down') i = L - 1 - i % L; else if (q.mode === 'updown') { const m = Math.max(1, L * 2 - 2); i %= m; if (i >= L) i = m - i; } else if (q.mode === 'rand') i = Math.floor(this.r() * L); else i %= L; go(A[i]);
  }
}
class Chord extends Base { constructor(sr) { super(sr); this.m = new Map(); } reset() { super.reset(); this.m.clear(); } on(p, v, o) { const q = this.p, iv = q.type === 'scale' ? this.tri(p) : q.type.split('.').map(Number), ps = [...new Set(iv.map(x => p + x))]; this.off(p, o); this.m.set(p, ps); ps.forEach((x, i) => { const d = i * q.strum / 1000 * this.sr; if (d < 1) this.send(1, x, v, o); else this.later(o + d, 1, x, v); }); } tri(p) { const q = this.p, S = SCALES[q.scale][1], b = snapTo(p, +q.root, q.scale), d = ((b - q.root) % 12 + 12) % 12, i = S.indexOf(d), at = k => S[k % S.length] + 12 * Math.floor(k / S.length), r = at(i); return [0, 2, 4, ...(q.seven ? [6] : [])].map(k => at(i + k) - r + (b - p)); } off(p, o) { for (const x of this.m.get(p) || []) { this.Q = this.Q.filter(e => !(e.on && e.p === x)); this.send(0, x, 0, o); } this.m.delete(p); } }
class Trans extends Base { constructor(sr) { super(sr); this.m = new Map(); } reset() { super.reset(); this.m.clear(); } on(p, v, o) { const q = this.p; let x = p + q.semi; if (q.scale !== 'chromatic') x = snapTo(x, +q.root, q.scale); this.m.set(p, x); this.send(1, x, v, o); } off(p, o) { this.send(0, this.m.get(p) ?? p, 0, o); this.m.delete(p); } }
class Vel extends Base { on(p, v, o) { const q = this.p; let x = v / 127; x = Math.pow(x, Math.pow(2, -q.curve / 50)); x = q.lo / 127 + x * (q.hi - q.lo) / 127; if (q.fix) x = q.fixv / 127; this.send(1, p, clamp(x * 127 + q.add, 1, 127), o); } off(p, o) { this.send(0, p, 0, o); } }
class Human extends Base { constructor(sr) { super(sr); this.r = rng(5); } on(p, v, o) { const q = this.p; if (this.r() * 100 >= q.prob) return; this.later(o + this.r() * q.time / 1000 * this.sr, 1, p, clamp(v + (this.r() - .5) * 2 * q.vel, 1, 127)); } off(p, o) { this.later(o + this.p.time / 1000 * this.sr + 1, 0, p, 0); } }
class Repeat extends Base { on(p, v, o) { this.send(1, p, v, o); this.a = (this.a || new Map()).set(p, { v, n: 0 }); } off(p, o) { const q = this.p; this.send(0, p, 0, o); if (q.mode === 'echo' && this.a?.has(p)) { const { v } = this.a.get(p); let x = v, t = p; for (let k = 1; k <= q.n; k++) { x *= q.decay / 100; t += q.tr; if (x < 2) break; const d = k * +q.rate * (this.spb || 24000); this.later(o + d, 1, t, x); this.later(o + d + (this.spb || 24000) * +q.rate * .5, 0, t, 0); } } this.a?.delete(p); } tick(n, c) { this.spb = c.spb; super.tick(n, c); if (this.p.mode === 'roll' && this.a?.size) { const s = +this.p.rate, k = Math.ceil(c.beat / s - 1e-9), at = k * s; if (at < c.beat + n / c.spb && k !== this.k) { this.k = k; const o = Math.max(0, Math.round((at - c.beat) * c.spb)); for (const [p, a] of this.a) if (a.n++) { this.send(0, p, 0, o); this.send(1, p, a.v, o); } } } } reset() { super.reset(); this.a?.clear(); } }

const SC = Object.entries(SCALES).map(([k, v]) => [k, v[0]]), RT = ROOTS.map((n, i) => [String(i), n]);
export const MFX = {
  arp: { name: '아르페지에이터', make: Arp, params: [PICK('rate', '박자', '0.25', RATES), PICK('mode', '순서', 'up', [['up', '위로'], ['down', '아래로'], ['updown', '오르내리기'], ['rand', '무작위'], ['played', '누른 순서'], ['chord', '화음 그대로']]), N('oct', '옥타브 폭', 1, 4, 1, '', { step: 1 }), N('gate', '음 길이', 5, 200, 70, '%'), N('swing', '스윙', 0, 100, 0, '%'), BOOL('hold', '손 떼도 계속'), BOOL('vel', '세기 고정'), N('velv', '고정 세기', 1, 127, 100, '', { step: 1 })] },
  chord: { name: '한 음으로 화음', make: Chord, params: [PICK('type', '화음', 'scale', [['scale', '음계에 맞춰'], ['0.4.7', '장3화음'], ['0.3.7', '단3화음'], ['0.4.7.11', '장7화음'], ['0.3.7.10', '단7화음'], ['0.4.7.10', '속7화음'], ['0.7', '파워 코드'], ['0.7.12', '파워 코드+옥타브'], ['0.12', '옥타브'], ['0.5.7', '서스 4'], ['0.4.7.14', '애드 9']]), PICK('root', '으뜸음', '0', RT), PICK('scale', '음계', 'major', SC), BOOL('seven', '7화음까지'), N('strum', '훑기', 0, 120, 0, 'ms')] },
  trans: { name: '음 옮기기·음계 맞춤', make: Trans, params: [N('semi', '반음', -24, 24, 0, '', { step: 1 }), PICK('root', '으뜸음', '0', RT), PICK('scale', '음계', 'chromatic', SC)] },
  vel: { name: '세기 다듬기', make: Vel, params: [N('curve', '곡선', -100, 100, 0), N('add', '더하기', -60, 60, 0, '', { step: 1 }), N('lo', '최소', 1, 127, 1, '', { step: 1 }), N('hi', '최대', 1, 127, 127, '', { step: 1 }), BOOL('fix', '고정'), N('fixv', '고정 세기', 1, 127, 100, '', { step: 1 })] },
  human: { name: '사람처럼 흔들기', make: Human, params: [N('time', '때', 0, 60, 10, 'ms'), N('vel', '세기', 0, 40, 10), N('prob', '나올 확률', 0, 100, 100, '%')] },
  repeat: { name: '되풀이·메아리', make: Repeat, params: [PICK('mode', '방식', 'echo', [['echo', '메아리'], ['roll', '누르는 동안 굴리기']]), PICK('rate', '박자', '0.5', RATES), N('n', '횟수', 1, 16, 4, '', { step: 1 }), N('decay', '남는 세기', 10, 100, 70, '%'), N('tr', '번마다 옮기기', -12, 12, 0, '반음', { step: 1 })] },
};
