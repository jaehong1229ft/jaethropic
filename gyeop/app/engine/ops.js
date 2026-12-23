// 픽셀을 실제로 바꾸는 작업: 필터, 직접 조정, 변형 굽기, 휘기, 픽셀유동화, 크기 조절.
// 그래픽 카드로 계산한 뒤 결과를 타일로 돌려받는다.

import { Raster, interRect, unionRect, growRect, outRect } from './tiles.js';
import { M3 } from './gl.js';
import { ADJ_FS } from './render.js';
import { FILTERS, filterDefaults } from './filters.js';
import { adjustUniforms, ADJUSTMENTS } from './adjust.js';

const SEL_MIX = `uniform sampler2D uA,uB,uSel;uniform vec3 uView;uniform vec2 uPos,uSize;uniform bool uHas,uKeepA;uniform float uOp;
void main(){ivec2 i=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(uA,i,0),b=texelFetch(uB,i,0);float k=uOp;
  if(uHas){vec2 p=uView.xy+gl_FragCoord.xy*uView.z-uPos;k*=any(lessThan(p,vec2(0.)))||any(greaterThanEqual(p,uSize))?0.:texture(uSel,p/uSize).r;}
  if(uKeepA)b=b.a>0.?vec4(b.rgb/b.a*a.a,a.a):vec4(a.rgb,a.a);o=mix(a,b,k);}`;
const LIQ_FS = `uniform sampler2D uA,uB;void main(){vec2 z=vec2(textureSize(uA,0)),p=gl_FragCoord.xy+texture(uB,gl_FragCoord.xy/z).xy*z;o=texture(uA,p/z);}`;
// 늘이고 줄이기: 줄일 때는 읽는 범위를 그만큼 넓혀 계단과 물결무늬를 막는다
const RES_FS = `uniform sampler2D uA;uniform vec2 uDir;uniform float uK;uniform int uKind;
float w(float x){x=abs(x);if(uKind==0)return x<.5?1.:0.;if(uKind==1)return max(0.,1.-x);if(uKind==2)return x<1.?(1.5*x-2.5)*x*x+1.:x<2.?((-.5*x+2.5)*x-4.)*x+2.:0.;
  if(x<1e-4)return 1.;if(x>=3.)return 0.;float p=3.14159265*x;return 3.*sin(p)*sin(p/3.)/(p*p);}
void main(){vec2 z=vec2(textureSize(uA,0));float f=max(1.,uK),R=(uKind==0?.5:uKind==1?1.:uKind==2?2.:3.)*f;
  float c=dot(gl_FragCoord.xy,uDir)*uK;vec2 q=gl_FragCoord.xy*(1.-uDir);int a=int(floor(c-R)),b=int(ceil(c+R));vec4 s=vec4(0.);float t=0.;
  if(uKind==0&&uK<=1.){o=texelFetch(uA,ivec2(clamp(q+floor(c)*uDir,vec2(0.),z-1.)),0);return;}
  for(int i=a;i<=b;i++){float k=w((float(i)+.5-c)/f);if(k==0.)continue;s+=k*texelFetch(uA,ivec2(clamp(q+float(i)*uDir,vec2(0.),z-1.)),0);t+=k;}
  o=s/t;o.a=clamp(o.a,0.,1.);o.rgb=clamp(o.rgb,vec3(0.),vec3(o.a));}`;

export const RESAMPLES = [['auto', '자동(추천)'], ['nearest', '최근접(픽셀 그림용)'], ['bilinear', '쌍선형'], ['bicubic', '쌍입방'], ['lanczos', '란초스(가장 또렷하게)']];
const RES_KIND = { nearest: 0, bilinear: 1, bicubic: 2, lanczos: 3 };

class Ctx {
  constructor(ops, W, H, x, y, s) { Object.assign(this, { comp: ops.c, g: ops.g, W, H, x, y, s }); }
  pass(fs, t, u) { const o = this.g.acquire(t.w, t.h, t.fmt); this.g.draw(fs, o, { uA: t, ...u }); return o; }
  blur(t, sigma) { return this.comp.blur(t, sigma); }
  chain(t, ...steps) { let cur = t; for (const [fs, u] of steps) { const n = this.pass(fs, cur, u); if (cur !== t) this.g.release(cur); cur = n; } return cur; }
  done(...ts) { this.g.release(...ts); }
  center(p) { return p ? [(p.cx / 100 - .5) * this.W, (p.cy / 100 - .5) * this.H] : [0, 0]; }
}

