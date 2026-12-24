// 계산 워커: 늘이기, 분석, 보컬 분리, 파일로 내보내기. 화면과 따로 돌아 앱이 멈추지 않는다.
import * as A from '../dsp/analysis.js';
import { stretch, warpMap, tuneCurve } from '../dsp/stretch.js';
import { split, parts } from '../dsp/stems.js';
import { shared, wav } from '../dsp/files.js';
import { Core } from '../engine/core.js';
import { render } from '../engine/compile.js';
import { FFT, hann } from '../engine/dsp.js';
import { SR } from '../music/time.js';

const DO = {
  stretch({ ch, rev, warp, ratio, st, tune, keep }) {
    let X = ch; if (rev) X = ch.map(x => { const o = new Float32Array(x.length); for (let i = 0, n = x.length; i < n; i++) o[i] = x[n - 1 - i]; return o; }); const M = warpMap(warp, ratio, X[0].length / SR); let pit = st ? () => st : null;
    if (tune?.length) { const c = A.pitch(A.mono(X), SR), f = tuneCurve(tune, c); pit = t => f(M.inv(t)) + st; } return stretch(X, SR, M, pit, !!(tune?.length || keep));
  },
  analyze({ ch, what, o }) {
    const m = A.mono(ch); switch (what) {
      case 'tempo': return A.tempo(m, SR); case 'key': return A.key(m, SR); case 'chords': return A.chords(m, SR, o.seg || .5, o.start || 0); case 'onsets': return A.onsets(m, SR, o.sens ?? 50); case 'drums': return A.drums(m, SR, o.sens ?? 50);
      case 'notes': { const c = A.pitch(m, SR); return { notes: A.notes(c), hop: c.hop, f: c.f }; } case 'loud': return { ...A.loudness(ch, SR), ...A.balance(ch, SR) };
    } throw new Error('모르는 분석');
  },
  async stems({ ch, four }, say) { const ort = await import('../vendor/ort/ort.wasm.min.mjs'); ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1; ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href; const g = async n => { const r = await fetch(new URL(`../vendor/stems/${n}.fp16.onnx`, import.meta.url)); if (!r.ok) throw new Error('보컬 분리 모델이 없습니다. tools/fetch.sh를 실행하세요.'); return new Uint8Array(await r.arrayBuffer()); }; const models = { vocals: await g('vocals'), accompaniment: await g('accompaniment') }; return split(ort, models, ch, SR, say, four); },
  parts: ({ ch }) => parts(ch, SR),
  /** 듣는 대신 재기: 전체 크기, 음역의 균형, 트랙마다의 크기, 마디 흐름, 그림으로 그릴 값 */
  async listen({ P, strips, assets, from, to, tail, marks = [] }, say) {
    const L = [], R = []; let n = 0, core; for await (const x of render(Core, P, strips, assets, { from, to, tail, sum: true })) { L.push(x.L); R.push(x.R); n += x.L.length; core = x.core; if (L.length % 12 === 0) say(x.p * .85); }
    const l = new Float32Array(n), r = new Float32Array(n); let o = 0; for (let i = 0; i < L.length; i++) { l.set(L[i], o); r.set(R[i], o); o += L[i].length; } const db = e => e > 1e-12 ? 10 * Math.log10(e) : -96, q = A.loudness([l, r], SR);
    const tracks = [...core.S.values()].filter(s => s.tal).map(s => { const t = s.tal, b = t.lo + t.mid + t.hi || 1; return { id: s.id, rms: db((t.l + t.r) / 2 / n), peak: 20 * Math.log10(Math.max(1.6e-5, t.pk)), lo: t.lo / b, mid: t.mid / b, hi: t.hi / b, side: (t.r - t.l) / (t.l + t.r || 1) }; });
    const parts = marks.map(([a, b]) => { a = Math.min(n, Math.round(a * SR)); b = Math.min(n, Math.round(b * SR)); if (b - a < 2400) return null; return { ...A.loudness([l.subarray(a, b), r.subarray(a, b)], SR), rms: db(l.subarray(a, b).reduce((s, v) => s + v * v, 0) / (b - a)) }; });
    const W = 900, H = 160, N = 4096, F = new FFT(N), w = hann(N), re = new Float32Array(N), im = new Float32Array(N), spec = new Uint8Array(W * H), top = new Float32Array(W); for (let x = 0; x < W; x++) { const a = Math.floor(x / W * n), b = Math.floor((x + 1) / W * n); for (let i = a; i < b; i++) { const v = Math.max(Math.abs(l[i]), Math.abs(r[i])); if (v > top[x]) top[x] = v; } const c = Math.max(0, Math.min(n - N, ((a + b) >> 1) - N / 2)); for (let i = 0; i < N; i++) { re[i] = ((l[c + i] || 0) + (r[c + i] || 0)) * .5 * w[i]; im[i] = 0; } F.run(re, im); for (let y = 0; y < H; y++) { const f0 = 30 * Math.pow(600, y / H), f1 = 30 * Math.pow(600, (y + 1) / H), k0 = Math.max(1, Math.floor(f0 * N / SR)), k1 = Math.max(k0 + 1, Math.ceil(f1 * N / SR)); let m = 0; for (let k = k0; k < k1 && k < N / 2; k++) m = Math.max(m, re[k] * re[k] + im[k] * im[k]); spec[(H - 1 - y) * W + x] = Math.max(0, Math.min(255, (db(m / (N * N / 16)) + 84 + y / H * 12) * 3.2)); } }
    return { info: { lufs: q.lufs, peak: q.peak, dur: n / SR }, bal: A.balance([l, r], SR), tracks, parts, pic: { W, H, spec, top } };
  },
  /** 곡을 끝까지 계산한다. out: 'raw'(채널) | 'wav' | 'mp3' */
  async bounce({ P, strips, assets, from, to, tail, out, bits, kbps, norm }, say) {
    const L = [], R = []; let n = 0; for await (const x of render(Core, P, strips, assets, { from, to, tail })) { L.push(x.L); R.push(x.R); n += x.L.length; if (L.length % 12 === 0) say(x.p * .9); }
    const l = shared(n), r = shared(n); let o = 0; for (let i = 0; i < L.length; i++) { l.set(L[i], o); r.set(R[i], o); o += L[i].length; } const q = A.loudness([l, r], SR); let g = 1; if (norm === 'peak') g = Math.min(8, .891 / Math.max(1e-6, q.peak)); else if (typeof norm === 'number') g = Math.min(Math.pow(10, (norm - q.lufs) / 20), .891 / Math.max(1e-6, q.peak)); if (g !== 1) for (let i = 0; i < n; i++) { l[i] *= g; r[i] *= g; }
    const info = { lufs: q.lufs + 20 * Math.log10(g), peak: q.peak * g, dur: n / SR }; if (out === 'raw') return { ch: [l, r], info }; if (out === 'info') return { info, bal: A.balance([l, r], SR) }; if (out === 'wav') return { bytes: new Uint8Array(wav([l, r], SR, bits || 24)), info };
    const lame = await import('../vendor/lamejs.js'), enc = new lame.Mp3Encoder(2, SR, kbps || 320), B = 1152, C = [], i16 = x => { const y = new Int16Array(B); for (let i = 0; i < x.length; i++) y[i] = Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))); return y; }; for (let i = 0; i < n; i += B) { const c = enc.encodeBuffer(i16(l.subarray(i, i + B)), i16(r.subarray(i, i + B))); if (c.length) C.push(new Uint8Array(c)); if (i % (B * 200) === 0) say(.9 + .1 * i / n); } const e = enc.flush(); if (e.length) C.push(new Uint8Array(e)); const s = C.reduce((a, c) => a + c.length, 0), bytes = new Uint8Array(s); let k = 0; for (const c of C) { bytes.set(c, k); k += c.length; } return { bytes, info };
  },
};
onmessage = async ({ data: { n, kind, data } }) => { try { const r = await DO[kind](data, p => postMessage({ n, p })); postMessage({ n, r }); } catch (e) { console.error(e); postMessage({ n, error: e?.message || String(e) }); } };
