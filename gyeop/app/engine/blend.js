// 혼합 모드. 같은 수식을 두 벌 둔다.
// GLSL은 화면 합성에, JS는 붓질과 시험에 쓴다. 시험에서 두 결과가 같은지 비교한다.

export const MODES = [
  ['normal', '보통'], ['dissolve', '흩뿌리기'], null,
  ['darken', '어둡게'], ['multiply', '곱하기'], ['colorBurn', '색상 번'], ['linearBurn', '선형 번'], ['darkerColor', '더 어두운 색'], null,
  ['lighten', '밝게'], ['screen', '스크린'], ['colorDodge', '색상 닷지'], ['linearDodge', '선형 닷지(더하기)'], ['lighterColor', '더 밝은 색'], null,
  ['overlay', '오버레이'], ['softLight', '부드러운 빛'], ['hardLight', '강한 빛'], ['vividLight', '선명한 빛'], ['linearLight', '선형 빛'], ['pinLight', '핀 빛'], ['hardMix', '강한 혼합'], null,
  ['difference', '차이'], ['exclusion', '제외'], ['subtract', '빼기'], ['divide', '나누기'], null,
  ['hue', '색조'], ['saturation', '채도'], ['color', '색상'], ['luminosity', '광도'],
];
export const MODE_IDS = MODES.filter(Boolean).map(m => m[0]);
export const MODE_NAME = Object.fromEntries(MODES.filter(Boolean));
MODE_NAME.pass = '통과';
export const modeIndex = id => Math.max(0, MODE_IDS.indexOf(id));

export const BLEND_GLSL = `
float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}
vec3 clipC(vec3 c){float l=lum(c),n=min(c.r,min(c.g,c.b)),x=max(c.r,max(c.g,c.b));
  if(n<0.)c=l+(c-l)*l/max(l-n,1e-6); if(x>1.)c=l+(c-l)*(1.-l)/max(x-l,1e-6); return c;}
vec3 setLum(vec3 c,float l){return clipC(c+(l-lum(c)));}
float satOf(vec3 c){return max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));}
vec3 setSat(vec3 c,float s){float n=min(c.r,min(c.g,c.b)),x=max(c.r,max(c.g,c.b));return x>n?(c-n)*s/(x-n):vec3(0.);}
float burn1(float b,float s){return b>=1.?1.:s<=0.?0.:1.-min(1.,(1.-b)/s);}
float dodge1(float b,float s){return b<=0.?0.:s>=1.?1.:min(1.,b/(1.-s));}
float vivid1(float b,float s){return s<=.5?burn1(b,2.*s):dodge1(b,2.*s-1.);}
float soft1(float b,float s){return s<=.5?2.*b*s+b*b*(1.-2.*s):2.*b*(1.-s)+sqrt(b)*(2.*s-1.);}
float hard1(float b,float s){return s<=.5?2.*b*s:1.-2.*(1.-b)*(1.-s);}
vec3 blendC(int m,vec3 b,vec3 s){
  switch(m){
    case 2:return min(b,s); case 3:return b*s;
    case 4:return vec3(burn1(b.r,s.r),burn1(b.g,s.g),burn1(b.b,s.b));
    case 5:return max(b+s-1.,0.); case 6:return lum(s)<lum(b)?s:b;
    case 7:return max(b,s); case 8:return b+s-b*s;
    case 9:return vec3(dodge1(b.r,s.r),dodge1(b.g,s.g),dodge1(b.b,s.b));
    case 10:return min(b+s,1.); case 11:return lum(s)>lum(b)?s:b;
    case 12:return vec3(hard1(s.r,b.r),hard1(s.g,b.g),hard1(s.b,b.b));
    case 13:return vec3(soft1(b.r,s.r),soft1(b.g,s.g),soft1(b.b,s.b));
    case 14:return vec3(hard1(b.r,s.r),hard1(b.g,s.g),hard1(b.b,s.b));
    case 15:return vec3(vivid1(b.r,s.r),vivid1(b.g,s.g),vivid1(b.b,s.b));
    case 16:return clamp(b+2.*s-1.,0.,1.);
    case 17:return mix(max(b,2.*s-1.),min(b,2.*s),vec3(lessThanEqual(s,vec3(.5))));
    case 18:return vec3(greaterThanEqual(b+s,vec3(1.)));
    case 19:return abs(b-s); case 20:return b+s-2.*b*s;
    case 21:return max(b-s,0.);
    case 22:return vec3(s.r<=0.?1.:min(1.,b.r/s.r),s.g<=0.?1.:min(1.,b.g/s.g),s.b<=0.?1.:min(1.,b.b/s.b));
    case 23:return setLum(setSat(s,satOf(b)),lum(b));
    case 24:return setLum(setSat(b,satOf(s)),lum(b));
    case 25:return setLum(s,lum(b));
    case 26:return setLum(b,lum(s));
  }
  return s;
}`;

