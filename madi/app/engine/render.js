// 한 순간의 화면을 그린다. 아래층부터 차례로: 원본 → 화면에 맞춤 → 효과 → 자르기·왜곡·변형 → 블렌드로 얹기.
// 두 가지로 쓴다. exact()는 필요한 화면이 다 풀릴 때까지 기다린다(멈춘 화면, 내보내기, 썸네일). live()는 기다리지 않고 준비된 것으로 그린다(재생).

import { GL, COPY, SHOW, mat } from './gl.js';
import { applyFx } from './fx.js';
import { applyTrans } from './trans.js';
import { FX, GENS, defaults } from './fxdefs.js';
import { GEN, drawGL } from './gen.js';
import { drawText, drawGen, drawShape, still, capLook } from './text.js';
import { fileOf, Backward } from './media.js';
import { fix } from './steady.js';
import { stack, srcAt, near } from '../model/eval.js';
import { place, poseAt, conform } from '../model/pose.js';
import { val } from '../model/keys.js';
import { rateAt } from '../model/speed.js';
import { source } from '../model/doc.js';
import { SEC } from '../model/time.js';

/* ---------- 층 하나를 자리에 놓는 셰이더 ---------- */
const PICK = `uniform sampler2D a; uniform mat3 m, uvm; uniform vec4 box; uniform float op; uniform vec2 ts;
vec4 cubic(vec2 u){ vec2 p = u * ts, i = floor(p - .5) + .5, f = p - i, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2, a0 = (i - 1.) / ts, a3 = (i + 2.) / ts, a12 = (i + w2 / w12) / ts;
  vec4 r = texture(a, vec2(a12.x, a12.y)) * w12.x * w12.y + texture(a, vec2(a12.x, a0.y)) * w12.x * w0.y + texture(a, vec2(a0.x, a12.y)) * w0.x * w12.y + texture(a, vec2(a3.x, a12.y)) * w3.x * w12.y + texture(a, vec2(a12.x, a3.y)) * w12.x * w3.y + texture(a, a0) * w0.x * w0.y + texture(a, vec2(a3.x, a0.y)) * w3.x * w0.y + texture(a, vec2(a0.x, a3.y)) * w0.x * w3.y + texture(a, a3) * w3.x * w3.y; r.a = clamp(r.a, 0., 1.); r.rgb = clamp(r.rgb, 0., max(r.a, 1.)); return r; }
float cov; vec4 pick(){ vec3 q = m * vec3(v * size, 1.); cov = 0.; if (q.z <= 0.) return vec4(0); vec2 p = q.xy / q.z, ax = vec2(dFdx(p.x), dFdy(p.x)), ay = vec2(dFdx(p.y), dFdy(p.y)), e = min(p - box.xy, box.zw - p) / max(vec2(length(ax), length(ay)), 1e-6) + .5; cov = clamp(e.x, 0., 1.) * clamp(e.y, 0., 1.);
  vec2 u = (uvm * vec3(p, 1.)).xy, dx = dFdx(u), dy = dFdy(u); float r = max(length(dx * ts), length(dy * ts)); if (cov <= 0.) return vec4(0); u = (uvm * vec3(clamp(p, box.xy, box.zw), 1.)).xy;
  if (r > 1.3) { int n = int(clamp(ceil(r * .5 + .2), 2., 6.)); vec4 s = vec4(0); for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) { vec2 g = (vec2(x, y) + .5) / float(n) - .5; s += texture(a, u + dx * g.x + dy * g.y); } return s / float(n * n); } return r < .92 ? cubic(u) : texture(a, u); }
`;
const LAYER = PICK + `void main(){ vec4 c = pick(); o = c * cov * op; }`;
const MIX = PICK + `uniform sampler2D b; void main(){ vec4 c = pick(); o = mix(texture(b, v), c, cov * op); }`;
const MODES = ['normal', 'subtract', 'darken', 'multiply', 'burn', 'lburn', 'add', 'lighten', 'screen', 'dodge', 'overlay', 'soft', 'hard', 'vivid', 'linear', 'pin', 'hardmix', 'difference', 'exclusion', 'hueb', 'color', 'luminosity', 'stencil', 'stencill', 'silhouette', 'silhouettel', 'behind'];
const BLEND = PICK + `uniform sampler2D b; uniform int mode; float sat(vec3 c){ return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); } vec3 clip(vec3 c){ float l = lum(c), n = min(c.r, min(c.g, c.b)), x = max(c.r, max(c.g, c.b)); if (n < 0.) c = l + (c - l) * l / max(l - n, 1e-4); if (x > 1.) c = l + (c - l) * (1. - l) / max(x - l, 1e-4); return c; } vec3 setL(vec3 c, float l){ return clip(c + l - lum(c)); } vec3 setS(vec3 c, float s){ float n = min(c.r, min(c.g, c.b)), x = max(c.r, max(c.g, c.b)); return x > n ? (c - n) * s / (x - n) : vec3(0); }
vec3 burn(vec3 d, vec3 s){ return 1. - min(vec3(1), (1. - d) / max(s, vec3(.0001))); } vec3 dodge(vec3 d, vec3 s){ return min(vec3(1), d / max(1. - s, vec3(.0001))); } vec3 hard(vec3 d, vec3 s){ return mix(2. * d * s, 1. - 2. * (1. - d) * (1. - s), step(.5, s)); }
vec3 f(vec3 d, vec3 s){ switch (mode) { case 1: return max(d - s, 0.); case 2: return min(d, s); case 3: return d * s; case 4: return burn(d, s); case 5: return max(d + s - 1., 0.); case 6: return min(d + s, 1.); case 7: return max(d, s); case 8: return d + s - d * s; case 9: return dodge(d, s); case 10: return hard(s, d); case 11: { vec3 g = mix(sqrt(d), ((16. * d - 12.) * d + 4.) * d, step(d, vec3(.25))); return mix(d - (1. - 2. * s) * d * (1. - d), d + (2. * s - 1.) * (g - d), step(.5, s)); } case 12: return hard(d, s); case 13: return mix(burn(d, 2. * s), dodge(d, 2. * s - 1.), step(.5, s)); case 14: return clamp(d + 2. * s - 1., 0., 1.); case 15: return mix(min(d, 2. * s), max(d, 2. * s - 1.), step(.5, s)); case 16: return step(1., d + s); case 17: return abs(d - s); case 18: return d + s - 2. * d * s; case 19: return setL(setS(s, sat(d)), lum(d)); case 20: return setL(s, lum(d)); case 21: return setL(d, lum(s)); } return s; }
void main(){ vec4 s = pick() * cov, d = texture(b, v); if (mode == 22) { o = mix(d, d * s.a, op); return; } if (mode == 23) { o = mix(d, d * lum(s.rgb), op); return; } if (mode == 24) { o = d * (1. - s.a * op); return; } if (mode == 25) { o = d * (1. - lum(s.rgb) * op); return; } s *= op; if (mode == 26) { o = d + s * (1. - d.a); return; } vec3 cs = clamp(un(s).rgb, 0., 1.), cd = clamp(un(d).rgb, 0., 1.); o = vec4(s.rgb * (1. - d.a) + d.rgb * (1. - s.a) + f(cd, cs) * s.a * d.a, s.a + d.a - s.a * d.a); }`;
const TWO = `uniform sampler2D a, b; uniform float q; void main(){ o = mix(texture(a, v), texture(b, v), q); }`;
/** 표시용 행렬: 원본 자리(가운데 0,0, 위가 +)를 텍스처 자리로. rot은 파일에 적힌 돌림(시계 방향) */
const uvOf = (w, h, top, rot = 0) => { const D = mat.mul(mat.scale(1, top ? -1 : 1), mat.mul(mat.scale(1 / w, 1 / h), mat.id())), n = mat.mul(mat.move(.5, .5), D); if (!rot) return n; const R = { 90: [0, -1, 0, 1, 0, 0, 0, 1, 1], 180: [-1, 0, 0, 0, -1, 0, 1, 1, 1], 270: [0, 1, 0, -1, 0, 0, 1, 0, 1] }[rot]; return R ? mat.mul(R, n) : n; };

