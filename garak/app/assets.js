// 소리 파일 관리. 프로젝트의 녹음과 가져온 소리를 기억에 올리고, 늘이거나 높이를 바꾼 사본을 만들고, 파형 그림을 준비한다.
// 모든 소리는 48kHz로 맞춰 둔다. 사본은 저장하지 않고 필요할 때 다시 만든다.

import { readWav, wav, shared } from './dsp/files.js';
import { warpMap } from './dsp/stretch.js';
import { Sf2 } from './engine/sf2.js';
import { SR, TempoMap } from './music/time.js';
import { uid } from './model/project.js';

const worker = () => new Worker(new URL('./workers/job.js', import.meta.url), { type: 'module' });
export class Assets {
  constructor(app) { this.app = app; this.m = new Map(); this.peak = new Map(); this.der = new Map(); this.jobs = new Map(); this.n = 0; this.info = new Map(); app.on('closed', () => { this.m.clear(); this.peak.clear(); this.der.clear(); this.info.clear(); }); }
  /* ── 계산 워커 ── 오래 걸리는 일은 화면을 멈추지 않게 여기로 보낸다 */
  job(kind, data, { on, signal } = {}) { const w = this.idle?.pop() || worker(), n = ++this.n; this.idle ||= []; return new Promise((ok, no) => { const end = () => { w.onmessage = w.onerror = null; if (this.idle.length < 2) this.idle.push(w); else w.terminate(); }; w.onerror = e => { w.terminate(); no(new Error(e.message || '계산 중 오류')); }; w.onmessage = ({ data: d }) => { if (d.n !== n) return; if (d.p != null) return on?.(d.p, d); end(); if (d.error) no(new Error(d.error)); else ok(d.r); }; signal?.addEventListener('abort', () => { w.onmessage = w.onerror = null; w.terminate(); no(new Error('멈췄습니다.')); }, { once: true }); w.postMessage({ n, kind, data }); }); }

  /* ── 실제 악기 꾸러미 ── */
  async loadFont() { this.fontp ||= fetch(new URL('./vendor/GeneralUser-GS.sf2', import.meta.url)).then(r => { if (!r.ok) throw new Error('악기 소리 파일이 없습니다. tools/fetch.sh를 실행하세요.'); return r.arrayBuffer(); }).then(b => { this.font = new Sf2(b); }); return this.fontp; }

  /* ── 넣기와 읽기 ── */
  /** 소리(48kHz)를 프로젝트에 넣을 수 있게 등록하고 작업 폴더에 쓴다. 프로젝트의 assets에 넣을 항목을 돌려준다 */
  async add(name, ch) { const id = uid('a'), file = id + '.wav'; this.m.set(id, ch); this.app.audio?.asset(id, ch); await this.app.bridge.work?.audio(this.app.doc.id, file, new Uint8Array(wav(ch, SR, 24))); return { id, meta: { name, file, dur: ch[0].length / SR, ch: ch.length } }; }
  raw(id) { return this.m.get(id) || null; }
  async loadAll(doc) { const P = doc.state, bad = []; await Promise.all(Object.entries(P.assets).map(async ([id, a]) => { if (this.m.has(id)) return; try { const b = await this.app.bridge.pack.audio(doc.id, doc.file, a.file), w = readWav(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); if (!w) throw new Error('읽지 못함'); this.m.set(id, w.ch); this.app.audio?.asset(id, w.ch); } catch { bad.push(a.name); } })); return bad; }
  /** 파일의 바이트 → 48kHz 채널들 */
  async decode(bytes, name = '') {
    const buf = bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes, w = readWav(buf); if (w && w.sr === SR) return w.ch; const ctx = this.dec ||= new OfflineAudioContext(2, 1, SR); let ab; try { ab = await ctx.decodeAudioData(buf.slice(0)); } catch { if (!/\.(aiff?|caf|m4a|aac|mp3|wav)$/i.test(name)) throw new Error('읽을 수 없는 소리 파일입니다.'); const r = await this.app.bridge.toWav(name, new Uint8Array(buf)); ab = await ctx.decodeAudioData(r.buffer.slice(r.byteOffset, r.byteOffset + r.byteLength)); }
    return Array.from({ length: Math.min(2, ab.numberOfChannels) }, (_, i) => { const s = shared(ab.length); ab.copyFromChannel(s.buffer instanceof ArrayBuffer ? s : (this.tmp = new Float32Array(ab.length)), i); if (!(s.buffer instanceof ArrayBuffer)) s.set(this.tmp); return s; });
  }

