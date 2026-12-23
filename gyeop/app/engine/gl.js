// WebGL2 도구 상자: 프로그램, 임시 화면, 텍스처 올리기.
// 좌표 약속: 텍스처의 첫 줄이 문서의 맨 윗줄이다. 색은 알파를 곱한 값으로 다룬다.

import { TS, keyOf, keyX, keyY, solidTile } from './tiles.js';

const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\nout vec4 o;\n';

// 색에 알파를 곱한다. 그래픽 드라이버에 맡기면 소수점을 버려서 반투명한 곳이 한 단계씩 어두워지므로 직접 반올림한다.
let scratch = new Uint8ClampedArray(0);
function premultiply(d) {
  const n = d.length;
  let i = 3;
  while (i < n && d[i] === 255) i += 4;
  if (i >= n) return d;                  // 모두 불투명하면 그대로 쓴다
  if (scratch.length < n) scratch = new Uint8ClampedArray(n);
  const o = scratch.length === n ? scratch : scratch.subarray(0, n);
  for (i = 0; i < n; i += 4) {
    const a = d[i + 3];
    if (a === 255) { o[i] = d[i]; o[i + 1] = d[i + 1]; o[i + 2] = d[i + 2]; o[i + 3] = 255; }
    else if (a === 0) { o[i] = o[i + 1] = o[i + 2] = o[i + 3] = 0; }
    else { const k = a / 255; o[i] = d[i] * k; o[i + 1] = d[i + 1] * k; o[i + 2] = d[i + 2] * k; o[i + 3] = a; }
  }
  return o;
}