/** 파일을 푸는 창구들. 클립마다 하나씩 쓰고, 이어지는 클립은 앞 클립이 쓰던 것을 물려받는다 */
class Feeds {
  constructor(max = 9) { this.max = max; this.map = new Map(); this.tick = 0; }
  get(key, m, sec, rev) {
    const path = m.proxy || m.path, file = fileOf(m); let e = this.map.get(key); if (e && (e.f.file !== file || e.rev !== rev)) { this.drop(key); e = null; }
    if (!e) { for (const [k, x] of this.map) { const at = x.f.t - (m.t0 || 0); if (x.f.file === file && x.rev === rev && x.tick < this.tick && !rev && sec > at - .06 && sec < at + .7) { this.map.delete(k); e = x; break; } } e ||= { path, rev, f: rev ? new Backward(file, 12) : file.frames(), tex: null, ts: null }; this.map.set(key, e); }
    e.tick = this.tick; e.used = performance.now(); return e;
  }
  drop(key) { const e = this.map.get(key); if (e) { this.map.delete(key); e.f.close(); this.gone?.(e); } }
  sweep(age = 6000) { const now = performance.now(), L = [...this.map].filter(([, e]) => e.tick < this.tick).sort((a, b) => a[1].used - b[1].used); for (const [k, e] of L) if (this.map.size > this.max || now - e.used > age) this.drop(k); }
  close() { for (const k of [...this.map.keys()]) this.drop(k); }
}

