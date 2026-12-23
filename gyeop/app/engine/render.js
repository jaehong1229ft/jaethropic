// 레이어를 한 장으로 합치는 합성기.
// 화면에는 보이는 영역만 화면 해상도로 합치고, 저장할 때는 원래 해상도로 다시 합친다.

import { GL, M3 } from './gl.js';
import { BLEND_GLSL, modeIndex } from './blend.js';
import { ADJUST_GLSL, adjustUniforms, gradientLut, hexToRgb } from './adjust.js';
import { TS, interRect, growRect, outRect } from './tiles.js';

const MASK_GLSL = `
uniform sampler2D uMask;uniform bool uHasMask;uniform mat3 uToMask;uniform vec2 uMaskSize;uniform float uMaskFill,uMaskDen;
float maskAt(vec2 d){if(!uHasMask)return 1.;vec2 p=(uToMask*vec3(d,1.)).xy;
  float m=(p.x<0.||p.y<0.||p.x>=uMaskSize.x||p.y>=uMaskSize.y)?uMaskFill:texture(uMask,p/uMaskSize).r;return 1.-(1.-m)*uMaskDen;}`;

const LAYER_FS = `
uniform vec3 uView;uniform int uSrcKind,uFilter,uMode,uGrad;uniform sampler2D uSrc,uLut,uBack;uniform mat3 uToSrc;uniform vec2 uSrcSize;
uniform vec4 uColor,uGradP;uniform ivec2 uOff;uniform float uOp;uniform bool uAtop,uReads;
${BLEND_GLSL}${MASK_GLSL}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec4 cubic(vec2 p){vec2 c=floor(p-.5)+.5,f=p-c,f2=f*f,f3=f2*f;
  vec2 w0=-.5*f3+f2-.5*f,w1=1.5*f3-2.5*f2+1.,w3=.5*f3-.5*f2,w2=1.-w0-w1-w3,w12=w1+w2;
  vec2 t0=(c-1.)/uSrcSize,t3=(c+2.)/uSrcSize,t12=(c+w2/w12)/uSrcSize;
  vec4 r=textureLod(uSrc,vec2(t12.x,t0.y),0.)*w12.x*w0.y+textureLod(uSrc,vec2(t0.x,t12.y),0.)*w0.x*w12.y+textureLod(uSrc,t12,0.)*w12.x*w12.y
    +textureLod(uSrc,vec2(t3.x,t12.y),0.)*w3.x*w12.y+textureLod(uSrc,vec2(t12.x,t3.y),0.)*w12.x*w3.y;
  float k=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y;r/=k;r.a=clamp(r.a,0.,1.);r.rgb=clamp(r.rgb,0.,r.a);return r;}
float gradT(vec2 d){vec2 a=uGradP.xy,v=uGradP.zw-a;float L=max(length(v),1e-3);vec2 u=v/L,r=d-a,w=vec2(dot(r,u),dot(r,vec2(-u.y,u.x)));
  if(uGrad==0)return w.x/L;if(uGrad==1)return length(r)/L;if(uGrad==2)return fract(atan(w.y,w.x)/6.2831853+1.);if(uGrad==3)return abs(w.x)/L;return (abs(w.x)+abs(w.y))/L;}
vec4 srcAt(vec2 d){
  if(uSrcKind==1)return uColor;
  if(uSrcKind==2){float t=clamp(gradT(d)+(hash(gl_FragCoord.xy)-.5)/400.,0.,1.);vec4 c=texture(uLut,vec2((t*1023.+.5)/1024.,.5));return vec4(c.rgb*c.a,c.a);}
  if(uSrcKind==3){ivec2 p=ivec2(gl_FragCoord.xy)+uOff,z=textureSize(uSrc,0);return any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,z))?vec4(0.):texelFetch(uSrc,p,0);}
  vec3 q=uToSrc*vec3(d,1.);if(q.z<=0.)return vec4(0.);vec2 p=q.xy/q.z;
  if(uFilter==2){ivec2 i=ivec2(floor(p));return any(lessThan(i,ivec2(0)))||any(greaterThanEqual(i,ivec2(uSrcSize)))?vec4(0.):texelFetch(uSrc,i,0);}
  vec2 fw=max(fwidth(p),vec2(1e-3)),e=clamp(p/fw+.5,0.,1.)*clamp((uSrcSize-p)/fw+.5,0.,1.);
  return (uFilter==1?cubic(p):texture(uSrc,p/uSrcSize,-.4))*e.x*e.y;}
void main(){
  vec2 d=uView.xy+gl_FragCoord.xy*uView.z;vec4 s=srcAt(d)*(uOp*maskAt(d));
  if(uMode==1){s=s.a>0.&&hash(floor(d)+.5)<s.a?vec4(s.rgb/s.a,1.):vec4(0.);}
  if(!uReads){o=s;return;}
  vec4 b=texelFetch(uBack,ivec2(gl_FragCoord.xy),0);
  if(s.a<=0.){o=b;return;}
  vec3 cs=clamp(s.rgb/s.a,0.,1.),cb=b.a>0.?clamp(b.rgb/b.a,0.,1.):vec3(0.),B=clamp(blendC(uMode,cb,cs),0.,1.);
  o=uAtop?vec4((s.a*B+(1.-s.a)*cb)*b.a,b.a):vec4(s.a*((1.-b.a)*cs+b.a*B)+(1.-s.a)*b.rgb,s.a+b.a*(1.-s.a));
}`;

