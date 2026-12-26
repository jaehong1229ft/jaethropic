// 뒤에서 하는 일: 썸네일, 파형, 박자·무음·장면 찾기, 말 받아쓰기에 넘길 소리. 재생과 다른 스레드라 서로 막지 않는다.

import { MB, fileOf, dropFile, resample, RATE } from '../engine/media.js';
import { Loudness } from '../engine/dsp.js';
import * as A from '../engine/analysis.js';
import { Renderer } from '../engine/render.js';
import { Person } from '../engine/person.js';
import { patch } from '../model/delta.js';
import { seqOf } from '../model/view.js';
import { grid, pyramid, motion, pack } from '../engine/steady.js';

const post = (type, o, tr) => self.postMessage({ type, ...o }, tr || []), stop = new Set(); let lib = { media: {}, clips: {}, projects: {} };
class Halt extends Error { constructor() { super('취소됨'); this.halt = true; } }

/* ---------- 썸네일 ---------- */
const jobs = new Map(), tubes = new Map(), using = new Set(); let runs = 0;
const pad = new OffscreenCanvas(16, 16), ink = pad.getContext('2d', { alpha: true });
function tube(m) { const k = m.proxy || m.path; let t = tubes.get(k); if (t) tubes.delete(k); else t = { f: fileOf(m).frames({ plain: true }) }; tubes.set(k, t); if (tubes.size > 5) for (const [q, o] of tubes) if (!using.has(q) && q !== k) { o.f.close(); tubes.delete(q); break; } return t.f; }
/** 화면을 높이 h로 줄여 그림 한 장으로 */
function small(w, h, H, draw) { const W = Math.max(1, Math.round(H * w / h)); pad.width = W; pad.height = H; draw(ink, W, H); return pad.transferToImageBitmap(); }
async function thumb(j) {
  const m = lib.media[j.m]; if (!m || m.gone) throw new Error('파일이 없습니다.');
  if (m.kind === 'image') { const r = await fetch('/media?p=' + encodeURIComponent(m.proxy || m.path)); if (!r.ok) throw new Error('파일을 열 수 없습니다.'); const b = await createImageBitmap(await r.blob(), { imageOrientation: 'from-image' }); try { return small(b.width, b.height, j.h, (c, W, H) => { c.imageSmoothingQuality = 'high'; c.drawImage(b, 0, 0, W, H); }); } finally { b.close(); } }
  const f = tube(m); await f.ready(); let t = j.t + f.file.t0; if (j.tol) { const k = await f.packets.getKeyPacket(t + 1e-4, { verifyKeyPackets: true }); if (k && t - k.timestamp <= j.tol) t = k.timestamp; } const s = await f.at(t - f.file.t0); if (!s) throw new Error('화면이 없습니다.');
  return small(s.displayWidth, s.displayHeight, j.h, (c, W, H) => { c.imageSmoothingQuality = 'medium'; s.draw(c, 0, 0, W, H); });
}
async function pump() {
  runs++; try { for (;;) { let j = null; for (const x of jobs.values()) { const m = lib.media[x.m], k = m && (m.proxy || m.path); if (!using.has(k)) { x.p = k; j = x; if (!x.late) break; } } if (!j) break; jobs.delete(j.k); using.add(j.p); try { const b = await thumb(j); post('thumb', { k: j.k, b }, [b]); } catch (e) { post('thumb', { k: j.k, err: e.message }); } finally { using.delete(j.p); } } } finally { runs--; }
}

/* ---------- 타임라인 한 장면, 효과 미리보기 ---------- */
let R = null, line = Promise.resolve();
const render = () => { if (!R) { R = new Renderer(new OffscreenCanvas(16, 16), { feeds: 5 }); R.person = new Person(R.gl); R.fonts = 0; } return R; };
function shot(m) {
  line = line.catch(() => {}).then(async () => {
    if (stop.delete(m.id)) return; const S = m.seq || seqOf(lib, m.view); if (!S) return post('done', { id: m.id, error: '보여 줄 것이 없습니다.' });
    try { const r = render(), k = Math.min(1, m.w ? m.w / S.w : 1, m.h ? m.h / S.h : 1), W = Math.max(1, Math.round(S.w * k)), H = Math.max(1, Math.round(S.h * k)), x = await r.exact(S, m.t, m.lib ? { ...lib, ...m.lib } : lib, { w: W, h: H, caps: m.caps !== false, big: k === 1 }), d = r.gl.read(x); r.gl.free(x); if (m.raw) return post('done', { id: m.id, d, w: W, h: H }, [d.buffer]);
      const c = new OffscreenCanvas(W, H), g = c.getContext('2d'); g.putImageData(new ImageData(new Uint8ClampedArray(d.buffer), W, H), 0, 0); if (m.back) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = m.back; g.fillRect(0, 0, W, H); } if (m.bitmap) { const b = c.transferToImageBitmap(); return post('done', { id: m.id, b, w: W, h: H }, [b]); } post('done', { id: m.id, blob: await c.convertToBlob({ type: m.kind || 'image/jpeg', quality: m.q || .86 }), w: W, h: H });
    } catch (e) { post('done', { id: m.id, error: e.message }); }
  });
}