export class Renderer {
  constructor(canvas, { feeds } = {}) {
    this.canvas = canvas; this.gl = new GL(canvas); this.feeds = new Feeds(feeds); this.feeds.gone = e => { this.gl.drop(e.tex); this.gl.drop(e.tex2); }; this.images = new Map(); this.texts = new Map(); this.luts = new Map(); this.seed = 0; this.errors = new Map(); this.pad = new OffscreenCanvas(16, 16);
    this.gl.onRestore = () => { for (const e of this.feeds.map.values()) e.tex = e.tex2 = e.ts = null; this.images.clear(); this.texts.clear(); this.onRestore?.(); };
    this.assets = { lut: p => this.luts.get(p)?.lut || null, person: c => this.person?.mask(c) || null };
  }
  /* ---------- 원본 준비 ---------- */
  /** 층들이 쓸 원본을 모은다. live면 기다리지 않는다. 결과는 C.res(층 → 원본)에 담긴다 */
  load(layers, C, pre, jobs) {
    const one = l => {
      if (!l) return; const it = l.it; for (const f of it.fx || []) if (!f.off) { if (f.kind === 'lut') this.lut(val(f.p?.file, l.t)?.path, jobs, C); if (f.kind === 'person' && this.person) { const j = this.person.ready(); if (j && !C.live) jobs.push(j); } } if (it.type !== 'clip') return;
      if (it.comp) { const S = C.lib.clips[it.comp]; if (!S || C.depth > 14) return C.res.set(l, { gone: true, w: C.W, h: C.H }); const t = srcAt(it, l.t, C.lib, S.fd), s = stack(S, Math.floor(t / S.fd) * S.fd, C.lib); C.res.set(l, { sub: s, S, t, w: S.w, h: S.h }); C.depth++; this.load(s.layers, C, pre + it.id + '/', jobs); C.depth--; return; }
      const m = C.lib.media[it.media]; if (!m || m.gone) return C.res.set(l, { gone: true, name: m?.name, w: m?.video?.w || C.W, h: m?.video?.h || C.H });
      const base = { w: m.video?.w || C.W, h: m.video?.h || C.H, top: true, m }, fail = e => { this.errors.set(m.id, e); this.onError?.(m, e); C.res.set(l, { ...base, gone: true, why: e?.message, name: m.name }); };
      if (m.kind === 'image') { const g = this.image(m, C); if (g.tex) C.res.set(l, { ...base, tex: g.tex }); else if (C.live) C.late = true; else jobs.push(g.job.then(x => C.res.set(l, { ...base, tex: x.tex }), fail)); return; }
      const sec = srcAt(it, l.t, C.lib, C.fd) / SEC, rate = it.ret ? rateAt(it, l.t) : 1, rev = C.live && rate * C.dir < -.01, e = this.feeds.get(pre + it.id, m, sec, rev), soft = it.ret?.blend && rate > 0 && rate < .95 && !rev;
      const done = s => { if (!s) return fail(new Error('그 시각의 화면이 없습니다.')); this.put(e, s); const r = { ...base, tex: e.tex, rot: s.rotation, sec: s.timestamp - e.f.file.t0 }; if (soft) { const n = e.f.out?.[e.f.out.indexOf(s) + 1]; if (n) { const q = Math.min(1, Math.max(0, (sec + e.f.file.t0 - s.timestamp) / Math.max(1e-4, n.timestamp - s.timestamp))); if (q > .02) { this.put(e, n, true); r.next = e.tex2; r.q = q; } } } C.res.set(l, r); };
      if (C.live) { const s = e.f.advance(sec, 5) || (C.late = true, e.f.best(sec + (m.t0 || 0))); if (e.f.err && !e.f.healing) fail(e.f.err); else if (s) done(s); return; }
      jobs.push((async () => { try { let s = await e.f.at(sec, C.ahead); if (soft && s) { const s0 = s; await e.f.at(s.timestamp + s.duration + 1e-3 - e.f.file.t0, 0, 2); s = e.f.out.includes(s0) ? s0 : await e.f.at(sec); } done(s); } catch (x) { fail(x); } })());
    };
    let from = 0; for (let i = layers.length - 1; i > 0; i--) if (this.solid(layers[i], C)) { from = i; break; } C.from.set(layers, from); for (const l of layers.slice(from)) if (l.k === 'trans') { one(l.a); one(l.b); } else one(l);
  }
  /** 화면을 빈틈없이 덮는 층인지. 그렇다면 그 아래는 그릴 필요가 없다 */
  solid(l, C) { if (l.k !== 'item' || l.it.type !== 'clip' || l.it.comp || l.it.fx?.some(f => !f.off && !FX[f.kind]?.color)) return false; const m = C.lib.media[l.it.media]; if (!m?.video || m.gone || m.kind !== 'video' || m.video.alpha) return false; const P = poseAt(l.it, l.t); if (P.op < 100 || P.blend !== 'normal' || P.scale < 100 || P.sx < 100 || P.sy < 100 || P.rot || P.pos[0] || P.pos[1] || P.crop !== 'trim' || P.cl || P.cr || P.ct || P.cb || P.corners.some(x => x)) return false; const [w, h] = conform(P.conform, m.video.w, m.video.h, C.W, C.H); return w >= C.W - 1 && h >= C.H - 1; }
  put(e, s, second) { const k = second ? 'tex2' : 'tex', n = second ? 'ts2' : 'ts'; if (!second && e.ts2 === s.timestamp && e.tex2) { [e.tex, e.tex2, e.ts, e.ts2] = [e.tex2, e.tex, e.ts2, e.ts]; return; } if (e[n] === s.timestamp && e[k]?.stamp === this.gl.stamp) return; const G = this.gl, hdr = ['hlg', 'pq'].includes(s.colorSpace.transfer) ? null : e.f.file.hdr; if (s.layout) e[k] = G.planes(s, e[k], hdr); else { const f = s.toVideoFrame(); try { if (hdr) e[k] = G.tone(this.sig = G.upload(f, this.sig, { flip: false, premul: true }), e[k], hdr); else e[k] = G.upload(f, e[k], { flip: false, premul: true }); } finally { f.close(); } } e[n] = s.timestamp; }
  image(m, C) {
    const path = m.proxy || m.path; let e = this.images.get(path); if (e) { e.used = performance.now(); return e; } e = { used: performance.now() }; this.images.set(path, e); const lim = C.big ? this.gl.max : Math.min(this.gl.max, 4096);
    e.job = (async () => { try { const r = await fetch('/media?p=' + encodeURIComponent(path)); if (!r.ok) throw new Error(r.status === 404 ? '파일이 없습니다.' : '파일을 열 수 없습니다.'); const blob = await r.blob(), o = { premultiplyAlpha: 'premultiply', imageOrientation: 'from-image' }; let b = await createImageBitmap(blob, o); if (Math.max(b.width, b.height) > lim) { const s = lim / Math.max(b.width, b.height), c = await createImageBitmap(blob, { ...o, resizeWidth: Math.round(b.width * s), resizeHeight: Math.round(b.height * s), resizeQuality: 'high' }); b.close(); b = c; } e.tex = this.gl.upload(b, null, { flip: false, premul: true }); e.size = b.width * b.height * 4; b.close(); this.shrink(); return e; } catch (x) { this.images.delete(path); throw x; } })(); e.job.catch(() => {}); return e;
  }
  shrink() { let n = 0; const L = [...this.images].sort((a, b) => b[1].used - a[1].used); for (const [k, e] of L) { n += e.size || 0; if (n > 6e8 && e.tex) { this.gl.drop(e.tex); this.images.delete(k); } } }
  lut(path, jobs, C) { if (!path) return; let e = this.luts.get(path); if (!e) { e = {}; this.luts.set(path, e); e.job = fetch('/media?p=' + encodeURIComponent(path)).then(r => { if (!r.ok) throw new Error('LUT 파일이 없습니다.'); return r.text(); }).then(s => { e.lut = parseCube(s); }).catch(x => { this.onError?.({ name: path.split('/').at(-1) }, x); }); } if (!e.lut && !C.live) jobs.push(e.job); else if (!e.lut) C.late = true; }
  /* ---------- 그리기 ---------- */
  paint(layers, caps, C) {
    const gl = this.gl, { w, h } = C; let acc = gl.clear(gl.target(w, h)); const from = C.from.get(layers) || 0;
    for (let i = from; i < layers.length; i++) {
      const l = layers[i]; if (l.k === 'item') acc = this.item(acc, l, C); else if (l.k === 'adj') acc = this.adjust(acc, l, C);
      else { const a = l.a ? this.item(gl.clear(gl.target(w, h)), l.a, C) : gl.clear(gl.target(w, h)), b = l.b ? this.item(gl.clear(gl.target(w, h)), l.b, C) : gl.clear(gl.target(w, h)), r = applyTrans({ gl, a, b, q: l.p, w, h, k: C.k }, l.tr); gl.draw(COPY, { a: r }, acc, { blend: true }); gl.free(a, b, r); }
    }
    for (const it of caps || []) if (it.p?.t && C.caps !== false) { const t = this.words('cap' + it.id, { ...capLook(C.S), ...it.p }, { t: 1e9, left: 1e9, dur: 1 }, w, h, C.k); gl.draw(LAYER, this.where({ M: mat.id(), box: [-C.W / 2, -C.H / 2, C.W / 2, C.H / 2] }, t, C.W, C.H, C, { top: true }), acc, { blend: true }); } return acc;
  }
  /** 셰이더에 넘길 자리 */
  where({ M, box }, tex, dw, dh, C, { top = false, rot = 0, op = 1, fix = null } = {}) { const F = mat.mul(mat.mul(mat.scale(C.k), mat.move(C.W / 2, C.H / 2)), M); let m = mat.inv(F); if (!m) return null; const [x, y] = mat.at(F, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2); if (m[2] * x + m[5] * y + m[8] < 0) m = m.map(q => -q); const uv = uvOf(dw, dh, top, rot), v = fix && mat.inv(fix); return { a: tex, m, uvm: v ? mat.mul(uv, v) : uv, box, op, ts: [tex.w, tex.h] }; }
  item(acc, l, C) {
    const { it, t } = l, P = poseAt(it, t); if (P.op <= 0) return acc; const src = this.content(l, C); if (!src) return acc; const W = C.W, H = C.H, L = place(it, t, src.w, src.h, W, H, P), fx = (it.fx || []).filter(f => !f.off && FX[f.kind]); let tex = src.tex, own = src.own, o = { top: src.top, rot: src.rot, op: P.op / 100, fix: it.stab && src.sec != null ? fix(src.m, it, src.sec, L.dw, L.dh) : null }, dw = L.dw, dh = L.dh, box = L.box;
    if (src.next) { const n = this.gl.target(tex.w, tex.h, 'u8'); this.gl.draw(TWO, { a: tex, b: src.next, q: src.q }, n); if (own) this.gl.free(own); tex = own = n; }
    if (fx.length) { const r = this.effects(tex, { ...L, M: mat.id(), box: [-dw / 2, -dh / 2, dw / 2, dh / 2] }, o, l, C, fx, this.detail(L.M, src, dw, C)); if (own) this.gl.free(own); tex = own = r.tex; if (P.crop === 'trim' && !P.cl && !P.cr && !P.ct && !P.cb) box = [-r.bw / 2, -r.bh / 2, r.bw / 2, r.bh / 2]; dw = r.bw; dh = r.bh; o = { op: o.op }; }
    const U = this.where({ M: L.M, box }, tex, dw, dh, C, o); if (U) acc = this.lay(acc, U, P.blend); if (own) this.gl.free(own); return acc;
  }
  lay(acc, U, mode) { const i = MODES.indexOf(mode); if (i <= 0) { this.gl.draw(LAYER, U, acc, { blend: true }); return acc; } const n = this.gl.draw(BLEND, { ...U, b: acc, mode: i }, this.gl.target(acc.w, acc.h)); this.gl.free(acc); return n; }
  /** 크게 키운 클립의 효과는 더 촘촘한 화면에서 계산해야 흐려지지 않는다 */
  detail(M, src, dw, C) { const [a, b] = [mat.at(M, 0, 0), mat.at(M, 1, 0)], s = Math.hypot(b[0] - a[0], b[1] - a[1]), most = src.tex && !src.text ? Math.max(1, src.w / (dw * C.k)) : 4, q = Math.min(s, most); return C.live && q <= .5 ? .5 : [1, 1.5, 2, 3, 4].find(x => x >= q - .02) || 4; }
  effects(tex, L, o, l, C, fx, q) {
    const gl = this.gl, bw = Math.max(C.W, Math.ceil(L.dw)), bh = Math.max(C.H, Math.ceil(L.dh)), k = Math.min(C.k * q, gl.max / Math.max(bw, bh)), w = Math.round(bw * k), h = Math.round(bh * k); let buf = gl.clear(gl.target(w, h)); const U = this.where(L, tex, L.dw, L.dh, { k, W: bw, H: bh }, { ...o, op: 1 }); gl.draw(LAYER, U, buf); buf = this.chain(buf, l, C, fx, w, h, k, [L.dw * k, L.dh * k]); return { tex: buf, bw, bh };
  }
  chain(buf, l, C, fx, w, h, k, box) { for (const f of fx) { const p = {}; for (const n in f.p || {}) p[n] = val(f.p[n], l.t); const m = f.m && { shape: f.m.shape && Object.fromEntries(Object.entries(f.m.shape).map(([n, x]) => [n, val(x, l.t)])), color: f.m.color }; buf = applyFx({ gl: this.gl, src: buf, w, h, k, p, box, t: (l.t - l.it.start) / SEC, seed: this.seed % 997, assets: this.assets, key: l.it.id + f.id }, { ...f, m }); } return buf; }
  /** 조정 클립: 아래에 쌓인 그림 전체에 효과를 준다 */
  adjust(acc, l, C) { const gl = this.gl, P = poseAt(l.it, l.t), fx = (l.it.fx || []).filter(f => !f.off && FX[f.kind]), L = place(l.it, l.t, C.W, C.H, C.W, C.H, P); if (P.op <= 0 || (!fx.length && P.scale === 100 && P.blend === 'normal' && !P.rot && !P.pos[0] && !P.pos[1] && P.crop === 'trim')) return acc; let buf = gl.draw(COPY, { a: acc }, gl.target(C.w, C.h)); buf = this.chain(buf, l, C, fx, C.w, C.h, C.k, [C.w, C.h]); const U = this.where(L, buf, C.W, C.H, C, { op: P.op / 100 }); if (U) { if (P.blend !== 'normal') acc = this.lay(acc, U, P.blend); else { const n = gl.draw(MIX, { ...U, b: acc }, gl.target(C.w, C.h)); gl.free(acc); acc = n; } } gl.free(buf); return acc; }
  /** 층의 원본 그림. own은 다 쓰고 돌려줄 임시 화면 */
  content(l, C) {
    const { it, t } = l, T = { t: (t - it.start) / SEC, left: (it.start + it.dur - t) / SEC, dur: it.dur / SEC }, W = C.W, H = C.H;
    if (it.type === 'title' || it.type === 'gen') {
      const p = {}; for (const n in it.p || {}) p[n] = val(it.p[n], t); const M = place(it, t, W, H, W, H).M, a = mat.at(M, 0, 0), b = mat.at(M, 1, 0), s = Math.hypot(b[0] - a[0], b[1] - a[1]), q = Math.min([1, 1.5, 2, 3, 4].find(x => x >= s - .02) || 4, this.gl.max / Math.max(W, H) / C.k), w = Math.round(W * C.k * q), h = Math.round(H * C.k * q), k = C.k * q;
      if (it.type === 'title') return { tex: this.words(C.pre + it.id, p, T, w, h, k), w: W, h: H, top: true, text: true }; const D = GENS[it.kind]; if (!D) return null; const g = { ...defaults(D), ...p }; if (GEN[it.kind]) { const x = drawGL(this.gl, it.kind, g, w, h, k, T.t); return { tex: x, own: x, w: W, h: H, text: true }; }
      const key = JSON.stringify([it.kind, g, w, h, it.kind === 'counter' || it.kind === 'timecode' || it.kind === 'slate' ? Math.floor((C.t + (it.kind === 'timecode' ? 0 : 0)) / C.fd) : 0]); return { tex: this.canvas2(C.pre + it.id, key, w, h, c => it.kind === 'shape' ? drawShape(c, g, w, h, k) : drawGen(c, it.kind, g, w, h, k, { t: T.t, dur: T.dur, abs: C.t, fd: C.fd })), w: W, h: H, top: true, text: true };
    }
    const r = C.res.get(l); if (!r) return null; if (r.gone) return { tex: this.canvas2('gone' + it.id + (r.why || ''), r.name + r.why + r.w, 960, Math.round(960 * r.h / r.w), c => missing(c, r)), w: r.w, h: r.h, top: true, text: true };
    if (r.sub) { const k = C.k * Math.min(1, Math.max(...conform(poseAt(it, t).conform, r.w, r.h, W, H).map((x, i) => x / [r.w, r.h][i]))), s = Math.max(k, .05), w = Math.max(2, Math.round(r.w * s)), h = Math.max(2, Math.round(r.h * s)); const pre = C.pre, x = this.paint(r.sub.layers, r.sub.caps, { ...C, S: r.S, W: r.w, H: r.h, w, h, k: s, t: r.t, fd: r.S.fd, pre: pre + it.id + '/' }); return { tex: x, own: x, w: r.w, h: r.h }; } return r;
  }
  /** 타이틀. 움직이지 않는 동안은 한 번 그린 것을 다시 쓴다 */
  words(id, p, T, w, h, k) { const s = still(p, T); return this.canvas2(id, s ? JSON.stringify([p, w, h]) + this.fonts : null, w, h, c => drawText(c, p, w, h, k, T)); }
  canvas2(id, key, w, h, draw) {
    let e = this.texts.get(id); if (e && key && e.key === key && e.tex?.stamp === this.gl.stamp) { this.texts.delete(id); this.texts.set(id, e); return e.tex; } const cv = this.pad; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const c = cv.getContext('2d'); c.reset?.(); c.clearRect(0, 0, w, h); draw(c); e = { key, tex: this.gl.upload(cv, e?.tex, { flip: false, premul: true }) }; this.texts.delete(id); this.texts.set(id, e); if (this.texts.size > 48) { const [k, o] = this.texts.entries().next().value; this.texts.delete(k); this.gl.drop(o.tex); } return e.tex;
  }
  /* ---------- 부르는 곳 ---------- */
  ctx(S, t, lib, o) { return { S, lib, W: S.w, H: S.h, w: o.w, h: o.h, k: o.w / S.w, t, fd: S.fd, res: new Map(), from: new Map(), depth: 0, pre: '', live: !!o.live, dir: o.dir || 1, ahead: o.ahead || 0, caps: o.caps, big: o.big }; }
  /** 정확한 화면. 그 사이 다른 요청이 왔으면(alive가 false) null. 받은 화면은 gl.free로 돌려준다 */
  async exact(S, t, lib, o, alive = () => true) { this.feeds.tick++; const C = this.ctx(S, t, lib, o), jobs = [], s = stack(S, t, lib); this.load(s.layers, C, '', jobs); await Promise.all(jobs); if (!alive()) return null; this.seed = Math.round(t / S.fd); const r = this.paint(s.layers, s.caps, C); this.feeds.sweep(); return r; }
  /** 기다리지 않고 그린다. late는 늦은 화면이 있었는지 */
  live(S, t, lib, o) { this.feeds.tick++; const C = this.ctx(S, t, lib, { ...o, live: true }), s = stack(S, t, lib); this.load(s.layers, C, '', []); this.seed = Math.round(t / S.fd); const r = this.paint(s.layers, s.caps, C); return { target: r, late: !!C.late }; }
  /** 곧 나올 클립의 파일을 미리 열고 첫 화면을 풀어 둔다 */
  prepare(S, t, lib, dir = 1, ahead = 1.4, pre = '') {
    const a = dir > 0 ? t : t - ahead * SEC, b = dir > 0 ? t + ahead * SEC : t; for (const n of near(S, a, b, lib)) { const it = n.it; if (t >= n.from && t < n.to) continue; if (it.type !== 'clip') continue; if (it.comp) { const C = lib.clips[it.comp]; if (C && pre.length < 60) this.prepare(C, srcAt(it, n.t, lib, C.fd), lib, dir, .4, pre + it.id + '/'); continue; }
      const m = lib.media[it.media]; if (!m || m.gone) continue; if (m.kind === 'image') { this.image(m, {}); continue; } if (m.kind !== 'video') continue; const key = pre + it.id; if (this.feeds.map.has(key)) { const e = this.feeds.map.get(key); e.used = performance.now(); continue; } const sec = srcAt(it, dir > 0 ? it.start - (n.abs - n.from) : it.start + it.dur - S.fd, lib, S.fd) / SEC, path = m.proxy || m.path; let cont = false; for (const e of this.feeds.map.values()) if (e.path === path && !e.rev && dir > 0 && Math.abs(e.f.t - (m.t0 || 0) + (n.from - t) / SEC - sec) < .06) cont = true; if (cont || this.feeds.map.size >= this.feeds.max + 3) continue;
      const e = this.feeds.get(key, m, sec, false); e.tick = this.feeds.tick - 1; e.f.at(Math.max(0, sec), 3).catch(() => {}); }
  }
  /** 화면(캔버스)에 내보낸다 */
  show(t) { this.gl.draw(SHOW, { a: t, seed: this.seed % 512 }, null); }
  size(w, h) { if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } }
  close() { this.feeds.close(); }
}
function missing(c, r) { const W = c.canvas.width, H = c.canvas.height; c.fillStyle = '#5b3540'; c.fillRect(0, 0, W, H); c.fillStyle = '#f4d3d3'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 ${W / 24}px "Pretendard Variable"`; c.fillText(r.why ? '파일을 읽지 못했습니다' : '파일을 찾을 수 없습니다', W / 2, H / 2 - W / 40); c.font = `400 ${W / 38}px "Pretendard Variable"`; c.fillText(String(r.why || r.name || '').slice(0, 60), W / 2, H / 2 + W / 40); }
/** .cube LUT 파일을 읽는다 */
export function parseCube(s) {
  let n = 0, one = 0; const lo = [0, 0, 0], hi = [1, 1, 1], v = []; for (const raw of s.split(/\r?\n/)) { const l = raw.trim(); if (!l || l[0] === '#') continue; const w = l.split(/\s+/); if (/^LUT_3D_SIZE$/i.test(w[0])) n = +w[1]; else if (/^LUT_1D_SIZE$/i.test(w[0])) one = +w[1]; else if (/^DOMAIN_MIN$/i.test(w[0])) lo.splice(0, 3, ...w.slice(1, 4).map(Number)); else if (/^DOMAIN_MAX$/i.test(w[0])) hi.splice(0, 3, ...w.slice(1, 4).map(Number)); else if (/^[-+.\d]/.test(w[0]) && w.length >= 3) v.push(+w[0], +w[1], +w[2]); }
  if (one && !n) { n = 33; const at = (x, c) => { const p = x * (one - 1), i = Math.min(one - 1, Math.floor(p)), j = Math.min(one - 1, i + 1), f = p - i; return v[i * 3 + c] * (1 - f) + v[j * 3 + c] * f; }, d = new Float32Array(n ** 3 * 4); let q = 0; for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) { d[q++] = at(r / (n - 1), 0); d[q++] = at(g / (n - 1), 1); d[q++] = at(b / (n - 1), 2); d[q++] = 1; } return { n, data: d, lo, hi }; }
  if (!n || n > 129 || v.length < n ** 3 * 3) throw new Error('LUT 파일을 읽을 수 없습니다. .cube 파일인지 확인하세요.'); const d = new Float32Array(n ** 3 * 4); for (let i = 0; i < n ** 3; i++) { d[i * 4] = v[i * 3]; d[i * 4 + 1] = v[i * 3 + 1]; d[i * 4 + 2] = v[i * 3 + 2]; d[i * 4 + 3] = 1; } return { n, data: d, lo, hi };
}
export { source };