const ADJ_FS = `
uniform vec3 uView;uniform sampler2D uBack;uniform float uOp;uniform int uMode;
${BLEND_GLSL}${MASK_GLSL}${ADJUST_GLSL}
void main(){vec4 b=texelFetch(uBack,ivec2(gl_FragCoord.xy),0);if(b.a<=0.){o=b;return;}
  vec3 c=clamp(b.rgb/b.a,0.,1.),a=adjustC(c);float k=uOp*maskAt(uView.xy+gl_FragCoord.xy*uView.z);
  o=vec4(mix(c,uMode==0?a:blendC(uMode,c,a),k)*b.a,b.a);}`;

const MIX_FS = `uniform vec3 uView;uniform sampler2D uA,uB;uniform float uOp;${MASK_GLSL}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);o=mix(texelFetch(uA,p,0),texelFetch(uB,p,0),uOp*maskAt(uView.xy+gl_FragCoord.xy*uView.z));}`;
const SCALE_FS = `uniform sampler2D uA;uniform float uK;void main(){o=texelFetch(uA,ivec2(gl_FragCoord.xy),0)*uK;}`;
const FINAL_FS = `uniform sampler2D uA;void main(){vec4 c=texelFetch(uA,ivec2(gl_FragCoord.xy),0);o=c.a>0.?vec4(clamp(c.rgb/c.a,0.,1.),c.a):vec4(0.);}`;
const DOWN_FS = `uniform sampler2D uA;void main(){o=texture(uA,gl_FragCoord.xy*2./vec2(textureSize(uA,0)));}`;
const UP_FS = `uniform sampler2D uA;uniform vec2 uSize;void main(){vec2 t=1./vec2(textureSize(uA,0)),p=gl_FragCoord.xy/(2.*vec2(textureSize(uA,0)));
  o=texture(uA,p)*.5+(texture(uA,p+t*vec2(.5,.5))+texture(uA,p+t*vec2(-.5,.5))+texture(uA,p+t*vec2(.5,-.5))+texture(uA,p+t*vec2(-.5,-.5)))*.125;}`;
const GAUSS_FS = `uniform sampler2D uA;uniform ivec2 uDir;uniform float uS;void main(){ivec2 p=ivec2(gl_FragCoord.xy),z=textureSize(uA,0)-1;int r=int(ceil(uS*3.));
  vec4 c=texelFetch(uA,p,0);float w=1.;for(int i=1;i<=r;i++){float k=exp(-float(i*i)/(2.*uS*uS));w+=2.*k;c+=k*(texelFetch(uA,clamp(p+uDir*i,ivec2(0),z),0)+texelFetch(uA,clamp(p-uDir*i,ivec2(0),z),0));}o=c/w;}`;

// 레이어 효과: 그림자, 광선, 덧칠, 입체
const FX_FS = `uniform sampler2D uA,uS;uniform int uFx;uniform vec2 uOffset;uniform vec4 uCol;uniform float uSpread,uDepth;uniform vec3 uLight;uniform vec4 uCol2;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec2 z=vec2(textureSize(uA,0));float s=texelFetch(uS,p,0).a,a=texture(uA,(gl_FragCoord.xy-uOffset)/z).a,k=0.;
  float sp=1./max(1.-uSpread,.004);
  if(uFx==0)k=clamp(a*sp,0.,1.)*(1.-s);
  else if(uFx==1)k=clamp((1.-a)*sp,0.,1.)*s;
  else if(uFx==2)k=clamp(a*sp,0.,1.)*s;
  else if(uFx==3)k=s;
  else{vec2 g=vec2(texture(uA,(gl_FragCoord.xy+vec2(1,0))/z).a-texture(uA,(gl_FragCoord.xy-vec2(1,0))/z).a,texture(uA,(gl_FragCoord.xy+vec2(0,1))/z).a-texture(uA,(gl_FragCoord.xy-vec2(0,1))/z).a)*uDepth;
    vec3 n=normalize(vec3(-g,1.));float l=dot(n,uLight)-uLight.z;vec4 c=l>0.?uCol:uCol2;k=clamp(abs(l)*2.,0.,1.)*s*c.a;o=vec4(c.rgb*k,k);return;}
  k*=uCol.a;o=vec4(uCol.rgb*k,k);}`;
