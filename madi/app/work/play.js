// 재생 작업자. 화면 쪽과 떨어진 스레드에서 그림을 그리고 소리를 섞는다. 그래서 창이 바빠도 재생이 끊기지 않는다.
// 시계는 소리다. 소리가 얼마나 나갔는지를 보고 그 순간의 그림을 그린다. 늦으면 그림을 건너뛰고 소리는 그대로 간다.

import { Renderer } from '../engine/render.js';
import { Mixer, PER } from '../engine/mix.js';
import { Wsola } from '../engine/dsp.js';
import { Person } from '../engine/person.js';
import { dropFile } from '../engine/media.js';
import { patch } from '../model/delta.js';
import { seqOf } from '../model/view.js';
import { seqDur } from '../model/doc.js';
import { floorF, SEC } from '../model/time.js';

const N = 1 << 17, AHEAD = 13000, CHUNK = 2048, post = (type, o, tr) => self.postMessage({ type, ...o }, tr || []), sleep = ms => new Promise(r => setTimeout(r, ms));
let R, mx, ctl, L, Q, lib = null, view = null, S = null, size = { w: 960, h: 540 }, opt = { quality: 'best', caps: true }, on = false, lag = 0, ws = new Wsola();
let t0 = 0, rate = 1, end = 0, loop = null, gen = 0, w = 0, clock = null, last = -1, now = 0, want = null, busy = false, drops = 0, meters = [], scope = 0, scopeAt = 0, slow = 0, half = false, muted = false;

/** 화면에 나가고 있는 소리의 자리(표본). 128개씩 뛰는 값을 고르게 편다 */
function heard() {
  const p = performance.now(), r = Atomics.load(ctl, 6) === gen ? Atomics.load(ctl, 3) : 0; if (!clock) clock = { s: r, p, seen: r, at: p, wall: false };
  if (r !== clock.seen) { clock.seen = r; clock.at = p; clock.wall = false; const g = clock.s + (p - clock.p) * 48, e = r - g; clock.s = Math.abs(e) > 4000 ? r : g + e * .08; clock.p = p; return clock.s; }
  if (!clock.wall && p - clock.at > 400 && (w - r > 4000 || muted)) { clock.wall = true; clock.p = p; clock.s = r; post('nosound', {}); }
  const g = clock.s + (p - clock.p) * 48; return clock.wall ? g : Math.min(g, r + 2400);
}
const head = () => t0 + rate * Math.max(0, heard() - lag * 48000) * PER;

/* ---------- 소리 ---------- */
async function feed(g) {
  const root = rate === 1 ? null : mx.sub(S, lib, 'r/'), base = Math.round(t0 / PER), l = new Float32Array(CHUNK), r = new Float32Array(CHUNK), far = [null, null]; ws = new Wsola();
  while (on && g === gen) {
    const read = clock?.wall ? Math.max(0, Math.floor(clock.s + (performance.now() - clock.p) * 48)) : Atomics.load(ctl, 6) === g ? Atomics.load(ctl, 3) : 0; if (w - read > AHEAD) { await sleep(12); continue; } if (clock?.wall && read > w + 4800) { w = read; }
    const a = base + (rate === 1 ? w : Math.round(w * rate)); if (rate > 0 ? a * PER >= end : a * PER <= end) { Atomics.store(ctl, 5, 1); if (!clock?.wall) await sleep(20); else await sleep(20); w += clock?.wall ? 0 : 0; continue; }
    try {
      if (muted || Math.abs(rate) > 4) { l.fill(0); r.fill(0); }
      else if (rate === 1) { if (!mx.ready(S, lib, a, a + CHUNK)) await mx.load(S, lib, a, a + CHUNK * 4); if (g !== gen) return; mx.mix(S, lib, a, CHUNK, l, r); const f = Math.floor((a + 96000) / 24000); if (far[0] !== f && !far[1]) { far[0] = f; far[1] = mx.load(S, lib, a + CHUNK, a + 120000).catch(() => {}).finally(() => { far[1] = null; }); } }
      else { const b = base + Math.round((w + CHUNK) * rate), lo = Math.min(a, b) - 6000, hi = Math.max(a, b) + 6000; if (!root.has(lo, hi)) await root.load(lo, hi); if (g !== gen) return; ws.run(w, CHUNK, k => base + k * rate, (p, n, x, y) => root.read(p, n, x, y), l, r); }
    } catch (e) { console.error(e); l.fill(0); r.fill(0); }
    if (g !== gen) return; write(l, r, CHUNK); let pl = 0, pr = 0; for (let i = 0; i < CHUNK; i++) { const x = Math.abs(l[i]), y = Math.abs(r[i]); if (x > pl) pl = x; if (y > pr) pr = y; } meters.push([w, pl, pr]); if (w < 16000) await 0; else await sleep(0);
  }
}
function write(l, r, n) { const p = w & (N - 1), m = Math.min(n, N - p); L.set(l.subarray(0, m), p); Q.set(r.subarray(0, m), p); if (m < n) { L.set(l.subarray(m, n), 0); Q.set(r.subarray(m, n), 0); } w += n; Atomics.store(ctl, 2, w); }
const flush = () => { Atomics.store(ctl, 2, 0); Atomics.store(ctl, 5, 0); w = 0; gen = Atomics.add(ctl, 1, 1) + 1; clock = null; meters = []; return gen; };
/** 훑는 동안 그 자리의 소리를 짧게 들려준다 */
let grain = 0; async function scrub(t) {
  if (muted || !S) return; const r = Atomics.load(ctl, 6) === gen ? Atomics.load(ctl, 3) : 0; if (!grain) flush(); const g = ++grain, n = 4320, a = Math.round(t / PER); if (w - r > 1500) return; await mx.load(S, lib, a, a + n).catch(() => {}); if (on || g !== grain) return; const l = new Float32Array(n), q = new Float32Array(n); for (let i = 0; i < n; i += 2160) mx.mix(S, lib, a + i, 2160, l.subarray(i, i + 2160), q.subarray(i, i + 2160), 's/'); for (let i = 0; i < 360; i++) { const k = i / 360; l[i] *= k; q[i] *= k; l[n - 1 - i] *= k; q[n - 1 - i] *= k; } Atomics.store(ctl, 5, 1); write(l, q, n); Atomics.store(ctl, 0, 1);
}

