// 오디오 워크릿: 소리 장치가 부를 때마다 core를 128표본씩 돌린다
import { Core } from './core.js';
class Garak extends AudioWorkletProcessor {
  constructor(o) { super(); this.core = new Core(sampleRate, o.processorOptions.shared); this.port.onmessage = e => { const list = Array.isArray(e.data) ? e.data : [e.data]; for (const m of list) { try { if (m.do === 'rec' && !m.on) this.core.flush(); if (m.do === 'stop') this.core.flush(); this.core.msg(m); } catch (x) { this.port.postMessage({ on: 'error', text: String(x?.stack || x) }); } } }; this.t = 0; }
  process(I, O) {
    const C = this.core, a = Date.now(); try { C.process(I[0]?.length ? I[0] : null, O[0], O[0][0].length); } catch (x) { if (!this.bad) { this.bad = true; this.port.postMessage({ on: 'error', text: String(x?.stack || x) }); } }
    if (C.out.length) { for (const [m, t] of C.out) this.port.postMessage(m, t || []); C.out.length = 0; }
    if (++this.t % 12 === 0) { const H = C.head, l = C.loud; H[8] = l.m; H[9] = l.s; H[10] = l.i; H[11] = l.peak; const s = C.S.get(C.watch); if (s) { const f = C.wfx && s.fx.find(f => f.id === C.wfx); this.port.postMessage({ on: 'fx', gr: s.fx.map(f => [f.id, f.gr || 0]), info: f?.info ? Array.from(f.info) : null, id: C.wfx }); } }
    this.ms = (this.ms || 0) + Date.now() - a; if (this.t % 375 === 0) { C.head[7] = this.ms / 1000; this.ms = 0; } return true;
  }
}
registerProcessor('garak', Garak);