export class Ops {
  constructor(comp) { this.c = comp; this.g = comp.g; this.keep = null; }

  /** 레이어의 문서 사각형을 임시 화면으로 */
  load(L, R, s = 1, fmt) {
    const V = this.c.view(R.x, R.y, Math.max(1, Math.round(R.w * s)), Math.max(1, Math.round(R.h * s)), s), T = this.g.acquire(V.w, V.h, fmt);
    this.g.clearTarget(T);
    this.c.paint(T, V, this.c.source(L, V));
    return { T, V };
  }

  /** 공통 순서: 읽기 → 계산(run) → 선택 영역만큼 섞기. 결과 화면과 위치를 돌려준다 */
  process(L, { doc, sel = null, scale = 1, spread = 0, reach = 0, fills = false, keepAlpha = false, op = 1 }, run) {
    const lb = this.c.bounds(L), D = { x: 0, y: 0, w: doc.w, h: doc.h };
    let R;
    if (sel) R = interRect(growRect(sel.b, Math.ceil(reach)), lb && !fills ? unionRect(D, lb) : D);
    else if (fills || !lb) R = unionRect(D, lb);
    else R = unionRect(lb, interRect(growRect(lb, Math.ceil(spread)), D));
    if (!R || (!lb && !fills)) return null;
    const fmt = R.w * R.h * scale * scale > 26e6 ? '8' : undefined, { T, V } = this.load(L, R, scale, fmt);
    const ctx = Object.assign(new Ctx(this, V.w, V.h, 0, 0, scale), { V }), F = run(ctx, T);
    const st = sel ? this.g.rasterTex('sel', sel.r) : null, O = this.g.acquire(V.w, V.h, T.fmt);
    this.g.draw(SEL_MIX, O, {
      uA: T, uB: F, uView: [V.x, V.y, 1 / V.s], uHas: !!sel, uKeepA: keepAlpha, uOp: op,
      uSel: st, uPos: st ? [st.x0 * 256, st.y0 * 256] : [0, 0], uSize: st ? [st.w, st.h] : [1, 1],
    });
    this.g.release(T); if (F !== T) this.g.release(F);
    return { T: O, x: R.x, y: R.y, w: R.w, h: R.h, s: scale };
  }

  filter(L, id, given, o) {
    const f = FILTERS[id]; if (!f) throw new Error('모르는 필터: ' + id);
    const p = { ...filterDefaults(id), ...given }, s = o.scale || 1, q = { ...p };
    let px = 0;
    for (const d of f.params) if (d.unit === 'px') { q[d.key] = p[d.key] * s; px = Math.max(px, Math.abs(p[d.key])); }
    return this.process(L, { spread: f.spread ? f.spread(p) : 0, reach: f.group === 'warp' ? 0 : Math.min(700, px * 3 + 4), fills: !!f.fills, ...o }, (c, t) => f.run(c, t, q));
  }
  adjust(L, id, params, o) {
    if (!ADJUSTMENTS[id]) throw new Error('모르는 조정: ' + id);
    const a = adjustUniforms(id, params), lut = a.lut && this.g.upload16(a.lut);
    const r = this.process(L, o, (c, t) => c.pass(ADJ_FS, t, { uBack: t, uOp: 1, uMode: 0, uKind: a.kind, ...a.u, uLut: lut }));
    if (lut) this.g.free(lut);
    return r;
  }

  /** 계산 결과를 레이어의 픽셀로 옮긴다 */
  bake(L, res) {
    if (!res) return L.r;
    const d = this.c.readTarget(res.T); this.g.release(res.T);
    return L.r.withRegion(res.x - L.x, res.y - L.y, res.w, res.h, d);
  }
  /** 확정 전 미리보기용 레이어. 이전 미리보기 화면은 돌려준다 */
  preview(L, res) {
    this.drop();
    if (!res) return L;
    this.keep = res.T;
    return { ...L, baked: { t: res.T, x: res.x, y: res.y, s: res.T.w / res.w } };
  }
  drop() { if (this.keep) { this.g.release(this.keep); this.keep = null; } }

