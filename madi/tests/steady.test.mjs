// 손떨림 보정: 움직임 재기, 적고 풀기, 되돌린 화면이 틀을 채우는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { grid, pyramid, motion, pack, unpack, plan, need, fix, part, state, used } from '../app/engine/steady.js';
import { mat } from '../app/model/pose.js';
import { SEC } from '../app/model/time.js';

let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, W = 320, H = 184;
// 크기가 여러 가지인 얼룩을 겹친 무늬
const N = 512, tex = (() => { const d = new Float32Array(N * N); for (const [c, k] of [[4, 22], [8, 30], [20, 40], [50, 50]]) { const m = Math.ceil(N / c) + 2, g = Float32Array.from({ length: m * m }, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / c, v = y / c, i = u | 0, j = v | 0, f = u - i, e = v - j, s = f * f * (3 - 2 * f), t = e * e * (3 - 2 * e); d[y * N + x] += k * ((g[j * m + i] * (1 - s) + g[j * m + i + 1] * s) * (1 - t) + (g[(j + 1) * m + i] * (1 - s) + g[(j + 1) * m + i + 1] * s) * t); } } return d; })();
const look = (x, y) => { x = Math.min(N - 1.01, Math.max(0, x)); y = Math.min(N - 1.01, Math.max(0, y)); const i = x | 0, j = y | 0, f = x - i, g = y - j, p = j * N + i; return (tex[p] * (1 - f) + tex[p + 1] * f) * (1 - g) + (tex[p + N] * (1 - f) + tex[p + N + 1] * f) * g; };
/** 카메라 자세 c일 때 보이는 화면. 무늬의 점 p는 화면의 s·R(a)·p + (x, y)에 나온다 */
const view = (c, o = {}) => { const g = new Float32Array(W * H), k = Math.exp(-c.s), cs = Math.cos(c.a), sn = Math.sin(c.a); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x - (W - 1) / 2 - c.x, v = y - (H - 1) / 2 - c.y; let q = look(N / 2 + k * (cs * u + sn * v), N / 2 + k * (-sn * u + cs * v)); if (o.man && Math.abs(x - o.man) < 45 && y > 40) q = 40 + ((x - o.man) * 7 + y * 3 & 63) * 2; g[y * W + x] = q * (o.gain || 1) + (o.lift || 0) + (rnd() - .5) * (o.noise || 0); } return g; };
/** 자세 p에서 q로 갈 때 화면의 점이 옮겨 가는 양 */
const step = (p, q) => { const a = q.a - p.a, s = q.s - p.s, k = Math.exp(s), c = Math.cos(a), n = Math.sin(a); return { x: q.x - k * (c * p.x - n * p.y), y: q.y - k * (n * p.x + c * p.y), a, s }; };
const close = (m, w, e = .06) => { assert.ok(m.ok, 'ok ' + m.good); assert.ok(Math.abs(m.x - w.x) < e && Math.abs(m.y - w.y) < e, `옮김 ${m.x.toFixed(3)}, ${m.y.toFixed(3)} / ${w.x.toFixed(3)}, ${w.y.toFixed(3)}`); assert.ok(Math.abs(m.a - w.a) < 6e-4 && Math.abs(m.s - w.s) < 6e-4, `돌림 ${m.a} / ${w.a}, 크기 ${m.s} / ${w.s}`); };
const zero = { x: 0, y: 0, a: 0, s: 0 }, pyr = (c, o) => pyramid(view(c, o), W, H);

test('재는 그림은 8의 배수다', () => { for (const [w, h] of [[1920, 1080], [1080, 1920], [720, 576], [4096, 2160], [100, 3000]]) for (const v of grid(w, h)) assert.equal(v % 8, 0); });
test('작은 움직임, 큰 움직임, 돌림, 크기', () => { const A = pyr(zero); for (const w of [{ x: .3, y: -.2, a: 0, s: 0 }, { x: 7.4, y: 3.1, a: .01, s: .004 }, { x: -24, y: 13, a: -.03, s: -.02 }, { x: 55, y: -30, a: 0, s: 0 }, { x: 2, y: 1, a: .08, s: .05 }]) close(motion(A, pyr(w)), w); });
test('밝기가 바뀌고 잡음이 있어도 잰다', () => { const w = { x: 3.2, y: -1.7, a: .006, s: .002 }; close(motion(pyr(zero, { noise: 14 }), pyr(w, { noise: 14, gain: 1.08, lift: 9 })), w, .15); });
test('화면 가운데를 지나가는 사람에게 끌려가지 않는다', () => { const w = { x: 1.6, y: .9, a: .004, s: 0 }; close(motion(pyr(zero, { man: 150 }), pyr(w, { man: 159 })), w, .15); });
test('장면이 바뀌면 움직임을 지어내지 않는다', () => { const o = Float32Array.from({ length: W * H }, (_, i) => 128 + 90 * Math.sin((i % W) * .13) * Math.cos((i / W | 0) * .17)); const m = motion(pyr(zero), pyramid(o, W, H)); assert.equal(m.ok, false, `어긋남 ${m.miss}`); const n = motion(pyr(zero, { noise: 14 }), pyr({ ...zero, x: 5 }, { noise: 14 })); assert.ok(n.miss < .3, String(n.miss)); const f = new Float32Array(W * H).fill(90); assert.equal(motion(pyramid(f, W, H), pyramid(f, W, H)).ok, false); });

