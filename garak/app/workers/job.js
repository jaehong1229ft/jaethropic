// 계산 워커: 늘이기, 분석, 보컬 분리, 파일로 내보내기. 화면과 따로 돌아 앱이 멈추지 않는다.
import * as A from '../dsp/analysis.js';
import { stretch, warpMap, tuneCurve } from '../dsp/stretch.js';
import { split, parts } from '../dsp/stems.js';
import { shared, wav } from '../dsp/files.js';
import { Core } from '../engine/core.js';
import { render } from '../engine/compile.js';
import { SR } from '../music/time.js';

const pitchOf = new Map(), DO = {
  stretch({ ch, rev, warp, ratio, st, tune, keep }) {
    let X = ch; if (rev) X = ch.map(x => { const o = new Float32Array(x.length); for (let i = 0, n = x.length; i < n; i++) o[i] = x[n - 1 - i]; return o; }); const M = warpMap(warp, ratio, X[0].length / SR); let pit = st ? () => st : null;
    if (tune?.length) { const c = A.pitch(A.mono(X), SR), f = tuneCurve(tune, c); pit = t => f(M.inv(t)) + st; } return stretch(X, SR, M, pit, !!(tune?.length || keep));
  },
  analyze({ ch, what, o }) {
    const m = A.mono(ch); switch (what) {
      case 'tempo': return A.tempo(m, SR); case 'key': return A.key(m, SR); case 'chords': return A.chords(m, SR, o.seg || .5, o.start || 0); case 'onsets': return A.onsets(m, SR, o.sens ?? 50);
      case 'notes': { const c = A.pitch(m, SR); return { notes: A.notes(c), hop: c.hop, f: c.f }; } case 'loud': return { ...A.loudness(ch, SR), ...A.balance(ch, SR) };
    } throw new Error('모르는 분석');
  },
  async stems({ ch, four }, say) { const ort = await import('../vendor/ort/ort.wasm.min.mjs'); ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1; ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href; const g = async n => { const r = await fetch(new URL(`../vendor/stems/${n}.fp16.onnx`, import.meta.url)); if (!r.ok) throw new Error('보컬 분리 모델이 없습니다. tools/fetch.sh를 실행하세요.'); return new Uint8Array(await r.arrayBuffer()); }; const models = { vocals: await g('vocals'), accompaniment: await g('accompaniment') }; return split(ort, models, ch, SR, say, four); },
  parts: ({ ch }) => parts(ch, SR),
  /** 곡을 끝까지 계산한다. out: 'raw'(채널) | 'wav' | 'mp3' */
  async bounce({ P, strips, assets, from, to, tail, out, bits, kbps, norm }, say) {
    const L = [], R = []; let n = 0; for await (const x of render(Core, P, strips, assets, { from, to, tail })) { L.push(x.L); R.push(x.R); n += x.L.length; if (L.length % 12 === 0) say(x.p * .9); }
    const l = shared(n), r = shared(n); let o = 0; for (let i = 0; i < L.length; i++) { l.set(L[i], o); r.set(R[i], o); o += L[i].length; } const q = A.loudness([l, r], SR); let g = 1; if (norm === 'peak') g = Math.min(8, .891 / Math.max(1e-6, q.peak)); else if (typeof norm === 'number') g = Math.min(Math.pow(10, (norm - q.lufs) / 20), .891 / Math.max(1e-6, q.peak)); if (g !== 1) for (let i = 0; i < n; i++) { l[i] *= g; r[i] *= g; }
    const info = { lufs: q.lufs + 20 * Math.log10(g), peak: q.peak * g, dur: n / SR }; if (out === 'raw') return { ch: [l, r], info }; if (out === 'info') return { info, bal: A.balance([l, r], SR) }; if (out === 'wav') return { bytes: new Uint8Array(wav([l, r], SR, bits || 24)), info };
    if (typeof self.lamejs === 'undefined') { const t = await (await fetch(new URL('../vendor/lamejs.js', import.meta.url))).text(); (0, eval)(t + '\n;self.lamejs = typeof lamejs !== "undefined" ? lamejs : self.lamejs;'); } const enc = new self.lamejs.Mp3Encoder(2, SR, kbps || 320), B = 1152, C = [], i16 = x => { const y = new Int16Array(B); for (let i = 0; i < x.length; i++) y[i] = Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))); return y; }; for (let i = 0; i < n; i += B) { const c = enc.encodeBuffer(i16(l.subarray(i, i + B)), i16(r.subarray(i, i + B))); if (c.length) C.push(new Uint8Array(c)); if (i % (B * 200) === 0) say(.9 + .1 * i / n); } const e = enc.flush(); if (e.length) C.push(new Uint8Array(e)); const s = C.reduce((a, c) => a + c.length, 0), bytes = new Uint8Array(s); let k = 0; for (const c of C) { bytes.set(c, k); k += c.length; } return { bytes, info };
  },
}; void pitchOf;
onmessage = async ({ data: { n, kind, data } }) => { try { const r = await DO[kind](data, p => postMessage({ n, p })); postMessage({ n, r }); } catch (e) { console.error(e); postMessage({ n, error: e?.message || String(e) }); } };
