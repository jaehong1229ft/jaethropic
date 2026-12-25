// 믹서와 재생기. 오디오 워크릿(실시간), 워커(파일로 내보내기), 노드(시험)에서 똑같이 돈다.
//
// 곡은 트랙마다 strip 하나로 미리 풀어서 받는다(compile.js). 여기서 시간은 모두 48kHz 표본 수다.
//   strip = { id, kind, vol(dB), pan(-1~1), hush, inst:{type,p}, zones, mfx, fx:[{id,type,on,p,sc}], out, sends:[{to,vol,pre}],
//             notes:[{t,d,p,v}], cc:[{t,k,v}], clips:[{t,n,a,off,rate,g,fi,fo,cf}], auto:[{to,pts:[[t,v]…],step}], cells:{id:{n,notes,cc,clips}}, mon, drum }
// 표본 하나도 어긋나지 않게, 되풀이 끝과 음이 시작하는 자리에서 계산 묶음을 자른다.

import { FX } from './fx.js';
import { INST } from './inst.js';
import { MFX } from './midifx.js';
import { gain, clamp, Loudness, TAU } from './dsp.js';

export const HEAD = 16, SLOTS = 256, RING = 16384, SHARED = HEAD * 8 + SLOTS * 8 + RING * 4 + 64;
const BIG = 128;

class Strip {
  constructor(id, sr) { this.id = id; this.sr = sr; this.L = new Float32Array(BIG); this.R = new Float32Array(BIG); this.pl = new Float32Array(BIG); this.pr = new Float32Array(BIG); this.notes = this.clips = this.cc = this.auto = []; this.cells = {}; this.sends = []; this.fx = []; this.mfx = []; this.on = []; this.ni = this.ci = 0; this.gl = this.gr = 0; this.fresh = true; this.vol = 0; this.pan = 0; this.pk = 0; this.pkr = 0; this.quiet = 1e9; this.nq = []; this.live = []; this.av = {}; this.cell = null; this.lat = 0; this.edges = []; }
}
/** 트랙마다 크기와 저·중·고음의 양을 더해 간다(AI가 듣는 대신 숫자로 읽을 때만 켠다) */
function tally(s, L, R, n, pk, sr) { const T = s.tal ||= { e: 0, lo: 0, mid: 0, hi: 0, pk: 0, l: 0, r: 0, z1: 0, z2: 0 }, k1 = 1 - Math.exp(-6.2832 * 200 / sr), k2 = 1 - Math.exp(-6.2832 * 3000 / sr); let { z1, z2 } = T; for (let i = 0; i < n; i++) { const m = (L[i] + R[i]) * .5; z1 += k1 * (m - z1); z2 += k2 * (m - z2); const mid = z2 - z1, hi = m - z2; T.lo += z1 * z1; T.mid += mid * mid; T.hi += hi * hi; T.l += L[i] * L[i]; T.r += R[i] * R[i]; } T.z1 = Math.abs(z1) < 1e-20 ? 0 : z1; T.z2 = Math.abs(z2) < 1e-20 ? 0 : z2; if (pk > T.pk) T.pk = pk; }

export class Core {
  constructor(sr = 48000, shared) {
    this.sr = sr; this.S = new Map(); this.A = new Map(); this.order = []; this.pos = 0; this.clk = 0; this.playing = false; this.rec = false; this.cycle = null; this.end = Infinity; this.tempo = [{ s: 0, b: 0, bpm: 120 }]; this.sig = [{ b: 0, len: 4, beat: 1, n: 4 }]; this.metro = { on: false, vol: -8 }; this.count = 0; this.ck = null; this.out = []; this.loud = new Loudness(sr); this.watch = null; this.wfx = null; this.nin = 0; this.c = { bpm: 120, beat: 0, spb: sr / 2, playing: false, sc: null };
    if (shared) { this.head = new Float64Array(shared, 0, HEAD); this.met = new Float32Array(shared, HEAD * 8, SLOTS * 2); this.ring = new Float32Array(shared, HEAD * 8 + SLOTS * 8, RING); }
  }
  post(m, t) { this.out.push([m, t]); }