  /* ── 늘이기·높이 바꾸기 사본 ── */
  /** 조각이 실제로 읽을 소리. 아직 만드는 중이면 원본을 주고, 다 되면 'wave' 소식을 낸다 */
  wave(a, r, P) {
    const ch = this.m.get(a); if (!ch) return null; const dur = ch[0].length / SR, ratio = (r.follow && r.sb ? r.sb / new TempoMap(P.tempo, P.sig).bpm(r.b) : 1) * (r.r || 1), st = (r.st || 0) + (r.ct || 0) / 100, plain = !r.rev && Math.abs(ratio - 1) < 1e-4 && !st && !r.warp?.length && !r.tune?.length; if (plain) return { key: a, map: s => s };
    const M = warpMap(r.warp, ratio, dur), key = `${a}~${JSON.stringify([r.rev ? 1 : 0, Math.round(ratio * 1e5), Math.round(st * 100), r.warp, r.tune, r.keep ? 1 : 0])}`, d = this.der.get(key); if (d?.ch) return { key, map: M.fwd };
    if (!d) { const e = { busy: true }; this.der.set(key, e); this.app.emit('working', 1); this.job('stretch', { ch, rev: r.rev, warp: r.warp, ratio, st, tune: r.tune, keep: r.keep }).then(out => { e.ch = out; this.m.set(key, out); this.app.audio?.asset(key, out); }).catch(x => { e.bad = true; this.app.fail(x); }).finally(() => { e.busy = false; this.app.emit('working', -1); this.app.emit('wave', a); }); }
    return { key: a, map: s => s, wait: true };
  }
  /** 다 만들어질 때까지 기다린다(내보내기 전에) */
  async settle() { while ([...this.der.values()].some(e => e.busy)) await new Promise(r => setTimeout(r, 60)); }

  /* ── 파형 ── 256표본마다 최소·최대. 더 넓은 배율은 그릴 때 묶는다 */
  peaks(key) { let p = this.peak.get(key); if (p) return p; const ch = this.m.get(key); if (!ch) return null; const B = 256, n = Math.ceil(ch[0].length / B); p = ch.map(x => { const o = new Float32Array(n * 2); for (let i = 0; i < n; i++) { let a = 1, b = -1; for (let j = i * B, e = Math.min(x.length, j + B); j < e; j++) { const v = x[j]; if (v < a) a = v; if (v > b) b = v; } o[i * 2] = a; o[i * 2 + 1] = b; } return o; }); p.B = B; this.peak.set(key, p); return p; }

  /* ── 분석(한 번 한 것은 기억해 둔다) ── */
  async analyze(a, what, o = {}) { const k = a + ':' + what + JSON.stringify(o); if (this.info.has(k)) return this.info.get(k); const ch = this.m.get(a); if (!ch) throw new Error('소리가 아직 읽히지 않았습니다.'); const p = this.job('analyze', { ch, what, o }); this.info.set(k, p); p.catch(() => this.info.delete(k)); return p; }
  ctx() { return { sf: (b, p) => this.font?.zones(b, p, SR) || null, raw: id => { const ch = this.m.get(id); return ch ? { ch, sr: SR } : null; }, wave: (a, r, P) => this.wave(a, r, P) }; }
}
