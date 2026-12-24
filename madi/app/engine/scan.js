// 뒤에서 일하는 작업자(work/scan.js)에 부탁하고 답을 간직한다: 썸네일, 파형, 분석, 한 장면 그리기.

import { delta } from '../model/delta.js';

const BYTES = 160e6;
export class Scan {
  constructor() {
    this.lib = { media: {}, clips: {}, projects: {} }; this.jobs = new Map(); this.n = 0; this.thumbs = new Map(); this.bytes = 0; this.want = new Map(); this.sent = new Set(); this.waves = new Map(); this.subs = new Set(); this.w = new Worker('/app/work/scan.js', { type: 'module' }); this.w.onmessage = e => this.hear(e.data); this.w.onerror = e => console.error('분석 작업자 오류', e.message);
  }
  /** 썸네일이나 파형이 새로 오면 부른다 */
  listen(f) { this.subs.add(f); return () => this.subs.delete(f); }
  tell(k, id) { for (const f of this.subs) f(k, id); }
  hear(m) {
    if (m.type === 'thumb') { this.sent.delete(m.k); if (m.b) { this.thumbs.set(m.k, m.b); this.bytes += m.b.width * m.b.height * 4; for (const [k, b] of this.thumbs) { if (this.bytes < BYTES) break; if (!b) { this.thumbs.delete(k); continue; } this.bytes -= b.width * b.height * 4; b.close(); this.thumbs.delete(k); } } else this.thumbs.set(m.k, null); this.tell('thumb', m.k); return; }
    const j = this.jobs.get(m.id); if (!j) return; if (m.type === 'part') return j.part?.(m); this.jobs.delete(m.id); if (m.error) j.no(Object.assign(new Error(m.error === 'halt' ? '취소했습니다.' : m.error), { halt: m.error === 'halt', gone: m.gone })); else j.ok(m.r !== undefined ? m.r : m);
  }
  setLib(lib) { if (lib === this.lib) return; const old = this.lib, d = delta(old, lib); this.lib = lib; if (d !== undefined) this.w.postMessage({ type: 'lib', d }); for (const id in old.media) { const a = old.media[id], b = lib.media[id]; if (a !== b && (!b || a.path !== b.path || a.gone !== b.gone)) { for (const k of this.thumbs.keys()) if (k.startsWith(id + '|')) { const x = this.thumbs.get(k); if (x) { this.bytes -= x.width * x.height * 4; x.close(); } this.thumbs.delete(k); } this.waves.delete(id); } } }
  ask(msg, part) { const id = 'j' + ++this.n; let no; const p = new Promise((ok, bad) => { no = bad; this.jobs.set(id, { ok, no: bad, part }); }); this.w.postMessage({ ...msg, id }); p.stop = () => this.w.postMessage({ type: 'stop', id }); void no; return p; }
  /** 분석을 부탁한다. 답은 약속이고, stop()으로 멈춘다 */
  job(what, o = {}, part) { return this.ask({ type: 'job', what, ...o }, part); }
  /** 한 장면을 그린다. { view 또는 seq, t, w, h, raw, bitmap, kind, back, caps } */
  shot(o) { return this.ask({ type: 'shot', ...o }); }
  fonts(list) { this.w.postMessage({ type: 'fonts', list }); }
  /** 썸네일. 있으면 바로 주고, 없으면 부탁해 두고 null. t는 초, tol은 가까운 화면으로 대신해도 되는 시간(초) */
  thumb(mid, t, h, tol = 0) { const k = `${mid}|${h}|${Math.round(t * 100)}`, b = this.thumbs.get(k); if (b !== undefined) { if (b) { this.thumbs.delete(k); this.thumbs.set(k, b); } return b; } if (!this.sent.has(k)) this.want.set(k, { k, m: mid, t, h, tol }); this.keep ||= new Set(); this.keep.add(k); if (!this.timer) this.timer = setTimeout(() => this.flush(), 30); return null; }
  flush() { this.timer = null; const keep = this.keep || new Set(); this.keep = null; const drop = [...this.sent].filter(k => !keep.has(k)); if (drop.length > 40) { for (const k of drop) this.sent.delete(k); this.w.postMessage({ type: 'forget', list: drop }); } if (this.want.size) { const list = [...this.want.values()]; for (const j of list) this.sent.add(j.k); this.want.clear(); this.w.postMessage({ type: 'thumbs', list }); } }
  /** 파형. { pk, lufs, peak, done } 처음에는 비어 있고 다 되면 listen으로 알린다 */
  wave(mid) { let w = this.waves.get(mid); if (w) return w; const m = this.lib.media[mid]; if (!m?.audio || m.audio.ok === false || m.gone) return null; w = { pk: null, lufs: null, peak: 0, done: false }; this.waves.set(mid, w); w.job = this.job('peaks', { m: mid }, p => { w.pk = p.pk; this.tell('wave', mid); }).then(r => { Object.assign(w, r, { done: true }); this.tell('wave', mid); return w; }, e => { w.err = e.message; w.done = true; this.tell('wave', mid); return w; }); return w; }
}

/** 크기와 초당 장수에 맞는 압축률(비트/초). 품질 60이면 유튜브 권장보다 조금 넉넉하다 */
export const rateFor = (w, h, fps, codec, q = 60) => Math.round(w * h * Math.min(60, fps) ** .75 * (codec === 'hevc' ? .22 : .36) * 2 ** ((q - 60) / 20));

/** 내보내기 하나. 진행은 part, 끝은 약속으로 */
export function runExport({ lib, view, o, out, fonts }, part) {
  const w = new Worker('/app/work/export.js', { type: 'module' }); let no; const p = new Promise((ok, bad) => { no = bad; w.onmessage = e => { const m = e.data; if (m.type === 'part' || m.type === 'stage') return part?.(m); w.terminate(); if (m.error) bad(Object.assign(new Error(m.error === 'halt' ? '취소했습니다.' : m.error), { halt: m.error === 'halt' })); else ok(m.r); }; w.onerror = e => { w.terminate(); bad(new Error(e.message || '내보내기 작업자가 멈췄습니다.')); }; });
  w.postMessage({ type: 'run', lib, view, o, out, fonts }); p.stop = () => { w.postMessage({ type: 'stop' }); setTimeout(() => { w.terminate(); no(Object.assign(new Error('취소했습니다.'), { halt: true })); }, 4000); }; return p;
}