  /* ── 받는 말 ── */
  msg(m) {
    switch (m.do) {
      case 'asset': this.A.set(m.id, m.ch); break; case 'drop': this.A.delete(m.id); break;
      case 'tempo': this.tempo = m.tempo; this.sig = m.sig; break;
      case 'strip': this.strip(m.s); break;
      case 'gone': { const s = this.S.get(m.id); if (s) { this.S.delete(m.id); this.route(); } break; }
      case 'set': { const s = this.S.get(m.id); if (s) this.tweak(s, m.to, m.v); break; }
      case 'play': this.turn = m.turn; if (m.pos != null) this.pos = m.pos; this.begin(m.count || 0); break;
      case 'stop': this.playing = false; this.count = 0; this.rec = false; for (const s of this.S.values()) { this.release(s); s.cell = s.nextCell = null; } this.post({ on: 'stop', turn: this.turn }); break;
      case 'seek': this.pos = m.pos; for (const s of this.S.values()) { this.release(s); this.point(s, true); } break;
      case 'cycle': this.cycle = m.on && m.b > m.a + 64 ? { a: m.a, b: m.b } : null; break;
      case 'end': this.end = m.at; break; case 'rec': this.rec = m.on; this.post({ on: 'rec', rec: m.on, pos: this.pos }); break;
      case 'metro': this.metro = m; break; case 'watch': this.watch = m.id; this.wfx = m.fx; break; case 'loudness': this.loud = new Loudness(this.sr); break;
      case 'note': { const s = this.S.get(m.id); if (s) s.live.push([m.on, m.p, m.v]); break; }
      case 'cc': { const s = this.S.get(m.id); if (s) s.live.push([m.k === 'bend' ? 2 : m.k === 'wheel' ? 3 : 4, 0, m.v]); break; }
      case 'panic': for (const s of this.S.values()) { s.on.length = 0; s.inst?.hush(); for (const f of s.mfx) f.reset(); for (const f of s.fx) f.reset?.(); } break;
      case 'cell': { const s = this.S.get(m.id); if (s) { s.nextCell = { id: m.cell, at: this.grid(m.q) }; } break; }
      case 'audition': this.aud = m.id ? { ch: this.A.get(m.id), i: 0, g: gain(m.vol ?? -3) } : null; break;
    }
  }
  /** strip을 새로 받는다. 울리고 있는 악기와 잔향은 그대로 두고 바뀐 것만 고친다 */
  strip(m) {
    let s = this.S.get(m.id); const fresh = !s; if (!s) this.S.set(m.id, s = new Strip(m.id, this.sr));
    for (const k of ['kind', 'slot', 'vol', 'pan', 'hush', 'mon', 'drum', 'name']) if (k in m) s[k] = m[k];
    if ('inst' in m) { if (!m.inst) s.inst = s.itype = null; else { if (s.itype !== m.inst.type) { s.inst = new INST[m.inst.type].make(this.sr); s.itype = m.inst.type; s.on.length = 0; } s.ip = { ...m.inst.p }; s.inst.set(s.ip); if (s.inst.zones) s.inst.zones(m.zones); } }
    if (m.mfx) { const old = new Map(s.mfx.map(f => [f.id, f])); s.mfx = m.mfx.filter(f => f.on && MFX[f.type]).map(f => { const o = old.get(f.id) || new MFX[f.type].make(this.sr); o.id = f.id; o.set(f.p); return o; }); for (const [id, o] of old) if (!s.mfx.includes(o)) { this.release(s); break; } const sink = (on, p, v, o) => s.nq.push([o, on, p, v]); s.mfx.forEach((f, i) => { const nx = s.mfx[i + 1]; f.next = nx ? (on, p, v, o) => on ? nx.on(p, v, o) : nx.off(p, o) : sink; }); }
    if (m.fx) { const old = new Map(s.fx.map(f => [f.id, f])); s.fx = m.fx.filter(f => FX[f.type]).map(f => { let o = old.get(f.id); if (!o || o.type !== f.type) { o = new FX[f.type].make(this.sr); o.type = f.type; o.id = f.id; } o.byp = !f.on; o.scid = f.sc || null; o.p = { ...f.p }; o.set(o.p); return o; }); s.quiet = 0; }
    if (m.out !== undefined || m.sends || m.fx || fresh) { if (m.out !== undefined) s.outId = m.out; if (m.sends) s.sends = m.sends.map(x => ({ ...x, g: s.sends.find(y => y.to === x.to)?.g ?? gain(x.vol) })); this.dirty = true; }
    for (const k of ['notes', 'cc', 'clips', 'auto', 'cells']) if (m[k]) { s[k] = m[k]; if (k === 'notes') s.reN = true; } if (s.reN || m.cc || m.clips) { this.point(s, false); if (s.reN && this.playing) this.prune(s); s.reN = false; }
    s.av = {}; if (this.dirty) this.route();
  }
  /** 재생 중에 음을 고치면, 이제 없는 음은 놓는다 */
  prune(s) { if (s.cell) return; s.on = s.on.filter(o => { if (o.cell || s.notes.some(n => n.p === o.p && Math.abs(n.t - o.t) < 2)) return true; this.ev(s, 0, 0, o.p, 0); return false; }); }
  /** 손잡이 하나만 바꾼다(끌고 있을 때) */
  tweak(s, to, v) { if (to === 'vol' || to === 'pan') s[to] = v; else if (to.startsWith('send:')) { const x = s.sends.find(x => x.to === to.slice(5)); if (x) x.vol = v; } else if (to.startsWith('fx:')) { const [, id, k] = to.split(':'), f = s.fx.find(f => f.id === id); if (f && f.p[k] !== v) { f.p[k] = v; f.set(f.p); } } else if (to.startsWith('mfx:')) { const [, id, k] = to.split(':'), f = s.mfx.find(f => f.id === id); if (f) f.set({ ...f.p, [k]: v }); } else if (to.startsWith('inst:') && s.inst) { const k = to.slice(5); if (s.ip[k] !== v) { s.ip[k] = v; s.inst.set(s.ip); } } }