const SEED_FS = `uniform sampler2D uA;uniform bool uIn;void main(){float a=texelFetch(uA,ivec2(gl_FragCoord.xy),0).a;if(uIn)a=1.-a;o=a>=.5?vec4(0.,0.,a,1.):vec4(0.);}`;
const JUMP_FS = `uniform sampler2D uA;uniform int uStep;void main(){ivec2 p=ivec2(gl_FragCoord.xy),z=textureSize(uA,0);vec4 b=vec4(0.);float bd=1e9;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 q=p+ivec2(x,y)*uStep;if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,z)))continue;
    vec4 c=texelFetch(uA,q,0);if(c.w<.5)continue;vec2 r=c.xy+vec2(ivec2(x,y)*uStep);float d=length(r)-c.z;if(d<bd){bd=d;b=vec4(r,c.z,1.);}}o=b;}`;
const STROKE_FS = `uniform sampler2D uOutD,uInD,uS;uniform float uOutR,uInR;uniform vec4 uCol;
float cov(vec4 c,float r){return c.w<.5||r<=0.?0.:clamp(r-(length(c.xy)-(c.z-.5))+.5,0.,1.);}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);float s=texelFetch(uS,p,0).a;
  float k=uOutR>0.?cov(texelFetch(uOutD,p,0),uOutR)*(1.-s):0.;if(uInR>0.)k+=cov(texelFetch(uInD,p,0),uInR)*s;k=clamp(k,0.,1.)*uCol.a;o=vec4(uCol.rgb*k,k);}`;

const SCREEN_FS = `
uniform sampler2D uImg,uSel;uniform mat3 uToDoc;uniform vec2 uDoc,uSelPos,uSelSize;uniform vec3 uView,uBg,uCk1,uCk2,uQuickC;uniform float uH,uZoom,uTime,uSelFill;uniform bool uHasSel,uAnts,uQuick,uGrid,uSharp;uniform int uChan;
float selAt(vec2 d){vec2 p=d-uSelPos;if(any(lessThan(p,vec2(0.)))||any(greaterThanEqual(p,uSelSize)))return uSelFill;return texture(uSel,p/uSelSize).r;}
void main(){
  vec2 s=vec2(gl_FragCoord.x,uH-gl_FragCoord.y),d=(uToDoc*vec3(s,1.)).xy;float px=1./uZoom;
  vec2 e=clamp(d/px+.5,0.,1.)*clamp((uDoc-d)/px+.5,0.,1.);float in_=e.x*e.y;
  vec2 dn=d-vec2(0.,7.*px),q=max(max(-d,d-uDoc),0.)/px,qs=max(max(-dn,dn-uDoc),0.)/px;vec3 bg=uBg*(1.-.05*exp(-dot(q,q)/9.)-.075*exp(-dot(qs,qs)/420.));
  if(in_<=0.){o=vec4(bg,1.);return;}
  vec2 lim=vec2(uView.z<1.?.8/uView.z:.001),dd=clamp(d,min(lim,uDoc*.5),max(uDoc-lim,uDoc*.5));
  vec4 c=texture(uImg,(dd-uView.xy)*uView.z/vec2(textureSize(uImg,0)));
  if(uChan>0&&uChan<4){float v=c.a>0.?c[uChan-1]/c.a:0.;c=vec4(vec3(v)*c.a,c.a);}
  if(uChan==4)c=vec4(vec3(c.a),1.);
  vec2 k=floor(s/9.);vec3 ck=mod(k.x+k.y,2.)<.5?uCk1:uCk2;vec3 r=ck*(1.-c.a)+clamp(c.rgb,0.,1.);
  if(uGrid&&uZoom>=10.){vec2 f=fract(d)*uZoom;if(f.x<1.||f.y<1.)r=mix(r,vec3(dot(r,vec3(.3,.59,.11))>.5?0.:1.),.18);}
  if(uHasSel){float v=selAt(d);
    if(uQuick)r=mix(r,uQuickC,(1.-v)*.55);
    else if(uAnts){vec2 dx=(uToDoc*vec3(1.,0.,0.)).xy,dy=(uToDoc*vec3(0.,1.,0.)).xy;bool a=v>=.5;
      if(a&&(selAt(d+dx)<.5||selAt(d-dx)<.5||selAt(d+dy)<.5||selAt(d-dy)<.5))r=vec3(mod(floor((s.x+s.y)/5.+uTime),2.)<.5?0.:1.);}}
  o=vec4(mix(bg,r,in_),1.);}`;

