// 색 조정. 하나의 정의를 조정 레이어, 직접 적용, Claude·GPT 명령이 같이 쓴다.
// params는 화면 입력칸과 AI 도구 설명을 자동으로 만드는 데도 쓰인다.

const R = (key, label, min, max, def = 0, step = 1, unit = '') => ({ key, label, type: 'range', min, max, def, step, unit });
const B = (key, label, def = false) => ({ key, label, type: 'bool', def });
const C = (key, label, def) => ({ key, label, type: 'color', def });
const S = (key, label, options, def) => ({ key, label, type: 'select', options, def });

export const HUE_RANGES = [['master', '전체'], ['reds', '빨강'], ['yellows', '노랑'], ['greens', '초록'], ['cyans', '청록'], ['blues', '파랑'], ['magentas', '자홍']];
export const SEL_COLORS = [['reds', '빨강'], ['yellows', '노랑'], ['greens', '초록'], ['cyans', '청록'], ['blues', '파랑'], ['magentas', '자홍'], ['whites', '흰색'], ['neutrals', '중간색'], ['blacks', '검정']];

export const ADJUSTMENTS = {
  light: {
    name: '빛과 색', hint: '노출, 밝은 곳과 어두운 곳, 색온도를 한 번에 다룬다',
    params: [
      R('exposure', '노출', -5, 5, 0, .05, 'EV'), R('contrast', '대비', -100, 100),
      R('highlights', '밝은 영역', -100, 100), R('shadows', '어두운 영역', -100, 100),
      R('whites', '흰색 계열', -100, 100), R('blacks', '검정 계열', -100, 100),
      R('temp', '색온도', -100, 100), R('tint', '색조', -100, 100),
      R('vibrance', '생동감', -100, 100), R('saturation', '채도', -100, 100),
    ],
  },
  brightness: { name: '밝기와 대비', params: [R('brightness', '밝기', -150, 150), R('contrast', '대비', -100, 100), B('legacy', '단순 계산')] },
  levels: {
    name: '레벨', custom: 'levels',
    params: [
      S('channel', '채널', [['rgb', 'RGB'], ['r', '빨강'], ['g', '초록'], ['b', '파랑']], 'rgb'),
      { key: 'rgb', label: 'RGB', type: 'levels', def: [0, 1, 255, 0, 255] },
      { key: 'r', label: '빨강', type: 'levels', def: [0, 1, 255, 0, 255] },
      { key: 'g', label: '초록', type: 'levels', def: [0, 1, 255, 0, 255] },
      { key: 'b', label: '파랑', type: 'levels', def: [0, 1, 255, 0, 255] },
    ],
  },
  curves: {
    name: '곡선', custom: 'curves',
    params: [
      S('channel', '채널', [['rgb', 'RGB'], ['r', '빨강'], ['g', '초록'], ['b', '파랑']], 'rgb'),
      { key: 'rgb', label: 'RGB', type: 'curve', def: [[0, 0], [255, 255]] },
      { key: 'r', label: '빨강', type: 'curve', def: [[0, 0], [255, 255]] },
      { key: 'g', label: '초록', type: 'curve', def: [[0, 0], [255, 255]] },
      { key: 'b', label: '파랑', type: 'curve', def: [[0, 0], [255, 255]] },
    ],
  },
  exposure: { name: '노출', params: [R('ev', '노출', -10, 10, 0, .05, 'EV'), R('offset', '오프셋', -.5, .5, 0, .001), R('gamma', '감마', .1, 5, 1, .01)] },
  vibrance: { name: '생동감', params: [R('vibrance', '생동감', -100, 100), R('saturation', '채도', -100, 100)] },
  hue: {
    name: '색조와 채도', custom: 'hue',
    params: [
      S('range', '색 범위', HUE_RANGES, 'master'),
      ...HUE_RANGES.map(([k, n]) => ({ key: k, label: n, type: 'hsl', def: [0, 0, 0] })),
      B('colorize', '단색으로 물들이기'),
    ],
  },
  balance: {
    name: '색 균형',
    params: [
      R('sr', '어두운 톤 청록–빨강', -100, 100), R('sg', '어두운 톤 자홍–초록', -100, 100), R('sb', '어두운 톤 노랑–파랑', -100, 100),
      R('mr', '중간 톤 청록–빨강', -100, 100), R('mg', '중간 톤 자홍–초록', -100, 100), R('mb', '중간 톤 노랑–파랑', -100, 100),
      R('hr', '밝은 톤 청록–빨강', -100, 100), R('hg', '밝은 톤 자홍–초록', -100, 100), R('hb', '밝은 톤 노랑–파랑', -100, 100),
      B('keep', '광도 유지', true),
    ],
  },
  bw: {
    name: '흑백',
    params: [
      R('reds', '빨강', -200, 300, 40), R('yellows', '노랑', -200, 300, 60), R('greens', '초록', -200, 300, 40),
      R('cyans', '청록', -200, 300, 60), R('blues', '파랑', -200, 300, 20), R('magentas', '자홍', -200, 300, 80),
      B('tint', '색 입히기'), C('tintColor', '입힐 색', '#c8b48c'),
    ],
  },
  photo: { name: '색 필터', params: [C('color', '색', '#f0a35a'), R('density', '농도', 0, 100, 25, 1, '%'), B('keep', '광도 유지', true)] },
  mixer: {
    name: '채널 섞기',
    params: [
      R('rr', '빨강 ← 빨강', -200, 200, 100, 1, '%'), R('rg', '빨강 ← 초록', -200, 200, 0, 1, '%'), R('rb', '빨강 ← 파랑', -200, 200, 0, 1, '%'), R('rk', '빨강 상수', -200, 200, 0, 1, '%'),
      R('gr', '초록 ← 빨강', -200, 200, 0, 1, '%'), R('gg', '초록 ← 초록', -200, 200, 100, 1, '%'), R('gb', '초록 ← 파랑', -200, 200, 0, 1, '%'), R('gk', '초록 상수', -200, 200, 0, 1, '%'),
      R('br', '파랑 ← 빨강', -200, 200, 0, 1, '%'), R('bg', '파랑 ← 초록', -200, 200, 0, 1, '%'), R('bb', '파랑 ← 파랑', -200, 200, 100, 1, '%'), R('bk', '파랑 상수', -200, 200, 0, 1, '%'),
      B('mono', '흑백으로'),
    ],
  },
  selective: {
    name: '선택 색상', custom: 'selective',
    params: [
      S('range', '색', SEL_COLORS, 'reds'),
      ...SEL_COLORS.map(([k, n]) => ({ key: k, label: n, type: 'cmyk', def: [0, 0, 0, 0] })),
      B('absolute', '절대값'),
    ],
  },
  invert: { name: '반전', params: [] },
  posterize: { name: '단계 줄이기', params: [R('levels', '단계', 2, 64, 4)] },
  threshold: { name: '흑백 경계', params: [R('level', '경계', 1, 255, 128)] },
  gradmap: { name: '그레이디언트 맵', params: [{ key: 'gradient', label: '그레이디언트', type: 'gradient', def: [[0, '#1b1f3a'], [.5, '#c4738b'], [1, '#ffe9c7']] }, B('reverse', '뒤집기')] },
};

