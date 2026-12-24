// 열린 프로젝트와 작업 기록
import { uid } from './project.js';

/** 열린 프로젝트 하나. 상태(Project)는 고치지 않고 통째로 바꾸므로 기록은 옛 상태를 모아 둔 것이다 */
export class Doc {
  /** AI가 화면을 직접 누르는 동안에는 그 AI의 이름. 이때 생긴 변화는 기록에 그 이름으로 남는다 */
  static hand = null;
  constructor(P, { id = uid('p'), file = null, label = '새 프로젝트' } = {}) { this.id = id; this.file = file; this.history = [{ state: P, label, by: 'me', t: Date.now(), n: 0 }]; this.hi = 0; this.savedAt = this.history[0]; this.actors = {}; this.fns = new Set(); this.n = 0; }
  get state() { return this.history[this.hi].state; } get name() { return this.state.name; } get dirty() { return this.savedAt !== this.history[this.hi]; }
  on(fn) { this.fns.add(fn); return () => this.fns.delete(fn); } emit(...a) { for (const f of this.fns) f(...a); }
  /** merge가 같은 연속 변화는 기록 하나로 합친다(손잡이 끌기) */
  push(label, state, { by = 'me', merge = null } = {}) { const was = this.state, top = this.history[this.hi]; if (state === was) return; if (by === 'me' && Doc.hand) by = Doc.hand; const e = { state, label, by, t: Date.now(), n: ++this.n, merge }; if (merge && top.merge === merge && top.by === by && this.hi === this.history.length - 1 && top !== this.savedAt && this.hi > 0) { e.n = top.n; top.next = e; this.history[this.hi] = e; } else { for (const x of this.history.splice(this.hi + 1)) x.dead = true; this.history.push(e); if (this.history.length > 300) this.history.shift(); this.hi = this.history.length - 1; } this.emit('state', was); }
  go(i) { if (i < 0 || i >= this.history.length || i === this.hi) return null; const was = this.state; this.hi = i; this.history[i].merge = null; this.emit('state', was); return this.history[i]; }
}