/* ---------- 파형 ---------- */
/** 1초에 100칸, 칸마다 [가장 큰 값, 평균 크기]. 작은 소리도 보이게 제곱근으로 적는다. 앞 4칸은 [판, 음량 LUFS, 가장 큰 값, 칸 수] */
async function peaks(m, id) {
  const name = `pk1-${m.id}-${Math.round(m.dur / 7056000)}.bin`, r = await fetch('/cache/' + name).catch(() => null); if (r?.ok) { const b = await r.arrayBuffer(), h = new Float32Array(b.slice(0, 16)); if (h[0] === 1 && b.byteLength === 16 + h[3] * 2) return { pk: new Uint8Array(b, 16), lufs: h[1], peak: h[2] }; }
  const f = await fileOf(m).open(); if (!f.a) throw new Error('소리가 없는 파일입니다.'); const sink = new MB.AudioSampleSink(f.a), n = Math.ceil(m.dur / 7056000), P = new Uint8Array(n * 2), ld = new Loudness(); let top = 0, sum = 0, cnt = 0, bin = 0, sent = performance.now(), L = new Float32Array(0), Q = L; const flush = () => { if (bin >= 0 && bin < n && cnt) { P[bin * 2] = Math.min(255, Math.round(Math.sqrt(top) * 255)); P[bin * 2 + 1] = Math.min(255, Math.round(Math.sqrt(Math.sqrt(sum / cnt)) * 255)); } top = sum = cnt = 0; };
  for await (const s of sink.samples()) { try { if (stop.has(id)) throw new Halt(); const c = s.numberOfFrames, sr = s.sampleRate, ch = s.numberOfChannels; if (L.length < c) { L = new Float32Array(c); Q = new Float32Array(c); } s.copyTo(L.subarray(0, c), { planeIndex: 0, format: 'f32-planar' }); if (ch > 1) s.copyTo(Q.subarray(0, c), { planeIndex: 1, format: 'f32-planar' }); else Q.set(L.subarray(0, c)); ld.run(L, Q, c); const p0 = (s.timestamp - f.t0) * 100, st = 100 / sr; for (let i = 0; i < c; i++) { const b = Math.floor(p0 + i * st + 1e-6); if (b !== bin) { flush(); bin = b; } const x = L[i] < 0 ? -L[i] : L[i], y = Q[i] < 0 ? -Q[i] : Q[i], v = x > y ? x : y; if (v > top) top = v; sum += v * v; cnt++; } } finally { s.close(); }
    if (performance.now() - sent > 500) { sent = performance.now(); post('part', { id, pk: P.slice(), at: bin / n }); } } flush();
  const h = new Float32Array([1, Number.isFinite(ld.whole()) ? ld.whole() : -70, ld.peak, n]), out = new Uint8Array(16 + P.length); out.set(new Uint8Array(h.buffer)); out.set(P, 16); fetch('/cache/' + name, { method: 'PUT', body: out }).catch(() => {}); return { pk: P, lufs: h[1], peak: h[2] };
}
/** 원본의 [a, b)초를 한 채널로 */
async function mono(m, a, b, rate, id) {
  const p = fileOf(m).sound(), k = RATE / rate, n = Math.max(0, Math.round((b - a) * rate)), out = new Float32Array(n), W = 48000 * 10, L = new Float32Array(W + 128), R0 = new Float32Array(W + 128); await p.ready();
  for (let at = 0; at < n;) { if (stop.has(id)) throw new Halt(); const c = Math.min(n - at, Math.floor(W / k)), s = Math.round((a + at / rate) * RATE) - 48, len = Math.ceil(c * k) + 96; await p.load(s, s + len); p.read(s, len, L, R0); for (let i = 0; i < len; i++) L[i] = (L[i] + R0[i]) * .5; if (k === 1) out.set(L.subarray(48, 48 + c), at); else resample(L.subarray(0, len), out.subarray(at, at + c), 48, k, c); at += c; if (id) post('part', { id, at: at / n }); } return out;
}
/** 갑자기 바뀌는 장면. 앞 화면과 견주려고 모든 화면을 작게 줄여 본다 */
async function scenes(m, a, b, id) {
  const f = await fileOf(m).open(), sink = new MB.VideoSampleSink(f.v), W = 48, H = 27, cv = new OffscreenCanvas(W, H), c = cv.getContext('2d', { willReadFrequently: true }), T = [], d = [], d2 = []; let p = null, q = null, n = 0; const diff = (x, y) => { let s = 0; for (let i = 0; i < x.length; i += 4) s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); return s / (W * H * 3); };
  for await (const s of sink.samples(a + f.t0, b + f.t0)) { try { if (stop.has(id)) throw new Halt(); c.drawImage(s.toCanvasImageSource ? s.toCanvasImageSource() : s, 0, 0, W, H); } finally { s.close(); } const x = c.getImageData(0, 0, W, H).data; T.push(s.timestamp - f.t0); d.push(p ? diff(p, x) : 0); d2.push(q ? diff(q, x) : 0); q = p; p = x; if (++n % 60 === 0) post('part', { id, at: (s.timestamp - f.t0 - a) / Math.max(.1, b - a) }); } return A.cuts(d, d2).map(i => T[i]);
}
/** 손떨림 보정에 쓸 움직임. 모든 화면을 작은 회색 그림으로 줄여 앞 화면과 견준다 */
async function steady(m, a, b, id) {
  const f = await fileOf(m).open(); if (!f.v) throw new Error('영상이 없는 파일입니다.'); const sink = new MB.VideoSampleSink(f.v), [W, H] = grid(m.video.w, m.video.h), cv = new OffscreenCanvas(W, H), c = cv.getContext('2d', { willReadFrequently: true, alpha: false }), T = [], M = [], g = new Float32Array(W * H); let p = null, was = null, lost = 0, sent = performance.now(); c.imageSmoothingQuality = 'medium';
  for await (const s of sink.samples(a + f.t0, b + f.t0)) { let t; try { if (stop.has(id)) throw new Halt(); t = s.timestamp - f.t0; s.draw(c, 0, 0, W, H); } finally { s.close(); } const x = c.getImageData(0, 0, W, H).data; for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = x[j] * .299 + x[j + 1] * .587 + x[j + 2] * .114; const q = pyramid(g, W, H); was = p ? motion(p, q, was) : { x: 0, y: 0, a: 0, s: 0, ok: true }; if (!was.ok) lost++; T.push(t); M.push(was); p = q; if (performance.now() - sent > 250) { sent = performance.now(); post('part', { id, at: (t - a) / Math.max(.1, b - a) }); } }
  if (T.length < 3) throw new Error('화면이 너무 적어 흔들림을 잴 수 없습니다.'); return { seg: pack(T, M, [W, H]), n: T.length, lost };
}
const media = id => { const m = lib.media[id]; if (!m || m.gone) throw new Error('파일이 없습니다.'); return m; };
const JOBS = {
  peaks: q => peaks(media(q.m), q.id), async beats(q) { const m = media(q.m), a = q.a || 0, b = Math.min(q.b ?? m.dur / 705600000, a + 900), x = await mono(m, a, b, 24000, q.id), r = A.beats(x, 24000); return { ...r, beats: r.beats.map(t => t + a), bars: r.bars.map(t => t + a) }; },
  async pcm(q) { const x = await mono(media(q.m), q.a, q.b, q.rate || 16000); return { x, buf: x.buffer }; }, async scenes(q) { const m = media(q.m); if (m.kind !== 'video') return []; return scenes(m, q.a || 0, q.b ?? m.dur / 705600000, q.id); },
  async steady(q) { return steady(media(q.m), q.a, q.b, q.id); },
  async sync(q) { const a = media(q.a), b = media(q.b), D = 705600000, x = await mono(a, 0, Math.min(600, a.dur / D), 12000), y = await mono(b, 0, Math.min(600, b.dur / D), 12000); return A.offset(x, y, 12000); }, async probe(q) { const f = fileOf({ path: q.path }); try { return await f.probe(); } finally { dropFile(q.path); } },
};
self.onmessage = async e => {
  const m = e.data; switch (m.type) {
    case 'lib': { const old = lib; lib = patch(lib, m.d); for (const id in old.media) { const a = old.media[id], b = lib.media[id]; if (a !== b && (!b || a.path !== b.path || a.proxy !== b.proxy || a.gone !== b.gone)) { dropFile(a.proxy || a.path); const t = tubes.get(a.proxy || a.path); if (t && !using.has(a.proxy || a.path)) { t.f.close(); tubes.delete(a.proxy || a.path); } } } break; }
    case 'thumbs': for (const j of jobs.values()) j.late = 1; for (const j of m.list) { jobs.delete(j.k); jobs.set(j.k, j); } for (let n = Math.min(2, jobs.size) - runs; n > 0; n--) pump(); break; case 'forget': for (const k of m.list) jobs.delete(k); break; case 'shot': shot(m); break; case 'stop': stop.add(m.id); break;
    case 'fonts': for (const f of m.list) { const x = new FontFace(f.name, `url(${f.url})`, f.o || {}); await x.load().then(() => self.fonts.add(x), () => {}); } if (R) R.fonts++; break;
    case 'job': try { const r = await JOBS[m.what](m); post('done', { id: m.id, r }, r?.buf ? [r.buf] : []); } catch (x) { if (!x.halt && !x.gone && m.what !== 'probe') console.error(m.what, x); // 없어진 파일과 읽지 못하는 형식은 부른 쪽이 알아서 다룬다
      post('done', { id: m.id, error: x.halt ? 'halt' : x.message, gone: x.gone }); } finally { stop.delete(m.id); }
  }
};