export const adjustDefaults = id =>
  Object.fromEntries(ADJUSTMENTS[id].params.map(p => [p.key, structuredClone(p.def)]));

/* ---------- 곡선과 표(LUT) ---------- */

const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
export const LUT_N = 1024;

/** 점들을 지나는 단조 3차 곡선. 점 사이에서 값이 튀지 않는다 */
export function curveFn(pts) {
  const p = [...pts].map(a => [+a[0], +a[1]]).sort((a, b) => a[0] - b[0]).filter((a, i, s) => !i || a[0] > s[i - 1][0]);
  const n = p.length;
  if (!n) return x => x;
  if (n === 1) return () => p[0][1];
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  m.push(d[0]);
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return x => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0; while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
const levelsFn = ([lo, g, hi, a, b]) => v => {
  const t = clamp01((v * 255 - lo) / Math.max(1, hi - lo));
  return clamp01((a + (b - a) * Math.pow(t, 1 / Math.max(.01, g))) / 255);
};
const toLin = v => v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4);
const toSrgb = v => v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055;
const sCurve = c => {                     // c: -1 ~ 1
  if (!c) return v => v;
  if (c < 0) return v => v + (.5 - v) * -c * .8;
  const g = .001 + c * 9, lo = 1 / (1 + Math.exp(g * .5)), hi = 1 / (1 + Math.exp(-g * .5));
  return v => (1 / (1 + Math.exp(-g * (v - .5))) - lo) / (hi - lo);
};

