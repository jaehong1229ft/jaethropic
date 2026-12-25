// 앱을 실제로 띄워 마우스와 키보드로 곡을 만들어 보는 시험.
//
//   준비   npm i -g playwright
//   리눅스 GARAK_ELECTRON=<electron 실행 파일> NODE_PATH=$(npm root -g) xvfb-run -a node --test tests/app.test.cjs
//   맥     GARAK_APP=/Applications/Garak.app/Contents/MacOS/Garak NODE_PATH=$(npm root -g) node --test tests/app.test.cjs
//   화면을 그림으로 남기려면 GARAK_SHOTS=<폴더>
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { driver, CMD } = require('./drive.cjs'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'garak-test-')), DATA = path.join(TMP, 'data');
let D; const via = k => (...a) => D[k](...a), [js, run, key, shot, click, drag, wait, answer] = ['js', 'run', 'key', 'shot', 'click', 'drag', 'wait', 'answer'].map(via);
const T = n => js(n => { const t = app.P.tracks.find(t => t.name === n); return t && JSON.parse(JSON.stringify(t)); }, n), names = () => js(() => app.P.tracks.filter(t => !['bus', 'master'].includes(t.kind)).map(t => t.name));
const row = n => js(n => app.arr.R.findIndex(r => r.t.name === n), n), fresh = async (kind = 'none') => { await js(async kind => { const m = await import('/app/ui/dialogs.js'); app.doc && (app.doc.savedAt = app.doc.history[app.doc.hi]); await m.build(app, kind, { name: '시험' }); for (const [k, v] of Object.entries({ bottom: '', snap: '1', library: false, sideR: '', view: 'tracks', global: false })) app.setPref(k, v); app.tool = 'pointer'; app.emit('tool'); app.arr.setZoom('x', 30); app.arr.x = 0; }, kind); await wait(250); };

test.before(async () => { D = await driver(); await D.launch(DATA); });
test.after(async () => { await D.end(); await D.sweep(TMP); });
test.afterEach(() => { const E = D.errors.splice(0); assert.deepEqual(E, [], '화면 코드에서 난 오류'); });