  /* ── 계산 순서와 지연 맞춤 ── */
  route() {
    this.dirty = false; const S = this.S, seen = new Map(), out = [], src = new Map(); for (const s of S.values()) src.set(s.id, []);
    for (const s of S.values()) { s.dests = []; if (s.outId && S.has(s.outId) && s.outId !== s.id) { s.dests.push({ to: S.get(s.outId), main: true }); src.get(s.outId).push(s); } for (const x of s.sends) if (S.has(x.to) && x.to !== s.id) { s.dests.push({ to: S.get(x.to), send: x }); src.get(x.to).push(s); } for (const f of s.fx) if (f.scid && S.has(f.scid) && f.scid !== s.id) src.get(s.id).push(S.get(f.scid)); }
    const go = s => { if (seen.get(s) === 2) return true; if (seen.get(s) === 1) return false; seen.set(s, 1); for (const q of src.get(s.id)) if (!go(q)) q.dests = q.dests.filter(d => d.to !== s); seen.set(s, 2); out.push(s); return true; }; for (const s of S.values()) go(s); this.order = out;
    for (const s of out) { let i = 0; for (const q of out) if (q.dests.some(d => d.to === s)) i = Math.max(i, q.lat); s.inLat = i; s.lat = i + s.fx.reduce((a, f) => a + (f.byp ? 0 : f.latency || 0), 0); }
    for (const s of out) for (const d of s.dests) { const k = d.to.inLat - s.lat; d.d = k; if (k > 0) { d.bl = new Float32Array(k); d.br = new Float32Array(k); d.w = 0; } }
    // 소리를 내는 트랙은 가장 늦은 길에 맞춰 이미 늦춰지므로, 전체 지연만큼 화면의 자리를 당긴다
    this.lat = Math.max(0, ...out.map(s => s.lat));
  }