const PM = ['ONE', 'ONE_MINUS_SRC_ALPHA', 'ONE', 'ONE_MINUS_SRC_ALPHA'];
const ATOP = ['DST_ALPHA', 'ONE_MINUS_SRC_ALPHA', 'ZERO', 'ONE'];
const col = (hex, a = 1) => [...hexToRgb(hex).map(v => v / 255), a];
export const GRAD_STYLES = ['linear', 'radial', 'angle', 'reflected', 'diamond'];

/** 효과가 레이어 밖으로 번지는 거리(문서 px) */
export function fxMargin(fx) {
  let m = 0;
  for (const f of fx || []) {
    if (!f.on) continue;
    if (f.type === 'shadow') m = Math.max(m, f.dist + f.size * 1.6 + 2);
    else if (f.type === 'glow') m = Math.max(m, f.size * 1.6 + 2);
    else if (f.type === 'stroke') m = Math.max(m, (f.pos === 'in' ? 0 : f.size) + 2);
    else if (f.type === 'innerShadow') m = Math.max(m, f.dist + f.size * 1.6 + 2);
    else if (f.type === 'innerGlow' || f.type === 'bevel') m = Math.max(m, f.size * 1.6 + 2);
  }
  return m;
}

export class Compositor {
  constructor(canvas) {
    this.g = new GL(canvas);
    this.g.onrestore = () => { this.cache = null; this.onrestore?.(); };
    this.cache = null;
    this.adjCache = new WeakMap();
  }

  /* ---------- 그릴 재료 준비 ---------- */
  view(x, y, w, h, s) { return { x, y, s, w, h, clip: { x: 0, y: 0, w, h } }; }
  growView(V, m) {
    const c = V.clip;
    const clip = interRect({ x: c.x, y: c.y, w: c.w + 2 * m, h: c.h + 2 * m }, { x: 0, y: 0, w: V.w + 2 * m, h: V.h + 2 * m });
    return { x: V.x - m / V.s, y: V.y - m / V.s, s: V.s, w: V.w + 2 * m, h: V.h + 2 * m, clip, room: V.room };
  }

  source(L, V) {
    if (L.type === 'fill') {
      const f = L.fillDef;
      if (f.kind === 'gradient') {
        const k = 'g' + JSON.stringify([f.stops, f.reverse]);
        return { uSrcKind: 2, uLut: this.g.lut(k, () => gradientLut(f.stops, 1024, f.reverse)), uGrad: Math.max(0, GRAD_STYLES.indexOf(f.style)), uGradP: [...f.p0, ...f.p1] };
      }
      return { uSrcKind: 1, uColor: col(f.color) };
    }
    let tex, M, w, h;
    if (L.baked) {
      const b = L.baked; tex = { t: b.t.tex, s: 'linear' }; w = b.t.w; h = b.t.h;
      M = M3.mul(M3.scale(b.s || 1), M3.move(-b.x, -b.y));
    } else {
      if (!L.r || L.r.empty) return null;
      const room = V.room && !L.smart ? {
        x0: Math.floor(-L.x / TS), y0: Math.floor(-L.y / TS), x1: Math.floor((V.room.w - 1 - L.x) / TS), y1: Math.floor((V.room.h - 1 - L.y) / TS),
      } : null;
      M = L.smart ? M3.inv(L.smart.H) : M3.move(-L.x, -L.y);
      if (L.T) M = M3.mul(M, M3.inv(L.T));
      const k = Math.sqrt(Math.abs(M[0] * M[4] - M[1] * M[3])) / V.s;
      const e = this.g.rasterTex(L.id, L.r, { room, mip: k > 1.05 });
      if (!e) return null;
      M = M3.mul(M3.move(-e.x0 * TS, -e.y0 * TS), M); w = e.w; h = e.h;
      tex = { t: e.tex, s: k > 1.05 ? 'mip' : 'linear' };
      this.lastScale = k;
    }
    const exact = V.s === 1 && M3.isMove(M) && Number.isInteger(M[2]) && Number.isInteger(M[5]) && Number.isInteger(V.x) && Number.isInteger(V.y);
    const up = !L.baked && Math.sqrt(Math.abs(M[0] * M[4] - M[1] * M[3])) / V.s < .95;
    return {
      uSrcKind: 0, uSrc: exact ? { t: tex.t, s: 'near' } : tex, uToSrc: M, uSrcSize: [w, h],
      uFilter: exact ? 2 : L.resample === 'nearest' ? 2 : up ? 1 : 0,
      rect: M3.box(M3.inv(M), { x: 0, y: 0, w, h }),
    };
  }

