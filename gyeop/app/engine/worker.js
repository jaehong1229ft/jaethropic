// 작업자에게 일을 맡기고 결과를 기다린다.
export class Pool {
  constructor(url, n = 1) { this.url = url; this.n = n; this.list = []; this.wait = new Map(); this.seq = 0; this.turn = 0; }
  spawn() {
    const w = new Worker(this.url, { type: 'module' });
    w.onmessage = ({ data }) => { const j = this.wait.get(data.id); if (!j) return; if ('p' in data) return j.progress?.(data.p); this.wait.delete(data.id); data.err ? j.no(new Error(data.err)) : j.ok(data.out); };
    w.onerror = e => { for (const [k, j] of this.wait) if (j.w === w) { this.wait.delete(k); j.no(new Error(e.message || '작업자 오류')); } this.list = this.list.filter(x => x !== w); };
    this.list.push(w); return w;
  }
  run(op, args, { progress, transfer = [], signal } = {}) {
    const w = this.list.length < this.n ? this.spawn() : this.list[this.turn++ % this.list.length], id = ++this.seq;
    return new Promise((ok, no) => {
      this.wait.set(id, { ok, no, progress, w }); w.postMessage({ id, op, args }, transfer);
      signal?.addEventListener('abort', () => { if (!this.wait.delete(id)) return; if (this.n === 1) { w.terminate(); this.list = this.list.filter(x => x !== w); } no(new DOMException('취소', 'AbortError')); });
    });
  }
}
export const packer = new Pool('/app/workers/pack.js', Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2)));
export const healer = new Pool('/app/workers/heal.js', 1);