export function hexToRgb(h) {
  if (Array.isArray(h)) return h;
  let s = String(h).trim().replace('#', '');
  if (s.length === 3 || s.length === 4) s = [...s].map(c => c + c).join('');
  const n = parseInt(s.slice(0, 6), 16);
  return Number.isNaN(n) ? [0, 0, 0] : [n >> 16 & 255, n >> 8 & 255, n & 255];
}
export const rgbToHex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

/** 그레이디언트 [[위치, 색, 불투명도?], ...] → 0~1 RGBA 표 */
export function gradientLut(stops, n = LUT_N, reverse = false) {
  const s = [...stops].map(([t, c, a = 1]) => ({ t, c: hexToRgb(c).map(v => v / 255), a })).sort((x, y) => x.t - y.t);
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    let t = i / (n - 1); if (reverse) t = 1 - t;
    let k = 0; while (k < s.length - 1 && t > s[k + 1].t) k++;
    const a = s[k], b = s[Math.min(k + 1, s.length - 1)];
    const f = b.t > a.t ? clamp01((t - a.t) / (b.t - a.t)) : 0;
    for (let j = 0; j < 3; j++) out[i * 4 + j] = a.c[j] + (b.c[j] - a.c[j]) * f;
    out[i * 4 + 3] = a.a + (b.a - a.a) * f;
  }
  return out;
}

function lutOf(fr, fg = fr, fb = fr) {
  const out = new Float32Array(LUT_N * 4);
  for (let i = 0; i < LUT_N; i++) {
    const v = i / (LUT_N - 1);
    out[i * 4] = clamp01(fr(v)); out[i * 4 + 1] = clamp01(fg(v)); out[i * 4 + 2] = clamp01(fb(v)); out[i * 4 + 3] = 1;
  }
  return out;
}

/** 조정 하나를 셰이더 입력으로 바꾼다: { kind, lut?, u } */
export function adjustUniforms(id, given = {}) {
  const p = { ...adjustDefaults(id), ...given };
  switch (id) {
    case 'brightness': {
      if (p.legacy) {
        const k = p.contrast >= 0 ? 1 / Math.max(.01, 1 - p.contrast / 100) : 1 + p.contrast / 100;
        return { kind: 1, lut: lutOf(v => (v - .5) * k + .5 + p.brightness / 255) };
      }
      const g = Math.pow(2, -p.brightness / 100), s = sCurve(p.contrast / 100);
      return { kind: 1, lut: lutOf(v => s(Math.pow(v, g))) };
    }
    case 'levels': {
      const m = levelsFn(p.rgb), f = [p.r, p.g, p.b].map(levelsFn);
      return { kind: 1, lut: lutOf(v => m(f[0](v)), v => m(f[1](v)), v => m(f[2](v))) };
    }
    case 'curves': {
      const w = pts => { const f = curveFn(pts); return v => clamp01(f(v * 255) / 255); };
      const m = w(p.rgb), f = [p.r, p.g, p.b].map(w);
      return { kind: 1, lut: lutOf(v => m(f[0](v)), v => m(f[1](v)), v => m(f[2](v))) };
    }
    case 'exposure': {
      const k = Math.pow(2, p.ev);
      return { kind: 1, lut: lutOf(v => toSrgb(Math.pow(clamp01(toLin(v) * k + p.offset), 1 / p.gamma))) };
    }
    case 'light': {
      const k = Math.pow(2, p.exposure), s = sCurve(p.contrast / 100 * .7);
      const hi = p.highlights / 100, sh = p.shadows / 100, wh = p.whites / 100, bl = p.blacks / 100;
      const t = p.temp / 100, ti = p.tint / 100;
      const tone = v => {
        v += sh * 1.9 * v * Math.pow(1 - v, 3) + hi * 1.9 * v * v * v * (1 - v);
        v += wh * .22 * Math.pow(v, 4) + bl * .16 * Math.pow(1 - v, 4);
        return s(clamp01(v));
      };
      const ch = gain => v => {
        let l = toLin(v) * k * gain;
        if (l > .8) l = .8 + .2 * (1 - Math.exp(-(l - .8) / .2));   // 밝은 부분이 갑자기 날아가지 않게 눌러 준다
        return tone(k === 1 && gain === 1 ? v : toSrgb(clamp01(l)));
      };
      return {
        kind: 3, lut: lutOf(ch(1 + .45 * t + .12 * ti), ch(1 - .22 * ti), ch(1 - .45 * t + .12 * ti)),
        u: { uP: [p.vibrance / 100, p.saturation / 100, 1, 0] },
      };
    }
    case 'vibrance': return { kind: 3, u: { uP: [p.vibrance / 100, p.saturation / 100, 0, 0] } };
    case 'hue': return {
      kind: 2, u: { uHS: HUE_RANGES.flatMap(([k]) => [p[k][0] / 360, p[k][1] / 100, p[k][2] / 100]), uP: [p.colorize ? 1 : 0, 0, 0, 0] },
    };
    case 'balance': return {
      kind: 4, u: {
        uA3: [p.sr, p.sg, p.sb].map(v => v / 100), uB3: [p.mr, p.mg, p.mb].map(v => v / 100), uC3: [p.hr, p.hg, p.hb].map(v => v / 100),
        uP: [p.keep ? 1 : 0, 0, 0, 0],
      },
    };
    case 'bw': return {
      kind: 5, u: {
        uA3: [p.reds, p.yellows, p.greens].map(v => v / 100), uB3: [p.cyans, p.blues, p.magentas].map(v => v / 100),
        uC3: hexToRgb(p.tintColor).map(v => v / 255), uP: [p.tint ? 1 : 0, 0, 0, 0],
      },
    };
    case 'photo': return { kind: 6, u: { uA3: hexToRgb(p.color).map(v => v / 255), uP: [p.density / 100, p.keep ? 1 : 0, 0, 0] } };
    case 'mixer': {
      const f = ['rr', 'rg', 'rb', 'gr', 'gg', 'gb', 'br', 'bg', 'bb'].map(k => p[k] / 100);
      return { kind: 7, u: { uA3: f.slice(0, 3), uB3: f.slice(3, 6), uC3: f.slice(6), uD3: [p.rk, p.gk, p.bk].map(v => v / 100), uP: [p.mono ? 1 : 0, 0, 0, 0] } };
    }
    case 'selective': return { kind: 9, u: { uSC: SEL_COLORS.flatMap(([k]) => p[k].map(v => v / 100)), uP: [p.absolute ? 1 : 0, 0, 0, 0] } };
    case 'invert': return { kind: 1, lut: lutOf(v => 1 - v) };
    case 'posterize': { const n = Math.max(2, p.levels); return { kind: 1, lut: lutOf(v => Math.min(n - 1, Math.floor(v * n)) / (n - 1)) }; }
    case 'threshold': return { kind: 10, u: { uP: [p.level / 255, 0, 0, 0] } };
    case 'gradmap': return { kind: 8, lut: gradientLut(p.gradient, LUT_N, p.reverse) };
  }
  throw new Error('모르는 조정: ' + id);
}