const L = (r, g, b) => .3 * r + .59 * g + .11 * b;
const burn1 = (b, s) => b >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - b) / s);
const dodge1 = (b, s) => b <= 0 ? 0 : s >= 1 ? 1 : Math.min(1, b / (1 - s));
const hard1 = (b, s) => s <= .5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
const SEP = {
  normal: (b, s) => s, dissolve: (b, s) => s,
  darken: Math.min, multiply: (b, s) => b * s, colorBurn: burn1, linearBurn: (b, s) => Math.max(b + s - 1, 0),
  lighten: Math.max, screen: (b, s) => b + s - b * s, colorDodge: dodge1, linearDodge: (b, s) => Math.min(b + s, 1),
  overlay: (b, s) => hard1(s, b),
  softLight: (b, s) => s <= .5 ? 2 * b * s + b * b * (1 - 2 * s) : 2 * b * (1 - s) + Math.sqrt(b) * (2 * s - 1),
  hardLight: hard1, vividLight: (b, s) => s <= .5 ? burn1(b, 2 * s) : dodge1(b, 2 * s - 1),
  linearLight: (b, s) => Math.min(1, Math.max(0, b + 2 * s - 1)),
  pinLight: (b, s) => s <= .5 ? Math.min(b, 2 * s) : Math.max(b, 2 * s - 1),
  hardMix: (b, s) => b + s >= 1 ? 1 : 0,
  difference: (b, s) => Math.abs(b - s), exclusion: (b, s) => b + s - 2 * b * s,
  subtract: (b, s) => Math.max(b - s, 0), divide: (b, s) => s <= 0 ? 1 : Math.min(1, b / s),
};
function clipC(c) {
  const l = L(...c), n = Math.min(...c), x = Math.max(...c);
  if (n < 0) c = c.map(v => l + (v - l) * l / Math.max(l - n, 1e-6));
  if (x > 1) c = c.map(v => l + (v - l) * (1 - l) / Math.max(x - l, 1e-6));
  return c;
}
const setLum = (c, l) => { const d = l - L(...c); return clipC(c.map(v => v + d)); };
const satOf = c => Math.max(...c) - Math.min(...c);
const setSat = (c, s) => { const n = Math.min(...c), x = Math.max(...c); return x > n ? c.map(v => (v - n) * s / (x - n)) : [0, 0, 0]; };

/** b는 아래 색, s는 위 색. 0~1 값 세 개짜리 배열을 받고 돌려준다 */
export function blendRGB(mode, b, s) {
  const f = SEP[mode];
  if (f) return [f(b[0], s[0]), f(b[1], s[1]), f(b[2], s[2])];
  switch (mode) {
    case 'darkerColor': return L(...s) < L(...b) ? s : b;
    case 'lighterColor': return L(...s) > L(...b) ? s : b;
    case 'hue': return setLum(setSat(s, satOf(b)), L(...b));
    case 'saturation': return setLum(setSat(b, satOf(s)), L(...b));
    case 'color': return setLum(s, L(...b));
    case 'luminosity': return setLum(b, L(...s));
  }
  return s;
}

/** 알파까지 포함한 합성(알파를 곱하지 않은 0~1 값). 시험과 소량 계산용 */
export function compositePixel(mode, b, s, op = 1) {
  const as = s[3] * op, ab = b[3], ao = as + ab * (1 - as);
  if (ao <= 0) return [0, 0, 0, 0];
  const B = blendRGB(mode, b.slice(0, 3), s.slice(0, 3));
  const out = [0, 1, 2].map(i => (as * ((1 - ab) * s[i] + ab * B[i]) + (1 - as) * ab * b[i]) / ao);
  return [...out, ao];
}