export class GL {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('이 컴퓨터에서 WebGL2를 쓸 수 없습니다. 그래픽 가속이 켜져 있는지 확인하세요.');
    this.gl = gl; this.canvas = canvas;
    this.lost = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.lost = false; this.onrestore?.(); });
    this.init();
  }

  init() {
    const gl = this.gl;
    this.half = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.programs = new Map(); this.pool = []; this.layers = new Map(); this.luts = new Map(); this.frame = 0;
    this.meshP = null;
    gl.bindVertexArray(this.vao = gl.createVertexArray());
    gl.disable(gl.DITHER);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    const smp = (min, mag, an) => {
      const s = gl.createSampler();
      gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, min); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, mag);
      gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (an && this.aniso) gl.samplerParameterf(s, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      return s;
    };
    this.smp = {
      near: smp(gl.NEAREST, gl.NEAREST), linear: smp(gl.LINEAR, gl.LINEAR),
      mip: smp(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, true),
    };
    this.white = this.rawTexture(1, 1, new Uint8Array([255, 255, 255, 255]));
    this.clear = this.rawTexture(1, 1, new Uint8Array([0, 0, 0, 0]));
  }

  rawTexture(w, h, data) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return t;
  }

  program(fs) {
    let p = this.programs.get(fs);
    if (p) return p;
    const gl = this.gl, mk = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        const log = gl.getShaderInfoLog(s);
        const n = +(/ERROR: \d+:(\d+)/.exec(log)?.[1] || 0);
        throw new Error('셰이더 오류: ' + log + '\n' + src.split('\n').slice(Math.max(0, n - 3), n + 2).join('\n'));
      }
      return s;
    };
    const pr = gl.createProgram();
    gl.attachShader(pr, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, HEAD + fs));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('셰이더 연결 오류: ' + gl.getProgramInfoLog(pr));
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const a = gl.getActiveUniform(pr, i), name = a.name.replace(/\[0\]$/, '');
      u[name] = { loc: gl.getUniformLocation(pr, a.name), type: a.type, size: a.size };
    }
    p = { pr, u };
    this.programs.set(fs, p);
    return p;
  }

  /** 삼각형 하나로 화면을 덮어 셰이더를 실행한다. uniforms의 텍스처는 {t, s} 또는 임시 화면 */
  draw(fs, target, uniforms, { rect = null, blend = null } = {}) {
    const gl = this.gl, p = this.program(fs);
    gl.useProgram(p.pr);
    let unit = 0;
    for (const k in p.u) {
      const { loc, type, size } = p.u[k];
      let v = uniforms[k];
      switch (type) {
        case gl.SAMPLER_2D: {
          if (!v) v = this.clear;
          const tex = v.tex || v.t || v, s = v.s || 'linear';
          gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindSampler(unit, this.smp[s]);
          gl.uniform1i(loc, unit++); break;
        }
        case gl.FLOAT: size > 1 ? gl.uniform1fv(loc, v || new Float32Array(size)) : gl.uniform1f(loc, v || 0); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(loc, v ? +v : 0); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(loc, v || [0, 0]); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(loc, v || [0, 0, 0]); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(loc, v || [0, 0, 0, 0]); break;
        case gl.INT_VEC2: gl.uniform2iv(loc, v || [0, 0]); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(loc, true, v || [1, 0, 0, 0, 1, 0, 0, 0, 1]); break;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, target ? target.w : this.canvas.width, target ? target.h : this.canvas.height);
    if (rect) { gl.enable(gl.SCISSOR_TEST); gl.scissor(rect.x, rect.y, rect.w, rect.h); } else gl.disable(gl.SCISSOR_TEST);
    if (blend) { gl.enable(gl.BLEND); gl.blendFuncSeparate(...blend.map(b => gl[b])); } else gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* ---------- 임시 화면 ---------- */
  acquire(w, h, fmt = this.half ? '16f' : '8') {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    const i = this.pool.findIndex(t => !t.busy && t.w === w && t.h === h && t.fmt === fmt);
    if (i >= 0) { const t = this.pool[i]; t.busy = true; t.used = this.frame; return t; }
    const gl = this.gl, tex = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fmt === '16f' ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const t = { tex, fbo, w, h, fmt, busy: true, used: this.frame };
    this.pool.push(t);
    return t;
  }
  release(...ts) { for (const t of ts) if (t && 'busy' in t) t.busy = false; }
  sweep(keep = 3) {                      // 한동안 안 쓴 임시 화면과 텍스처를 지운다
    const gl = this.gl;
    this.pool = this.pool.filter(t => {
      if (t.busy || this.frame - t.used < keep) return true;
      gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); return false;
    });
    for (const [k, e] of this.layers) if (this.frame - e.used > 240) { gl.deleteTexture(e.tex); this.layers.delete(k); }
  }
  clearTarget(t, rect, c = [0, 0, 0, 0]) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    if (rect) { gl.enable(gl.SCISSOR_TEST); gl.scissor(rect.x, rect.y, rect.w, rect.h); } else gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(...c); gl.clear(gl.COLOR_BUFFER_BIT);
  }
  copy(from, to, r) {                    // 같은 크기의 두 화면 사이에서 사각형을 복사
    const gl = this.gl;
    r ||= { x: 0, y: 0, w: from.w, h: from.h };
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo);
    gl.blitFramebuffer(r.x, r.y, r.x + r.w, r.y + r.h, r.x, r.y, r.x + r.w, r.y + r.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }
  readPixels(t, x = 0, y = 0, w = t.w, h = t.h) {
    const gl = this.gl, out = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return new Uint8ClampedArray(out.buffer);
  }

  /* ---------- 레이어 텍스처: 바뀐 타일만 올린다 ---------- */
  rasterTex(key, r, { room = null, mip = false } = {}) {
    const gl = this.gl, b = r.tileBounds();
    let e = this.layers.get(key);
    if (!b) { if (e) e.used = this.frame; return null; }
    if (!e || b.x0 < e.x0 || b.y0 < e.y0 || b.x1 > e.x1 || b.y1 > e.y1 || e.ch !== r.ch || e.fill !== r.fill) {
      let { x0, y0, x1, y1 } = b;
      if (e && room) {                   // 두 번째로 커질 때는 캔버스만큼 넉넉히 잡는다
        x0 = Math.min(x0, room.x0); y0 = Math.min(y0, room.y0); x1 = Math.max(x1, room.x1); y1 = Math.max(y1, room.y1);
      }
      if ((x1 - x0 + 1) * TS > this.max || (y1 - y0 + 1) * TS > this.max) ({ x0, y0, x1, y1 } = b);
      if ((x1 - x0 + 1) * TS > this.max || (y1 - y0 + 1) * TS > this.max) throw new Error('레이어가 이 컴퓨터의 그래픽 한계보다 큽니다.');
      if (e) gl.deleteTexture(e.tex);
      const w = (x1 - x0 + 1) * TS, h = (y1 - y0 + 1) * TS, tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, r.ch === 1 ? gl.R8 : gl.RGBA8, w, h);
      e = { tex, x0, y0, x1, y1, w, h, ch: r.ch, fill: r.fill, ids: new Map(), mipOk: false };
      this.layers.set(key, e);
      if (r.fill) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!r.map.has(keyOf(x, y))) this.putTile(e, x, y, solidTile(r.fill).d);
    }
    e.used = this.frame;
    let changed = false;
    if (e.r !== r || r.live) {
      for (const [k, t] of r.map) if (e.ids.get(k) !== t.id) { this.putTile(e, keyX(k), keyY(k), t.d); e.ids.set(k, t.id); changed = true; }
      for (const k of e.ids.keys()) if (!r.map.has(k)) {
        this.putTile(e, keyX(k), keyY(k), r.ch === 1 ? solidTile(r.fill).d : (this.zero ||= new Uint8ClampedArray(TS * TS * 4)));
        e.ids.delete(k); changed = true;
      }
      e.r = r;
    }
    if (changed) e.mipOk = false;
    if (mip && !e.mipOk) { gl.bindTexture(gl.TEXTURE_2D, e.tex); gl.generateMipmap(gl.TEXTURE_2D); e.mipOk = true; }
    return e;
  }
  putTile(e, tx, ty, d) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, e.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (tx - e.x0) * TS, (ty - e.y0) * TS, TS, TS, e.ch === 1 ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, e.ch === 1 ? d : premultiply(d));
  }
  drop(key) { const e = this.layers.get(key); if (e) { this.gl.deleteTexture(e.tex); this.layers.delete(key); } }

  /** 이어진 배열을 텍스처로(알파를 곱해서) 올린다. 쓴 뒤 free()로 지운다 */
  upload(data, w, h, ch = 4) {
    const gl = this.gl, tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texStorage2D(gl.TEXTURE_2D, 1, ch === 1 ? gl.R8 : gl.RGBA8, w, h);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, ch === 1 ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, ch === 1 ? data : premultiply(data));
    return { tex, w, h, temp: true };
  }
  upload16(data) {                       // 한 줄짜리 실수 표를 잠깐 쓸 때
    const gl = this.gl, tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, data.length / 4, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, data.length / 4, 1, gl.RGBA, gl.FLOAT, data);
    return { tex, temp: true };
  }
  free(t) { if (t?.temp) this.gl.deleteTexture(t.tex); }

  /** 격자(점 위치와 그림 좌표)를 삼각형으로 그려 그림을 휘게 한다 */
  mesh(target, tex, verts, idx, sampler = 'linear') {
    const gl = this.gl;
    let m = this.meshP;
    if (!m) {
      const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }, pr = gl.createProgram();
      gl.attachShader(pr, mk(gl.VERTEX_SHADER, `#version 300 es\nlayout(location=0) in vec4 a;uniform vec2 uSize;out vec2 v;void main(){v=a.zw;gl_Position=vec4(a.xy/uSize*2.-1.,0.,1.);}`));
      gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;in vec2 v;uniform sampler2D uA;out vec4 o;void main(){o=texture(uA,v);}`));
      gl.linkProgram(pr);
      const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bindVertexArray(this.vao);
      m = this.meshP = { pr, vao, vb, ib, size: gl.getUniformLocation(pr, 'uSize') };
    }
    gl.useProgram(m.pr); gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STREAM_DRAW);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindSampler(0, this.smp[sampler]);
    gl.uniform2f(m.size, target.w, target.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo); gl.viewport(0, 0, target.w, target.h); gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
    gl.disable(gl.BLEND); gl.bindVertexArray(this.vao);
  }

  /** 픽셀마다 (x, y) 이동량을 담은 텍스처. 같은 크기면 내용만 바꾼다 */
  field(old, w, h, data) {
    const gl = this.gl;
    if (!old || old.w !== w || old.h !== h) {
      if (old) gl.deleteTexture(old.tex);
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16F, w, h);
      old = { tex, w, h, temp: true };
    }
    gl.bindTexture(gl.TEXTURE_2D, old.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RG, gl.FLOAT, data);
    return old;
  }

  /** 실수 표(가로 n칸)를 텍스처로. 같은 표는 다시 쓴다 */
  lut(key, make) {
    let e = this.luts.get(key);
    if (!e) {
      const data = make(), n = data.length / 4, gl = this.gl, tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, n, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 1, gl.RGBA, gl.FLOAT, data);
      e = { tex };
      this.luts.set(key, e);
      if (this.luts.size > 60) { const k = this.luts.keys().next().value; gl.deleteTexture(this.luts.get(k).tex); this.luts.delete(k); }
    }
    return e;
  }
}

/* ---------- 3×3 행렬 (행 우선) ---------- */
export const M3 = {
  id: () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
  mul: (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]); return o; },
  move: (x, y) => [1, 0, x, 0, 1, y, 0, 0, 1],
  scale: (x, y = x) => [x, 0, 0, 0, y, 0, 0, 0, 1],
  rot: a => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1],
  skew: (x, y) => [1, Math.tan(x), 0, Math.tan(y), 1, 0, 0, 0, 1],
  inv: m => {
    const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
    if (Math.abs(D) < 1e-14) return M3.id();
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D);
  },
  at: (m, x, y) => { const w = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]; },
  about: (m, x, y) => M3.mul(M3.move(x, y), M3.mul(m, M3.move(-x, -y))),
  /** 사각형 r의 네 모서리를 q[좌상, 우상, 우하, 좌하]로 보내는 행렬 */
  quad: (r, q) => {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = Math.abs(den) < 1e-12 ? 0 : (sx * dy2 - dx2 * sy) / den, h = Math.abs(den) < 1e-12 ? 0 : (dx1 * sy - sx * dy1) / den;
    const H = [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
    return M3.mul(H, M3.mul(M3.scale(1 / r.w, 1 / r.h), M3.move(-r.x, -r.y)));
  },
  isMove: m => m[0] === 1 && m[1] === 0 && m[3] === 0 && m[4] === 1 && m[6] === 0 && m[7] === 0 && m[8] === 1,
  box: (m, r) => {
    const p = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([x, y]) => M3.at(m, x, y));
    const xs = p.map(v => v[0]), ys = p.map(v => v[1]), x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  },
};