  maskSource(L, V) {
    const m = L.mask;
    if (!m || !m.on || L.noMask) return { uHasMask: false };
    const e = this.g.rasterTex(L.id + ':m', m.r, { mip: V.s < .95 });
    if (!e) return { uHasMask: true, uMaskFill: m.r.fill / 255, uMaskSize: [0, 0], uMaskDen: m.density ?? 1 };
    let M = M3.move(-m.x, -m.y);
    if (L.T && m.link) M = M3.mul(M, M3.inv(L.T));
    return {
      uHasMask: true, uMask: { t: e.tex, s: V.s < .95 ? 'mip' : 'linear' }, uToMask: M3.mul(M3.move(-e.x0 * TS, -e.y0 * TS), M),
      uMaskSize: [e.w, e.h], uMaskFill: m.r.fill / 255, uMaskDen: m.density ?? 1,
    };
  }

  /** 문서 좌표 사각형 → 임시 화면 좌표. 잘라낼 영역 밖이면 null */
  toTarget(r, V) {
    if (!r) return V.clip;
    return interRect(outRect({ x: (r.x - V.x) * V.s - 1, y: (r.y - V.y) * V.s - 1, w: r.w * V.s + 2, h: r.h * V.s + 2 }), V.clip);
  }

  paint(T, V, src, { mode = 'normal', op = 1, atop = false, mask = { uHasMask: false } } = {}) {
    if (!src || op <= 0) return;
    const rect = this.toTarget(src.rect, V);
    if (!rect) return;
    const u = { uView: [V.x, V.y, 1 / V.s], uOp: op, uMode: modeIndex(mode), uAtop: atop, ...src, ...mask };
    if (mode === 'normal' || mode === 'dissolve') return this.g.draw(LAYER_FS, T, u, { rect, blend: atop ? ATOP : PM });
    const B = this.g.acquire(V.w, V.h, T.fmt);
    this.g.copy(T, B, rect);
    this.g.draw(LAYER_FS, T, { ...u, uBack: B, uReads: true }, { rect });
    this.g.release(B);
  }

  /* ---------- 레이어 ---------- */
  list(kids, T, V, atop = false) {
    for (let i = 0; i < kids.length; i++) {
      const L = kids[i];
      let j = i + 1;
      if (L.type !== 'adjust') while (j < kids.length && kids[j].clip) j++;
      if (L.vis && L.op > 0) this.layer(L, kids.slice(i + 1, j).filter(k => k.vis && k.op > 0), T, V, atop);
      i = j - 1;
    }
  }

