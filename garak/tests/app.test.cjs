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
  const r = await row('피아노'), m = D.page.mouse, a = await D.at(5, r, .7), b = await D.at(13, r, .7); await click(5, r, .7); await D.page.keyboard.down('Alt'); await m.move(...a); await m.down(); await m.move((a[0] + b[0]) / 2, a[1], { steps: 4 }); await m.move(...b, { steps: 4 }); await m.up(); await D.page.keyboard.up('Alt'); await wait(200); let t = await T('피아노'); assert.deepEqual(t.regions.map(r => r.b).sort((x, y) => x - y), [4, 12]); assert.notEqual(t.regions[0].id, t.regions[1].id);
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
test('눈금자: 재생선, 되풀이 구간, 화음, 구간 이름', async () => {
  const p = D.page; await fresh('band'); await js(() => { app.setPref('global', true); app.arr.setZoom('x', 40); app.arr.x = 0; app.arr.draw(); }); await wait(300); const R = await p.locator('.rul').boundingBox(); await p.mouse.click(R.x + 8 * 40, R.y + 26); await wait(200); assert.equal(await js(() => app.audio.at), 8); await p.mouse.move(R.x + 17 * 40, R.y + 8); await p.mouse.down(); await p.mouse.move(R.x + 23.9 * 40, R.y + 8, { steps: 6 }); await p.mouse.up(); await wait(200); const cy = await js(() => app.P.cycle); assert.ok(cy.on && cy.b === 24 && cy.b > cy.a, JSON.stringify(cy)); await p.mouse.move(R.x + 20 * 40, R.y + 8); await p.mouse.down(); await p.mouse.move(R.x + 12 * 40, R.y + 8, { steps: 6 }); await p.mouse.up(); await wait(200); assert.equal(await js(() => app.P.cycle.b), 16, '있는 구간을 끌면 통째로 옮겨진다'); await key('c'); assert.equal(await js(() => app.P.cycle.on), false);
  await js(() => app.run('song.chordsClear')); await wait(150); await p.mouse.dblclick(R.x + 20, R.y + 34 + 30); await p.locator('.gpop input').fill('Am7 | F | C G | %'); await key('Enter'); await wait(300); assert.deepEqual(await js(() => app.P.chords.map(c => [c.b, c.len])), [[0, 4], [4, 4], [8, 2], [10, 6]], '%는 앞 화음을 이어 간다'); await p.mouse.dblclick(R.x + 200, R.y + 34 + 10); await p.locator('.gpop .btn', { hasText: '후렴' }).first().click(); await wait(200); assert.equal(await js(() => app.P.markers.at(-1).name), '후렴'); await shot('ruler');
});
test('스텝과 라이브 루프를 눌러 비트를 만든다', async () => {
  const p = D.page; await fresh('beat'); await js(() => { const t = app.P.tracks.find(t => t.regions.some(r => r.kind === 'steps')), r = t.regions.find(r => r.kind === 'steps'); app.pick({ tracks: [t.id], regions: [r.id], edit: r.id }); app.setPref('bottom', 'editor'); }); await wait(400); const on = () => js(() => app.region.r.steps.rows[0].on.filter(Boolean).length), n = await on(); await p.locator('.stline').first().locator('.stp:not(.on)').first().click(); await wait(150); assert.equal(await on(), n + 1); await p.locator('.stline').first().locator('.stp.on').first().click(); await wait(150); assert.equal(await on(), n); await shot('steps');
  await js(() => { app.setPref('bottom', ''); app.setPref('view', 'live'); app.setPref('sideR', 'loops'); }); await wait(300); const tr = await js(() => app.P.tracks[0].name); await run('cell.put', { track: tr, scene: '1', loop: await js(async () => (await import('/app/music/loops.js')).LOOPS[0].name) }); await wait(300); await p.locator('.cell.full').first().click(); await D.until(() => app.audio.playing && Object.keys(app.audio.playCell || {}).length > 0); await wait(400); await shot('live'); assert.equal(await p.locator('.cell.play').count(), 1); await key('Space'); await js(() => app.setPref('view', 'tracks'));
});
test('연주자가 화음 트랙을 따라 치고, 음으로 바꿀 수 있다', async () => {
  const p = D.page; await fresh('band'); await run('song.chords', { text: 'C | F | G | Am' }); await js(() => { const t = app.P.tracks.find(t => t.regions[0]?.player?.role === 'bass'); app.pick({ tracks: [t.id], regions: [t.regions[0].id], edit: t.regions[0].id }); app.setPref('bottom', 'editor'); }); await wait(400); await shot('player'); const xy = await p.locator('.xy').boundingBox(); await p.mouse.click(xy.x + xy.width * .9, xy.y + xy.height * .1); await wait(200); assert.deepEqual(await js(() => { const p = app.region.r.player; return [p.cx > 80, p.ld > 80]; }), [true, true]);
  await run('region.toMidi', {}); await wait(200); const N = await js(() => app.region.r.notes.filter(n => n.b % 16 < .2).map(n => n.p % 12)); assert.ok(N.length && N.every(p => p === 0), '첫 마디 첫 음은 C: ' + N);
});
test('저장하고, 닫고, 다시 열면 그대로다', async () => {
  const f = path.join(TMP, '한글 이름.garak'); await answer('save', [f]); const was = await js(() => JSON.stringify(app.P.tracks.map(t => [t.name, t.patch, t.vol, t.regions.length]))); await key(`${CMD}+s`); await D.until(() => app.doc.file && !app.doc.dirty); assert.ok(fs.existsSync(f)); assert.ok(fs.statSync(f).size > 500); await js(() => app.home(true)); await wait(400); assert.equal(await js(() => app.atHome), true); await shot('home2'); assert.equal(await D.page.locator('.recents .card').count(), 1); await D.page.locator('.recents .card').click(); await D.until(() => !app.atHome && app.P); assert.equal(await js(() => JSON.stringify(app.P.tracks.map(t => [t.name, t.patch, t.vol, t.regions.length]))), was);
});
test('저장하지 않고 꺼져도 자동 보관본에서 되살린다', async () => {
  await run('track.new', { kind: 'inst', patch: '오르골', name: '잃을 뻔한 트랙' }); await wait(1900); await D.quit(); await D.launch(DATA); await wait(800); assert.ok(await D.page.locator('.card.warn').count() >= 1, '되살릴 작업이 보인다'); await shot('rescue'); await D.page.locator('.card.warn .btn', { hasText: '되살리기' }).first().click(); await D.until(() => !app.atHome && app.P); assert.ok((await names()).includes('잃을 뻔한 트랙'));
});