export const ADJUST_GLSL = `
uniform int uKind; uniform sampler2D uLut; uniform vec4 uP;
uniform vec3 uA3,uB3,uC3,uD3; uniform float uHS[21]; uniform float uSC[36];
vec3 lutC(vec3 c){c=(clamp(c,0.,1.)*1023.+.5)/1024.;return vec3(texture(uLut,vec2(c.r,.5)).r,texture(uLut,vec2(c.g,.5)).g,texture(uLut,vec2(c.b,.5)).b);}
vec3 rgb2hsl(vec3 c){float x=max(c.r,max(c.g,c.b)),n=min(c.r,min(c.g,c.b)),l=(x+n)*.5,d=x-n;if(d<1e-5)return vec3(0.,0.,l);
  float s=l>.5?d/(2.-x-n):d/(x+n);float h=x==c.r?(c.g-c.b)/d+(c.g<c.b?6.:0.):x==c.g?(c.b-c.r)/d+2.:(c.r-c.g)/d+4.;return vec3(h/6.,s,l);}
vec3 hsl2rgb(vec3 c){vec3 k=clamp(abs(mod(c.x*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);return c.z+c.y*(k-.5)*(1.-abs(2.*c.z-1.));}
vec3 satu(vec3 c,float a){if(a==0.)return c;float x=max(c.r,max(c.g,c.b)),n=min(c.r,min(c.g,c.b)),d=x-n;if(d<1e-5)return c;
  float l=(x+n)*.5;if(a<0.)return l+(c-l)*(1.+a);float s=l<.5?d/(x+n):d/(2.-x-n);float k=a+s>=1.?s:1.-a;return clamp(c+(c-l)*(1./max(k,1e-4)-1.),0.,1.);}
vec3 vib(vec3 c,float v){float x=max(c.r,max(c.g,c.b)),n=min(c.r,min(c.g,c.b)),s=x-n;float w=(1.-s)*(1.-s);
  float skin=smoothstep(.0,.25,c.r-c.g)*smoothstep(.0,.2,c.g-c.b);float g=lum(c);return clamp(g+(c-g)*(1.+v*w*(v>0.?1.6-.8*skin:1.)),0.,1.);}
vec3 adjustC(vec3 c){
  if(uKind==1)return lutC(c);
  if(uKind==2){
    vec3 h=rgb2hsl(c);
    if(uP.x>.5){float g=lum(c);vec3 o=hsl2rgb(vec3(fract(uHS[0]),clamp(.25+uHS[1]*.75,0.,1.),g));float l=uHS[2];return l>0.?o+(1.-o)*l:o*(1.+l);}
    vec3 a=vec3(uHS[0],uHS[1],uHS[2]);
    if(h.y>.001)for(int i=1;i<7;i++){float t=abs(fract(h.x-float(i-1)/6.+.5)-.5)*6.;float w=clamp(1.5-t,0.,1.);a+=w*vec3(uHS[i*3],uHS[i*3+1],uHS[i*3+2]);}
    vec3 o=a.x==0.?c:hsl2rgb(vec3(fract(h.x+a.x),h.y,h.z));
    o=satu(o,clamp(a.y,-1.,1.));float l=clamp(a.z,-1.,1.);return l>0.?o+(1.-o)*l:o*(1.+l);
  }
  if(uKind==3){if(uP.z>.5)c=lutC(c);if(uP.x!=0.)c=vib(c,uP.x);return satu(c,uP.y);}
  if(uKind==4){float l=(max(c.r,max(c.g,c.b))+min(c.r,min(c.g,c.b)))*.5;
    float s=clamp((l-.333)/-.25+.5,0.,1.)*.7,h=clamp((l+.333-1.)/.25+.5,0.,1.)*.7,m=clamp((l-.333)/.25+.5,0.,1.)*clamp((l+.333-1.)/-.25+.5,0.,1.)*.7;
    vec3 o=clamp(c+uA3*s*.6+uB3*m*.6+uC3*h*.6,0.,1.);if(uP.x>.5){vec3 q=rgb2hsl(o);q.z=l;o=hsl2rgb(q);}return o;}
  if(uKind==5){float x=max(c.r,max(c.g,c.b)),n=min(c.r,min(c.g,c.b)),d=c.r+c.g+c.b-x-n;float p,s;
    p=x==c.r?uA3.x:x==c.g?uA3.z:uB3.y; s=n==c.b?uA3.y:n==c.r?uB3.x:uB3.z;
    float g=clamp((x-d)*p+(d-n)*s+n,0.,1.);if(uP.x>.5)return clamp(setLum(uC3,g),0.,1.);return vec3(g);}
  if(uKind==6){vec3 o=mix(c,c*uA3,uP.x);return uP.y>.5?setLum(o,lum(c)):o;}
  if(uKind==7){vec3 o=vec3(dot(c,uA3),dot(c,uB3),dot(c,uC3))+uD3;return clamp(uP.x>.5?vec3(o.r):o,0.,1.);}
  if(uKind==8){float t=(lum(c)*1023.+.5)/1024.;return texture(uLut,vec2(t,.5)).rgb;}
  if(uKind==9){float x=max(c.r,max(c.g,c.b)),n=min(c.r,min(c.g,c.b)),d=c.r+c.g+c.b-x-n;float w[9];
    w[0]=x==c.r?x-d:0.;w[2]=x==c.g?x-d:0.;w[4]=x==c.b?x-d:0.;w[1]=n==c.b?d-n:0.;w[3]=n==c.r?d-n:0.;w[5]=n==c.g?d-n:0.;
    w[6]=n>.5?(n-.5)*2.:0.;w[7]=1.-(abs(x-.5)+abs(n-.5));w[8]=x<.5?(.5-x)*2.:0.;
    vec3 o=c;for(int i=0;i<9;i++){if(w[i]<=0.)continue;vec3 q=vec3(uSC[i*4],uSC[i*4+1],uSC[i*4+2]);float k=uSC[i*4+3];
      vec3 e=(-1.-q)*k-q; vec3 lo=c,hi2=1.-c; vec3 r=uP.x>.5?clamp(e,-lo,hi2):clamp(e*(1.-c),-lo,hi2);o+=r*w[i];}
    return clamp(o,0.,1.);}
  if(uKind==10)return vec3(lum(c)>=uP.x?1.:0.);
  return c;
}`;