  layer(L, clips, T, V, atop = false) {
    const g = this.g;
    if (L.type === 'adjust') return this.adjust(L, T, V);
    const fx = (L.fx || []).filter(f => f.on), mask = this.maskSource(L, V);
    const pass = L.type === 'group' && L.mode === 'pass';
    if (!clips.length && !fx.length) {
      if (L.type !== 'group') return this.paint(T, V, this.source(L, V), { mode: L.mode, op: L.op * L.fill, atop, mask });
      const kids = L.T ? L.kids.map(k => pushT(k, L.T)) : L.kids;
      if (pass && !atop) {
        if (L.op === 1 && !mask.uHasMask) return this.list(kids, T, V);
        const A = g.acquire(V.w, V.h), B = g.acquire(V.w, V.h);
        g.copy(T, A, V.clip); this.list(kids, T, V); g.copy(T, B, V.clip);
        g.draw(MIX_FS, T, { uView: [V.x, V.y, 1 / V.s], uA: A, uB: B, uOp: L.op, ...mask }, { rect: V.clip });
        return g.release(A, B);
      }
      const G = g.acquire(V.w, V.h);
      g.clearTarget(G, V.clip); this.list(kids, G, V);
      this.paint(T, V, { uSrcKind: 3, uSrc: G }, { mode: pass ? 'normal' : L.mode, op: L.op * L.fill, atop, mask });
      return g.release(G);
    }

    // 효과나 클리핑이 있으면 따로 그린 다음 합친다
    const m = Math.ceil(fxMargin(fx) * V.s), W = m ? this.growView(V, m) : V;
    const S = g.acquire(W.w, W.h), C = g.acquire(W.w, W.h);
    g.clearTarget(S, W.clip);
    if (L.type === 'group') {
      const K = g.acquire(W.w, W.h);
      g.clearTarget(K, W.clip); this.list(L.T ? L.kids.map(k => pushT(k, L.T)) : L.kids, K, W);
      this.paint(S, W, { uSrcKind: 3, uSrc: K }, { mask: this.maskSource(L, W) });
      g.release(K);
    } else this.paint(S, W, this.source(L, W), { mask: this.maskSource(L, W) });

    for (const f of fx) if (f.type === 'shadow' || f.type === 'glow') {
      const F = this.fxTarget(f, S, W);
      this.paint(T, V, { uSrcKind: 3, uSrc: F, uOff: [m, m] }, { mode: f.mode, op: f.op * L.op, atop });
      g.release(F);
    }
    g.draw(SCALE_FS, C, { uA: S, uK: L.fill }, { rect: W.clip });
    for (const c of clips) this.layer(c.clip ? { ...c, clip: false } : c, [], C, W, true);
    for (const f of fx) if (['innerShadow', 'innerGlow', 'overlay', 'gradient', 'bevel'].includes(f.type)) {
      if (f.type === 'gradient') {
        const b = this.bounds(L) || { x: V.x, y: V.y, w: 1, h: 1 }, a = f.angle * Math.PI / 180, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        const R = (Math.abs(Math.cos(a)) * b.w + Math.abs(Math.sin(a)) * b.h) / 2 * (f.scale ?? 1), dx = Math.cos(a) * R, dy = -Math.sin(a) * R;
        const p0 = f.style === 'linear' || !f.style ? [cx - dx, cy - dy] : [cx, cy];
        const src = this.source({ type: 'fill', fillDef: { kind: 'gradient', stops: f.stops, reverse: f.reverse, style: f.style || 'linear', p0, p1: [cx + dx, cy + dy] } }, W);
        const F = g.acquire(W.w, W.h); g.clearTarget(F, W.clip); this.paint(F, W, src, {});
        const M = g.acquire(W.w, W.h); g.copy(S, M, W.clip);
        this.paint(M, W, { uSrcKind: 3, uSrc: F }, { atop: true });
        this.paint(C, W, { uSrcKind: 3, uSrc: M }, { mode: f.mode, op: f.op });
        g.release(F, M);
      } else {
        const F = this.fxTarget(f, S, W);
        this.paint(C, W, { uSrcKind: 3, uSrc: F }, { mode: f.type === 'bevel' ? 'normal' : f.mode, op: f.op ?? 1 });
        g.release(F);
      }
    }
    for (const f of fx) if (f.type === 'stroke') {
      const F = this.strokeTarget(f, S, W);
      this.paint(C, W, { uSrcKind: 3, uSrc: F }, { mode: f.mode, op: f.op });
      g.release(F);
    }
    this.paint(T, V, { uSrcKind: 3, uSrc: C, uOff: [m, m] }, { mode: pass ? 'normal' : L.mode, op: L.op, atop });
    g.release(S, C);
  }

  adjust(L, T, V) {
    let a = this.adjCache.get(L.adj);
    if (!a) { a = adjustUniforms(L.adj.type, L.adj.params); a.key = 'a' + L.adj.type + JSON.stringify(L.adj.params); this.adjCache.set(L.adj, a); }
    const B = this.g.acquire(V.w, V.h, T.fmt);
    this.g.copy(T, B, V.clip);
    this.g.draw(ADJ_FS, T, {
      uView: [V.x, V.y, 1 / V.s], uBack: B, uOp: L.op * L.fill, uMode: modeIndex(L.mode), uKind: a.kind, ...a.u,
      uLut: a.lut && { t: this.g.lut(a.key, () => a.lut).tex, s: 'linear' }, ...this.maskSource(L, V),
    }, { rect: V.clip });
    this.g.release(B);
  }

  fxTarget(f, S, W) {
    const g = this.g, F = g.acquire(W.w, W.h), s = W.s;
    const a = (f.angle || 0) * Math.PI / 180, off = [-Math.cos(a) * (f.dist || 0) * s, Math.sin(a) * (f.dist || 0) * s];
    const kind = { shadow: 0, glow: 0, innerShadow: 1, innerGlow: f.from === 'center' ? 2 : 1, overlay: 3, bevel: 4 }[f.type];
    const sigma = kind === 3 ? 0 : (f.size || 0) * s / 2;
    const A = sigma > .2 ? this.blur(S, sigma) : S;
    const al = (f.altitude ?? 30) * Math.PI / 180;
    g.draw(FX_FS, F, {
      uA: A, uS: S, uFx: kind, uOffset: f.type.toLowerCase().includes('shadow') ? off : [0, 0], uCol: kind === 4 ? col(f.hi || '#ffffff', f.hiOp ?? .75) : col(f.color),
      uCol2: col(f.sh || '#000000', f.shOp ?? .75), uSpread: f.spread || 0, uDepth: (f.depth ?? 1) * Math.max(1, (f.size || 1) * s) * 1.6,
      uLight: [Math.cos(a) * Math.cos(al), -Math.sin(a) * Math.cos(al), Math.sin(al)],
    }, { rect: W.clip });
    if (A !== S) g.release(A);
    return F;
  }