  /** 마스크를 회색 그림 레이어처럼 다루기 위한 임시 레이어 */
  maskLayer(m, doc) {
    const g = m.r.read(-m.x, -m.y, doc.w, doc.h), d = new Uint8ClampedArray(g.length * 4);
    for (let i = 0; i < g.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g[i]; d[i * 4 + 3] = 255; }
    this.g.drop('maskfx');
    return { id: 'maskfx', type: 'raster', x: 0, y: 0, r: Raster.fromData(d, doc.w, doc.h) };
  }
  bakeMask(m, res) {
    const d = this.c.readTarget(res.T), o = new Uint8ClampedArray(d.length / 4); this.g.release(res.T);
    for (let i = 0; i < o.length; i++) o[i] = d[i * 4];
    return m.r.withRegion(res.x - m.x, res.y - m.y, res.w, res.h, o);
  }

  /* ---------- 변형 ---------- */
  /** 픽셀을 T(문서→문서)로 옮겨 새로 그린다. { r, x, y }를 돌려준다. x, y는 항상 0 */
  transform(id, r, x, y, T, { resample, clip = null } = {}) {
    const b = r.bounds();
    if (!b) return { r, x, y };
    if (M3.isMove(T) && Number.isInteger(T[2]) && Number.isInteger(T[5])) return { r, x: x + T[2], y: y + T[5] };
    let out = outRect(M3.box(T, { x: b.x + x, y: b.y + y, w: b.w, h: b.h }));
    const max = Math.min(this.g.max, 16000);
    if (clip && (out.w > max || out.h > max)) out = interRect(out, clip) || clip;
    out.w = Math.min(out.w, max); out.h = Math.min(out.h, max);
    if (r.ch === 1) {                     // 마스크는 빨강 채널에 넣어 같은 길로 보낸다
      const g = r.read(b.x, b.y, b.w, b.h), d = new Uint8ClampedArray(g.length * 4);
      for (let i = 0; i < g.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = g[i]; }
      const o = this.transform(id + ':t', Raster.fromData(d, b.w, b.h, 4, b.x, b.y), x, y, T, { resample, clip });
      const ob = o.r.bounds(); this.g.drop(id + ':t');
      if (!ob) return { r: new Raster(1, r.fill), x: 0, y: 0 };
      const q = o.r.read(ob.x, ob.y, ob.w, ob.h), a = new Uint8ClampedArray(q.length / 4);
      for (let i = 0; i < a.length; i++) a[i] = q[i * 4 + 3];
      return { r: Raster.fromData(a, ob.w, ob.h, 1, ob.x + o.x, ob.y + o.y, r.fill), x: 0, y: 0 };
    }
    const { T: t } = this.load({ id, type: 'raster', r, x, y, T, resample }, out, 1);
    const d = this.c.readTarget(t); this.g.release(t);
    return { r: Raster.fromData(d, out.w, out.h, 4, out.x, out.y), x: 0, y: 0 };
  }

  /** 가로 sx배, 세로 sy배로 크기를 바꾼다(그림 전체 크기 조절용) */
  resize(id, r, x, y, sx, sy, kind = 'auto') {
    const b = r.bounds();
    if (!b) return { r: new Raster(r.ch, r.fill), x: Math.round(x * sx), y: Math.round(y * sy) };
    if (kind === 'auto') kind = sx < 1 || sy < 1 ? 'lanczos' : 'bicubic';
    const k = RES_KIND[kind], X = (b.x + x) * sx, Y = (b.y + y) * sy, ox = Math.floor(X + 1e-6), oy = Math.floor(Y + 1e-6);
    const w = Math.max(1, Math.ceil(X + b.w * sx - ox - 1e-6)), h = Math.max(1, Math.ceil(Y + b.h * sy - oy - 1e-6)), g = this.g, chan = r.ch;
    let src = r.read(b.x, b.y, b.w, b.h);
    if (chan === 1) { const d = new Uint8ClampedArray(src.length * 4); for (let i = 0; i < src.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = src[i]; d[i * 4 + 3] = 255; } src = d; }
    const S = g.upload(src, b.w, b.h), A = g.acquire(w, b.h), B = g.acquire(w, h);
    g.draw(RES_FS, A, { uA: { t: S.tex, s: 'near' }, uDir: [1, 0], uK: b.w / w, uKind: k });
    g.draw(RES_FS, B, { uA: { t: A.tex, s: 'near' }, uDir: [0, 1], uK: b.h / h, uKind: k });
    const d = this.c.readTarget(B); g.release(A, B); g.free(S);
    if (chan === 1) { const o = new Uint8ClampedArray(w * h); for (let i = 0; i < o.length; i++) o[i] = d[i * 4]; return { r: Raster.fromData(o, w, h, 1, ox, oy, r.fill), x: 0, y: 0 }; }
    return { r: Raster.fromData(d, w, h, 4, ox, oy), x: 0, y: 0 };
  }

