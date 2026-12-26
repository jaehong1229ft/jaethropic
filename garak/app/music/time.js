// 박자와 시간. 곡 안의 자리는 모두 4분음표를 1로 센 박(beat)으로 적는다.

export const SR = 48000;
export class TempoMap {
  constructor(tempo, sig) {
    this.T = []; let s = 0, prev = null; for (const e of [...tempo].sort((a, b) => a.b - b.b)) { if (prev) s += (e.b - prev.b) * 60 / prev.bpm; prev = { b: e.b, s, bpm: e.bpm }; this.T.push(prev); }
    this.S = []; let bar = 0, p = null; for (const e of [...sig].sort((a, b) => a.b - b.b)) { if (p) bar += Math.round((e.b - p.b) / p.len); p = { b: e.b, bar, n: e.n, d: e.d, len: e.n * 4 / e.d, beat: 4 / e.d }; this.S.push(p); }
  }
  at(b) { let r = this.T[0]; for (const e of this.T) if (e.b <= b + 1e-9) r = e; else break; return r; }
  bpm(b) { return this.at(b).bpm; }
  sec(b) { const e = this.at(b); return e.s + (b - e.b) * 60 / e.bpm; }
  beat(s) { let r = this.T[0]; for (const e of this.T) if (e.s <= s + 1e-9) r = e; else break; return r.b + (s - r.s) * r.bpm / 60; }
  smp(b) { return Math.round(this.sec(b) * SR); }
  sigAt(b) { let r = this.S[0]; for (const e of this.S) if (e.b <= b + 1e-9) r = e; else break; return r; }
  /** 박 → {bar(1부터), beat(1부터), div(16분, 1부터), tick(1~240)} */
  pos(b) { const s = this.sigAt(b), r = b - s.b + 1e-7, k = Math.floor(r / s.len), q = r - k * s.len, u = Math.floor(q / s.beat), w = q - u * s.beat, d = Math.floor(w / .25); return { bar: s.bar + k + 1, beat: u + 1, div: d + 1, tick: Math.floor((w - d * .25) * 960) + 1 }; }
  text(b) { const p = this.pos(b); return `${p.bar} ${p.beat} ${p.div} ${p.tick}`; }
  /** 마디 번호(1부터) → 박 */
  bar(n) { let r = this.S[0]; for (const e of this.S) if (e.bar <= n - 1) r = e; else break; return r.b + (n - 1 - r.bar) * r.len; }
  barStart(b) { const s = this.sigAt(b); return s.b + Math.floor((b - s.b + 1e-7) / s.len) * s.len; }
  barLen(b) { return this.sigAt(b).len; }
}
export const clock = s => { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, q = Math.floor(s) % 60, ms = Math.floor(s * 1000) % 1000; return `${h ? h + ':' : ''}${String(m).padStart(2, '0')}:${String(q).padStart(2, '0')}.${String(ms).padStart(3, '0')}`; };
