// AI가 부르는 편집 도구: 틀린 명령은 하나도 실행하지 않는다, 앞 명령이 만든 것을 $번호로 가리킨다, 사용자가 다른 타임라인을 열었으면 고치지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { runTool } from '../app/ai/tools.js';
import { manual, TOOLS } from '../app/ai/manual.js';
import { describe } from '../app/ai/look.js';
import { COMMANDS, Ctx } from '../app/commands.js';
import { SEC } from '../app/model/time.js';
import { durOf } from '../app/model/doc.js';
import { setup } from './stub.mjs';

const sec = t => Math.round(t / SEC * 1000) / 1000, line = app => app.S.spine.map(i => i.name + sec(durOf(i))).join(' ');
async function ready() {
  const app = await setup(); Object.assign(app, { tasks: new Map(), holds: new Map(), glow: [], mark(who, ids) { this.glow = [who, ...ids]; }, show: { kind: 'tl' }, bhead: new Map(), player: null, scan: { wave: () => null }, ctx(by) { return new Ctx(this, by); } }); app.prefs.ai = { ask: false, see: true }; Object.defineProperty(app, 'end', { get() { return this.L ? this.L.end : 0; } }); Object.defineProperty(app, 'fd', { get() { return this.S.fd; } });
  await app.run('edit.append', { clips: [app.C[0], app.C[1]] }); const turn = { doc: app.doc, view: app.view.id, gather() {} };
  const use = async (name, input, o = {}) => { const part = { lines: [], state: 'run' }, r = await runTool(app, { who: 'claude', turn, name, input, part, bump() {}, allow: async () => false, saw() { turn.view = app.view?.id || null; }, ...o }); return { ...r, text: r.content.map(c => c.text || '').join('\n'), part }; }; return { app, turn, use, edit: (...commands) => use('edit', { commands }) };
}

test('앞 명령이 만든 것을 $번호로 가리킨다', async () => {
  const { app, edit } = await ready(), I = app.S.spine.map(i => i.id); let r = await edit({ id: 'title.add', params: { kind: 'basic', text: '하나', at: 1, dur: 2 } }, { id: 'title.set', params: { items: ['$1'], text: '둘' } }, { id: 'fx.add', params: { items: [I[0]], kind: 'gauss' } }, { id: 'fx.set', params: { fx: '$3', off: true } }, { id: 'trans.add', params: { items: [I[1]], where: 'start', kind: 'dissolve' } }, { id: 'trans.set', params: { trans: '$5', dur: 2 } }, { id: 'mark.add', params: { item: I[0], at: 1, name: '여기' } });
  assert.ok(!r.error, r.text); assert.equal(app.L.all.find(e => e.it.type === 'title').it.p.t, '둘'); assert.equal(app.S.spine[0].fx[0].off, 1); assert.equal(sec(app.S.spine[1].tin.dur), 2); assert.match(r.text, /고친 클립의 지금 모습/); assert.equal(app.glow[0], 'claude');
  r = await edit({ id: 'clip.keyword', params: { clips: [app.C[0]], word: '낮' } }, { id: 'edit.append', params: { clips: ['$1'] } }); assert.ok(r.part.lines.length === 2 || r.error, r.text);
});
test('하나라도 틀리면 아무것도 하지 않는다', async () => {
  const { app, edit } = await ready(), was = app.doc.state; for (const [c, why] of [[{ id: 'nope' }, /명령은 없습니다/], [{ id: 'edit.blade', params: { at: 1, banana: 2 } }, /banana/], [{ id: 'sound.set', params: { items: ['x'], vol: '크게' } }, /vol/], [{ id: 'edit.trim', params: {} }, /item/]]) { const r = await edit({ id: 'edit.blade', params: { at: 3 } }, c); assert.ok(r.error); assert.match(r.text, why); assert.match(r.text, /아무 명령도 실행하지 않았습니다/); } assert.equal(app.doc.state, was);
});
test('가운데서 실패하면 앞의 것은 남고 뒤는 하지 않는다', async () => {
  const { app, edit } = await ready(), r = await edit({ id: 'edit.blade', params: { at: 3 } }, { id: 'edit.blade', params: { at: 500 } }, { id: 'edit.blade', params: { at: 5 } }); assert.ok(r.error); assert.equal(line(app), '가3 가7 나8'); assert.match(r.text, /2\. edit\.blade 실패/); assert.match(r.text, /3번째부터는 실행하지 않았습니다/);
});
test('사용자가 다른 프로젝트를 열었으면 고치지 않는다', async () => {
  const { app, edit, use } = await ready(), was = app.view, id = app.S.spine[0].id; await app.run('project.new', { name: '둘째' }); let r = await edit({ id: 'sound.set', params: { items: [id], vol: -3 } }); assert.ok(r.error); assert.match(r.text, /둘째.*열었습니다/); r = await use('get_project', {}); assert.match(r.text, /둘째/); r = await edit({ id: 'edit.append', params: { clips: [app.C[2]] } }); assert.ok(!r.error, r.text); assert.equal(line(app), '다6'); app.view = was; assert.equal(line(app), '가10 나8');
});
test('AI가 스스로 만든 프로젝트에는 이어서 넣을 수 있다', async () => { const { app, edit } = await ready(), r = await edit({ id: 'project.new', params: { name: '하이라이트' } }, { id: 'edit.append', params: { clips: [app.C[0]], from: 2, to: 4 } }); assert.ok(!r.error, r.text); assert.equal(app.S.name, '하이라이트'); assert.equal(line(app), '가2'); });
test('묻고 실행하기에서 거절하면 하지 않는다', async () => { const { app, use } = await ready(); app.prefs.ai.ask = true; const r = await use('edit', { commands: [{ id: 'edit.blade', params: { at: 3 } }] }); assert.ok(r.error); assert.equal(r.part.state, 'no'); assert.equal(line(app), '가10 나8'); const g = await use('edit', { commands: [{ id: 'play.go', params: { at: 2 } }] }); assert.ok(!g.error, g.text); assert.equal(sec(app.now), 2); });
test('그림 보내기를 끄면 장면과 화면을 볼 수 없다', async () => { const { app, use } = await ready(); app.prefs.ai.see = false; for (const n of ['see_frames', 'see_screen', 'use_screen']) { const r = await use(n, {}); assert.ok(r.error); assert.match(r.text, /그림을 보내지 않도록/); } });
test('AI에게 주는 글: 번호와 자리가 실제와 같다', async () => {
  const { app } = await ready(); await app.run('title.add', { kind: 'basic', text: '제목 "하나"\n둘째 줄', at: 1, dur: 2 }); const t = describe(app, app.doc, 'claude', {}); for (const e of app.L.all) assert.ok(t.includes(e.it.id), e.it.id); for (const c of app.C) assert.ok(t.includes(c), c); assert.match(t, /1280×720/); assert.ok(t.length < 6000, String(t.length));
  const m = manual('Claude'); for (const [id, C] of Object.entries(COMMANDS)) if (C.ai !== false) assert.ok(m.includes(id), id + '가 설명서에 없습니다'); assert.deepEqual(TOOLS.map(t => t.name), ['get_project', 'see_frames', 'listen', 'edit', 'see_screen', 'use_screen']);
});
