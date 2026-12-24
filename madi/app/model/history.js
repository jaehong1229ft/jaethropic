// 열린 보관함과 작업 기록. 문서는 고치지 않고 통째로 바꾸므로(doc.js의 share), 기록은 옛 문서를 모아 둔 것이다.

import { uid } from './doc.js';

export class Doc {
  /** AI가 화면을 직접 누르는 동안에는 그 AI의 이름. 이때 생긴 변화는 기록에 그 이름으로 남는다 */
  static hand = null;
  constructor(lib, { path = null, label = '열기' } = {}) { this.id = lib.id || uid('l'); this.path = path; this.history = [{ state: lib, label, by: 'me', t: Date.now(), n: 0 }]; this.hi = 0; this.savedAt = lib; this.fns = new Set(); this.n = 0; }
  get state() { return this.history[this.hi].state; } get name() { return this.state.name; } get dirty() { return this.savedAt !== this.state; }
  on(fn) { this.fns.add(fn); return () => this.fns.delete(fn); } emit(...a) { for (const f of this.fns) f(...a); }
  /** merge가 같은 연속 변화는 기록 하나로 합친다(손잡이 끌기) */
  push(label, state, { by = 'me', merge = null, view = null } = {}) {
    const was = this.state, top = this.history[this.hi]; if (state === was) return; if (by === 'me' && Doc.hand) by = Doc.hand; const e = { state, label, by, t: Date.now(), n: ++this.n, merge, view };
    if (merge && top.merge === merge && top.by === by && this.hi === this.history.length - 1 && this.hi > 0) { e.n = top.n; top.next = e; this.history[this.hi] = e; } else { for (const x of this.history.splice(this.hi + 1)) x.dead = true; this.history.push(e); if (this.history.length > 400) this.history.shift(); this.hi = this.history.length - 1; } this.emit('state', was);
  }
  /** 끌다가 없던 일로 하거나, 끌었지만 달라진 것이 없으면 그 기록을 뺀다 */
  drop(merge, state) { const top = this.history[this.hi]; if (!merge || top.merge !== merge || !this.hi) return false; if (state !== undefined && top.state !== state) return false; const was = this.state; this.history.splice(this.hi, 1); this.hi--; top.dead = true; this.emit('state', was); return true; }
  go(i) { if (i < 0 || i >= this.history.length || i === this.hi) return null; const was = this.state; this.hi = i; this.history[i].merge = null; this.emit('state', was); return this.history[i]; }
  /** 되돌리기와 상관없는 사실(파일을 찾았는지, 음량이 얼마인지)을 모든 기록에 함께 적는다 */
  amend(fn) { const was = this.state, done = new Map(); let hit = false; for (const e of this.history) { if (!done.has(e.state)) done.set(e.state, fn(e.state)); const s = done.get(e.state); if (s !== e.state) { e.state = s; hit = true; } } if (hit) this.emit('state', was); return hit; }
}