  /* ── 자리 ── */
  seg(s) { let r = this.tempo[0]; for (const e of this.tempo) if (e.s <= s) r = e; else break; return r; }
  beat(s) { const e = this.seg(s); return e.b + (s - e.s) * e.bpm / 60 / this.sr; }
  sigOf(b) { let r = this.sig[0]; for (const e of this.sig) if (e.b <= b + 1e-9) r = e; else break; return r; }
  /** 라이브 루프: 다음 박자 눈금까지 몇 표본 남았는지(시작부터 센 시계로) */
  grid(q) { if (!this.playing || !q) return this.clk; const spb = this.sr * 60 / this.tempo[0].bpm, u = q * spb; return Math.ceil((this.clk - 1) / u) * u; }
  begin(count) { this.clk = 0; this.playing = true; this.count = 0; if (count) { const b = this.beat(this.pos), g = this.sigOf(b), e = this.seg(this.pos); this.count = Math.round(count * g.len * 60 / e.bpm * this.sr); this.ctot = this.count; this.cspb = g.beat * 60 / e.bpm * this.sr; this.cn = g.n; } for (const s of this.S.values()) { this.release(s); this.point(s, true); } this.post({ on: 'play', pos: this.pos }); }
  /** 이 자리에서 다음에 나올 음과 소리 조각을 찾는다. chase면 이미 울리고 있어야 할 긴 음도 켠다 */
  point(s, chase) {
    let i = 0; const N = s.notes; while (i < N.length && N[i].t < this.pos) i++; s.ni = i; if (chase && this.playing && !s.drum && !s.cell) for (let k = 0; k < i; k++) { const n = N[k]; if (n.t + n.d > this.pos + 2400) { this.ev(s, 0, 1, n.p, n.v); s.on.push({ p: n.p, t: n.t, e: n.t + n.d }); } }
    i = 0; while (i < s.cc.length && s.cc[i].t < this.pos) { i++; } s.ci = i; if (chase) for (const k of [2, 3, 4]) { let v = 0; for (let j = 0; j < i; j++) if (s.cc[j].k === k) v = s.cc[j].v; if (i && s.cc.some(e => e.k === k)) s.nq.push([0, k, 0, v]); }
  }
  release(s) { for (const o of s.on) this.ev(s, 0, 0, o.p, 0); s.on.length = 0; for (const f of s.mfx) f.reset(); s.nq.push([0, 4, 0, 0], [0, 2, 0, 0]); s.inst?.all(); }
  ev(s, o, on, p, v) { if (s.mfx.length) { if (on) s.mfx[0].on(p, v, o); else s.mfx[0].off(p, o); } else s.nq.push([o, on, p, v]); }

