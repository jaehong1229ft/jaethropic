// 앱을 실제로 띄워 마우스와 키보드로 써 보는 시험. Claude와 GPT는 이 컴퓨터 안의 가짜 서버가 대신한다(요금이 나가지 않는다).
//
//   준비   npm i -g playwright
//   리눅스 GYEOP_ELECTRON=<electron 실행 파일> NODE_PATH=$(npm root -g) xvfb-run -a node --test tests/app.test.cjs
//   맥     GYEOP_APP=/Applications/Gyeop.app/Contents/MacOS/Gyeop NODE_PATH=$(npm root -g) node --test tests/app.test.cjs
//   화면을 그림으로 남기려면 GYEOP_SHOTS=<폴더>
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const { _electron } = require('playwright'), mock = require('./mock-ai.cjs');
const ROOT = path.join(__dirname, '..'), MAC = process.platform === 'darwin', TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeop-test-')), CMD = MAC ? 'Meta' : 'Control';
let app, page, claude, gpt, errors = [];

/** 앱을 띄운다. 설정과 자동 저장은 시험용 폴더에 둔다 */
async function launch(data) {
  const env = { ...process.env, GYEOP_TEST: '1', GYEOP_DATA: data, GYEOP_CLAUDE_URL: claude.url, GYEOP_OPENAI_URL: gpt.url + '/v1' };
  app = await _electron.launch(process.env.GYEOP_APP ? { executablePath: process.env.GYEOP_APP, args: [], env } : { executablePath: process.env.GYEOP_ELECTRON, args: ['--no-sandbox', ROOT], env });
  page = await app.firstWindow(); page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.stack)); page.on('console', m => { if (m.type() === 'error' && !/XNNPACK|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.waitForFunction(() => window.gyeop?.ready, null, { timeout: 30000 }); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1320, 820)); await wait(300);
}
const quit = () => app.evaluate(({ app }) => app.exit(0)).catch(() => {}), wait = ms => page.waitForTimeout(ms), js = (f, a) => page.evaluate(f, a);
const run = (id, p = {}) => js(async ([id, p]) => { await gyeop.run(id, p, { raise: true }); }, [id, p]), key = async k => { await page.keyboard.press(k); await wait(180); };
const shot = async n => { if (process.env.GYEOP_SHOTS) await page.screenshot({ path: path.join(process.env.GYEOP_SHOTS, n + '.png') }); };
/** 문서 좌표를 창 좌표로 바꾼다 */
const at = (x, y) => js(([x, y]) => { const v = gyeop.view, b = v.ov.getBoundingClientRect(), q = v.scr(x, y); return [b.left + q[0], b.top + q[1]]; }, [x, y]);
const click = async (x, y) => { await page.mouse.click(...await at(x, y)); await wait(200); };
const drag = async (...P) => { const Q = []; for (const p of P) Q.push(await at(...p)); await page.mouse.move(...Q[0]); await page.mouse.down(); for (const q of Q.slice(1)) await page.mouse.move(...q, { steps: 6 }); await page.mouse.up(); await wait(250); };
const layers = () => js(() => gyeop.doc.state.layers.map(l => ({ id: l.id, name: l.name, type: l.type, by: l.by, text: l.text?.str }))), pixel = (x, y) => js(([x, y]) => [...gyeop.comp.pixels(gyeop.doc.state.layers, { x, y, w: 1, h: 1 }).data], [x, y]);
const answer = (kind, list) => app.evaluate(({ dialog }, [kind, list]) => { if (kind === 'open') dialog.showOpenDialog = async () => ({ canceled: false, filePaths: list }); else dialog.showSaveDialog = async () => ({ canceled: false, filePath: list[0] }); }, [kind, list]);
const openFiles = async (...f) => { await answer('open', f); await run('file.open'); await wait(900); };
const talk = async (who, text) => { const n = await js(w => gyeop.talks[w].items.length, who); await page.locator('.cbox textarea').click(); await page.locator('.cbox textarea').fill(text); await page.keyboard.press('Enter'); await page.waitForFunction(([w, n]) => !gyeop.talks[w].busy && gyeop.talks[w].items.length > n, [who, n], { timeout: 25000 }); await wait(200); };
/** 가짜 AI에게 '이 도구들을 이 순서로 써라'라고 시키는 글 */
const order = calls => `{{${JSON.stringify(calls)}}}`;

test.before(async () => { claude = await mock.anthropic(); gpt = await mock.openai(); await launch(path.join(TMP, 'data')); });
test.after(async () => { await quit(); claude.close(); gpt.close(); fs.rmSync(TMP, { recursive: true, force: true }); });

