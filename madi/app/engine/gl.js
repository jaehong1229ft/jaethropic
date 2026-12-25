// GPU에 그리는 도구(WebGL2). 셰이더, 임시 화면, 한 번 그리기를 짧게 부를 수 있게 감싼다.
// 임시 화면은 칸마다 16비트 소수(RGBA16F)라서, 여러 번 고쳐도 색이 계단지지 않는다. 투명도는 색에 미리 곱해 둔다(premultiplied).

const VERT = `#version 300 es
out vec2 v; void main(){ v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v * 2. - 1., 0, 1); }`;
export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; in vec2 v; out vec4 o; uniform vec2 size;
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
vec4 un(vec4 c){ return c.a > .0001 ? vec4(c.rgb / c.a, c.a) : vec4(0); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
`;

export class GL {
  constructor(canvas) {
    this.canvas = canvas; const g = this.g = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' }); if (!g) throw new Error('이 컴퓨터에서 GPU(WebGL2)를 쓸 수 없습니다.');
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.start(); this.onRestore?.(); }); this.start();
  }
  start() { const g = this.g; this.float = !!g.getExtension('EXT_color_buffer_float') || !!g.getExtension('EXT_color_buffer_half_float'); g.getExtension('OES_texture_float_linear'); this.max = Math.min(8192, g.getParameter(g.MAX_TEXTURE_SIZE)); this.progs = new Map(); this.pool = []; this.live = new Set(); this.vao = g.createVertexArray(); g.bindVertexArray(this.vao); g.disable(g.DITHER); this.stamp = (this.stamp || 0) + 1; }
  /** 셰이더. 같은 글이면 한 번만 만든다 */
  prog(frag) {
    let p = this.progs.get(frag); if (p) return p; const g = this.g, sh = (type, src) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); return s; }, id = g.createProgram(), vs = sh(g.VERTEX_SHADER, VERT), fs = sh(g.FRAGMENT_SHADER, HEAD + frag); g.attachShader(id, vs); g.attachShader(id, fs); g.linkProgram(id);
    if (!g.getProgramParameter(id, g.LINK_STATUS) && !g.isContextLost()) throw new Error('셰이더 오류: ' + (g.getShaderInfoLog(fs) || g.getProgramInfoLog(id)) + '\n' + frag.slice(0, 400));
    const U = {}; for (let i = 0; i < g.getProgramParameter(id, g.ACTIVE_UNIFORMS); i++) { const u = g.getActiveUniform(id, i), n = u.name.replace(/\[0\]$/, ''); U[n] = { loc: g.getUniformLocation(id, u.name), type: u.type, size: u.size }; } p = { id, U }; this.progs.set(frag, p); return p;
  }
  /** 임시 화면 하나를 빌린다. 다 쓰면 free()로 돌려준다 */
  target(w, h, fmt = 'f16') {
    const g = this.g; w = Math.max(1, Math.min(this.max, Math.round(w))); h = Math.max(1, Math.min(this.max, Math.round(h))); if (fmt === 'f16' && !this.float) fmt = 'u8'; const i = this.pool.findIndex(t => t.w === w && t.h === h && t.fmt === fmt); if (i >= 0) { const t = this.pool.splice(i, 1)[0]; this.live.add(t); return t; }
    const tex = g.createTexture(), fbo = g.createFramebuffer(); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tex); g.texStorage2D(g.TEXTURE_2D, 1, fmt === 'f16' ? g.RGBA16F : g.RGBA8, w, h); this.param(); g.bindFramebuffer(g.FRAMEBUFFER, fbo); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0); const t = { tex, fbo, w, h, fmt }; this.live.add(t); return t;
  }
  param(filter, wrap) { const g = this.g; for (const [k, x] of [[g.TEXTURE_MIN_FILTER, filter || g.LINEAR], [g.TEXTURE_MAG_FILTER, filter || g.LINEAR], [g.TEXTURE_WRAP_S, wrap || g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, wrap || g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, x); }
  free(...L) { for (const t of L) if (t && this.live.delete(t)) { t.at = performance.now(); this.pool.push(t); } if (this.pool.length > 28) this.sweep(4000); }
  sweep(age = 0) { const now = performance.now(), g = this.g; this.pool = this.pool.filter(t => { if (now - t.at < age) return true; g.deleteTexture(t.tex); g.deleteFramebuffer(t.fbo); return false; }); if (this.pool.length > 60) for (const t of this.pool.splice(0, this.pool.length - 40)) { g.deleteTexture(t.tex); g.deleteFramebuffer(t.fbo); } }
  clear(t, c = [0, 0, 0, 0]) { const g = this.g; g.bindFramebuffer(g.FRAMEBUFFER, t ? t.fbo : null); g.disable(g.SCISSOR_TEST); g.clearColor(...c); g.clear(g.COLOR_BUFFER_BIT); return t; }
  /** 한 번 그린다. U는 { 이름: 수 | 수 묶음 | 화면 | 텍스처 }. blend가 있으면 이미 있는 그림 위에 얹는다 */
  draw(frag, U, dst, { blend = false, box } = {}) {
    const g = this.g, p = this.prog(frag), w = dst ? dst.w : this.canvas.width, h = dst ? dst.h : this.canvas.height; g.bindFramebuffer(g.FRAMEBUFFER, dst ? dst.fbo : null); g.viewport(0, 0, w, h); if (box) { g.enable(g.SCISSOR_TEST); g.scissor(...box); } else g.disable(g.SCISSOR_TEST);
    if (blend) { g.enable(g.BLEND); g.blendFunc(blend === 'add' ? g.ONE : g.ONE, blend === 'add' ? g.ONE : g.ONE_MINUS_SRC_ALPHA); } else g.disable(g.BLEND); g.useProgram(p.id); let unit = 0; const S = p.U.size; if (S && !('size' in U)) g.uniform2f(S.loc, w, h);
    for (const k in U) { const u = p.U[k], x = U[k]; if (!u) continue; switch (u.type) {
      case g.SAMPLER_2D: case g.UNSIGNED_INT_SAMPLER_2D: g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, x?.tex || x || this.blank); g.uniform1i(u.loc, unit++); break;
      case g.SAMPLER_3D: g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_3D, x?.tex || x); g.uniform1i(u.loc, unit++); break;
      case g.FLOAT: u.size > 1 ? g.uniform1fv(u.loc, x) : g.uniform1f(u.loc, +x || 0); break; case g.FLOAT_VEC2: g.uniform2fv(u.loc, x.flat ? x.flat() : x); break; case g.FLOAT_VEC3: g.uniform3fv(u.loc, x.flat ? x.flat() : x); break; case g.FLOAT_VEC4: g.uniform4fv(u.loc, x.flat ? x.flat() : x); break;
      case g.FLOAT_MAT3: g.uniformMatrix3fv(u.loc, false, x); break; case g.INT: case g.BOOL: u.size > 1 ? g.uniform1iv(u.loc, x) : g.uniform1i(u.loc, x | 0); break; } }
    g.drawArrays(g.TRIANGLES, 0, 3); return dst;
  }
  get blank() { if (this.none?.s === this.stamp) return this.none.t; const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); this.param(); this.none = { s: this.stamp, t }; return t; }
  /** 화면, 그림, 캔버스를 텍스처로 올린다. t를 주면 그 자리에 다시 올린다. deep이면 16비트로 받는다 */
  upload(src, t = null, { flip = true, premul = true, deep = false } = {}) {
    const g = this.g; if (t?.fbo) { this.drop(t); t = null; } if (!t || t.stamp !== this.stamp) t = { tex: g.createTexture(), stamp: this.stamp, own: true }; g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t.tex); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, flip); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul); g.texImage2D(g.TEXTURE_2D, 0, deep ? g.RGBA16F : g.RGBA8, g.RGBA, deep ? g.HALF_FLOAT : g.UNSIGNED_BYTE, src); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); this.param();
    t.w = src.displayWidth || src.width; t.h = src.displayHeight || src.height; return t;
  }
  /** 간직해 둘 16비트 그림. 크기가 같으면 쓰던 것에 다시 그린다 */
  keep(t, w, h) { if (t?.fbo && t.stamp === this.stamp && t.w === w && t.h === h) return t; this.drop(t); t = this.target(w, h); this.live.delete(t); t.stamp = this.stamp; return t; }
  /** 밝기와 색차로 나뉜 화면(media.js Deep)을 색으로 바꾼다. 위쪽 줄이 텍스처의 첫 줄이다 */
  planes(s, t, hdr) {
    const g = this.g, n = +(/P(1\d)$/.exec(s.format)?.[1] || 8), z = n > 8 ? 2 : 1, sub = s.format.includes('420') ? [2, 2] : s.format.includes('422') ? [2, 1] : [1, 1], P = this.pl?.stamp === this.stamp ? this.pl : this.pl = { stamp: this.stamp }, c = s.colorSpace, [kr, kb] = { 'bt2020-ncl': [.2627, .0593], smpte170m: [.299, .114], bt470bg: [.299, .114] }[c.matrix] || [.2126, .0722], k = 2 ** (n - 8), full = c.fullRange, U = { sub, kr, kb, alpha: s.layout.length > 3 ? 1 : 0, hdr: KIND[hdr] || 0, ry: full ? [1 / (2 ** n - 1), 0] : [1 / (219 * k), 16 * k], rc: full ? [1 / (2 ** n - 1), 2 ** (n - 1)] : [1 / (224 * k), 128 * k], ra: 1 / (2 ** n - 1) };
    s.layout.forEach((l, i) => { const co = i === 1 || i === 2, w = co ? Math.ceil(s.w / sub[0]) : s.w, h = co ? Math.ceil(s.h / sub[1]) : s.h; let p = P[i]; g.activeTexture(g.TEXTURE0); if (p?.w !== w || p?.h !== h || p?.z !== z) { if (p) g.deleteTexture(p.tex); p = P[i] = { tex: g.createTexture(), w, h, z }; g.bindTexture(g.TEXTURE_2D, p.tex); g.texStorage2D(g.TEXTURE_2D, 1, z > 1 ? g.R16UI : g.R8UI, w, h); this.param(g.NEAREST); } else g.bindTexture(g.TEXTURE_2D, p.tex);
      g.pixelStorei(g.UNPACK_ALIGNMENT, z); g.pixelStorei(g.UNPACK_ROW_LENGTH, l.stride / z); g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, w, h, g.RED_INTEGER, z > 1 ? g.UNSIGNED_SHORT : g.UNSIGNED_BYTE, new (z > 1 ? Uint16Array : Uint8Array)(s.b.buffer, s.b.byteOffset + l.offset, l.stride / z * (h - 1) + w)); U['p' + i] = p; });
    g.pixelStorei(g.UNPACK_ALIGNMENT, 4); g.pixelStorei(g.UNPACK_ROW_LENGTH, 0); return this.draw(PLANES, U, this.keep(t, s.w, s.h));
  }
  /** HDR 신호 그대로 올라온 그림을 SDR로 */
  tone(a, t, hdr) { return this.draw(TONE, { a, hdr: KIND[hdr] }, this.keep(t, a.w, a.h)); }
  /** 숫자 묶음을 가로 한 줄짜리 표(LUT)로 올린다. data는 RGBA 32비트 소수 */
  table(data, w, h = 1, t = null) { const g = this.g; if (!t || t.stamp !== this.stamp) t = { tex: g.createTexture(), stamp: this.stamp }; g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t.tex); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, w, h, 0, g.RGBA, g.FLOAT, data); this.param(); t.w = w; t.h = h; return t; }
  cube(data, n) { const g = this.g, t = { tex: g.createTexture(), stamp: this.stamp, n }; g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_3D, t.tex); g.texImage3D(g.TEXTURE_3D, 0, g.RGBA16F, n, n, n, 0, g.RGBA, g.FLOAT, data); for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T, g.TEXTURE_WRAP_R]) g.texParameteri(g.TEXTURE_3D, k, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_3D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_3D, g.TEXTURE_MAG_FILTER, g.LINEAR); return t; }
  drop(t) { if (t?.tex && t.stamp === this.stamp) { this.g.deleteTexture(t.tex); if (t.fbo) this.g.deleteFramebuffer(t.fbo); } }
  /** 화면의 값을 읽는다(위에서 아래로). 8비트 */
  read(t, w = t.w, h = t.h) { const g = this.g; let s = t; if (t.fmt !== 'u8' || w !== t.w || h !== t.h) { s = this.target(w, h, 'u8'); this.draw(COPY, { a: t }, s); } const raw = new Uint8Array(w * h * 4); g.bindFramebuffer(g.FRAMEBUFFER, s.fbo); g.pixelStorei(g.PACK_ALIGNMENT, 1); g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, raw); if (s !== t) this.free(s); const out = new Uint8ClampedArray(raw.length), row = w * 4; for (let y = 0; y < h; y++) out.set(raw.subarray((h - 1 - y) * row, (h - y) * row), y * row); return out; }
}
const KIND = { hlg: 1, pq: 2 };
/** HDR(HLG, PQ) 신호를 SDR 색으로. 203니트를 흰 종이의 밝기로 보고, 그 절반쯤부터 1000니트까지를 부드럽게 눌러 담는다(ITU-R BT.2100의 신호 정의, BT.2390의 누르는 곡선) */
const SDR = `uniform int hdr;
float pq(float n){ float p = pow(max(n, 0.) / 10000., .1593017578125); return pow((.8359375 + 18.8515625 * p) / (1. + 18.6875 * p), 78.84375); }
float nit(float e){ float p = pow(max(e, 0.), 1. / 78.84375); return 10000. * pow(max(p - .8359375, 0.) / (18.8515625 - 18.6875 * p), 1. / .1593017578125); }
vec3 sdr(vec3 e){
  vec3 n; if (hdr == 2) n = vec3(nit(e.r), nit(e.g), nit(e.b)); else { e = max(e, 0.); vec3 s = mix(e * e / 3., (exp((e - .55991073) / .17883277) + .28466892) / 12., step(.5, e)); n = 1000. * pow(max(dot(s, vec3(.2627, .678, .0593)), 1e-7), .2) * s; }
  n = max(mat3(1.660491, -.124550, -.018151, -.587641, 1.132900, -.100579, -.072850, -.008349, 1.118730) * n, 0.);
  float m = max(n.r, max(n.g, n.b)), top = pq(1000.), hi = pq(203.) / top, ks = 1.5 * hi - .5, x = min(pq(m) / top, 1.), T = (x - ks) / (1. - ks), T2 = T * T, T3 = T2 * T;
  if (x > ks) n *= nit(((2. * T3 - 3. * T2 + 1.) * ks + (T3 - 2. * T2 + T) * (1. - ks) + (3. * T2 - 2. * T3) * hi) * top) / m;
  n = min(n / 203., 1.); return mix(n * 12.92, 1.055 * pow(n, vec3(1. / 2.4)) - .055, step(.0031308, n));
}
`;
const TONE = SDR + `uniform sampler2D a; void main(){ vec4 c = un(texelFetch(a, ivec2(gl_FragCoord.xy), 0)); o = vec4(sdr(c.rgb) * c.a, c.a); }`;
const PLANES = SDR + `uniform highp usampler2D p0, p1, p2, p3; uniform vec2 sub, ry, rc; uniform float kr, kb, ra; uniform int alpha;
vec2 at(ivec2 q, ivec2 e){ q = clamp(q, ivec2(0), e); return vec2(texelFetch(p1, q, 0).r, texelFetch(p2, q, 0).r); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), e = textureSize(p1, 0) - 1; vec2 q = vec2(p) / sub - vec2(0, sub.y > 1. ? .25 : 0.), f = fract(q); ivec2 a = ivec2(floor(q));
  float y = (float(texelFetch(p0, p, 0).r) - ry.y) * ry.x; vec2 c = (mix(mix(at(a, e), at(a + ivec2(1, 0), e), f.x), mix(at(a + ivec2(0, 1), e), at(a + 1, e), f.x), f.y) - rc.y) * rc.x;
  vec3 r = vec3(y + 2. * (1. - kr) * c.y, 0, y + 2. * (1. - kb) * c.x); r.g = (y - kr * r.r - kb * r.b) / (1. - kr - kb); r = hdr > 0 ? sdr(r) : clamp(r, 0., 1.); float al = alpha > 0 ? min(float(texelFetch(p3, p, 0).r) * ra, 1.) : 1.; o = vec4(r * al, al);
}`;
export const COPY = `uniform sampler2D a; void main(){ o = texture(a, v); }`;
/** 화면에 내보낼 때. 8비트로 줄이면서 옅은 띠가 생기지 않게 아주 약한 잡티를 섞는다 */
export const SHOW = `uniform sampler2D a; uniform float seed; void main(){ vec4 c = texture(a, v); o = vec4(c.rgb + (hash(gl_FragCoord.xy + seed) + hash(gl_FragCoord.yx + seed + 7.) - 1.) / 255., 1); }`;
export { mat } from '../model/pose.js';
