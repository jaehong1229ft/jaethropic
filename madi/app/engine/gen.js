// 생성기: 파일 없이 만들어 내는 그림(단색, 그라디언트, 흐르는 색, 격자, 컬러 바). 글자가 들어가는 것은 text.js가 그린다.

import { rgb } from './fx.js';
const RAD = Math.PI / 180;
export const GEN = {
  solid: { f: `uniform vec3 c; void main(){ o = vec4(c, 1); }`, u: p => ({ c: rgb(p.c) }), still: true },
  gradient: { f: `uniform vec3 a, b; uniform vec2 n; uniform bool circ; void main(){ vec2 q = (v - .5) * size; float L = abs(n.x) * size.x + abs(n.y) * size.y; float d = circ ? length(q) / length(size) * 2. : .5 - dot(q, n) / L; o = vec4(mix(a, b, smoothstep(0., 1., d)), 1); }`, u: p => ({ a: rgb(p.a), b: rgb(p.b), n: [Math.cos(p.d * RAD), Math.sin(p.d * RAD)], circ: p.kind === 'circle' }), still: true },
  clouds: { f: `uniform vec3 a, b, c; uniform float s, t; void main(){ vec2 q = (v - .5) * size / size.y * s; vec2 w = vec2(noise(q + vec2(t, 0.)), noise(q + vec2(5.2, 1.3 - t * .7))); float n = noise(q * .8 + w * 2.2 + vec2(-t * .4, t * .3)), m = noise(q * .6 + w * 1.6 + vec2(9., t * .5)); o = vec4(mix(mix(a, b, smoothstep(.15, .85, n)), c, smoothstep(.35, .9, m)), 1); }`, u: (p, t) => ({ a: rgb(p.a), b: rgb(p.b), c: rgb(p.c), s: 260 / p.s, t: t * p.sp / 160 }) },
  grid: { f: `uniform vec3 a, b; uniform float s, w; void main(){ vec2 q = abs(fract((v - .5) * size / s + .5) - .5) * s; float d = min(q.x, q.y); o = vec4(mix(b, a, smoothstep(w * .5 - .6, w * .5 + .6, d)), 1); }`, u: (p, t, k) => ({ a: rgb(p.a), b: rgb(p.b), s: Math.max(2, p.s * k), w: Math.max(1, p.w * k) }), still: true },
  bars: { f: `void main(){ float x = v.x * 7., y = v.y; int i = int(x); vec3 C[7] = vec3[7](vec3(.75), vec3(.75, .75, 0), vec3(0, .75, .75), vec3(0, .75, 0), vec3(.75, 0, .75), vec3(.75, 0, 0), vec3(0, 0, .75)); vec3 c; if (y > .33) c = C[i]; else if (y > .25) { vec3 D[7] = vec3[7](vec3(0, 0, .75), vec3(.075), vec3(.75, 0, .75), vec3(.075), vec3(0, .75, .75), vec3(.075), vec3(.75)); c = D[i]; } else { float z = v.x * 28.; c = z < 5. ? vec3(0, .13, .3) : z < 10. ? vec3(1) : z < 15. ? vec3(.2, 0, .42) : z < 20. ? vec3(.075) : z < 21.33 ? vec3(.035) : z < 22.66 ? vec3(.075) : z < 24. ? vec3(.115) : vec3(.075); } o = vec4(c, 1); }`, u: () => ({}), still: true },
};
export const drawGL = (gl, kind, p, w, h, k, t) => gl.draw(GEN[kind].f, GEN[kind].u(p, t, k), gl.target(w, h));
