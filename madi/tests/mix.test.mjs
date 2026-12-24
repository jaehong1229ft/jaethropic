// 소리 섞기: 크기, 자리, 크로스페이드, 빠르기, 효과가 셈대로 되는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { Mixer, PER } from '../app/engine/mix.js';
import { SEC } from '../app/model/time.js';
import { AFX, Loudness, Wsola } from '../app/engine/dsp.js';

const FD = 23520000, N = s => Math.round(s * 48000);
/** 가짜 원본: 주파수 f의 사인파 */
const tone = (f, amp = .5, len = N(20)) => ({ has: () => true, load: async () => {}, read(a, n, L, R) { for (let i = 0; i < n; i++) L[i] = R[i] = a + i >= 0 && a + i < len ? amp * Math.sin(2 * Math.PI * f * (a + i) / 48000) : 0; } });
const src = { a: tone(440), b: tone(1000), dc: { has: () => true, load: async () => {}, read(a, n, L, R) { L.fill(.5, 0, n); R.fill(.5, 0, n); } }, ramp: { has: () => true, load: async () => {}, read(a, n, L, R) { for (let i = 0; i < n; i++) L[i] = R[i] = (a + i) / 1e6; } } };
const media = Object.fromEntries(Object.keys(src).map(k => [k, { id: k, kind: 'audio', dur: 20 * SEC, audio: { ch: 2, ok: true }, path: k }]));
const mixer = () => new Mixer({ open: m => src[m.id] }), clip = (id, m, start, dur, o = {}) => ({ id, type: 'clip', media: m, start: start * SEC, dur: dur * SEC, ...o }), seq = spine => ({ fd: FD, w: 1920, h: 1080, spine });
async function run(S, a, n, lib = { media, clips: {} }, mx = mixer(), step = 1000) { const L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i += step) { const m = Math.min(step, n - i); await mx.load(S, lib, a + i, a + i + m); mx.mix(S, lib, a + i, m, L.subarray(i, i + m), R.subarray(i, i + m)); } return [L, R, mx]; }
const rms = (x, a, b) => Math.sqrt(x.subarray(a, b).reduce((s, v) => s + v * v, 0) / (b - a)), freq = (x, a, b) => { let c = 0, first = 0, last = 0; for (let i = a + 1; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) { const p = i - x[i] / (x[i] - x[i - 1]); if (!c++) first = p; last = p; } return (c - 1) / (last - first) * 48000; };

