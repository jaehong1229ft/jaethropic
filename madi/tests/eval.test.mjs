// 어느 순간에 무엇이 보이고 들리는지 시험.  node --test tests/eval.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { SEC } from '../app/model/time.js';
import { edit, addTrans, connect, makeStory, layout } from '../app/model/seq.js';
import { stack, sounds, near, srcAt } from '../app/model/eval.js';
import { delta, patch } from '../app/model/delta.js';
import { share } from '../app/model/doc.js';

const F = 23520000, lib = { media: { m: { id: 'm', kind: 'video', dur: 60 * SEC, audio: {}, video: {} }, s: { id: 's', kind: 'audio', dur: 60 * SEC, audio: {} } }, clips: {}, projects: {} };
const clip = (id, start, dur, o = {}) => ({ id, type: 'clip', media: 'm', start: start * SEC, dur: dur * SEC, ...o }), S0 = () => ({ fd: F, spine: [clip('c1', 5, 4), clip('c2', 20, 4), clip('c3', 30, 4)] });
const at = (S, t) => stack(S, t, lib), ids = r => r.layers.map(l => l.k === 'trans' ? `${l.a?.it.id || '-'}>${l.b?.it.id || '-'}@${+l.p.toFixed(2)}` : l.it.id);

test('기본 스토리라인에서 시각에 맞는 클립', () => { const S = S0(); assert.deepEqual(ids(at(S, 0)), ['c1']); assert.deepEqual(ids(at(S, 4 * SEC)), ['c2']); assert.equal(at(S, 5 * SEC).layers[0].t, 21 * SEC); assert.deepEqual(ids(at(S, 12 * SEC)), []); });
test('트랜지션은 컷 가운데에 걸친다', () => {
  const [S] = edit(S0(), S => addTrans(S, 'c2', { kind: 'dissolve', dur: SEC })); assert.deepEqual(ids(at(S, 3.4 * SEC)), ['c1']); assert.deepEqual(ids(at(S, 3.5 * SEC)), ['c1>c2@0']); assert.deepEqual(ids(at(S, 4 * SEC)), ['c1>c2@0.5']); assert.deepEqual(ids(at(S, 4.6 * SEC)), ['c2']);
  const l = at(S, 3.75 * SEC).layers[0]; assert.equal(l.b.t, 19.75 * SEC); assert.equal(at(S, 4.25 * SEC).layers[0].a.t, 9.25 * SEC);
  const a = sounds(S, lib), c1 = a.find(x => x.it.id === 'c1'), c2 = a.find(x => x.it.id === 'c2'); assert.equal(c1.to, 4.5 * SEC); assert.equal(c2.from, 3.5 * SEC); assert.deepEqual(c1.xout, c2.xin);
});
test('맨 앞과 맨 끝의 트랜지션', () => { const [S] = edit(S0(), S => { addTrans(S, 'c1', { kind: 'dissolve', dur: SEC }); addTrans(S, 'c3', { kind: 'dissolve', dur: SEC }, true); }); assert.deepEqual(ids(at(S, .5 * SEC)), ['->c1@0.5']); assert.deepEqual(ids(at(S, 11.5 * SEC)), ['c3>-@0.5']); });
test('위아래 층의 순서와 자막', () => {
  const [S] = edit(S0(), S => { connect(S, SEC, [clip('t1', 0, 2, { type: 'title', media: undefined })], lib); connect(S, SEC, [clip('u', 0, 5)], lib); connect(S, SEC, [clip('m1', 0, 5, { media: 's' })], lib); connect(S, SEC, [clip('w', 0, 5)], lib, -2); connect(S, SEC, [{ id: 'k', type: 'cap', start: 0, dur: SEC, text: '안녕' }], lib); connect(S, 0, [clip('j', 0, 12, { type: 'adj', media: undefined })], lib); });
  const r = at(S, 1.5 * SEC); assert.deepEqual(r.layers.map(l => l.it.id), ['w', 'c1', 't1', 'u', 'j']); assert.equal(r.layers.at(-1).k, 'adj'); assert.equal(r.caps[0].text, '안녕'); assert.deepEqual(sounds(S, lib).map(x => x.it.id).sort(), ['c1', 'c2', 'c3', 'm1', 'u', 'w']);
});
test('이차 스토리라인 안의 트랜지션', () => { const [S] = edit(S0(), S => { connect(S, SEC, [clip('a', 0, 2)], lib); connect(S, 3 * SEC, [clip('b', 10, 2)], lib); makeStory(S, ['a', 'b']); addTrans(S, 'b', { kind: 'wipe', dur: SEC }); }); assert.deepEqual(ids(at(S, 3 * SEC)), ['c1', 'a>b@0.5']); assert.deepEqual(ids(at(S, 5.2 * SEC)), ['c2']); });
test('여분이 모자라면 끝 화면에서 멈춘다', () => { const it = clip('z', 58, 2); assert.equal(srcAt(it, 61 * SEC, lib, F), 60 * SEC - F / 2); assert.equal(srcAt(it, -SEC, lib, F), 0); });
test('곧 필요한 클립', () => { const S = S0(); assert.deepEqual(near(S, 3 * SEC, 5 * SEC, lib).map(x => x.it.id), ['c1', 'c2']); assert.equal(near(S, 3 * SEC, 5 * SEC, lib)[1].t, 20 * SEC); });
test('꺼 둔 클립은 보이지도 들리지도 않는다', () => { const [S] = edit(S0(), S => { S.spine[0].off = 1; }); assert.deepEqual(ids(at(S, SEC)), []); assert.equal(sounds(S, lib).length, 2); });
test('차이만 보내도 같은 문서가 된다', () => {
  let a = { projects: { p: S0() }, media: { m: { id: 'm', name: '하나' } }, list: [1, 2, 3] }, w = structuredClone(a); const go = f => { const b = share(a, (() => { const c = structuredClone(a); f(c); return c; })()), d = structuredClone(delta(a, b)); const w2 = patch(w, d); assert.deepEqual(w2, b); a = b; const old = w; w = w2; return [d, old, w2]; };
  let [d, o, n] = go(c => { c.projects.p.spine[1].x = { op: 50 }; }); assert.ok(JSON.stringify(d).length < 200); assert.equal(o.projects.p.spine[0], n.projects.p.spine[0]); assert.equal(o.media, n.media);
  go(c => { c.projects.p.spine.splice(0, 1); }); go(c => { c.projects.p.spine.unshift(clip('n', 0, 1)); c.list.push(4); }); go(c => { delete c.media.m; c.media.q = { id: 'q' }; }); go(c => { c.projects.p.spine.reverse(); c.list = []; }); go(c => { c.projects.p.spine[0].x = { k: { k: [[0, 1, 's'], [5, 2, 's']] } }; }); go(c => { c.projects.p.spine[0].x.k.k[1][1] = 9; }); assert.equal(delta(a, a), undefined);
});
void layout;