  strokeTarget(f, S, W) {
    const g = this.g, size = f.size * W.s, F = g.acquire(W.w, W.h);
    const outR = f.pos === 'in' ? 0 : f.pos === 'mid' ? size / 2 : size, inR = f.pos === 'out' || !f.pos ? 0 : f.pos === 'mid' ? size / 2 : size;
    const field = inside => {
      let A = g.acquire(W.w, W.h), B = g.acquire(W.w, W.h);
      g.draw(SEED_FS, A, { uA: S, uIn: inside });
      for (let st = 1 << Math.max(0, Math.ceil(Math.log2(Math.max(1, size + 1)))); st >= 1; st >>= 1) { g.draw(JUMP_FS, B, { uA: A, uStep: st }); [A, B] = [B, A]; }
      g.release(B); return A;
    };
    const O = outR ? field(false) : null, I = inR ? field(true) : null;
    g.draw(STROKE_FS, F, { uOutD: O, uInD: I, uS: S, uOutR: outR, uInR: inR, uCol: col(f.color) }, { rect: W.clip });
    g.release(O, I);
    return F;
  }

  /** 가우시안 흐림. 반지름이 크면 줄여서 흐린 뒤 다시 키운다 */
  blur(src, sigma) {
    const g = this.g, chain = [];
    let s = sigma, cur = src;
    while (s > 3.2 && cur.w > 8 && cur.h > 8) {
      const D = g.acquire(Math.ceil(cur.w / 2), Math.ceil(cur.h / 2), src.fmt);
      g.draw(DOWN_FS, D, { uA: cur });
      chain.push(cur); if (cur !== src) cur.keep = true;
      cur = D; s /= 2;
    }
    const H = g.acquire(cur.w, cur.h, src.fmt), V = g.acquire(cur.w, cur.h, src.fmt);
    g.draw(GAUSS_FS, H, { uA: cur, uDir: [1, 0], uS: Math.max(.05, s) }); g.draw(GAUSS_FS, V, { uA: H, uDir: [0, 1], uS: Math.max(.05, s) });
    g.release(H); if (cur !== src) g.release(cur);
    cur = V;
    while (chain.length) {
      const big = chain.pop(), U = g.acquire(big.w, big.h, src.fmt);
      g.draw(UP_FS, U, { uA: cur });
      g.release(cur); if (big !== src) g.release(big);
      cur = U;
    }
    return cur;
  }

  /** 레이어가 차지하는 문서 좌표 범위. 효과는 빼고 센다 */
  bounds(L) {
    if (L.type === 'group') return L.kids.reduce((a, k) => { const b = this.bounds(k); return !b ? a : !a ? b : union(a, b); }, null);
    if (!L.r) return null;
    const b = L.r.bounds();
    if (!b) return null;
    if (L.smart) return outRect(M3.box(L.smart.H, b));
    return { x: b.x + L.x, y: b.y + L.y, w: b.w, h: b.h };
  }

  /* ---------- 한 장으로 합치기 ---------- */
  compose(layers, V) {
    const T = this.g.acquire(V.w, V.h);
    this.g.clearTarget(T, V.clip);
    this.list(layers, T, V);
    return T;
  }

  /** 문서의 사각형 영역을 픽셀로(알파를 곱하지 않은 RGBA) */
  pixels(layers, r, scale = 1, room = null) {
    const W = Math.max(1, Math.round(r.w * scale)), H = Math.max(1, Math.round(r.h * scale));
    const out = new Uint8ClampedArray(W * H * 4), N = 2048;
    for (let y = 0; y < H; y += N) for (let x = 0; x < W; x += N) {
      const w = Math.min(N, W - x), h = Math.min(N, H - y), V = this.view(r.x + x / scale, r.y + y / scale, w, h, scale);
      V.room = room;
      const T = this.compose(layers, V), F = this.g.acquire(w, h, '8');
      this.g.draw(FINAL_FS, F, { uA: T });
      const d = this.g.readPixels(F);
      this.g.release(T, F);
      if (w === W && h === H) { this.tick(); return { data: d, w: W, h: H }; }
      for (let i = 0; i < h; i++) out.set(d.subarray(i * w * 4, (i + 1) * w * 4), ((y + i) * W + x) * 4);
    }
    this.tick();
    return { data: out, w: W, h: H };
  }

  /** 합친 결과를 알파를 뺀 픽셀로 읽는다 */
  readTarget(T) {
    const F = this.g.acquire(T.w, T.h, '8');
    this.g.draw(FINAL_FS, F, { uA: T });
    const d = this.g.readPixels(F);
    this.g.release(F);
    return d;
  }