/** 천천히 옆으로 가면서 떨리는 카메라 */
const shaky = (n, k = 1) => { const C = [], j = [0, 0, 0, 0].map(() => [rnd() * 9, rnd() * 9]); for (let i = 0; i < n; i++) { const t = i / 30, f = ([a, b], h) => Math.sin(t * h + a) * .6 + Math.sin(t * h * 1.7 + b) * .4; C.push({ x: t * 8 + 3.4 * k * f(j[0], 19), y: 2.6 * k * f(j[1], 23), a: .008 * k * f(j[2], 17), s: .004 * k * f(j[3], 13) }); } return C; };
const media = (C, extra) => { const T = C.map((_, i) => i / 30), M = C.map((c, i) => i ? step(C[i - 1], c) : zero); return { video: { w: 1920, h: 1104 }, stab: [pack(T, M, [W, H])], ...extra }; };
test('적고 풀면 같은 길이다', () => { const C = shaky(300), P = unpack(media(C).stab[0]); assert.equal(P.n, 300); assert.ok(Math.abs(P.t[299] - 299 / 30) < 1e-4); assert.ok(Math.abs(P.fps - 30) < .01); let x = 0; for (let i = 1; i < 300; i++) x += step(C[i - 1], C[i]).x / W; assert.ok(Math.abs(P.c[0][299] - x) < 2e-3); });
test('떨림이 크게 줄고, 틀에 빈 곳이 없다', () => {
  const C = shaky(300), m = media(C), it = { start: 0, dur: 10 * SEC, stab: { amt: 50 } }, dw = 1920, dh = 1104, seen = (i, on) => { const c = C[i], P = mat.chain(mat.move(c.x * 6, -c.y * 6), mat.rot(-c.a * 180 / Math.PI), mat.scale(Math.exp(c.s))), p = mat.at(P, 120, 80); return on ? mat.at(fix(m, it, i / 30, dw, dh), ...p) : p; };
  const jerk = on => { let s = 0; for (let i = 31; i < 269; i++) { const [a, b, c] = [seen(i - 1, on), seen(i, on), seen(i + 1, on)]; s += Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1]); } return s / 238; }; const was = jerk(false), now = jerk(true); assert.ok(now < was * .06, `${was.toFixed(2)} → ${now.toFixed(2)}`);
  const s = state(m, it); assert.ok(s.full && !s.cut && s.zoom > 1.005 && s.zoom < 1.15, JSON.stringify(s)); for (let i = 0; i < 300; i += 7) { const v = mat.inv(fix(m, it, i / 30, dw, dh)); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = mat.at(v, x * dw / 2, y * dh / 2); assert.ok(Math.abs(q[0]) <= dw / 2 + .5 && Math.abs(q[1]) <= dh / 2 + .5, `${i}: ${q}`); } }
});
test('아주 크게 흔들리면 한도까지만 키운다', () => { const m = media(shaky(300, 14)), s = state(m, { start: 0, dur: 10 * SEC, stab: { amt: 90 } }); assert.ok(s.cut); assert.ok(s.zoom <= 1.36, String(s.zoom)); });
test('일정하게 옆으로 가는 카메라는 그대로 둔다', () => { const m = media(Array.from({ length: 200 }, (_, i) => ({ ...zero, x: i * .7 }))), s = state(m, { start: 0, dur: 6 * SEC, stab: { amt: 80 } }); assert.ok(s.zoom < 1.002, String(s.zoom)); });
test('쓰는 곳과 재 둔 곳', () => { const m = media(shaky(150)); assert.deepEqual(used({ start: SEC, dur: 2 * SEC }), [1, 3]); assert.deepEqual(used({ start: SEC, dur: 2 * SEC, ret: { seg: [{ a: 0, b: 2 * SEC, d: 2 * SEC }, { a: 2 * SEC, b: 0, d: 4 * SEC }] } }), [1, 2]); assert.equal(part(m, { start: 0, dur: 4 * SEC }).full, true); assert.equal(part(m, { start: 2 * SEC, dur: 6 * SEC }).full, false); assert.equal(part(m, { start: 20 * SEC, dur: 6 * SEC }), null); assert.ok(need(0, 0, 0, 0, 1.7) === 1); });
test('빠르다', () => { const A = pyr(zero), B = pyr({ x: 5, y: 2, a: .01, s: 0 }), t = performance.now(); for (let i = 0; i < 40; i++) { A.pts = null; motion(A, B); } const ms = (performance.now() - t) / 40; console.log('  화면 하나에 ' + ms.toFixed(1) + 'ms'); assert.ok(ms < 40); });
