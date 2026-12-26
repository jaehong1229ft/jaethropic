// 명령 시험: 화면 없이 가짜 앱 위에서 모든 명령을 실행한다
import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDS, Ctx } from '../app/commands.js';
import { Doc } from '../app/model/history.js';
import { newLibrary, durOf, uid } from '../app/model/doc.js';
import { SEC, flick, RATES } from '../app/model/time.js';
import { layout, findTrans } from '../app/model/seq.js';
import { seqOf } from '../app/model/view.js';
import { val } from '../app/model/keys.js';
import { readSrt, writeSrt } from '../app/cmd/look.js';
import { toSrc, speedOf } from '../app/model/speed.js';

import { FD, info, setup, stub } from './stub.mjs';
const sec = t => Math.round(t / SEC * 1000) / 1000, spine = app => app.S.spine.map(i => [i.name, sec(durOf(i))]);

test('가져오기, 새 프로젝트, 첫 클립에 맞춘 화면', async () => {
  const app = await setup(); assert.equal(app.C.length, 5); assert.equal(app.S.auto, 1);
  await app.run('edit.append', { clips: [app.C[0], app.C[1]] }); assert.deepEqual([app.S.w, app.S.h, app.S.fd], [1280, 720, FD]); assert.equal(app.S.auto, undefined); assert.deepEqual(spine(app), [['가', 10], ['나', 8]]); assert.equal(sec(app.now), 18);
  const again = await app.run('lib.add', { infos: [info('가.mp4', 'video', 10)] }); assert.deepEqual(again, { clips: [], again: [app.C[0]] });
});
test('삽입, 연결, 덮어쓰기, 되돌리기', async () => {
  const app = await setup(); await app.run('edit.append', { clips: app.C[0] }); await app.run('edit.insert', { clips: app.C[1], at: 4, from: 1, to: 3 }); assert.deepEqual(spine(app), [['가', 4], ['나', 2], ['가', 6]]);
  await app.run('edit.connect', { clips: app.C[3], at: 1, only: 'a' }); const m = app.L.all.find(e => e.it.name === '노래'); assert.equal(sec(m.abs), 1); assert.equal(m.lane, -1);
  await app.run('edit.overwrite', { clips: app.C[2], at: 0, from: 0, to: 2 }); assert.deepEqual(spine(app).slice(0, 2), [['다', 2], ['가', 2]]); const n = app.doc.hi; app.doc.go(n - 1); assert.deepEqual(spine(app), [['가', 4], ['나', 2], ['가', 6]]);
});
test('자르기, 다듬기, 지우기, 잇기', async () => {
  const app = await setup(); await app.run('edit.append', { clips: app.C[0] }); app.now = flick(3); app.sel.items = []; await app.run('edit.blade'); assert.deepEqual(spine(app), [['가', 3], ['가', 7]]); await app.run('edit.join', { items: app.S.spine.map(i => i.id) }); assert.deepEqual(spine(app), [['가', 10]]);
  app.now = flick(2); await app.run('edit.trimTo', { side: 'start' }); assert.deepEqual(spine(app), [['가', 8]]); assert.equal(sec(app.S.spine[0].start), 2); await app.run('edit.trimTo', { side: 'end', at: 5 }); assert.deepEqual(spine(app), [['가', 5]]);
  await app.run('edit.append', { clips: app.C[1] }); await app.run('edit.delete', { items: app.S.spine[0].id }); assert.deepEqual(spine(app), [['나', 8]]); await app.run('edit.cutRange', { from: 2, to: 3 }); assert.deepEqual(spine(app), [['나', 2], ['나', 5]]);
  await assert.rejects(app.run('edit.blade', { at: 100 }), /자를 클립이 없습니다/);
});
test('묶고 풀기: 스토리라인과 컴파운드', async () => {
  const app = await setup(); await app.run('edit.append', { clips: [app.C[0], app.C[1], app.C[2]] }); const ids = app.S.spine.map(i => i.id), r = await app.run('edit.compound', { items: ids.slice(0, 2), name: '묶음' }); assert.deepEqual(spine(app), [['묶음', 18], ['다', 6]]); assert.ok(app.lib.clips[r.clip]); await app.run('edit.break', { items: r.item }); assert.deepEqual(spine(app), [['가', 10], ['나', 8], ['다', 6]]);
  await app.run('edit.connect', { clips: app.C[4], at: 2 }); const p = app.sel.items[0]; await app.run('edit.story', { items: p }); assert.equal(app.L.by.get(app.sel.items[0]).it.type, 'story');
  await app.run('edit.detach', { items: app.S.spine[0].id }); assert.equal(app.S.spine[0].only, 'v'); assert.ok(app.S.spine[0].kids.some(k => k.only === 'a' && k.lane < 0));
});
test('복사해 붙이기는 새 번호를 받는다', async () => { const app = await setup(); await app.run('edit.append', { clips: app.C[0] }); app.sel.items = [app.S.spine[0].id]; await app.run('edit.copy'); app.now = flick(10); await app.run('edit.paste'); assert.deepEqual(spine(app), [['가', 10], ['가', 10]]); assert.notEqual(app.S.spine[0].id, app.S.spine[1].id); });
test('고른 것이 없으면 재생선 아래에서 그 일을 할 수 있는 클립을 찾는다', async () => {
  const app = await setup(), top = () => app.S.spine[0], undo = () => app.doc.go(app.doc.hi - 1); await app.run('edit.append', { clips: app.C[0] }); await app.run('edit.connect', { clips: app.C[4], at: 2 }); await app.run('title.add', { kind: 'lower', text: '이름', at: 2, dur: 4 }); await app.run('edit.connect', { clips: app.C[3], at: 0, only: 'a' }); app.now = flick(3); const none = () => { app.sel.items = []; }; none();
  assert.equal(app.L.all.filter(e => e.owner).length, 3); await app.run('sound.set', { by: -6 }); assert.equal(top().a.vol, -6, '타이틀과 사진에 덮인 영상의 소리'); none(); await app.run('speed.set', { rate: 50 }); assert.equal(sec(top().dur), 20); undo(); none(); await app.run('speed.replay', {}); assert.deepEqual(spine(app).map(x => x[0]), ['가', '가']); undo(); none(); await app.run('edit.detach', {}); assert.equal(top().only, 'v'); undo(); none();
  await app.run('title.set', { text: '바꾼 이름' }); assert.equal(app.L.all.find(e => e.it.type === 'title').it.p.t, '바꾼 이름'); const t = app.L.all.find(e => e.it.type === 'title').it.id; await assert.rejects(app.run('speed.set', { items: t, rate: 50 }), /속도를 바꿀 수 없습니다/, '콕 집어 시키면 까닭을 알린다'); app.sel.items = [t]; await assert.rejects(app.run('sound.set', { by: -1 }), /소리가 있는 클립/);
});
test('속도: 느리게, 거꾸로, 멈추기, 되돌리기', async () => {
  const app = await setup(); await app.run('edit.append', { clips: app.C[0] }); const id = app.S.spine[0].id; await app.run('speed.set', { items: id, rate: 50 }); assert.equal(sec(app.S.spine[0].dur), 20); await app.run('speed.set', { items: id, rate: 200 }); assert.equal(sec(app.S.spine[0].dur), 5); await app.run('speed.reset', { items: id }); assert.equal(sec(app.S.spine[0].dur), 10); assert.equal(app.S.spine[0].ret, undefined);
  await app.run('speed.reverse', { items: id }); assert.ok(toSrc(app.S.spine[0], app.S.spine[0].start) > toSrc(app.S.spine[0], app.S.spine[0].start + flick(5))); await app.run('speed.reset', { items: id }); await app.run('speed.hold', { item: id, at: 4, dur: 2 }); assert.equal(sec(app.S.spine[0].dur), 12); await app.run('speed.reset', { items: id }); await app.run('speed.freeze', { at: 5, dur: 3 }); assert.deepEqual(spine(app).map(x => x[1]), [5, 3, 5]); void speedOf;
});
test('자리, 키프레임, 효과, 색', async () => {
  const app = await setup(); await app.run('edit.append', { clips: app.C[0] }); const id = app.S.spine[0].id, it = () => app.S.spine[0]; await app.run('pose.set', { items: id, scale: 150, pos: [100, 0] }); assert.equal(it().x.scale, 150); await app.run('pose.set', { items: id, scale: 100 }); assert.equal(it().x.scale, undefined);
  await app.run('key.add', { items: id, param: 'scale', at: 0, v: 100 }); await app.run('key.add', { items: id, param: 'scale', at: 2, v: 200 }); assert.equal(it().x.scale.k.length, 2); assert.equal(Math.round(val(it().x.scale, flick(1))), 150); await app.run('key.remove', { items: id, param: 'scale', at: 2 }); await app.run('pose.reset', { items: id }); assert.equal(it().x, undefined);
  const f = await app.run('fx.add', { items: id, kind: 'gauss' }); assert.equal(it().fx.length, 1); await app.run('fx.set', { fx: f.fx, p: Object.fromEntries(Object.keys(it().fx[0].p).slice(0, 1).map(k => [k, 12])), off: true }); assert.equal(it().fx[0].off, 1); await app.run('color.adjust', { items: id, exp: 20 }); assert.equal(it().fx[1].p.exp, 20); await app.run('fx.move', { fx: f.fx, to: 1 }); assert.equal(it().fx[1].id, f.fx); await app.run('fx.remove', { fx: f.fx }); assert.equal(it().fx.length, 1); await assert.rejects(app.run('fx.set', { fx: it().fx[0].id, p: { 없는값: 1 } }), /없는값/);
});
test('트랜지션, 타이틀, 생성기, 자막', async () => {
  const app = await setup(); await app.run('edit.append', { clips: [app.C[0], app.C[1]] }); const r = await app.run('trans.add', { kind: 'dissolve', at: 10 }); assert.ok(findTrans(app.S, r.trans)); assert.ok(r.note); await app.run('trans.set', { trans: r.trans, kind: 'slide', dur: 2 }); assert.equal(sec(findTrans(app.S, r.trans).tr.dur), 2); await app.run('trans.remove', { trans: r.trans }); assert.equal(findTrans(app.S, r.trans), null);
  const t = await app.run('title.add', { kind: 'lower', text: '홍길동', at: 1, dur: 3 }); let e = app.L.by.get(t.item); assert.equal(e.it.p.t, '홍길동'); assert.equal(sec(e.abs), 1); assert.ok(e.lane > 0); await app.run('title.set', { items: t.item, text: '고침', p: { size: 90 } }); e = app.L.by.get(t.item); assert.equal(e.it.p.t, '고침'); assert.equal(e.it.p.size, 90); await app.run('title.gen', { kind: 'solid', how: 'append', dur: 2 }); assert.equal(spine(app).at(-1)[1], 2);
  await app.run('cap.add', { list: [[0, 2, '하나'], [1.5, 3, '둘']] }); const srt = writeSrt(app.S); assert.match(srt, /00:00:00,000 --> 00:00:01,500\n하나/); await app.run('cap.clear'); await app.run('cap.import', { text: srt }); assert.equal(readSrt(srt).length, 2); assert.equal(app.L.all.filter(e => e.it.type === 'cap').length, 2); await app.run('cap.titles'); assert.equal(app.L.all.filter(e => e.it.type === 'cap').length, 0);
});
test('소리와 마커, 역할, 끄기', async () => {
  const app = await setup(); await app.run('edit.append', { clips: app.C[0] }); const id = app.S.spine[0].id, it = () => app.S.spine[0]; await app.run('sound.set', { items: id, vol: -6, fi: .5, eq: Object.keys((await import('../app/engine/dsp.js')).EQS)[1] }); assert.equal(it().a.vol, -6); assert.equal(sec(it().a.fi), .5); await app.run('sound.set', { items: id, by: 6 }); assert.equal(it().a.vol, undefined); const f = await app.run('sound.fx', { items: id, kind: 'comp' }); assert.equal(it().afx[0].id, f.fx); await app.run('sound.fxRemove', { fx: f.fx });
  const m = await app.run('mark.add', { at: 2, name: '여기' }); assert.equal(it().markers[0].id, m.marker); await app.run('mark.set', { marker: m.marker, kind: 'todo' }); assert.equal(it().markers[0].kind, 'todo'); await app.run('mark.remove', { marker: m.marker }); assert.equal(it().markers, undefined); await app.run('item.set', { items: id, off: true, name: '새 이름' }); assert.equal(it().off, 1); assert.equal(it().name, '새 이름');
});
test('브라우저: 평점, 키워드, 지우기, 이벤트', async () => {
  const app = await setup(); await app.run('clip.rate', { clips: app.C[0], v: 'fav', from: 1, to: 5 }); await app.run('clip.rate', { clips: app.C[0], v: 'rej', from: 3, to: 7 }); assert.deepEqual(app.lib.clips[app.C[0]].rate.map(r => [sec(r.a), sec(r.b), r.v]), [[1, 3, 1], [3, 7, -1]]); await app.run('clip.keyword', { clips: [app.C[0], app.C[1]], add: '여행, 바다' }); assert.deepEqual(app.lib.clips[app.C[1]].kw.map(k => k.w), ['여행', '바다']); await app.run('clip.keyword', { clips: app.C[1], remove: '바다' }); assert.equal(app.lib.clips[app.C[1]].kw.length, 1);
  await app.run('edit.append', { clips: app.C[2] }); await assert.rejects(app.run('clip.delete', { clips: app.C[2] }), /타임라인에서 쓰고 있어/); await app.run('clip.delete', { clips: app.C[3] }); assert.equal(Object.keys(app.lib.media).length, 4); const e = await app.run('lib.event', { name: '여행' }); await app.run('lib.move', { clips: app.C[0], event: e.event }); assert.deepEqual(app.lib.events[1].clips, [app.C[0]]); const p = await app.run('project.dup', { name: '짧은 판', w: 1080, h: 1920 }); assert.equal(app.lib.projects[p.project].h, 1920); await app.run('project.delete', { project: p.project }); assert.equal(app.lib.projects[p.project], undefined);
});
test('AI가 한 일은 화면에서 고른 것을 건드리지 않는다', async () => { const app = await setup(); app.sel.items = ['내가 고른 것']; app.now = 5; await app.run('edit.append', { clips: app.C[0] }, { by: 'claude' }); assert.deepEqual(app.sel.items, ['내가 고른 것']); assert.equal(app.now, 5); assert.equal(app.doc.history.at(-1).by, 'claude'); });
test('모든 명령의 설명을 읽을 수 있다', () => { for (const c of Object.values(COMMANDS)) { assert.ok(c.name, c.id); for (const p of c.params) assert.ok(p.key && p.type, c.id); } assert.ok(Object.keys(COMMANDS).length > 90); void uid; });
test('자막은 프로젝트 크기가 달라도 화면 안에 같은 비율로 놓인다', async () => {
  const { capLook, CAPTION } = await import('../app/engine/text.js'); const at = (w, h) => { const c = capLook({ w, h }); return [c.at[1] / h, c.size / Math.min(w, h * 16 / 9) * 1920]; };
  for (const [w, h] of [[1920, 1080], [1280, 720], [3840, 2160], [1080, 1920], [720, 1280]]) { const [y, s] = at(w, h); assert.ok(Math.abs(y - CAPTION.at[1] / 1080) < .002, `${w}×${h} 높이 ${y}`); assert.ok(h > w || Math.abs(s - CAPTION.size) < .2, `${w}×${h} 글자 ${s}`); }
  const app = await setup(); await app.run('edit.append', { clips: [app.C[0]] }); await app.run('cap.style', { p: { size: 40, at: [0, -300] } }); const was = [app.S.w, app.S.h]; await app.run('project.set', { w: was[0] * 2, h: was[1] * 2 }); assert.equal(app.S.cap.size, 80); assert.deepEqual(app.S.cap.at, [0, -600]);
});
test('내레이션: 녹음한 자리에 놓고, 되돌리기 한 번에 사라진다', async () => {
  const { cutOut, mono, wav, SR } = await import('../app/voice.js'), app = await setup(); await app.run('edit.append', { clips: [app.C[0]] }); const n = Object.keys(app.lib.clips).length, h = app.doc.hi;
  const r = await app.run('lib.voice', { info: { path: '/x/내레이션.wav', name: '내레이션.wav', kind: 'audio', dur: 3 * SEC, t0: 0, role: 'dialogue', audio: { ch: 1, rate: SR, ok: true } }, at: 1, skip: .25 }, { merge: 'v' }), e = app.L.by.get(r.items[0]);
  assert.equal(e.abs, SEC); assert.ok(e.lane < 0); assert.equal(e.it.start, .25 * SEC); assert.equal(e.it.role, 'dialogue'); assert.ok(Math.abs(e.it.dur - 2.75 * SEC) < app.S.fd); assert.equal(app.doc.hi, h + 1, '한 걸음으로 적힌다'); app.doc.go(h); assert.equal(Object.keys(app.lib.clips).length, n); assert.ok(!app.L.by.get(r.items[0]));
  // 조각 사이의 빈 곳은 비우고, 앞뒤로 넘치는 것은 자른다
  const [L] = cutOut([{ f: 0, ch: [Float32Array.of(1, 2, 3, 4), Float32Array.of(1, 2, 3, 4)] }, { f: 6, ch: [Float32Array.of(7, 8, 9), Float32Array.of(7, 8, 9)] }], 2, 6); assert.deepEqual([...L], [3, 4, 0, 0, 7, 8]);
  const a = new Float32Array(700).fill(.5), z = new Float32Array(700); assert.equal(mono(a, z), a, '한쪽만 들어오면 그쪽'); assert.equal(mono(z, a), a); assert.ok(Math.abs(mono(a, a)[9] - .5) < 1e-6);
  const w = wav(Float32Array.of(0, .5, -.5, 1, -1, 2)), v = new DataView(w.buffer), s = i => { const k = v.getUint8(44 + i * 3) | v.getInt16(45 + i * 3, true) << 8; return k / 8388607; }; assert.equal(w.length, 44 + 18); [0, .5, -.5, 1, -1, 1].forEach((x, i) => assert.ok(Math.abs(s(i) - x) < 1e-6, `${i}번 표본 ${s(i)}`));
});