  /** 격자 휘기. at(u, v)는 원래 사각형 안의 위치(0~1)를 문서 좌표로 보낸다 */
  warp(L, box, at, { n = 40, scale = 1 } = {}) {
    const N = n + 1, P = new Float32Array(N * N * 2);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++) {
      const [x, y] = at(k / n, j / n); P[i++] = x; P[i++] = y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const R = outRect({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }), ss = R.w * R.h * scale * scale < 9e6 ? 2 : 1, g = this.g;
    R.w = Math.max(1, Math.min(R.w, 12000)); R.h = Math.max(1, Math.min(R.h, 12000));
    const { T: S } = this.load(L, box, Math.min(1, scale * 1.5)), w = Math.max(1, Math.round(R.w * scale)), h = Math.max(1, Math.round(R.h * scale)), M = g.acquire(w * ss, h * ss);
    g.clearTarget(M);
    const V = new Float32Array(N * N * 4), I = new Uint32Array(n * n * 6);
    for (let i = 0; i < N * N; i++) { V[i * 4] = (P[i * 2] - R.x) * scale * ss; V[i * 4 + 1] = (P[i * 2 + 1] - R.y) * scale * ss; V[i * 4 + 2] = (i % N) / n; V[i * 4 + 3] = Math.floor(i / N) / n; }
    for (let j = 0, i = 0; j < n; j++) for (let k = 0; k < n; k++) { const a = j * N + k; I.set([a, a + 1, a + N, a + 1, a + N + 1, a + N], i); i += 6; }
    g.mesh(M, S.tex, V, I); g.release(S);
    if (ss === 1) return { T: M, x: R.x, y: R.y, w: R.w, h: R.h, s: scale };
    const O = g.acquire(w, h); g.draw('uniform sampler2D uA;void main(){o=texture(uA,gl_FragCoord.xy*2./vec2(textureSize(uA,0)));}', O, { uA: M }); g.release(M);
    return { T: O, x: R.x, y: R.y, w: R.w, h: R.h, s: scale };
  }

  /** 픽셀유동화: 이동량 격자(field)를 따라 픽셀을 끌어온다 */
  liquify(L, fieldTex, o) { return this.process(L, o, (c, t) => c.pass(LIQ_FS, t, { uB: fieldTex })); }

  /** 레이어들을 한 장의 Raster로 */
  flatten(layers, R) {
    const o = this.c.pixels(layers, R);
    return Raster.fromData(o.data, o.w, o.h, 4, R.x, R.y);
  }
}

/** 4×4 조절점(베지에)으로 만드는 휘기 함수. pts[16] = [x, y] */
export function bezierPatch(pts) {
  const B = t => { const u = 1 - t; return [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; };
  return (u, v) => { const a = B(u), b = B(v); let x = 0, y = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const w = a[i] * b[j], p = pts[j * 4 + i]; x += w * p[0]; y += w * p[1]; } return [x, y]; };
}
export const patchPoints = b => Array.from({ length: 16 }, (_, i) => [b.x + b.w * (i % 4) / 3, b.y + b.h * Math.floor(i / 4) / 3]);

