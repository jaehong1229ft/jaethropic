// 앱을 실제로 띄워 마우스와 키보드로 써 보는 시험. Claude와 GPT는 이 컴퓨터 안의 가짜 서버가 대신한다(요금이 나가지 않는다).
//
//   준비   npm i -g playwright
//   리눅스 GYEOP_ELECTRON=<electron 실행 파일> NODE_PATH=$(npm root -g) xvfb-run -a node --test tests/app.test.cjs
//   맥     GYEOP_APP=/Applications/Gyeop.app/Contents/MacOS/Gyeop NODE_PATH=$(npm root -g) node --test tests/app.test.cjs
//   화면을 그림으로 남기려면 GYEOP_SHOTS=<폴더>
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const { driver, order, ROOT, MAC, CMD } = require('./drive.cjs'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeop-test-')), DATA = path.join(TMP, 'data');
let D; const via = k => (...a) => D[k](...a), [js, run, key, shot, click, drag, wait, layers, pixel, answer, openFiles, talk] = ['js', 'run', 'key', 'shot', 'click', 'drag', 'wait', 'layers', 'pixel', 'answer', 'openFiles', 'talk'].map(via);

test.before(async () => { D = await driver(); await D.launch(DATA); });
test.after(async () => { await D.end(); await D.sweep(TMP); });

test('처음 화면에서 연습용 그림을 연다', async () => {
  await shot('home'); assert.equal(await js(() => gyeop.atHome), true); await run('app.sample'); await wait(500); const L = await layers(); assert.ok(L.length >= 8); assert.ok(L.some(l => l.type === 'text')); await shot('sample');
});
test('붓으로 그리고 되돌린다', async () => {
  await run('layer.new'); await key('b'); const a = await pixel(400, 300); await drag([300, 300], [500, 300]); const b = await pixel(400, 300); assert.notDeepEqual(a, b); await key(`${CMD}+z`); assert.deepEqual(await pixel(400, 300), a); await key(`${CMD}+Shift+z`); assert.deepEqual(await pixel(400, 300), b);
});
test('한글을 조합하며 쓴다', async () => {
  const cdp = await D.page.context().newCDPSession(D.page); await key('t'); await click(700, 240); for (const t of ['ㄱ', '겨', '겹']) { await cdp.send('Input.imeSetComposition', { text: t, selectionStart: 1, selectionEnd: 1 }); await wait(80); } await cdp.send('Input.insertText', { text: '겹' }); await D.page.keyboard.type(' 사진'); await key('Escape'); assert.ok((await layers()).some(l => l.type === 'text' && l.text === '겹 사진'));
});
test('맥 입력기가 갈라 놓은 첫 글자를 다시 모은다', async () => {
  // 까닭은 app/ui/hangul.js에 있다. 조합하지 않고 그냥 들어온 글자 뒤에 조합한 글자가 이어지는 것을 흉내 낸다
  const cdp = await D.page.context().newCDPSession(D.page), plain = (t, n) => js(([t, n]) => { const a = document.activeElement; a.setSelectionRange(a.selectionStart - n, a.selectionStart); document.execCommand('insertText', false, t); }, [t, n]), out = [];
  await run('file.new', { w: 900, h: 600 }); await key('t');
  for (const [i, [first, ...words]] of [['ㅎ하', 'ㄴ', 'ㄱ그글'], ['ㅎ', 'ㅏ', 'ㄴ', 'ㄱ그글'], ['ㄱ가', 'ㅂ', 'ㅅ', 'ㄷ도'], ['ㅎ하', 'ㄴ나', 'ㄷ도'], ['ㅋ', 'ㅋ']].entries()) {
    await click(80, 90 + i * 100); for (const [k, t] of [...first].entries()) await plain(t, k); for (const w of words) { for (const t of w) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: 1, selectionEnd: 1 }); await cdp.send('Input.insertText', { text: w.at(-1) }); }
    const n = await js(() => document.activeElement.value.length); await key('Escape'); out.push([(await layers()).at(-1).text, n]);
  }
  assert.deepEqual(out, [['한글', 3], ['한글', 4], ['값도', 4], ['하나도', 3], ['ㅋㅋ', 2]], '치는 동안에는 글자 수가 그대로이고, 끝내면 완성형이 된다'); await js(() => { gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('레이어 이름을 고치고, 있던 글을 눌러 이어 쓴다', async () => {
  await run('file.new', { w: 900, h: 600 }); await key('t'); await click(80, 90); await D.page.keyboard.insertText('한글'); await key('Escape'); await click(80, 300); await D.page.keyboard.insertText('둘째'); await key('Escape');
  const nm = D.page.locator('.lr .nm').first(), ren = D.page.locator('input.rename'); await nm.dblclick(); await ren.waitFor(); await wait(60); assert.deepEqual(await js(() => { const a = document.activeElement; return [a.className, a.value, a.selectionStart, a.selectionEnd]; }), ['num rename', '둘째', 0, 2], '두 번 누르면 이름 칸이 열리고 모두 골라진다');
  await D.page.keyboard.insertText('제목'); await key('Enter'); assert.equal((await layers()).at(-1).name, '제목'); await nm.click(); await key('F2'); await wait(60); await D.page.keyboard.insertText('버릴 이름'); await key('Escape'); assert.equal((await layers()).at(-1).name, '제목');
  // 고르지 않은 글의 획 사이를 눌러도 그 글이 열리고, End는 줄 끝으로 간다
  await click(92, 82); await key('End'); await D.page.keyboard.insertText(' 뒤'); await key('Escape'); assert.deepEqual((await layers()).filter(l => l.type === 'text').map(l => l.text), ['한글 뒤', '둘째']);
  await D.page.locator('.lr .tw').first().click({ modifiers: [CMD] }); assert.ok(await js(() => !!gyeop.doc.state.sel), '⌘를 누르고 작은 그림을 누르면 모양대로 선택한다'); await js(() => { gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('레이어를 끌어 옮기고, 캔버스에서 오른쪽을 눌러 쓴다', async () => {
  const p = D.page, m = p.mouse, names = async () => (await layers()).map(l => l.name), act = () => js(() => gyeop.doc.state.active.map(i => gyeop.doc.layer(i).name)), row = async n => p.locator(`.lr[data-id="${(await layers()).find(l => l.name === n).id}"] .nm`), menu = async (x, y) => { await m.click(...await D.at(x, y), { button: 'right' }); await wait(200); return p.locator('.menupop .ml').allTextContents(); }, choose = async t => { await p.locator('.menupop .mi').filter({ hasText: t }).first().click(); await wait(200); };
  await run('file.new', { w: 300, h: 200 }); await run('file.new', { w: 600, h: 400 }); for (const [n, x] of [['가', 40], ['나', 100], ['다', 160]]) await run('layer.shape', { kind: 'rect', x, y: 40, w: 100, h: 100, fill: '#88aacc', name: n });
  await (await row('다')).click(); await (await row('가')).click({ modifiers: ['Shift'] }); assert.deepEqual((await act()).sort(), ['가', '나', '다'], '이미 고른 레이어에서 ⇧로 이어 고른다');
  const box = async n => (await row(n)).boundingBox(); await (await row('나')).click(); const a = await box('나'), b = await box('다'); await m.move(a.x + 6, a.y + 6); await p.keyboard.down('Alt'); await m.down(); await m.move(a.x + 6, (a.y + b.y) / 2, { steps: 4 }); await m.move(a.x + 6, b.y - 8, { steps: 6 }); await m.up(); await p.keyboard.up('Alt'); await wait(200);
  assert.deepEqual(await names(), ['배경', '가', '나', '다', '나 복사본'], '⌥를 누르고 끌면 복제된다'); await key(`${CMD}+z`); assert.deepEqual(await names(), ['배경', '가', '나', '다'], '한 번에 되돌아간다');
  await js(() => gyeop.setTool('move')); assert.deepEqual((await menu(170, 90)).slice(0, 3), ['다', '나', '배경'], '누른 자리에 겹쳐 있는 레이어가 위에서부터 나온다'); await choose('나'); assert.deepEqual(await act(), ['나']);
  await js(() => gyeop.setTool('select')); assert.equal((await menu(500, 300))[0], '모두 선택'); await choose('모두 선택'); assert.equal((await menu(500, 300))[0], '선택 해제'); await choose('선택 해제'); assert.equal(await js(() => gyeop.doc.state.sel), null);
  await js(() => gyeop.setTool('crop')); await menu(300, 200); await choose('1:1'); assert.ok((await menu(300, 200)).includes('자르기')); await choose('자르기'); assert.deepEqual(await js(() => [gyeop.doc.state.w, gyeop.doc.state.h]), [400, 400]); await js(() => gyeop.setOpt({ ratio: 'free' }, 'crop'));
  await js(() => gyeop.setTool('brush')); await menu(200, 200); assert.equal(await p.locator('.brushpop').count(), 1, '붓은 붓 설정이 열린다'); await key('Escape');
  const n = await js(() => gyeop.docs.length); await p.locator('.dt').nth(n - 2).locator('.dx').click(); await wait(200); assert.equal(await p.locator('.dt').count(), n - 1, '보고 있지 않은 탭도 닫으면 사라진다'); await js(() => { gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('선택하고 자유 변형으로 옮긴다', async () => {
  await key('v'); const id = (await layers()).find(l => l.name === '열기구').id; await run('layer.select', { layers: [id] }); const box = () => js(id => { const b = gyeop.comp.bounds(gyeop.doc.layer(id)); return [b.x, b.y].map(Math.round); }, id), a = await box(); await key(`${CMD}+t`); const m = await js(() => ({ ...gyeop.modal.box })); await drag([m.x + m.w / 2 + 20, m.y + m.h / 2 + 20], [m.x + m.w / 2 + 120, m.y + m.h / 2 + 60]); await key('Enter'); const b = await box(); assert.ok(Math.abs(b[0] - a[0] - 100) <= 12 && Math.abs(b[1] - a[1] - 40) <= 12, JSON.stringify([a, b]));
});
test('물체를 알아보고 고른다', { skip: !fs.existsSync(path.join(ROOT, 'app/vendor/vision/magic_touch.tflite')) }, async () => {
  await js(() => gyeop.setTool('object')); const m = await js(() => { const l = gyeop.doc.state.layers.find(l => l.name === '열기구'), b = gyeop.comp.bounds(l); return [b.x + b.w / 2, b.y + b.h * .35]; }); await click(...m); await D.page.waitForFunction(() => gyeop.doc.state.sel, null, { timeout: 20000 }); const s = await js(() => { const b = gyeop.doc.state.sel.b, l = gyeop.doc.state.layers.find(l => l.name === '열기구'), k = gyeop.comp.bounds(l); return { s: [b.x, b.y, b.w, b.h], k: [k.x, k.y, k.w, k.h] }; }); await shot('object'); assert.ok(s.s[2] > s.k[2] * .7 && s.s[2] < s.k[2] * 1.4, JSON.stringify(s)); await key(`${CMD}+d`);
});
test('저장하고, 닫고, 다시 연다', async () => {
  const f = path.join(TMP, '시험.gyeop'), n = (await layers()).length; await answer('save', [f]); await run('file.save'); assert.ok(fs.statSync(f).size > 5000); assert.equal(await js(() => gyeop.doc.dirty), false); await run('file.close'); await wait(300); await openFiles(f); const L = await layers(); assert.equal(L.length, n); assert.ok(L.some(l => l.text === '겹 사진'));
});
test('PNG, JPEG, WebP, TIFF, PDF, PSD로 내보낸다', async () => {
  const HEAD = { png: '\x89PNG', jpeg: '\xff\xd8\xff', webp: 'RIFF', tiff: 'II*', pdf: '%PDF', psd: '8BPS' };
  for (const [t, h] of Object.entries(HEAD)) { const f = path.join(TMP, 'out.' + t); await answer('save', [f]); await js(async t => { const { exportFile } = await import('/app/files.js'); await exportFile(gyeop, gyeop.doc, { type: t, quality: .9, scale: 1, sel: false, name: 'out' }); }, t); assert.equal(fs.readFileSync(f).subarray(0, h.length).toString('latin1'), h, t); }
  const n = (await layers()).length; await openFiles(path.join(TMP, 'out.psd')); assert.equal((await layers()).length, n); await run('file.close');
});
test('아이폰 사진(HEIC)을 연다', { skip: !MAC }, async () => {
  const f = path.join(TMP, 'iphone.heic'); execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', path.join(TMP, 'out.png'), '--out', f], { stdio: 'ignore' }); await openFiles(f); const s = await js(() => [gyeop.doc.name, gyeop.doc.state.w, gyeop.doc.state.h]); assert.deepEqual(s, ['iphone', 1600, 1070]); await run('file.close');
});
test('사용자가 고르지 않은 파일에는 손대지 못한다', async () => {
  const f = path.join(TMP, 'secret.txt'); fs.writeFileSync(f, 'x'); const r = await js(async f => { const t = async g => { try { await g(); return '됨'; } catch (e) { return '막힘'; } }; return [await t(() => gy.read(f)), await t(() => gy.write(f, new Uint8Array(3))), ...await Promise.all(['app://gyeop/main/main.js', 'app://gyeop/app/..%2f..%2f..%2fetc/hosts'].map(u => fetch(u).then(r => r.status)))]; }, f); assert.deepEqual(r, ['막힘', '막힘', 404, 404]); assert.equal(fs.readFileSync(f, 'utf8'), 'x');
});
test('한 일을 녹화해 매크로로 되풀이한다', async () => {
  await run('macro.record'); await run('layer.new'); await run('edit.fill', { color: '#3366ff' }); await run('layer.set', { op: .3 }); await run('macro.stop'); await wait(200); const n = (await layers()).length, h = await js(() => gyeop.doc.hi); await run('macro.play', { index: 0 }); await wait(500); assert.equal((await layers()).length, n + 1); assert.equal(await js(() => gyeop.doc.hi), h + 1); await key(`${CMD}+z`); assert.equal((await layers()).length, n);
});
test('Claude와 GPT가 고치고, 그 일만 되돌린다', async () => {
  await D.keys();
  for (const who of ['claude', 'gpt']) {
    await key(`${CMD}+Alt+Digit${who === 'claude' ? 1 : 2}`); await wait(300); const n = (await layers()).length;
    await talk(who, order([['edit', { note: '저녁 빛', commands: [{ id: 'layer.adjust', params: { type: 'light', params: { exposure: -.4 }, name: '저녁 빛' } }] }], ['use_screen', { actions: [{ type: 'screenshot' }] }]]));
    let L = await layers(); assert.equal(L.length, n + 1, who); assert.ok(L.some(l => l.by === who && l.name === '저녁 빛')); await shot('chat-' + who); await D.page.locator('.tf button', { hasText: '되돌리기' }).last().click(); await wait(300); L = await layers(); assert.equal(L.length, n, who); assert.ok(!L.some(l => l.by === who));
  }
  assert.deepEqual([...D.claude.bad, ...D.gpt.bad], []); await js(() => gyeop.chat(gyeop.chatWho));
});
test('모든 단추에 이름이 있다', async () => {
  const bad = await js(() => [...document.querySelectorAll('button,input,select,textarea,[role=button],[role=slider],[role=tab]')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && !(e.getAttribute('aria-label') || e.closest('label')?.textContent || (e.tagName === 'BUTTON' ? e.textContent : e.placeholder) || e.title || '').trim(); }).map(e => e.outerHTML.slice(0, 120))); assert.deepEqual(bad, []);
});
test('맥 메뉴 막대와 앱 이름', { skip: !MAC }, async () => {
  const m = await D.app.evaluate(({ Menu, app }) => ({ name: app.name, top: Menu.getApplicationMenu().items.map(i => i.label), file: Menu.getApplicationMenu().items[1].submenu.items.map(i => `${i.label} ${i.accelerator || ''}`) })); assert.equal(m.name, '겹'); assert.ok(m.top.includes('파일') && m.top.includes('레이어') && m.top.includes('윈도우'), m.top.join()); assert.ok(m.file.some(x => x.startsWith('저장') && x.includes('CmdOrCtrl+S')), m.file.join());
});
test('갑자기 꺼져도 자동 저장에서 되살린다', async () => {
  await run('layer.text', { text: '되살릴 글', x: 60, y: 90, size: 52, color: '#ffffff' }); await js(() => gyeop.autosaveNow()); await wait(300); await D.quit(); await new Promise(r => setTimeout(r, 900)); await D.launch(DATA); await shot('recover'); await D.page.locator('.recsec .btn', { hasText: '되살리기' }).first().click(); await wait(900); assert.ok((await layers()).some(l => l.text === '되살릴 글'));
});
test('쓰는 동안 오류가 없었다', () => { assert.deepEqual(D.errors, []); });