test('처음 화면에서 연습용 그림을 연다', async () => {
  await shot('home'); assert.equal(await js(() => gyeop.atHome), true); await run('app.sample'); await wait(500); const L = await layers(); assert.ok(L.length >= 8); assert.ok(L.some(l => l.type === 'text')); await shot('sample');
});
test('붓으로 그리고 되돌린다', async () => {
  await run('layer.new'); await key('b'); const a = await pixel(400, 300); await drag([300, 300], [500, 300]); const b = await pixel(400, 300); assert.notDeepEqual(a, b); await key(`${CMD}+z`); assert.deepEqual(await pixel(400, 300), a); await key(`${CMD}+Shift+z`); assert.deepEqual(await pixel(400, 300), b);
});
test('한글을 조합하며 쓴다', async () => {
  const cdp = await page.context().newCDPSession(page); await key('t'); await click(700, 240); for (const t of ['ㄱ', '겨', '겹']) { await cdp.send('Input.imeSetComposition', { text: t, selectionStart: 1, selectionEnd: 1 }); await wait(80); } await cdp.send('Input.insertText', { text: '겹' }); await page.keyboard.type(' 사진'); await key('Escape'); assert.ok((await layers()).some(l => l.type === 'text' && l.text === '겹 사진'));
});
test('선택하고 자유 변형으로 옮긴다', async () => {
  await key('v'); const id = (await layers()).find(l => l.name === '열기구').id; await run('layer.select', { layers: [id] }); const box = () => js(id => { const b = gyeop.comp.bounds(gyeop.doc.layer(id)); return [b.x, b.y].map(Math.round); }, id), a = await box(); await key(`${CMD}+t`); const m = await js(() => ({ ...gyeop.modal.box })); await drag([m.x + m.w / 2 + 20, m.y + m.h / 2 + 20], [m.x + m.w / 2 + 120, m.y + m.h / 2 + 60]); await key('Enter'); const b = await box(); assert.ok(Math.abs(b[0] - a[0] - 100) <= 12 && Math.abs(b[1] - a[1] - 40) <= 12, JSON.stringify([a, b]));
});
test('물체를 알아보고 고른다', { skip: !fs.existsSync(path.join(ROOT, 'app/vendor/vision/magic_touch.tflite')) }, async () => {
  await js(() => gyeop.setTool('object')); const m = await js(() => { const l = gyeop.doc.state.layers.find(l => l.name === '열기구'), b = gyeop.comp.bounds(l); return [b.x + b.w / 2, b.y + b.h * .35]; }); await click(...m); await page.waitForFunction(() => gyeop.doc.state.sel, null, { timeout: 20000 }); const s = await js(() => { const b = gyeop.doc.state.sel.b, l = gyeop.doc.state.layers.find(l => l.name === '열기구'), k = gyeop.comp.bounds(l); return { s: [b.x, b.y, b.w, b.h], k: [k.x, k.y, k.w, k.h] }; }); await shot('object'); assert.ok(s.s[2] > s.k[2] * .7 && s.s[2] < s.k[2] * 1.4, JSON.stringify(s)); await key(`${CMD}+d`);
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
  await js(async () => { await gy.ai.ask('setKey', 'claude', 'sk-ant-test-0123456789'); await gy.ai.ask('setKey', 'gpt', 'sk-test-0123456789abcdef'); gyeop.setPref('ai', { ...gyeop.prefs.ai, mode: { claude: 'api', gpt: 'api' } }); });
  for (const who of ['claude', 'gpt']) {
    await key(`${CMD}+Alt+Digit${who === 'claude' ? 1 : 2}`); await wait(300); const n = (await layers()).length;
    await talk(who, order([['edit', { note: '저녁 빛', commands: [{ id: 'layer.adjust', params: { type: 'light', params: { exposure: -.4 }, name: '저녁 빛' } }] }], ['use_screen', { actions: [{ type: 'screenshot' }] }]]));
    let L = await layers(); assert.equal(L.length, n + 1, who); assert.ok(L.some(l => l.by === who && l.name === '저녁 빛')); await shot('chat-' + who); await page.locator('.tf button', { hasText: '되돌리기' }).last().click(); await wait(300); L = await layers(); assert.equal(L.length, n, who); assert.ok(!L.some(l => l.by === who));
  }
  assert.deepEqual([...claude.bad, ...gpt.bad], []); await js(() => gyeop.chat(gyeop.chatWho));
});
test('모든 단추에 이름이 있다', async () => {
  const bad = await js(() => [...document.querySelectorAll('button,input,select,textarea,[role=button],[role=slider],[role=tab]')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && !(e.getAttribute('aria-label') || e.closest('label')?.textContent || (e.tagName === 'BUTTON' ? e.textContent : e.placeholder) || e.title || '').trim(); }).map(e => e.outerHTML.slice(0, 120))); assert.deepEqual(bad, []);
});
test('맥 메뉴 막대와 앱 이름', { skip: !MAC }, async () => {
  const m = await app.evaluate(({ Menu, app }) => ({ name: app.name, top: Menu.getApplicationMenu().items.map(i => i.label), file: Menu.getApplicationMenu().items[1].submenu.items.map(i => `${i.label} ${i.accelerator || ''}`) })); assert.equal(m.name, '겹'); assert.ok(m.top.includes('파일') && m.top.includes('레이어') && m.top.includes('윈도우'), m.top.join()); assert.ok(m.file.some(x => x.startsWith('저장') && x.includes('CmdOrCtrl+S')), m.file.join());
});
test('갑자기 꺼져도 자동 저장에서 되살린다', async () => {
  await run('layer.text', { text: '되살릴 글', x: 60, y: 90, size: 52, color: '#ffffff' }); await js(() => gyeop.autosaveNow()); await wait(300); await quit(); await new Promise(r => setTimeout(r, 900)); await launch(path.join(TMP, 'data')); await shot('recover'); await page.locator('.recsec .btn', { hasText: '되살리기' }).first().click(); await wait(900); assert.ok((await layers()).some(l => l.text === '되살릴 글'));
});
test('쓰는 동안 오류가 없었다', () => { assert.deepEqual(errors, []); });
