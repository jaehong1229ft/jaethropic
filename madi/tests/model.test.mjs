// 타임라인 모델 시험. 화면 없이 돈다.   node --test madi/tests/model.test.mjs
import test from 'node:test';
import eq from 'node:assert/strict';
import * as Q from '../app/model/seq.js';
import { tc, parseTc, SEC, RATES, nearestRate } from '../app/model/time.js';
import { val, put, keyed, addKey, dropKey } from '../app/model/keys.js';
import { toSrc, setSpeed, reverse, hold, resetSpeed, ramp, rateAt, fromSrc, fitSpeed } from '../app/model/speed.js';
import { share, fresh } from '../app/model/doc.js';

const F = 23520000, lib = { media: { v: { id: 'v', kind: 'video', dur: 300 * F, audio: {} }, w: { id: 'w', kind: 'video', dur: 100 * F, audio: {} }, m: { id: 'm', kind: 'audio', dur: 3000 * F, audio: {} }, p: { id: 'p', kind: 'image', dur: 0 } }, clips: {}, projects: {} };
let n = 0; const C = (dur, o = {}) => ({ id: 'c' + ++n, type: 'clip', name: 'c' + n, media: 'v', start: 50 * F, dur: dur * F, ...o });
const P = (...spine) => ({ id: 'p', fd: F, spine });
/** 보기 쉬운 모양: "a:0-10 b:10-20 / k@5-8L1" */
const see = S => { const L = Q.layout(S); return L.all.filter(e => e.it.type !== 'story').map(e => `${e.it.type === 'gap' ? 'gap' : e.it.name}:${e.abs / F}-${e.end / F}${e.owner ? 'L' + e.lane : ''}`).join(' '); };
const run = (S, f) => Q.edit(S, f)[0], byName = (S, name) => Q.layout(S).all.find(e => e.it.name === name);

