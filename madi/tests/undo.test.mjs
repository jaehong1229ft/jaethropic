// AI가 한 일만 골라 되돌리기: 사용자가 그 뒤에 고친 것은 남아야 하고, 타임라인은 늘 말이 되어야 한다
import test from 'node:test';
import assert from 'node:assert/strict';
import { Trail, same } from '../app/ai/undo.js';
import { layout } from '../app/model/seq.js';
import { SEC } from '../app/model/time.js';
import { durOf } from '../app/model/doc.js';
import { setup } from './stub.mjs';

const sec = t => Math.round(t / SEC * 1000) / 1000, line = S => S.spine.map(i => `${i.name}${sec(durOf(i))}`).join(' ');
/** AI로 시킬 일(ai)과 사용자가 뒤이어 할 일(me)을 하고, AI의 일만 되돌린다 */
async function play(ai, me = async () => {}, first = async app => { await app.run('edit.append', { clips: [app.C[0], app.C[1], app.C[2]] }); }) {
  const app = await setup(); await first(app); const was = app.doc.state, from = app.doc.history[app.doc.hi], T = new Trail('claude'), run = (id, p) => app.run(id, p, { by: 'claude' }); await ai(app, run); T.gather(app.doc, from); const view = app.view; await me(app); app.view = view; const mid = app.doc.state, r = T.undo(); return { app, was, mid, r, T };
}
const ids = app => app.S.spine.map(i => i.id);