export const WARPS = [['none', '없음'], ['arc', '부채꼴'], ['arch', '아치'], ['bulge', '볼록'], ['flag', '깃발'], ['wave', '물결'], ['fish', '물고기'], ['rise', '상승'], ['squeeze', '조이기'], ['twist', '비틀기']];
/** 이름 붙은 휘기 모양. bend는 -1 ~ 1 */
export function namedWarp(kind, b, bend) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, S = Math.sin, PI = Math.PI;
  return (u, v) => {
    let x = b.x + u * b.w, y = b.y + v * b.h; const s = u * 2 - 1, t = v * 2 - 1;
    switch (kind) {
      case 'arc': {                       // 가운데 높이의 선을 원호로 감는다
        const A = Math.abs(bend) * PI; if (A < .01) break;
        const R = b.w / A, a = s * A / 2, up = bend > 0 ? 1 : -1, r = R + up * (cy - y);
        return [cx + S(a) * r, cy + up * (R - Math.cos(a) * r)];
      }
      case 'arch': y -= (1 - s * s) * bend * b.h * .5; break;
      case 'bulge': y += t * (1 - s * s) * bend * b.h * .5; break;
      case 'flag': y += S(s * PI) * bend * b.h * .4; break;
      case 'wave': y += S(s * PI + t) * bend * b.h * .4; x += S(t * PI) * bend * b.w * .03; break;
      case 'fish': y = cy + t * b.h / 2 * (1 + bend * S(s * PI + .6) * .7); break;
      case 'rise': y -= (.5 - .5 * Math.cos(u * PI) - .5) * bend * b.h; break;
      case 'squeeze': y = cy + t * b.h / 2 * (1 - bend * (1 - s * s) * .7); break;
      case 'twist': { const a = bend * PI * .5 * (1 - Math.min(1, Math.hypot(s, t))), c = Math.cos(a), q = S(a), dx = x - cx, dy = y - cy; return [cx + dx * c - dy * q, cy + dx * q + dy * c]; }
    }
    return [x, y];
  };
}

/** 픽셀유동화 격자. 그림보다 성긴 격자에 이동량(크기에 대한 비율)을 쌓는다 */
export class Field {
  constructor(w, h) {
    const k = Math.min(1, 900 / Math.max(w, h));
    this.W = w; this.H = h; this.w = Math.max(8, Math.round(w * k)); this.h = Math.max(8, Math.round(h * k)); this.k = this.w / w;
    this.d = new Float32Array(this.w * this.h * 2);
  }
  /** mode: push | bloat | pinch | twirl | twirl2 | restore. (x, y)는 영역 안 좌표, (dx, dy)는 움직인 거리 */
  dab(mode, x, y, r, strength, dx = 0, dy = 0) {
    const { w, h, d, W, H } = this, kx = w / W, ky = h / H, cx = x * kx, cy = y * ky, R = r * kx, R2 = r * ky;
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(w - 1, Math.ceil(cx + R)), y0 = Math.max(0, Math.floor(cy - R2)), y1 = Math.min(h - 1, Math.ceil(cy + R2));
    if (x1 < x0 || y1 < y0) return;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, out = new Float32Array(bw * bh * 2);
    const get = (gx, gy, c) => {          // 옮긴 자리의 기존 이동량을 부드럽게 읽는다
      gx = Math.max(0, Math.min(w - 1.001, gx)); gy = Math.max(0, Math.min(h - 1.001, gy));
      const i = Math.floor(gx), j = Math.floor(gy), f = gx - i, g = gy - j, q = (j * w + i) * 2 + c;
      return (d[q] * (1 - f) + d[q + 2] * f) * (1 - g) + (d[q + w * 2] * (1 - f) + d[q + w * 2 + 2] * f) * g;
    };
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      const o = ((gy - y0) * bw + gx - x0) * 2, q = (gy * w + gx) * 2, u = (gx - cx) / R, v = (gy - cy) / R2, m = u * u + v * v;
      if (m >= 1) { out[o] = d[q]; out[o + 1] = d[q + 1]; continue; }
      const f = (1 - m) * (1 - m) * strength;
      if (mode === 'restore') { out[o] = d[q] * (1 - f); out[o + 1] = d[q + 1] * (1 - f); continue; }
      let sx = 0, sy = 0;                 // 이 점이 끌어올 자리(문서 px)
      if (mode === 'push') { sx = -dx * f; sy = -dy * f; }
      else if (mode === 'bloat') { sx = -u * r * f * .12; sy = -v * r * f * .12; }
      else if (mode === 'pinch') { sx = u * r * f * .12; sy = v * r * f * .12; }
      else { const a = (mode === 'twirl' ? -1 : 1) * f * .14, c = Math.cos(a) - 1, s = Math.sin(a); sx = (u * c - v * s) * r; sy = (u * s + v * c) * r; }
      out[o] = sx / W + get(gx + sx * kx, gy + sy * ky, 0); out[o + 1] = sy / H + get(gx + sx * kx, gy + sy * ky, 1);
    }
    for (let y = 0; y < bh; y++) d.set(out.subarray(y * bw * 2, (y + 1) * bw * 2), ((y + y0) * w + x0) * 2);
  }
}