/* ---------- 그림 ---------- */
const dims = () => { const k = opt.quality === 'fast' || (on && half) ? .5 : 1; return { w: Math.max(2, Math.round(size.w * k)), h: Math.max(2, Math.round(size.h * k)), caps: opt.caps }; };
function present(x, t) { R.show(x); if (scope && performance.now() - scopeAt > (on ? 100 : 0)) { scopeAt = performance.now(); const d = R.gl.read(x, 256, 144); post('scope', { d, w: 256, h: 144 }, [d.buffer]); } R.gl.free(x); now = t; }
/** 맨 끝에서는 그다음 프레임이 없으므로 마지막 프레임을 보여 준다 */
const edge = (s, t) => Math.max(0, Math.min(t, seqDur(s) - s.fd));
/** 멈춘 화면. 여러 번 부르면 가장 나중 것만 그린다 */
async function still() {
  if (busy) return; busy = true; try { while (want && !on) { const q = want; want = null; if (!S) { blank(); break; } const s = S, x = await R.exact(s, edge(s, q.t), lib, dims()).catch(e => { console.error(e); return null; }); if (x) { if (on) R.gl.free(x); else present(x, q.t); } post('still', { t: q.t, n: q.n, seq: s.id }); } } finally { busy = false; }
}
const blank = () => { const g = R.gl.g; g.bindFramebuffer(g.FRAMEBUFFER, null); g.clearColor(0, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT); };
const frame = self.requestAnimationFrame ? f => self.requestAnimationFrame(f) : f => setTimeout(f, 8);
function tick() {
  if (!on) return; frame(tick); const t = head(), stop = rate > 0 ? t >= end : t <= end; while (meters.length && meters[0][0] < heard()) { const m = meters.shift(); if (!meters.length || meters[0][0] >= heard()) post('meter', { l: m[1], r: m[2] }); }
  if (stop) { if (loop) return play({ t: loop[0], rate, end: loop[1], loop }); halt(); const e = rate > 0 ? Math.max(0, end - S.fd) : end; want = { t: opt.stay === false ? e : end, n: -1 }; want.t = Math.max(0, Math.min(want.t, end)); post('ended', { t: end }); still(); return; }
  const f = Math.max(0, floorF(Math.max(0, t), S.fd)); if (f === last) return; const skip = last < 0 ? 0 : Math.abs(f - last) / S.fd - Math.max(1, Math.abs(rate)); if (skip >= .99) drops += Math.round(skip); last = f; const a = performance.now(); let x; try { x = R.live(S, f, lib, { ...dims(), dir: Math.sign(rate) }); } catch (e) { console.error(e); return; } present(x.target, f); R.prepare(S, f, lib, rate > 0 ? 1 : -1); R.feeds.sweep(3000);
  const ms = performance.now() - a; slow = slow * .9 + (ms > S.fd / SEC * 850 ? .1 : 0); if (slow > .6 && !half && opt.quality !== 'fast') { half = true; slow = 0; } post('time', { t: f, late: x.late, drops });
}
async function play(m) {
  halt(true); t0 = m.t; rate = m.rate || 1; end = m.end ?? (rate > 0 ? seqDur(S) : 0); loop = m.loop || null; if (!S || (rate > 0 ? t0 >= end : t0 <= end)) return post('ended', { t: t0 }); grain = 0; const g = flush(); last = -1; drops = 0; half = false; slow = 0; const a = Math.round(t0 / PER); on = true;
  // 첫 화면과 첫 소리가 준비된 다음 시작한다
  await Promise.all([rate > 0 ? R.exact(S, floorF(t0, S.fd), lib, dims()).then(x => { if (x) { if (g === gen) present(x, t0); else R.gl.free(x); } }).catch(() => {}) : null, muted || rate !== 1 ? null : mx.load(S, lib, a, a + CHUNK * 7).catch(() => {})]); if (g !== gen) return;
  feed(g); for (let i = 0; i < 30 && w < CHUNK * 3 && g === gen; i++) await sleep(5); if (g !== gen) return; Atomics.store(ctl, 0, 1); post('state', { on: true, rate }); frame(tick);
}
function halt(quiet) { if (on) now = Math.max(0, Math.min(head(), Math.max(end, t0))); on = false; Atomics.store(ctl, 0, 0); gen = Atomics.add(ctl, 1, 1) + 1; if (!quiet) { post('state', { on: false, t: S ? floorF(now, S.fd) : 0 }); post('meter', { l: 0, r: 0 }); } }