test('손대지 않았으면 하기 전과 똑같아진다', async () => {
  const { app, was, r } = await play(async (app, run) => { const I = ids(app); await run('edit.blade', { at: 4 }); await run('edit.delete', { items: [app.S.spine[1].id] }); await run('title.add', { kind: 'lower', text: '이름', at: 1 }); await run('color.adjust', { items: [I[1]], exp: 20 }); await run('speed.set', { items: [I[2]], rate: 50 }); await run('trans.add', { items: [I[1]], where: 'start' }); });
  assert.ok(same(app.S, was.projects[app.view.id])); assert.equal(r.left.length, 0); assert.ok(r.n > 0);
});
test('사용자가 다른 클립의 값을 고쳤으면 그것은 남는다', async () => {
  const { app, r } = await play(async (app, run) => { const I = ids(app); await run('color.adjust', { items: [I[0]], exp: 30 }); await run('sound.set', { items: [I[1]], vol: -6 }); }, async app => { const I = ids(app); await app.run('color.adjust', { items: [I[2]], exp: 10 }); await app.run('sound.set', { items: [I[1]], vol: -12 }); });
  const [a, b, c] = app.S.spine; assert.equal(a.fx?.length || 0, 0); assert.equal(b.a.vol, -12); assert.equal(c.fx[0].p.exp, 10); assert.equal(r.left.length, 1); assert.match(r.left[0], /소리/);
});
test('사용자가 매단 타이틀은 AI가 줄인 클립을 되돌려도 남는다', async () => {
  const { app, r } = await play(async (app, run) => { await run('edit.trim', { item: ids(app)[0], side: 'end', by: -3 }); }, async app => { await app.run('title.add', { kind: 'basic', text: '내 제목', at: 1, dur: 2 }); });
  assert.equal(line(app.S), '가10 나8 다6'); assert.ok(app.L.all.some(e => e.it.type === 'title' && e.it.p.t === '내 제목')); assert.equal(r.copies.length, 0);
});
test('AI가 만든 타이틀을 사용자가 고쳤으면 남기고 알린다', async () => {
  const { app, r } = await play(async (app, run) => { await run('title.add', { kind: 'basic', text: '하나', at: 1 }); await run('title.add', { kind: 'basic', text: '둘', at: 12 }); }, async app => { await app.run('title.set', { items: [app.L.all.find(e => e.it.p?.t === '하나').it.id], text: '고친 하나' }); });
  assert.deepEqual(app.L.all.filter(e => e.it.type === 'title').map(e => e.it.p.t), ['고친 하나']); assert.equal(r.left.length, 1); assert.match(r.left[0], /남겼습니다/);
});
test('AI가 자른 곳을 사용자가 또 고쳤으면 섞지 않고 하기 전 모습을 새 프로젝트로 준다', async () => {
  const { app, was, mid, r } = await play(async (app, run) => { await run('edit.blade', { at: 4 }); }, async app => { await app.run('color.adjust', { items: [app.S.spine[1].id], exp: 40 }); });
  assert.ok(same(app.S, mid.projects[app.view.id])); assert.equal(r.copies.length, 1); const p = app.lib.projects[r.copies[0]]; assert.equal(p.name, '첫 영상 (Claude 작업 전)'); assert.ok(same(p.spine, was.projects[app.view.id].spine)); assert.ok(app.lib.events.some(e => e.projects.includes(p.id))); assert.match(r.left[0], /새 프로젝트/);
});
test('사용자가 뼈대를 고친 뒤에도 겹치지 않는 값은 되돌린다', async () => {
  const { app, r } = await play(async (app, run) => { await run('color.adjust', { items: [ids(app)[0]], exp: 30 }); }, async app => { await app.run('edit.delete', { items: [ids(app)[1]] }); });
  assert.equal(line(app.S), '가10 다6'); assert.equal(app.S.spine[0].fx?.length || 0, 0); assert.equal(r.copies.length, 0);
});
test('묶은 컴파운드 클립은 풀리고 브라우저에서도 사라진다. 사용자가 다른 데 썼으면 남는다', async () => {
  const a = await play(async (app, run) => { await run('edit.compound', { items: ids(app).slice(0, 2), name: '묶음' }); }); assert.equal(line(a.app.S), '가10 나8 다6'); assert.ok(!Object.values(a.app.lib.clips).some(c => c.kind === 'comp')); assert.equal(a.app.lib.events.flatMap(e => e.clips).length, 5);
  const b = await play(async (app, run) => { await run('edit.compound', { items: ids(app).slice(0, 2), name: '묶음' }); }, async app => { await app.run('project.new', { name: '둘째' }); await app.run('edit.append', { clips: [Object.values(app.lib.clips).find(c => c.kind === 'comp').id] }); }); assert.equal(line(b.app.S), '가10 나8 다6'); assert.ok(Object.values(b.app.lib.clips).some(c => c.kind === 'comp'));
});
test('AI가 만든 프로젝트는 사라지고, 사용자가 고친 프로젝트는 남는다', async () => {
  const a = await play(async (app, run) => { await run('project.new', { name: '새 것' }); await run('edit.append', { clips: [app.C[0]] }); }); assert.equal(Object.keys(a.app.lib.projects).length, 1); assert.equal(a.app.lib.events.flatMap(e => e.projects).length, 1);
  const b = await play(async (app, run) => { await run('project.new', { name: '새 것' }); }, async app => { await app.run('edit.append', { clips: [app.C[1]] }); }); assert.equal(Object.keys(b.app.lib.projects).length, 2); assert.equal(b.r.n, 0);
});
test('사용자가 실행 취소한 기록은 빼고 되돌린다', async () => {
  const app = await setup(); await app.run('edit.append', { clips: [app.C[0]] }); const from = app.doc.history[app.doc.hi], T = new Trail('gpt'), id = app.S.spine[0].id; await app.run('pose.set', { items: [id], scale: 150 }, { by: 'gpt' }); await app.run('pose.set', { items: [id], rot: 20 }, { by: 'gpt' }); T.gather(app.doc, from); assert.equal(T.log.length, 2); app.doc.go(app.doc.hi - 1); assert.equal(T.live.length, 1); T.undo(); assert.equal(app.S.spine[0].x, undefined); assert.ok(T.gone === false || T.done);
});
test('아무렇게나 섞어 해도 타임라인이 어긋나지 않는다', async () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = L => L[Math.floor(rnd() * L.length)]; const act = async (app, run) => { const E = app.L.all.filter(e => !['gap', 'story'].includes(e.it.type)), e = pick(E); if (!e) return; const id = e.it.id, t = (e.abs + (e.end - e.abs) * rnd()) / SEC, K = [['edit.blade', { at: t }], ['edit.delete', { items: [id] }], ['title.add', { kind: 'basic', text: '글', at: t, dur: 1 }], ['color.adjust', { items: [id], exp: 10 }], ['edit.trim', { item: id, side: 'end', by: -.5 }], ['edit.connect', { clips: [app.C[1]], at: t, from: 0, to: 2 }], ['edit.lift', { items: [id] }], ['speed.set', { items: [id], rate: 50 }], ['pose.set', { items: [id], scale: 120 }], ['edit.insert', { clips: [app.C[2]], at: t, from: 0, to: 1 }]]; const [c, p] = pick(K); try { await run(c, p); } catch (x) { if (!/[가-힣]/.test(x.message)) throw x; } };
  for (let k = 0; k < 60; k++) {
    const { app, was, r } = await play(async (app, run) => { for (let i = 0; i < 4; i++) await act(app, run); }, k % 3 ? async app => { for (let i = 0; i < k % 3; i++) await act(app, (c, p) => app.run(c, p)); } : undefined); if (k % 3 === 0) assert.ok(same(app.S, was.projects[app.view.id]), `${k}: 하기 전과 다릅니다`);
    for (const S of Object.values(app.lib.projects)) { const L = layout(S), I = L.all.map(e => e.it.id); assert.equal(new Set(I).size, I.length, `${k}: 같은 번호가 두 번`); for (const e of L.all) { assert.ok(e.it.dur > 0 || e.it.type === 'story'); if (e.owner && !e.story) assert.ok(e.it.at >= e.owner.start && e.it.at <= e.owner.start + e.owner.dur, `${k}: 매달린 자리가 부모 밖`); if (e.it.comp) assert.ok(app.lib.clips[e.it.comp]); } } void r;
  }
});