  /* ── 계산 ── */
  process(I, O, n) {
    const OL = O[0], OR = O[1] || O[0]; let i = 0;
    while (i < n) { let k = Math.min(BIG, n - i); if (this.playing) { if (this.count > 0) k = Math.min(k, this.count); else { if (this.cycle && this.pos < this.cycle.b) k = Math.min(k, this.cycle.b - this.pos); for (const e of this.tempo) if (e.s > this.pos) { k = Math.min(k, e.s - this.pos); break; } } } this.chunk(I, i, OL, OR, k); i += k; }
    if (this.head) { const H = this.head; H[0] = this.playing ? 1 : 0; H[1] = this.pos; H[2] = this.clk; H[3] = this.count; H[4] = this.lat || 0; H[5]++; }
  }
  chunk(I, at, OL, OR, n) {
    const { c, sr } = this, run = this.playing && !this.count, e = this.seg(this.pos); c.bpm = e.bpm; c.spb = sr * 60 / e.bpm; c.playing = run; c.beat = run ? this.beat(this.pos) : (this.free = (this.free || 0) + n / c.spb); const a = this.pos, b = a + n;
    for (const s of this.S.values()) { s.L.fill(0, 0, n); s.R.fill(0, 0, n); }
    for (const s of this.order) {
      const { L, R } = s; if (s.live.length) { for (const [on, p, v] of s.live) if (on > 1) s.nq.push([0, on, p, v]); else this.ev(s, 0, on, p, v); s.live.length = 0; }
      if (run) { this.cells(s, n); if (s.cell) this.loopCell(s, n); else { this.seq(s, s.notes, s.cc, a, b, 0); for (const k of s.clips) { if (k.t >= b) break; if (k.t + k.n > a) this.clip(s, k, a, n); } } if (s.auto.length) this.autom(s, b); }
      if (s.inst) this.inst(s, n); else s.nq.length = 0;
      if (s.mon && I) { const x = I[0], y = I[1] || I[0]; if (x) for (let i = 0; i < n; i++) { L[i] += x[at + i]; R[i] += y[at + i]; } }
      // 조용한 트랙은 잔향이 다 사라진 뒤 효과 계산을 쉰다
      let top = 0; for (let i = 0; i < n; i++) { const x = L[i] < 0 ? -L[i] : L[i], y = R[i] < 0 ? -R[i] : R[i]; if (x > top) top = x; if (y > top) top = y; } if (top > 1e-6) s.quiet = 0; else s.quiet += n;
      if (s.quiet < sr * 12) for (const f of s.fx) if (!f.byp) { c.sc = null; if (f.scid) { const q = this.S.get(f.scid); if (q) { c.sc = [q.pl, q.pr]; } } f.run(L, R, n, c); }
      s.pl.set(L.subarray(0, n)); s.pr.set(R.subarray(0, n)); this.fader(s, n);
    }
    const M = this.S.get('master'); if (M) { this.loud.run(M.L, M.R, n); for (let i = 0; i < n; i++) { OL[at + i] = M.L[i]; OR[at + i] = M.R[i]; } }
    if (this.aud) this.audition(OL, OR, at, n); if (this.metro.on || this.count) this.click(OL, OR, at, n);
    if (this.rec && run && I?.[0]) this.record(I, at, n, a);
    if (this.playing) { if (this.count > 0) this.count -= n; else { this.pos = b; this.clk += n; if (this.cycle && b === this.cycle.b) { this.pos = this.cycle.a; for (const s of this.S.values()) if (!s.cell) { for (const o of s.on) this.ev(s, 0, 0, o.p, 0); s.on.length = 0; this.point(s, true); } this.post({ on: 'wrap', pos: this.pos, turn: this.turn }); } else if (b >= this.end && !this.rec && ![...this.S.values()].some(s => s.cell || s.nextCell?.id)) { this.msg({ do: 'stop' }); this.post({ on: 'end', turn: this.turn }); } } }
    if (this.ring) { const s = this.S.get(this.watch) || M; if (s) { const r = this.ring; let w = this.head[6] | 0; for (let i = 0; i < n; i++) { r[w] = (s.L[i] + s.R[i]) * .5; w = (w + 1) & (RING - 1); } this.head[6] = w; } }
  }
  /** 음 목록에서 이 묶음에 드는 것을 악기에 보낸다. shift는 라이브 루프의 되풀이 시작 자리 */
  seq(s, N, C, a, b, cell) {
    if (s.on.length) { let k = 0; for (const o of s.on) { if (o.e < b) this.ev(s, Math.max(0, o.e - a), 0, o.p, 0); else s.on[k++] = o; } s.on.length = k; }
    while (s.ni < N.length && N[s.ni].t < b) { const n = N[s.ni++], o = Math.max(0, n.t - a); const same = s.on.findIndex(x => x.p === n.p); if (same >= 0) { this.ev(s, o, 0, n.p, 0); s.on.splice(same, 1); } this.ev(s, o, 1, n.p, n.v); if (n.t + n.d < b) this.ev(s, Math.max(o, n.t + n.d - a), 0, n.p, 0); else s.on.push({ p: n.p, t: n.t, e: n.t + n.d, cell }); }
    while (s.ci < C.length && C[s.ci].t < b) { const e = C[s.ci++]; s.nq.push([Math.max(0, e.t - a), e.k, 0, e.v]); }
  }
  inst(s, n) {
    for (const f of s.mfx) f.tick(n, this.c); const q = s.nq, { L, R, inst } = s; let at = 0; if (q.length) { if (q.length > 1) q.sort((a, b) => a[0] - b[0] || (a[1] === 1) - (b[1] === 1)); for (const [o, k, p, v] of q) { const t = Math.min(n, o); if (t > at) { inst.run(at ? L.subarray(at, t) : L, at ? R.subarray(at, t) : R, t - at, this.c); at = t; } if (k === 1) inst.on(p, v); else if (k === 0) inst.off(p); else if (k === 2) inst.bend(v); else if (k === 3) inst.wheel(v); else inst.pedal(v > .5); } q.length = 0; }
    if (at < n) inst.run(at ? L.subarray(at, n) : L, at ? R.subarray(at, n) : R, n - at, this.c);
  }
  /** 녹음 조각 재생: 빠르기, 거꾸로, 페이드 */
  clip(s, k, a, n) {
    const A = this.A.get(k.a); if (!A) return; const X = A[0], Y = A[1] || A[0], N = X.length, i0 = Math.max(0, k.t - a), i1 = Math.min(n, k.t + k.n - a), { L, R } = s, fi = k.fi || 0, fo = k.fo || 0, g = k.g, pw = k.cf ? .5 : 1;
    let j = a + i0 - k.t; if (k.rate === 1) { let p = k.off + j; for (let i = i0; i < i1; i++, j++, p++) { if (p < 0 || p >= N) continue; let v = g; if (j < fi) v *= pw === 1 ? j / fi : Math.sqrt(j / fi); const r = k.n - j; if (r < fo) v *= pw === 1 ? r / fo : Math.sqrt(r / fo); L[i] += X[p] * v; R[i] += Y[p] * v; } return; }
    for (let i = i0; i < i1; i++, j++) { const x = k.off + j * k.rate, p = Math.floor(x), t = x - p; if (p < 1 || p >= N - 2) continue; let v = g; if (j < fi) v *= j / fi; const r = k.n - j; if (r < fo) v *= r / fo; const h = (Z) => { const a = Z[p - 1], b = Z[p], c = Z[p + 1], d = Z[p + 2]; return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); }; L[i] += h(X) * v; R[i] += h(Y) * v; }
  }
  /* 라이브 루프 */
  cells(s, n) { const q = s.nextCell; if (!q || this.clk + n <= q.at) return; s.nextCell = null; for (const o of s.on) this.ev(s, 0, 0, o.p, 0); s.on.length = 0; if (q.id && s.cells[q.id]) { s.cell = { id: q.id, at: Math.max(this.clk, q.at) }; s.ni = s.ci = 0; s.cell.p = -1; } else { s.cell = null; this.point(s, false); } this.post({ on: 'cell', id: s.id, cell: s.cell?.id || null, turn: this.turn }); }
  loopCell(s, n) { const C = s.cells[s.cell.id]; if (!C) { s.cell = null; return; } let i = 0; const L = s.L, R = s.R; while (i < n) { const t = this.clk + i - s.cell.at, rep = Math.floor(t / C.n), u = t - rep * C.n; if (rep !== s.cell.p) { s.cell.p = rep; s.ni = s.ci = 0; while (s.ni < C.notes.length && C.notes[s.ni].t < u) s.ni++; } const k = Math.min(n - i, C.n - u); if (k > 0) { const q0 = s.nq.length; for (const o of s.on) if (o.e > C.n) o.e = C.n; this.seq(s, C.notes, C.cc, u, u + k, true); if (u + k >= C.n) { for (const o of s.on) this.ev(s, k, 0, o.p, 0); s.on.length = 0; } for (let x = q0; x < s.nq.length; x++) s.nq[x][0] += i; if (i) { s.L = L.subarray(i); s.R = R.subarray(i); } for (const c of C.clips) if (c.t < u + k && c.t + c.n > u) this.clip(s, c, u, k); s.L = L; s.R = R; } i += Math.max(1, k); } }
  /** 오토메이션: 묶음 끝 자리의 값을 넣는다. 음량과 팬은 fader()가 묶음 안에서 이어 준다 */
  autom(s, t) { for (const A of s.auto) { const P = A.pts; if (!P.length) continue; let i = A.i || 0; if (i >= P.length || P[i][0] > t) i = 0; while (i + 1 < P.length && P[i + 1][0] <= t) i++; A.i = i; const p = P[i], q = P[i + 1]; let v = p[1]; if (q && t > p[0] && !A.step) { let x = (t - p[0]) / Math.max(1, q[0] - p[0]); if (p[2]) x = p[2] > 0 ? Math.pow(x, 1 + p[2] * 4) : 1 - Math.pow(1 - x, 1 - p[2] * 4); v += (q[1] - v) * x; } if (s.av[A.to] !== v && !(s.held?.[A.to])) { s.av[A.to] = v; this.tweak(s, A.to, v); } } }
  fader(s, n) {
    const { L, R } = s, g = s.hush ? 0 : gain(s.vol), p = clamp(s.pan, -1, 1), tl = g * (p > 0 ? 1 - p : 1), tr = g * (p < 0 ? 1 + p : 1); if (s.fresh) { s.gl = tl; s.gr = tr; s.fresh = false; } let gl = s.gl, gr = s.gr; const dl = (tl - gl) / n, dr = (tr - gr) / n; let pl = 0, pr = 0;
    for (const d of s.dests) if (d.send?.pre) this.add(d, s.pl, s.pr, n, s.hush ? 0 : gain(d.send.vol));
    if (dl || dr || gl !== 1 || gr !== 1) for (let i = 0; i < n; i++) { gl += dl; gr += dr; L[i] *= gl; R[i] *= gr; } s.gl = tl; s.gr = tr;
    for (let i = 0; i < n; i++) { const a = L[i] < 0 ? -L[i] : L[i], b = R[i] < 0 ? -R[i] : R[i]; if (a > pl) pl = a; if (b > pr) pr = b; } if (this.sum) tally(s, L, R, n, Math.max(pl, pr), this.sr); const k = 1 - n / this.sr * 5; s.pk = Math.max(pl, s.pk * k); s.pkr = Math.max(pr, s.pkr * k); if (this.met && s.slot != null) { this.met[s.slot * 2] = s.pk; this.met[s.slot * 2 + 1] = s.pkr; }
    for (const d of s.dests) if (d.main) this.add(d, L, R, n, 1); else if (!d.send.pre) this.add(d, L, R, n, gain(d.send.vol));
  }
  add(d, X, Y, n, g) {
    const { L, R } = d.to, g0 = d.g ?? g, k = (g - g0) / n; d.g = g; let v = g0; if (d.d > 0) { const { bl, br, d: N } = d; let w = d.w; for (let i = 0; i < n; i++) { v += k; const a = bl[w], b = br[w]; bl[w] = X[i] * v; br[w] = Y[i] * v; L[i] += a; R[i] += b; if (++w >= N) w = 0; } d.w = w; return; }
    if (v === 1 && !k) for (let i = 0; i < n; i++) { L[i] += X[i]; R[i] += Y[i]; } else if (v || k) for (let i = 0; i < n; i++) { v += k; L[i] += X[i] * v; R[i] += Y[i] * v; }
  }
  /** 메트로놈: 첫 박은 높은 소리 */
  click(OL, OR, at, n) {
    const { c, sr } = this; let t = null, hi = false; if (this.count > 0) { const d = this.ctot - this.count, k = Math.ceil(d / this.cspb - 1e-9), x = Math.round(k * this.cspb) - d; if (x >= 0 && x < n) { t = x; hi = k % this.cn === 0; } } else if (this.playing && this.metro.on && !(this.metro.rec && !this.rec)) { const g = this.sigOf(c.beat), r = (c.beat - g.b) / g.beat, k = Math.ceil(r - 1e-6), x = Math.round((k - r) * g.beat * c.spb); if (x >= 0 && x < n && k !== this.lk) { t = x; hi = k % Math.round(g.len / g.beat) === 0; this.lk = k; } } else this.lk = null;
    if (t != null) this.ck = { i: -t, f: hi ? 1760 : 1174, g: gain(this.metro.vol ?? -8) * (hi ? 1 : .7) }; const k = this.ck; if (k) { for (let i = 0; i < n; i++, k.i++) if (k.i >= 0) { const x = k.i / sr, v = Math.sin(TAU * k.f * x) * Math.exp(-x * 70) * k.g; OL[at + i] += v; OR[at + i] += v; } if (k.i > sr * .12) this.ck = null; }
  }
  audition(OL, OR, at, n) { const a = this.aud, X = a.ch?.[0]; if (!X) { this.aud = null; return; } const Y = a.ch[1] || X; for (let i = 0; i < n && a.i < X.length; i++, a.i++) { OL[at + i] += X[a.i] * a.g; OR[at + i] += Y[a.i] * a.g; } if (a.i >= X.length) { this.aud = null; this.post({ on: 'auditioned' }); } }
  record(I, at, n, pos) { const m = Math.min(2, I.length); if (!this.rb || this.rb.pos + this.rb.n !== pos || this.rb.n + n > 4096) { this.flush(); this.rb = { pos, n: 0, ch: Array.from({ length: m }, () => new Float32Array(4096)) }; } for (let k = 0; k < m; k++) this.rb.ch[k].set(I[k].subarray(at, at + n), this.rb.n); this.rb.n += n; }
  flush() { const r = this.rb; this.rb = null; if (r?.n) { const ch = r.ch.map(x => x.slice(0, r.n)); this.post({ on: 'in', pos: r.pos, ch }, ch.map(x => x.buffer)); } }
}