test('시간: 타임코드와 입력', () => {
  eq.equal(tc(0, F), '00:00:00:00'); eq.equal(tc(3661 * SEC + 5 * F, F), '01:01:01:05'); const D = 23543520;
  eq.equal(tc(1799 * D, D), '00:00:59;29'); eq.equal(tc(1800 * D, D), '00:01:00;02'); eq.equal(tc(17982 * D, D), '00:10:00;00'); eq.equal(tc(107892 * D, D), '01:00:00;00');
  for (const f of [0, 1799, 1800, 17981, 17982, 40000, 107892]) eq.equal(parseTc(tc(f * D, D), D), f * D);
  eq.equal(parseTc('1612', F), (16 * 30 + 12) * F); eq.equal(parseTc('+15', F, 100 * F), 115 * F); eq.equal(parseTc('-1:00', F, 100 * F), 70 * F); eq.equal(parseTc('2.5초', F), 75 * F); eq.equal(parseTc('가', F), null);
  for (const [, fd] of RATES) eq.ok(Number.isInteger(fd)); eq.equal(nearestRate(29.98), D); eq.equal(nearestRate(23.98), 29429400);
});
test('키프레임', () => {
  let v = 10; v = addKey(v, 0, 0); eq.ok(keyed(v)); v = put(v, 100, 20); eq.equal(val(v, -5), 10); eq.equal(val(v, 50), 15); eq.equal(val(v, 500), 20); v = put(v, 100, 40); eq.equal(v.k.length, 2); v = dropKey(v, 0); eq.equal(val(v, 0), 40); eq.equal(dropKey(v, 100), 40);
  eq.deepEqual(val({ k: [[0, [0, 0], 'l'], [10, [10, 20], 'l']] }, 5), [5, 10]); eq.equal(val({ k: [[0, 1, 'h'], [10, 2, 'l']] }, 9), 1);
});
test('잇기, 끼우기, 덮어쓰기', () => {
  const a = C(10, { name: 'a' }), b = C(20, { name: 'b' }); let S = run(P(), S => Q.append(S, [a, b])); eq.equal(see(S), 'a:0-10 b:10-30');
  let T = run(S, S => Q.insert(S, 15 * F, [C(5, { name: 'x' })])); eq.equal(see(T), 'a:0-10 b:10-15 x:15-20 b:20-35'); eq.equal(T.spine[3].start, 55 * F);
  T = run(S, S => Q.overwrite(S, 5 * F, [C(10, { name: 'x' })])); eq.equal(see(T), 'a:0-5 x:5-15 b:15-30'); eq.equal(T.spine[2].start, 55 * F);
  T = run(S, S => Q.insert(S, 40 * F, [C(5, { name: 'x' })])); eq.equal(see(T), 'a:0-10 b:10-30 gap:30-40 x:40-45');
});
test('매달기: 부모를 따라 움직이고 층이 정해진다', () => {
  let S = P(C(30, { name: 'a' }), C(30, { name: 'b' })); S = run(S, S => Q.connect(S, 40 * F, [C(10, { name: 'k' })], lib)); eq.equal(see(S), 'a:0-30 b:30-60 k:40-50L1');
  S = run(S, S => Q.connect(S, 45 * F, [C(10, { name: 'j' })], lib)); eq.equal(byName(S, 'j').lane, 2); S = run(S, S => Q.connect(S, 0, [C(90, { name: 'm', media: 'm', start: 0 })], lib)); eq.equal(byName(S, 'm').lane, -1);
  const T = run(S, S => Q.trim(S, S.spine[0].id, 'r', -10 * F, lib)); eq.equal(byName(T, 'k').abs, 30 * F); eq.equal(byName(T, 'm').abs, 0);
  const U = run(S, S => Q.trim(S, S.spine[1].id, 'l', 5 * F, lib)); eq.equal(byName(U, 'k').abs, 35 * F, '앞을 자르면 같은 장면에 붙어 당겨진다');
  const V = run(S, S => Q.trim(S, S.spine[1].id, 'l', 15 * F, lib)); eq.equal(byName(V, 'k').abs, 30 * F, '붙은 자리가 잘려 나가면 새 첫 장면에 붙는다');
});
test('끝을 넘어 매달면 빈 클립을 덧대고, 떼면 없앤다', () => {
  let S = run(P(C(10, { name: 'a' })), S => Q.connect(S, 20 * F, [C(5, { name: 'k' })], lib)); eq.equal(see(S), 'a:0-10 gap:10-25 k:20-25L1'); const k = byName(S, 'k').it.id;
  eq.equal(see(run(S, S => Q.remove(S, [k]))), 'a:0-10'); eq.equal(see(run(S, S => Q.append(S, [C(30, { name: 'z' })]))), 'a:0-10 z:10-40 k:20-25L1');
  S = run(P(), S => Q.connect(S, 0, [C(5, { name: 'k' })], lib)); eq.equal(see(S), 'gap:0-5 k:0-5L1');
});
test('지우기: 당기기, 빈 클립, 매달린 것 남기기', () => {
  let S = P(C(10, { name: 'a' }), C(10, { name: 'b' }), C(10, { name: 'c' })); S = run(S, S => Q.connect(S, 12 * F, [C(3, { name: 'k' })], lib)); const b = S.spine[1].id;
  eq.equal(see(run(S, S => Q.remove(S, [b]))), 'a:0-10 c:10-20'); eq.equal(see(run(S, S => Q.remove(S, [b], { gapped: true }))), 'a:0-10 gap:10-20 k:12-15L1 c:20-30'); eq.equal(see(run(S, S => Q.remove(S, [b], { keep: true }))), 'a:0-10 c:10-20 k:12-15L1');
});
test('구간 잘라내기: 앞에서 시작한 음악은 끊기지 않는다', () => {
  let S = P(C(30, { name: 'a' }), C(30, { name: 'b' })); S = run(S, S => { Q.connect(S, 0, [C(60, { name: 'm', media: 'm', start: 0 })], lib); Q.connect(S, 12 * F, [C(3, { name: 'k' })], lib); });
  eq.equal(see(run(S, S => Q.cutOut(S, 10 * F, 20 * F))), 'a:0-10 m:0-60L-1 a:10-20 b:20-50'); eq.equal(see(run(S, S => Q.cutOut(S, 10 * F, 20 * F, { keep: true }))), 'a:0-10 m:0-60L-1 a:10-20 k:10-13L1 b:20-50'); eq.equal(see(run(S, S => Q.cutOut(S, 25 * F, 35 * F, { gapped: true }))).includes('gap:25-35'), true);
});
test('자르기', () => {
  let S = P(C(30, { name: 'a', a: { fi: 5, fo: 6 } })); S = run(S, S => { Q.connect(S, 5 * F, [C(5, { name: 'k' })], lib); Q.connect(S, 20 * F, [C(5, { name: 'j' })], lib); }); const T = run(S, S => Q.blade(S, 15 * F)); eq.equal(see(T), 'a:0-15 k:5-10L1 a:15-30 j:20-25L1'); eq.deepEqual([T.spine[0].a, T.spine[1].a], [{ fi: 5 }, { fo: 6 }]); eq.ok(Q.joined(T.spine[0], T.spine[1]));
  const U = run(S, S => Q.blade(S, 7 * F, 'all')); eq.equal(U.spine.length, 2); eq.equal(Q.layout(U).all.filter(e => e.it.name === 'k').length, 2); eq.equal(run(S, S => Q.blade(S, 7 * F, [byName(S, 'k').it.id])).spine.length, 1);
});
test('다듬기: 원본의 끝을 넘지 않는다', () => {
  const S = P(C(30, { name: 'a' }), C(30, { name: 'b', start: 5 * F })); let r; run(S, S => { r = Q.trim(S, S.spine[1].id, 'l', -20 * F, lib); }); eq.equal(r / F, -5); run(S, S => { r = Q.trim(S, S.spine[0].id, 'r', 900 * F, lib); }); eq.equal(r / F, 220); run(S, S => { r = Q.trim(S, S.spine[0].id, 'r', -900 * F, lib); }); eq.equal(r / F, -29);
  let T = run(S, S => { r = Q.roll(S, S.spine[1].id, 10 * F, lib); }); eq.equal(see(T), 'a:0-40 b:40-60'); eq.equal(T.spine[1].start / F, 15); T = run(S, S => { r = Q.roll(S, S.spine[1].id, -10 * F, lib); }); eq.equal(r / F, -5);
  T = run(S, S => { r = Q.slip(S, S.spine[0].id, 10 * F, lib); }); eq.equal(T.spine[0].start / F, 60); eq.equal(see(T), see(S)); run(S, S => { r = Q.slip(S, S.spine[1].id, -10 * F, lib); }); eq.equal(r / F, -5);
  const W = P(C(30, { name: 'a' }), C(10, { name: 'm' }), C(30, { name: 'b' })); T = run(W, S => Q.slide(S, S.spine[1].id, 5 * F, lib)); eq.equal(see(T), 'a:0-35 m:35-45 b:45-70');
});
test('롤로 컷이 지나가도 매달린 클립은 제자리', () => { let S = P(C(30, { name: 'a' }), C(30, { name: 'b' })); S = run(S, S => { Q.connect(S, 32 * F, [C(5, { name: 'k' })], lib); Q.connect(S, 28 * F, [C(5, { name: 'j' })], lib); Q.connect(S, 50 * F, [C(5, { name: 'q' })], lib); }); for (const d of [10, -10]) { const T = run(S, S => Q.roll(S, S.spine[1].id, d * F, lib)); eq.deepEqual(['k', 'j', 'q'].map(x => byName(T, x).abs / F), [32, 28, 50]); } });
test('옮기기: 순서 바꾸기, 매달기, 다시 넣기', () => {
  let S = P(C(10, { name: 'a' }), C(20, { name: 'b' }), C(30, { name: 'c' })); S = run(S, S => Q.connect(S, 12 * F, [C(3, { name: 'k' })], lib)); const id = x => byName(S, x).it.id;
  eq.equal(see(run(S, S => Q.moveInto(S, [id('b')], id('a')))), 'b:0-20 k:2-5L1 a:20-30 c:30-60'); eq.equal(see(run(S, S => Q.moveInto(S, [id('a')], null))), 'b:0-20 k:2-5L1 c:20-50 a:50-60'); eq.equal(see(run(S, S => Q.moveInto(S, [id('k')], id('c')))), 'a:0-10 b:10-30 k:30-33 c:33-63');
  const T = run(S, S => Q.moveOut(S, [id('b')], { [id('b')]: { abs: 5 * F, lane: 1 } })); eq.equal(see(T), 'a:0-10 b:5-25L1 k:7-10L1 c:10-40'); const U = run(S, S => Q.moveOut(S, [id('k')], { [id('k')]: { abs: 0, lane: 1 } })); eq.equal(see(U), 'a:0-10 k:0-3L1 b:10-30 c:30-60');
});
test('위치 도구: 떠난 자리에 빈 클립, 도착한 자리는 덮는다', () => { const S = P(C(10, { name: 'a' }), C(10, { name: 'b' }), C(30, { name: 'c' })); eq.equal(see(run(S, S => Q.place(S, [S.spine[1].id], 15 * F))), 'a:0-10 gap:10-20 c:20-25 b:25-35 c:35-50'); eq.equal(see(run(S, S => Q.place(S, [S.spine[1].id], 3 * F))), 'a:0-10 gap:10-13 b:13-23 c:23-50'); eq.equal(see(run(S, S => Q.place(S, [S.spine[0].id], -3 * F))), 'a:0-10 b:10-20 c:20-50'); });
test('이차 스토리라인', () => {
  let S = P(C(100, { name: 'a' })), id; S = run(S, S => { Q.connect(S, 10 * F, [C(10, { name: 'x' })], lib); Q.connect(S, 30 * F, [C(10, { name: 'y' })], lib); }); S = run(S, S => { id = Q.makeStory(S, ['x', 'y'].map(x => byName(S, x).it.id)); });
  eq.equal(see(S), 'a:0-100 x:10-20L1 gap:20-30L1 y:30-40L1'); let T = run(S, S => Q.trim(S, byName(S, 'x').it.id, 'r', 5 * F, lib)); eq.equal(byName(T, 'y').abs / F, 35); T = run(S, S => Q.trim(S, byName(S, 'x').it.id, 'l', 5 * F, lib)); eq.deepEqual([byName(T, 'x').abs / F, byName(T, 'y').abs / F], [15, 30]);
  T = run(S, S => Q.moveInto(S, [byName(S, 'y').it.id], byName(S, 'x').it.id, id)); eq.equal(byName(T, 'x').abs / F, 20); T = run(S, S => Q.breakStory(S, id)); eq.equal(see(T), 'a:0-100 x:10-20L1 y:30-40L1'); T = run(S, S => Q.remove(S, [byName(S, 'x').it.id, byName(S, 'y').it.id])); eq.equal(see(T), 'a:0-100');
});
test('들어 올리기와 내려놓기', () => { let S = P(C(10, { name: 'a' }), C(10, { name: 'b' }), C(10, { name: 'c' })); const b = S.spine[1].id; let T = run(S, S => Q.lift(S, [b])); eq.equal(see(T), 'a:0-10 gap:10-20 b:10-20L1 c:20-30'); T = run(T, S => Q.sink(S, [b])); eq.equal(see(T), 'a:0-10 b:10-20 c:20-30'); });
test('컴파운드 클립', () => {
  let S = P(C(10, { name: 'a' }), C(10, { name: 'b' }), C(10, { name: 'c' })); S = run(S, S => Q.connect(S, 12 * F, [C(3, { name: 'k' })], lib)); let sub; const mk = (spine, dur) => { sub = { fd: F, spine }; return { id: 'x', type: 'clip', name: 'X', comp: 'z', start: 0, dur }; };
  let T = run(S, S => Q.compound(S, [S.spine[1].id, byName(S, 'k').it.id, S.spine[2].id], mk)); eq.equal(see(T), 'a:0-10 X:10-30'); eq.equal(see(sub), 'b:0-10 k:2-5L1 c:10-20'); T = run(S, S => Q.compound(S, [byName(S, 'k').it.id], mk)); eq.equal(byName(T, 'X').abs / F, 12);
});
test('트랜지션: 컷에 걸치고, 클립보다 길어지지 않고, 자리를 바꾸지 않는다', () => {
  let S = P(C(30, { name: 'a' }), C(30, { name: 'b' })), id; S = run(S, S => { id = Q.addTrans(S, S.spine[1].id, { kind: 'dissolve', dur: 20 * F }); }); eq.equal(see(S), 'a:0-30 b:30-60'); let f = Q.findTrans(S, id); eq.deepEqual([f.abs / F, f.end / F, f.a.name, f.b.name], [20, 40, 'a', 'b']);
  let T = run(S, S => Q.trim(S, S.spine[1].id, 'r', -25 * F, lib)); eq.equal(T.spine[1].tin.dur / F, 10); T = run(S, S => Q.remove(S, [id])); eq.equal(T.spine[1].tin, undefined); T = run(S, S => Q.addTrans(S, S.spine[1].id, { kind: 'dissolve', dur: 10 * F }, true)); f = Q.findTrans(T, T.spine[1].tout.id); eq.deepEqual([f.abs / F, f.end / F], [50, 60]); T = run(T, S => Q.append(S, [C(20, { name: 'z' })])); eq.ok(T.spine[2].tin); eq.equal(T.spine[1].tout, undefined); eq.equal(Q.handles(S, S.spine[1].id, lib) / F, 50);
});
test('속도: 두 배, 구간, 거꾸로, 멈춤, 되돌리기', () => {
  const it = () => C(60, { name: 'a', start: 50 * F, kids: [{ id: 'k', type: 'clip', media: 'v', start: 0, dur: 5 * F, at: 80 * F, lane: 1 }] }); let a = it(); setSpeed(a, lib, F, 2); eq.equal(a.dur / F, 30); eq.equal(toSrc(a, a.start) / F, 50); eq.equal(toSrc(a, a.start + 10 * F) / F, 70); eq.equal((a.kids[0].at - a.start) / F, 15); eq.equal(rateAt(a, a.start + F), 2); eq.equal(fromSrc(a, 70 * F), a.start + 10 * F); resetSpeed(a, lib, F); eq.deepEqual([a.start / F, a.dur / F, a.kids[0].at / F, a.ret], [50, 60, 80, undefined]);
  a = it(); setSpeed(a, lib, F, .5, 70 * F, 80 * F); eq.equal(a.dur / F, 70); eq.equal(toSrc(a, a.start + 20 * F) / F, 70); eq.equal(toSrc(a, a.start + 40 * F) / F, 80); eq.equal(toSrc(a, a.start + 69 * F) / F, 109);
  a = it(); reverse(a, lib); eq.equal(toSrc(a, a.start) / F, 110); eq.equal(toSrc(a, a.start + 60 * F) / F, 50); reverse(a, lib); eq.equal(a.ret, undefined); eq.equal(a.start / F, 50);
  a = it(); hold(a, lib, F, 70 * F, 30 * F); eq.equal(a.dur / F, 90); eq.equal(toSrc(a, a.start + 20 * F) / F, 70); eq.equal(toSrc(a, a.start + 45 * F) / F, 70); eq.equal(toSrc(a, a.start + 60 * F) / F, 80); eq.equal((a.kids[0].at - a.start) / F, 60);
  a = it(); fitSpeed(a, lib, F, 20 * F); eq.equal(a.dur / F, 20); eq.equal(Math.round(toSrc(a, a.start + 20 * F) / F), 110); a = it(); ramp(a, lib, F, 0); eq.ok(a.dur > 60 * F); eq.ok(rateAt(a, a.start + F) > .85 && rateAt(a, a.start + a.dur - F) < .15); eq.ok(Math.abs(toSrc(a, a.start + a.dur) / F - 110) < 1);
  let last = -1; for (let t = a.start; t < a.start + a.dur; t += F) { const s = toSrc(a, t); eq.ok(s >= last, '멈추거나 거꾸로 가지 않는다'); last = s; }
});
test('바뀌지 않은 부분은 예전 것을 그대로 쓴다', () => { const S = P(C(10, { name: 'a' }), C(10, { name: 'b' }), C(10, { name: 'c' })), T = run(S, S => Q.trim(S, S.spine[1].id, 'r', -F, lib)); eq.equal(T.spine[0], S.spine[0]); eq.equal(T.spine[2], S.spine[2]); eq.notEqual(T.spine[1], S.spine[1]); eq.equal(run(S, () => {}), S); eq.equal(share({ a: [1, 2] }, { a: [1, 2] }).a.length, 2); eq.notEqual(fresh(S.spine[0]).id, S.spine[0].id); });
test('아무렇게나 편집해도 규칙이 지켜진다', () => {
  let seed = 7; const R = k => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % k; };
  for (let round = 0; round < 60; round++) {
    let S = P(...Array.from({ length: 5 }, () => C(10 + R(30))));
    for (let step = 0; step < 40; step++) {
      const L = Q.layout(S), any = () => L.all[R(L.all.length)]?.it.id, t = R(Math.floor(L.end / F) + 20) * F, d = (R(41) - 20) * F, id = any(); if (!id) { S = run(S, S => Q.append(S, [C(20)])); continue; }
      S = run(S, S => [() => Q.append(S, [C(5 + R(20))]), () => Q.insert(S, t, [C(5 + R(20))]), () => Q.connect(S, t, [C(5 + R(20), R(3) ? {} : { media: 'm', start: 0 })], lib), () => Q.overwrite(S, t, [C(5 + R(20))]), () => Q.remove(S, [id]), () => Q.remove(S, [id], { gapped: true }), () => Q.remove(S, [id], { keep: true }), () => Q.blade(S, t, R(2) ? 'all' : null), () => Q.trim(S, id, 'l', d, lib), () => Q.trim(S, id, 'r', d, lib), () => Q.roll(S, id, d, lib), () => Q.slip(S, id, d, lib), () => Q.slide(S, id, d, lib), () => Q.moveInto(S, [id], any()), () => Q.moveOut(S, [id], { [id]: { abs: t, lane: R(3) + 1 } }), () => Q.place(S, [id], d), () => Q.makeStory(S, [id, any(), any()]), () => Q.breakStory(S, id), () => Q.lift(S, [id]), () => Q.sink(S, [id]), () => Q.addTrans(S, id, { kind: 'dissolve', dur: (2 + R(20)) * F }, !R(4)), () => Q.cutOut(S, t, t + 10 * F, { gapped: !R(2), keep: !R(2) })][R(22)]());
      const M = Q.layout(S), seen = new Set(); let u = 0;
      for (const e of M.all) { eq.ok(!seen.has(e.it.id), '번호가 겹치지 않는다'); seen.add(e.it.id); eq.ok(e.end > e.abs); eq.equal(e.abs % F, 0, '프레임에 맞는다'); eq.ok(e.abs >= 0); if (e.it.type === 'clip') { eq.ok(e.it.start >= 0 && e.it.start + e.it.dur <= lib.media[e.it.media].dur, '원본 안에 있다'); } if (!e.owner) { eq.equal(e.abs, u); u = e.end; eq.equal(e.it.at, undefined); } else if (!e.story) { eq.ok(e.it.at >= e.owner.start && e.it.at < e.owner.start + e.owner.dur, '붙은 자리가 부모 안에 있다'); eq.ok(e.it.lane !== 0); eq.equal(e.it.kids, undefined); } else { eq.equal(e.it.at, undefined); eq.equal(e.it.kids, undefined); } if (e.it.tin) eq.ok(e.it.tin.dur >= F); }
    }
  }
});