/* ---------- 부탁 받기 ---------- */
async function shot(m) {
  const s = m.view ? seqOf(lib, m.view) : S; if (!s) return post('shot', { id: m.id, error: '보여 줄 것이 없습니다.' }); try { const k = Math.min(1, m.w ? m.w / s.w : 1, m.h ? m.h / s.h : 1), W = Math.round(s.w * k), H = Math.round(s.h * k), x = await R.exact(s, m.t, lib, { w: W, h: H, caps: m.caps !== false, big: k === 1 }), d = R.gl.read(x); R.gl.free(x); if (m.raw) return post('shot', { id: m.id, d, w: W, h: H }, [d.buffer]);
    const c = new OffscreenCanvas(W, H), g = c.getContext('2d'); g.putImageData(new ImageData(new Uint8ClampedArray(d.buffer), W, H), 0, 0); const kind = m.kind || 'image/jpeg'; if (kind !== 'image/png') { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); } post('shot', { id: m.id, blob: await c.convertToBlob({ type: kind, quality: m.q || .86 }), w: W, h: H }); } catch (e) { post('shot', { id: m.id, error: e.message }); }
}
const redo = () => { if (!on) { want ||= { t: last0(), n: -1 }; still(); } }, last0 = () => S ? Math.max(0, floorF(now, S.fd)) : 0;
const HOW = {
  init(m) { ctl = new Int32Array(m.ctl); L = new Float32Array(m.buf, 0, N); Q = new Float32Array(m.buf, N * 4, N); R = new Renderer(m.canvas, { feeds: 10 }); R.person = new Person(R.gl); mx = new Mixer(); R.fonts = 0; const bad = (x, e) => post('bad', { media: x?.id, name: x?.name, text: e?.message || String(e) }); R.onError = bad; mx.onError = bad; R.onRestore = redo; blank(); post('ready', { max: R.gl.max }); },
  lib(m) { const old = lib; lib = patch(lib, m.d); if (old) for (const id in old.media) { const a = old.media[id], b = lib.media[id]; if (a !== b && (!b || a.path !== b.path || a.proxy !== b.proxy || a.gone !== b.gone)) { dropFile(a.proxy || a.path); R.errors.delete(id); mx.errors.delete(id); } } S = seqOf(lib, view); if (on && !S) halt(); if (m.draw !== false) redo(); },
  view(m) { if (on) halt(); view = m.view; S = seqOf(lib, view); now = m.t || 0; want = { t: now, n: m.n }; still(); },
  size(m) { size = { w: m.w, h: m.h }; R.size(m.w, m.h); if (on) last = -1; redo(); }, opt(m) { Object.assign(opt, m.o); if ('muted' in m.o) muted = m.o.muted; if (on) { last = -1; } redo(); },
  seek(m) { if (on) halt(); now = m.t; want = { t: m.t, n: m.n }; still(); if (m.sound) scrub(m.t); }, hush() { if (!on && grain) { grain = 0; Atomics.store(ctl, 0, 0); gen = Atomics.add(ctl, 1, 1) + 1; } }, play, stop() { if (on) { halt(); want = { t: last0(), n: -1 }; still(); } }, roles(m) { mx.roles(m.off, m.solo); }, lag(m) { lag = m.s; }, scope(m) { scope = m.on; scopeAt = 0; redo(); }, shot,
  async fonts(m) { for (const f of m.list) { const x = new FontFace(f.name, `url(${f.url})`, f.o || {}); await x.load().then(() => self.fonts.add(x), () => {}); } R.fonts++; redo(); },
};
self.onmessage = e => { const m = e.data; try { const r = HOW[m.type]?.(m); r?.catch?.(x => { console.error(x); post('fault', { text: x.message }); }); } catch (x) { console.error(x); post('fault', { text: x.message }); } };