test('처음 화면에서 연습용 곡을 열고 재생한다', async () => {
  await shot('home'); assert.equal(await js(() => app.atHome), true); await D.page.locator('.demo').click(); await D.until(() => !app.atHome && app.P?.tracks.length > 5); await wait(300); assert.deepEqual(await names(), ['드럼', '베이스', '건반', '멜로디']);
  await key('Space'); await D.until(() => app.audio.playing && app.audio.beat > 1.5); const lv = await js(() => Math.max(...app.audio.level('master'))); assert.ok(lv > .01, '소리가 난다: ' + lv); await shot('play'); await key('Space'); await wait(200); assert.equal(await js(() => app.audio.playing), false);
  await key('Enter'); assert.equal(await js(() => app.audio.at), 0, 'Return은 처음으로 간다');
});
test('새 프로젝트를 대화상자로 만든다', async () => {
  const p = D.page; await key(`${CMD}+n`); await p.locator('.starts button', { hasText: '비트 만들기' }).click(); await p.locator('.dlg input').first().fill('내 비트'); await p.locator('.dfoot .pri').click(); await D.until(() => app.doc?.name === '내 비트'); await wait(400); assert.ok((await js(() => app.P.tracks.flatMap(t => t.regions).map(r => r.kind))).includes('steps')); await shot('beat');
});
test('연필로 조각을 만들고, 끌어 옮기고, 자르고, 되돌린다', async () => {
  await fresh(); await run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '피아노' }); await run('track.new', { kind: 'inst', patch: '핑거 베이스', name: '베이스' }); const r = await row('피아노');
  await D.page.mouse.dblclick(...await D.at(1, r, .7)); await wait(300); let t = await T('피아노'); assert.equal(t.regions.length, 1); assert.deepEqual([t.regions[0].b, t.regions[0].len], [0, 4], '한 마디짜리 조각이 생긴다');
  await drag([2, r, .7], [6, r, .7]); t = await T('피아노'); assert.equal(t.regions[0].b, 4, '한 마디 뒤로'); await drag([5, r, .7], [5, await row('베이스'), .7]); assert.equal((await T('베이스')).regions[0]?.b, 4, '아래 트랙으로'); await key(`${CMD}+z`); assert.equal((await T('피아노')).regions.length, 1);
  await drag([7.96, r, .8], [15.9, r, .8]); t = await T('피아노'); assert.equal(t.regions[0].len, 12, '끝을 끌어 늘린다'); await drag([15.96, r, .15], [27.9, r, .15]); t = await T('피아노'); assert.equal(t.regions[0].lp, 24, '위쪽 끝을 끌면 되풀이된다');
  await key(`${CMD}+z`); await js(() => app.audio.seek(8)); await key(`${CMD}+t`); t = await T('피아노'); assert.deepEqual(t.regions.map(r => [r.b, r.len]), [[4, 4], [8, 8]], '재생선에서 자른다'); await key(`${CMD}+z`); await key(`${CMD}+Shift+z`); assert.equal((await T('피아노')).regions.length, 2);
  await click(9, r, .7); await key('Backspace'); assert.equal((await T('피아노')).regions.length, 1); await shot('regions');
});
test('⌥로 끌어 복사하고, 복사해 붙인다', async () => {
  await fresh(); await run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '피아노' }); await run('region.new', { track: '피아노', at: '2:1', len: '1마디' }); await wait(200); const r = await row('피아노'), m = D.page.mouse, a = await D.at(5, r, .7), b = await D.at(13, r, .7); await click(5, r, .7); await D.page.keyboard.down('Alt'); await m.move(...a); await m.down(); await m.move((a[0] + b[0]) / 2, a[1], { steps: 4 }); await m.move(...b, { steps: 4 }); await m.up(); await D.page.keyboard.up('Alt'); await wait(200); let t = await T('피아노'); assert.deepEqual(t.regions.map(r => r.b).sort((x, y) => x - y), [4, 12]); assert.notEqual(t.regions[0].id, t.regions[1].id);
  await click(5, r, .7); await key(`${CMD}+c`); await js(() => app.audio.seek(20)); await key(`${CMD}+v`); t = await T('피아노'); assert.deepEqual(t.regions.map(r => r.b).sort((x, y) => x - y), [4, 12, 20]);
});
test('피아노 롤에서 음을 넣고, 옮기고, 세기를 바꾼다', async () => {
  await fresh(); await run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '피아노' }); await run('region.new', { track: '피아노', at: 0, len: 8 }); await js(() => { app.setPref('bottom', 'editor'); app.setPref('snap', '0.25'); }); await wait(500);
  const at = (b, p) => js(([b, p]) => { const R = app.roll, q = R.cv.getBoundingClientRect(); return [q.left + R.xOf(R.base + b), q.top + R.yOf(p) + R.zy / 2]; }, [b, p]), N = async () => (await T('피아노')).regions[0].notes.map(n => [n.p, +n.b.toFixed(3), +n.l.toFixed(3)]), m = D.page.mouse, mv = async (a, b) => { await m.move(...a); await m.down(); await m.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await m.move(...b, { steps: 4 }); await m.up(); await wait(150); };
  const mid = await js(() => app.roll.pAt(app.roll.cv.getBoundingClientRect().height / 2)); await m.dblclick(...await at(1.05, mid)); await wait(200); assert.equal((await N()).length, 1); assert.deepEqual((await N())[0].slice(0, 2), [mid, 1]);
  const n0 = (await N())[0]; await mv(await at(1.1, mid), await at(2.1, mid + 2)); assert.deepEqual((await N())[0].slice(0, 2), [mid + 2, 2], '한 박 뒤, 두 반음 위로'); const e = 2 + n0[2]; await mv(await at(e - .03, mid + 2), await at(e + .97, mid + 2)); assert.equal((await N())[0][2], n0[2] + 1, '끝을 끌면 길어진다'); await shot('roll');
  await key('ArrowUp'); assert.equal((await N())[0][0], mid + 3); await key('Shift+ArrowUp'); assert.equal((await N())[0][0], mid + 15); await key(`${CMD}+z`); await key('Backspace'); assert.equal((await N()).length, 0);
});
test('라이브러리에서 소리를 바꾸고, 효과를 걸고, 버스로 보낸다', async () => {
  const p = D.page; await js(() => { app.setPref('library', true); app.setPref('bottom', 'mixer'); }); await wait(300); await p.locator('.sfind input').fill('로파이'); await p.locator('.lrow', { hasText: '로파이 피아노' }).click(); await wait(400); assert.equal((await T('피아노')).patch, '로파이 피아노'); await p.locator('.sfind input').fill('');
  const cs = p.locator('.mix .cs').first(), n = (await T('피아노')).fx.length; await cs.locator('.slots.fxs .add').click(); await p.locator('.menupop .mi', { hasText: '공간' }).first().hover(); await wait(250); await shot('fxmenu'); await p.locator('.menupop').last().locator('.mi', { hasText: '딜레이' }).first().click(); await wait(400); assert.equal((await T('피아노')).fx.length, n + 1); assert.equal(await p.locator('.win').count(), 1, '건 효과의 창이 열린다'); await shot('fxwin'); await js(async () => (await import('/app/ui/fxwin.js')).closeWins());
  const s0 = (await T('피아노')).sends.length; if (await cs.locator('.sends .add').count()) { await cs.locator('.sends .add').click(); await p.locator('.menupop .mi').first().click(); await wait(200); assert.equal((await T('피아노')).sends.length, s0 + 1); }
  const f = await cs.locator('.fd1').boundingBox(), v = (await T('피아노')).vol, cap = await cs.locator('.cap1').boundingBox(); await p.mouse.move(cap.x + 12, cap.y + 13); await p.mouse.down(); await p.mouse.move(cap.x + 12, cap.y + 13 + f.height * .2, { steps: 5 }); await p.mouse.up(); await wait(200); assert.ok((await T('피아노')).vol < v - 2, '페이더를 내리면 작아진다'); await key(`${CMD}+z`); assert.equal((await T('피아노')).vol, v, '끌기 한 번은 되돌리기 한 번');
  await cs.locator('.msr .mu').click(); assert.equal((await T('피아노')).mute, true); await cs.locator('.msr .mu').click();
});
test('트랙 머리에서 이름을 바꾸고, 차례를 옮기고, 묶는다', async () => {
  const p = D.page; await fresh(); for (const n of ['하나', '둘', '셋']) await run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: n }); await wait(200); assert.deepEqual(await names(), ['하나', '둘', '셋']);
  await p.locator('.th .nm', { hasText: '둘' }).dblclick(); await p.keyboard.insertText('가운데'); await key('Enter'); assert.deepEqual(await names(), ['하나', '가운데', '셋']);
  const a = await p.locator('.th', { hasText: '셋' }).boundingBox(), b = await p.locator('.th', { hasText: '하나' }).boundingBox(); await p.mouse.move(a.x + 60, a.y + 8); await p.mouse.down(); await p.mouse.move(a.x + 60, b.y + 30, { steps: 4 }); await p.mouse.move(b.x + 60, b.y + 4, { steps: 6 }); await p.mouse.up(); await wait(200); assert.deepEqual(await names(), ['셋', '하나', '가운데']);
  await p.locator('.th .nm', { hasText: '하나' }).click(); await p.locator('.th .nm', { hasText: '가운데' }).click({ modifiers: ['Shift'] }); await key(`${CMD}+Shift+d`); await wait(200); const P = await js(() => app.P.tracks.map(t => [t.name, t.kind, t.in ? 1 : 0])); assert.ok(P.some(t => t[1] === 'stack')); assert.equal(P.filter(t => t[2]).length, 2); await p.locator('.fold').first().click(); await wait(200); assert.equal(await p.locator('.th').count(), 2, '접으면 안의 트랙이 숨는다'); await shot('stack');
});
test('이름 고치기: 치면 새 이름, 화살표면 이어 쓰기, 지우거나 Esc면 그대로', async () => {
  await fresh(); await run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '피아노' }); await wait(200); const p = D.page, open = async () => { await p.locator('.th .nm').first().dblclick(); await wait(120); }, now = async () => (await names())[0];
  await open(); await shot('rename'); await p.keyboard.type('기타'); await key('Enter'); assert.equal(await now(), '기타'); await open(); await key('ArrowRight'); await p.keyboard.type(' 2'); await key('Enter'); assert.equal(await now(), '기타 2'); await open(); await key('Home'); await p.keyboard.type('새 '); await key('Enter'); assert.equal(await now(), '새 기타 2');
  await open(); await key('Enter'); assert.equal(await now(), '새 기타 2'); await open(); await key('Backspace'); await key('Enter'); assert.equal(await now(), '새 기타 2'); await open(); await p.keyboard.type('버림'); await key('Escape'); assert.equal(await now(), '새 기타 2'); await open(); await key(CMD + '+a'); await p.keyboard.type('끝'); await key('Enter'); assert.equal(await now(), '끝');
  await open(); await p.locator('.inl').click(); await p.keyboard.type('!'); await key('Enter'); assert.equal((await now()).length, 2); assert.ok((await now()).includes('끝'));
});
test('눈금자: 재생선, 되풀이 구간, 화음, 구간 이름', async () => {
  const p = D.page; await fresh('band'); await js(() => { app.setPref('global', true); app.arr.setZoom('x', 40); app.arr.x = 0; app.arr.draw(); }); await wait(300); const R = await p.locator('.rul').boundingBox(); await p.mouse.click(R.x + 8 * 40, R.y + 26); await wait(200); assert.equal(await js(() => app.audio.at), 8); await p.mouse.move(R.x + 17 * 40, R.y + 8); await p.mouse.down(); await p.mouse.move(R.x + 23.9 * 40, R.y + 8, { steps: 6 }); await p.mouse.up(); await wait(200); const cy = await js(() => app.P.cycle); assert.ok(cy.on && cy.b === 24 && cy.b > cy.a, JSON.stringify(cy)); await p.mouse.move(R.x + 20 * 40, R.y + 8); await p.mouse.down(); await p.mouse.move(R.x + 12 * 40, R.y + 8, { steps: 6 }); await p.mouse.up(); await wait(200); assert.equal(await js(() => app.P.cycle.b), 16, '있는 구간을 끌면 통째로 옮겨진다'); await key('c'); assert.equal(await js(() => app.P.cycle.on), false);
  await js(() => app.run('song.chordsClear')); await wait(150); await p.mouse.dblclick(R.x + 20, R.y + 34 + 30); await p.locator('.gpop input').fill('Am7 | F | C G | %'); await key('Enter'); await wait(300); assert.deepEqual(await js(() => app.P.chords.map(c => [c.b, c.len])), [[0, 4], [4, 4], [8, 2], [10, 6]], '%는 앞 화음을 이어 간다'); await p.mouse.dblclick(R.x + 200, R.y + 34 + 10); await p.locator('.gpop .btn', { hasText: '후렴' }).first().click(); await wait(200); assert.equal(await js(() => app.P.markers.at(-1).name), '후렴'); await shot('ruler');
});
test('스텝과 라이브 루프를 눌러 비트를 만든다', async () => {
  const p = D.page; await fresh('beat'); await js(() => { const t = app.P.tracks.find(t => t.regions.some(r => r.kind === 'steps')), r = t.regions.find(r => r.kind === 'steps'); app.pick({ tracks: [t.id], regions: [r.id], edit: r.id }); app.setPref('bottom', 'editor'); }); await wait(400); const on = () => js(() => app.region.r.steps.rows[0].on.filter(Boolean).length), n = await on(); await p.locator('.stline').first().locator('.stp:not(.on)').first().click(); await wait(150); assert.equal(await on(), n + 1); await p.locator('.stline').first().locator('.stp.on').first().click(); await wait(150); assert.equal(await on(), n); await shot('steps');
  await js(() => { app.setPref('bottom', ''); app.setPref('view', 'live'); app.setPref('sideR', 'loops'); }); await wait(300); const tr = await js(() => app.P.tracks[0].name); await run('cell.put', { track: tr, scene: '1', loop: await js(async () => (await import('/app/music/loops.js')).LOOPS[0].name) }); await wait(300); await p.locator('.cell.full').first().click(); await D.until(() => app.audio.playing && Object.keys(app.audio.playCell || {}).length > 0); await wait(400); await shot('live'); assert.equal(await p.locator('.cell.play').count(), 1); await key('Space'); await js(() => app.setPref('view', 'tracks'));
});
test('장면을 재생하는 채로 프로젝트를 닫고 새로 열어도 화면이 계속 움직인다', async () => {
  await fresh(); await js(async () => { const m = await import('/app/ui/dialogs.js'); app.doc.savedAt = app.doc.history[app.doc.hi]; await m.build(app, 'live', { name: '라이브' }); await app.run('cell.launch', { scene: app.P.scenes[0].id }, { quiet: true }); }); await D.until(() => document.querySelector('.cell.play .ring')); await js(() => { app.doc.savedAt = app.doc.history[app.doc.hi]; return app.home(true); }); await wait(300); await fresh('band'); const a = await js(() => app.frame); await wait(400); assert.ok(await js(() => app.frame) > a + 5);
  await js(() => app.audio.play(0)); await D.until(() => app.audio.beat > .5); await js(() => app.audio.stop());
});
test('장면은 재생선이 어디에 있든 바로, 모든 트랙이 함께 시작한다', async () => {
  const live = () => js(async () => { const m = await import('/app/ui/dialogs.js'); app.doc.savedAt = app.doc.history[app.doc.hi]; await m.build(app, 'live', { name: '라이브' }); }), on = () => js(() => Object.keys(app.audio.playCell).length);
  await live(); await js(() => app.audio.seek(24)); await live(); assert.equal(await js(() => app.audio.at), 0, '새 프로젝트는 처음부터');
  // 재생하라는 말과 칸을 바꾸라는 말 사이에 소리 엔진이 한 번 도는 경우를 만든다. 곡의 끝 뒤에서는 재생이 바로 멈추고, 앞에서는 한 마디 늦게 시작했다
  await js(() => { const p = app.audio.node.port, f = p.postMessage.bind(p); p.postMessage = m => { if (Array.isArray(m) && m[0]?.do === 'cell') setTimeout(() => f(m), 40); else f(m); }; });
  for (const at of [0, 24]) { await js(at => app.audio.seek(at), at); await run('cell.launch', { scene: '1' }); await wait(500); assert.equal(await on(), 4, '재생선 ' + at + '에서 네 트랙'); assert.equal(await js(() => app.audio.playing), true); await js(() => app.audio.stop()); await wait(150); assert.equal(await on(), 0); }
  // 멈추자마자 다시 재생하면, 앞 재생이 멈췄다는 소식이 뒤늦게 와도 재생 중으로 남는다
  await js(() => { delete app.audio.node.port.postMessage; app.audio.play(0); }); await wait(300); await js(() => { app.audio.stop(); app.audio.play(0); }); await wait(300); assert.equal(await js(() => app.audio.playing), true, '다시 재생한 것이 이긴다'); await js(() => app.audio.stop());
});
test('연주자가 화음 트랙을 따라 치고, 음으로 바꿀 수 있다', async () => {
  const p = D.page; await fresh('band'); await run('song.chords', { text: 'C | F | G | Am' }); await js(() => { const t = app.P.tracks.find(t => t.regions[0]?.player?.role === 'bass'); app.pick({ tracks: [t.id], regions: [t.regions[0].id], edit: t.regions[0].id }); app.setPref('bottom', 'editor'); }); await wait(400); await shot('player'); const xy = await p.locator('.xy').boundingBox(); await p.mouse.click(xy.x + xy.width * .9, xy.y + xy.height * .1); await wait(200); assert.deepEqual(await js(() => { const p = app.region.r.player; return [p.cx > 80, p.ld > 80]; }), [true, true]);
  await run('region.toMidi', {}); await wait(200); const N = await js(() => app.region.r.notes.filter(n => n.b % 16 < .2).map(n => n.p % 12)); assert.ok(N.length && N.every(p => p === 0), '첫 마디 첫 음은 C: ' + N);
});
test('오토메이션 선을 마우스로 그리고, 재생하면 소리 크기가 따라간다', async () => {
  await fresh(); await run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '피' }); await run('midi.write', { track: '피', at: '1:1', len: 8, notes: Array.from({ length: 16 }, (_, i) => ['C4', i / 2, .5, 110]) }); await js(() => { app.arr.setZoom('y', 90); app.setPref('autoOn', true); }); await wait(200); const i = await row('피');
  await click(0, i, .12); await click(4, i, .12); await click(8, i, .9); await wait(150); let pts = (await T('피')).auto.vol.pts; assert.deepEqual(pts.map(p => p.b), [0, 4, 8]); assert.ok(pts[0].v > -8 && pts[2].v < -30, JSON.stringify(pts)); await drag([4, i, .12], [6, i, .12]); pts = (await T('피')).auto.vol.pts; assert.deepEqual(pts.map(p => p.b), [0, 6, 8]); await shot('auto');
  await js(() => app.audio.play(0)); const lv = async b => { await D.until(b => app.audio.beat > b, b); return js(() => new Promise(ok => { let m = 0, n = 0; const t = setInterval(() => { m = Math.max(m, ...app.audio.level('master')); if (++n > 14) { clearInterval(t); ok(m); } }, 25); })); }; const a = await lv(2), b = await lv(7.9); await js(() => { app.audio.stop(); app.setPref('autoOn', false); }); assert.ok(b < a * .35, `앞 ${a} 뒤 ${b}`);
});
test('저장하고, 닫고, 다시 열면 그대로다', async () => {
  await fresh('band'); const f = path.join(TMP, '한글 이름.garak'); await answer('save', [f]); const was = await js(() => JSON.stringify(app.P.tracks.map(t => [t.name, t.patch, t.vol, t.regions.length]))); await key(`${CMD}+s`); await D.until(() => app.doc.file && !app.doc.dirty); assert.ok(fs.statSync(path.join(f, 'project.json')).size > 500); await js(() => app.home(true)); await wait(400); assert.equal(await js(() => app.atHome), true); await shot('home2'); assert.equal(await D.page.locator('.recents .card').count(), 1); await D.page.locator('.recents .card').click(); await D.until(() => !app.atHome && app.P); assert.equal(await js(() => JSON.stringify(app.P.tracks.map(t => [t.name, t.patch, t.vol, t.regions.length]))), was);
});
test('저장하지 않고 꺼져도 자동 보관본에서 되살린다', async () => {
  await fresh('band'); await run('track.new', { kind: 'inst', patch: '오르골', name: '잃을 뻔한 트랙' }); await wait(1900); await D.quit(); await D.launch(DATA); await wait(800); assert.ok(await D.page.locator('.card.warn').count() >= 1, '되살릴 작업이 보인다'); await shot('rescue'); await D.page.locator('.card.warn .btn', { hasText: '되살리기' }).first().click(); await D.until(() => !app.atHome && app.P); assert.ok((await names()).includes('잃을 뻔한 트랙'));
});