  tick() { this.g.frame++; if (this.g.frame % 8 === 0) this.g.sweep(6); }

  /* ---------- 화면에 그리기 ---------- */
  /** p: { state, view, vw, vh(기기 px), dpr, dirty, ... } */
  present(p) {
    const g = this.g, { state, view, vw, vh } = p;
    if (g.lost) return;
    const z = view.zoom * p.dpr, c = Math.cos(view.rot), s = Math.sin(view.rot);
    const toScr = M3.mul(M3.move(vw / 2, vh / 2), M3.mul([c, -s, 0, s, c, 0, 0, 0, 1], M3.mul(M3.scale(z), M3.move(-view.cx, -view.cy))));
    const toDoc = M3.inv(toScr);
    const vis = interRect(M3.box(toDoc, { x: 0, y: 0, w: vw, h: vh }), { x: 0, y: 0, w: state.w, h: state.h });
    let img = null, V = null, drew = false;
    if (vis) {
      const sc = Math.min(1, z);
      if (sc < 1 && !view.rot) {         // 축소해서 볼 때는 기기 픽셀에 맞춰 합친다
        const a = M3.at(toScr, vis.x, vis.y), x0 = Math.floor(a[0]), y0 = Math.floor(a[1]), b = M3.at(toScr, vis.x + vis.w, vis.y + vis.h);
        const o0 = M3.at(toDoc, x0, y0);
        V = this.view(o0[0], o0[1], Math.ceil(b[0]) - x0, Math.ceil(b[1]) - y0, sc);
      } else {
        const r = outRect(growRect(vis, 1 / sc));
        V = this.view(r.x, r.y, Math.ceil(r.w * sc), Math.ceil(r.h * sc), sc);
      }
      V.room = { w: state.w, h: state.h };
      const k = this.cache, same = k && k.V.x === V.x && k.V.y === V.y && k.V.w === V.w && k.V.h === V.h && k.V.s === V.s;
      if (same && k.layers === p.layers && !p.force) img = k.T;
      else {
        drew = true;
        if (same && p.dirty) {           // 붓질 중에는 바뀐 곳만 다시 합친다
          const m = 2 + (p.dirtyMargin || 0) * V.s;
          const cl = interRect(outRect({ x: (p.dirty.x - V.x) * V.s - m, y: (p.dirty.y - V.y) * V.s - m, w: p.dirty.w * V.s + 2 * m, h: p.dirty.h * V.s + 2 * m }), V.clip);
          if (cl) { const W = { ...V, clip: cl }; g.clearTarget(k.T, cl); this.list(p.layers, k.T, W); }
          k.T.used = g.frame;
        } else {
          if (k) g.release(k.T);
          this.cache = { T: this.compose(p.layers, V) };
        }
        this.cache.V = V; this.cache.layers = p.layers;
        img = this.cache.T;
      }
      img.used = g.frame;
    }
    let sel = null;
    const off = p.selOff || [0, 0];     // 마스크를 붉게 겹쳐 볼 때는 마스크의 위치만큼 옮긴다
    if (p.sel) sel = g.rasterTex(p.selKey || 'sel', p.sel.r);
    g.draw(SCREEN_FS, null, {
      uImg: img ? { t: img.tex, s: z >= 2 ? 'near' : 'linear' } : g.clear, uToDoc: toDoc, uDoc: vis ? [state.w, state.h] : [0, 0], uView: V ? [V.x, V.y, V.s] : [0, 0, 1],
      uBg: p.bg, uCk1: p.ck1, uCk2: p.ck2, uH: vh, uZoom: z, uTime: p.time || 0, uGrid: !!p.grid, uChan: p.chan || 0,
      uHasSel: !!p.sel, uAnts: p.ants !== false, uQuick: !!p.quick, uQuickC: [.95, .42, .38],
      uSel: sel ? { t: sel.tex, s: z >= 2 ? 'near' : 'linear' } : null, uSelPos: sel ? [sel.x0 * TS + off[0], sel.y0 * TS + off[1]] : [0, 0], uSelSize: sel ? [sel.w, sel.h] : [0, 0],
      uSelFill: p.sel ? p.sel.r.fill / 255 : 0,
    });
    if (drew) this.tick();              // 합치지 않은 화면 갱신은 세지 않는다(그림을 메모리에서 일찍 지우지 않도록)
  }
}

const union = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };

/** 그룹을 통째로 변형할 때 안쪽 레이어에도 같은 변형을 전한다 */
export function pushT(L, T) {
  const n = { ...L, T: L.T ? M3.mul(T, L.T) : T };
  return n;
}
export { ADJ_FS, FINAL_FS, LAYER_FS, MASK_GLSL };