test('원본의 표본이 있어야 할 자리에 그대로 온다', async () => { const [L] = await run(seq([clip('x', 'ramp', 2, 3)]), 0, N(3)); for (const i of [1000, 48000, 100000]) assert.ok(Math.abs(L[i] - (i + 96000) / 1e6) < 1e-6, String(i)); assert.equal(L[0], 0); assert.ok(L[143] < L[145]); });
test('볼륨은 데시벨이고 키프레임을 따라간다', async () => { const [L] = await run(seq([clip('x', 'dc', 0, 4, { a: { vol: { k: [[SEC, 0, 'l'], [2 * SEC, -20, 'l']] } } })]), 0, N(4)); assert.ok(Math.abs(L[N(.5)] - .5) < 1e-4); assert.ok(Math.abs(L[N(1.5)] - .5 * 10 ** (-.5)) < 2e-3); assert.ok(Math.abs(L[N(3)] - .05) < 1e-4); });
test('트랜지션이 있는 컷에서는 두 소리가 겹치며 넘어간다', async () => { const S = seq([clip('x', 'a', 0, 2), clip('y', 'b', 5, 2, { tin: { id: 't', kind: 'cross', dur: SEC } })]), [L] = await run(S, 0, N(4)); assert.ok(Math.abs(freq(L, N(.2), N(1.4)) - 440) < 1); assert.ok(Math.abs(freq(L, N(2.6), N(3.8)) - 1000) < 1); const m = rms(L, N(1.9), N(2.1)); assert.ok(Math.abs(m - .3536) < .02, '가운데 크기 ' + m); });
test('이어진 클립을 자르기만 한 자리에서는 소리가 끊기지 않는다', async () => { const [L] = await run(seq([clip('x', 'a', 0, 2), clip('y', 'a', 2, 2)]), 0, N(4)), [M] = await run(seq([clip('z', 'a', 0, 4)]), 0, N(4)); let d = 0; for (let i = N(1.9); i < N(2.1); i++) d = Math.max(d, Math.abs(L[i] - M[i])); assert.ok(d < 1e-6, String(d)); });
test('빠르기를 바꾸어도 음높이와 크기가 그대로다', async () => {
  for (const k of [.5, .8, 1.5, 2, 3]) { const d = 10 / k, [L] = await run(seq([clip('x', 'a', 0, d, { ret: { seg: [{ a: 0, b: 20 * SEC, d: 20 * SEC / k }] } })]), 0, N(2)); assert.ok(Math.abs(freq(L, N(.3), N(1.8)) - 440) < 4, `${k}배에서 ${freq(L, N(.3), N(1.8))}Hz`); assert.ok(Math.abs(rms(L, N(.3), N(1.8)) - .3536) < .02, `${k}배 크기 ${rms(L, N(.3), N(1.8))}`); }
  const [L] = await run(seq([clip('x', 'a', 0, 4, { ret: { seg: [{ a: 0, b: 20 * SEC, d: 10 * SEC }], pitch: false } })]), 0, N(2)); assert.ok(Math.abs(freq(L, N(.3), N(1.8)) - 880) < 2);
  const [B] = await run(seq([clip('x', 'a', 10, 4, { ret: { seg: [{ a: 20 * SEC, b: 0, d: 20 * SEC }] } })]), 0, N(2)); assert.ok(Math.abs(freq(B, N(.3), N(1.8)) - 440) < 4);
  const [Q] = await run(seq([clip('x', 'a', 0, 4, { ret: { seg: [{ a: 0, b: SEC, d: SEC }, { a: SEC, b: SEC, d: 2 * SEC }, { a: SEC, b: 20 * SEC, d: 19 * SEC }] } })]), 0, N(4)); assert.ok(rms(Q, N(1.2), N(2.8)) < 1e-3, '멈춘 화면에서는 조용하다'); assert.ok(rms(Q, N(3.2), N(3.8)) > .3);
});
test('컴파운드 클립의 소리는 낱개로 둔 것과 같다', async () => { const S = [clip('x', 'a', 0, 2, { a: { vol: -6 } }), clip('y', 'b', 1, 2)], lib = { media, clips: { C: { id: 'C', fd: FD, w: 1920, h: 1080, spine: S } } }, [L] = await run(seq([{ id: 'c', type: 'clip', comp: 'C', start: 0, dur: 4 * SEC }]), 0, N(4), lib), [M] = await run(seq(S), 0, N(4), lib); let d = 0; for (let i = 200; i < N(3.9); i++) d = Math.max(d, Math.abs(L[i] - M[i])); assert.ok(d < 1e-5, String(d)); });
test('끈 역할과 음소거한 클립은 조용하다', async () => { const S = seq([clip('x', 'a', 0, 2)]), mx = mixer(); mx.roles(['effects']); assert.equal(rms((await run(S, 0, N(1), undefined, mx))[0], 0, N(1)), 0); assert.equal(rms((await run(seq([clip('x', 'a', 0, 2, { a: { mute: true } })]), 0, N(1)))[0], 0, N(1)), 0); });
test('페이드와 좌우', async () => { const [L, R] = await run(seq([clip('x', 'dc', 0, 4, { a: { fi: SEC, fo: SEC, pan: 100 } })]), 0, N(4)); assert.ok(R[N(.5)] > .3 && R[N(.5)] < .4); assert.ok(R[N(3.5)] > .3 && R[N(3.5)] < .4); assert.ok(Math.abs(L[N(2)]) < 1e-6 && Math.abs(R[N(2)] - .5) < 1e-6); });
test('소리 효과는 모두 돌고, 이상한 값이 나오지 않는다', async () => { for (const k in AFX) { const [L] = await run(seq([clip('x', 'a', 0, 2, { afx: [{ id: 'f', kind: k, p: {} }] })]), N(.5), N(1)); const m = rms(L, 0, N(1)); assert.ok(m > .01 && m < 1.2 && L.every(Number.isFinite), `${AFX[k].name}: ${m}`); } });
test('리미터는 정한 크기를 넘기지 않고, 늦어진 만큼 앞당겨 제자리에 둔다', async () => { const [L] = await run(seq([clip('x', 'a', 0, 2, { a: {}, afx: [{ id: 'f', kind: 'limit', p: { ceil: -12 } }] })]), 0, N(1)); assert.ok(Math.max(...L) <= 10 ** (-12 / 20) + 1e-4); const [Q] = await run(seq([clip('x', 'a', 0, 2, { afx: [{ id: 'f', kind: 'limit', p: { ceil: 0 } }] })]), 0, N(1)), [M] = await run(seq([clip('x', 'a', 0, 2)]), 0, N(1)); let d = 0; for (let i = N(.2); i < N(.8); i++) d = Math.max(d, Math.abs(Q[i] - M[i])); assert.ok(d < 1e-3, String(d)); });
test('음량 재기: -20dBFS 1kHz 두 채널은 -20 LUFS 언저리', () => { const m = new Loudness(), L = new Float32Array(48000 * 5); for (let i = 0; i < L.length; i++) L[i] = .1 * Math.sin(2 * Math.PI * 997 * i / 48000); m.run(L, L, L.length); assert.ok(Math.abs(m.whole() + 20) < .3, String(m.whole())); });
test('어디서부터 섞기 시작해도 결과가 같다', async () => { const S = seq([clip('x', 'a', 0, 4, { a: { eq: [0, 0, 3, 0, 0, -3, 0, 0, 0, 0] } })]), [L] = await run(S, 0, N(2)), [M] = await run(S, N(1), N(1)); let d = 0; for (let i = 0; i < N(1); i++) d = Math.max(d, Math.abs(L[N(1) + i] - M[i])); assert.ok(d < 2e-3, String(d)); });
void PER; void Wsola;
