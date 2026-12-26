// 뷰어의 재생 단추 쪽. 재생 작업자(work/play.js)에 일을 시키고, 소리를 스피커에 잇는다.

import { delta } from '../model/delta.js';

const N = 1 << 17;
export class Player {
  constructor(canvas) {
    this.on = false; this.t = 0; this.rate = 1; this.subs = {}; this.n = 0; this.jobs = new Map(); this.lib = null; this.ctl = new SharedArrayBuffer(32); this.buf = new SharedArrayBuffer(N * 8);
    this.w = new Worker('/app/work/play.js', { type: 'module' }); this.w.onmessage = e => this.hear(e.data); this.w.onerror = e => this.emit('fault', { text: e.message || '재생 작업자가 멈췄습니다.' }); const off = canvas.transferControlToOffscreen(); this.ready = new Promise(ok => { this.up = ok; }); this.send('init', { canvas: off, ctl: this.ctl, buf: this.buf }, [off]);
  }
  send(type, o = {}, tr = []) { this.w.postMessage({ type, ...o }, tr); }
  listen(k, f) { (this.subs[k] ||= new Set()).add(f); return () => this.subs[k].delete(f); }
  emit(k, m) { for (const f of this.subs[k] || []) f(m); }
  hear(m) {
    if (m.type === 'ready') this.up(m); else if (m.type === 'time') this.t = m.t; else if (m.type === 'state') { this.on = m.on; if (m.on) this.rate = m.rate; else this.t = m.t; } else if (m.type === 'ended') this.t = m.t; else if (m.type === 'shot') { const j = this.jobs.get(m.id); this.jobs.delete(m.id); if (m.error) j?.[1](new Error(m.error)); else j?.[0](m); return; } this.emit(m.type, m);
  }
  /** 소리 장치. 처음 재생할 때 켠다 */
  async sound() {
    if (this.ctx) { if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {}); return; }
    try { const c = this.ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }); await c.audioWorklet.addModule('/app/work/worklet.js'); this.node = new AudioWorkletNode(c, 'madi-out', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { ctl: this.ctl, buf: this.buf } }); this.gain = c.createGain(); this.gain.gain.value = this.vol ?? 1; this.node.connect(this.gain).connect(c.destination); this.lag(); clearInterval(this.beat); this.beat = setInterval(() => this.lag(), 2000); } catch (e) { console.error('소리 장치를 켜지 못함', e); this.ctx = null; }
  }
  lag() { const s = (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0); if (Math.abs(s - (this.last || 0)) > .004) { this.last = s; this.send('lag', { s: Math.min(.5, s) }); } }
  volume(v) { this.vol = v; if (this.gain) this.gain.gain.setTargetAtTime(v, this.ctx.currentTime, .01); }
  setLib(lib, draw = true) { if (lib === this.lib) return; const d = delta(this.lib, lib); this.lib = lib; if (d !== undefined) this.send('lib', { d, draw }); }
  setView(view, t = 0) { this.on = false; this.t = t; this.send('view', { view, t, n: ++this.n }); return this.n; }
  /** 멈춘 채로 자리를 옮긴다. sound면 그 자리의 소리를 짧게 들려준다 */
  seek(t, { sound = false } = {}) { this.on = false; this.t = t; if (sound && this.ctx) this.ctx.resume?.(); this.send('seek', { t, n: ++this.n, sound: sound && !!this.ctx }); return this.n; }
  async play({ t = this.t, rate = 1, end, loop } = {}) { this.on = true; this.rate = rate; const n = ++this.n; await this.sound(); if (n === this.n) this.send('play', { t, rate, end, loop }); }
  stop() { this.n++; this.on = false; this.send('stop'); }
  size(w, h) { this.send('size', { w, h }); } options(o) { this.send('opt', { o }); } roles(off, solo) { this.send('roles', { off, solo }); } fonts(list) { this.send('fonts', { list }); } scope(on) { this.send('scope', { on }); }
  /** 한 장면을 그림 파일로 받는다. { view, t, w, h, kind, raw } */
  shot(o) { const id = ++this.n; return new Promise((ok, no) => { this.jobs.set(id, [ok, no]); this.send('shot', { ...o, id }); }); }
}
