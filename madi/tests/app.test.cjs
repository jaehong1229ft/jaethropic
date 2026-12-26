// 앱을 실제로 띄워 마우스와 키보드로 영상을 편집해 보는 시험. 쓸 영상, 소리, 그림은 시험이 직접 만든다.
//
//   준비   npm i -g playwright
//   리눅스 MADI_ELECTRON=<electron 실행 파일> NODE_PATH=$(npm root -g) xvfb-run -a node --test tests/app.test.cjs
//   맥     MADI_APP=/Applications/Madi.app/Contents/MacOS/Madi NODE_PATH=$(npm root -g) node --test tests/app.test.cjs
//   화면을 그림으로 남기려면 MADI_SHOTS=<폴더>
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { driver, guard, CMD, MAC } = require('./drive.cjs'), M = require('./media.cjs'), TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'madi-test-'))), DATA = path.join(TMP, 'data'), SEC = 705600000;
let D, C = {}; const via = k => (...a) => D[k](...a), [js, run, key, shot, wait, answer, line, at] = ['js', 'run', 'key', 'shot', 'wait', 'answer', 'line', 'at'].map(via), f = n => path.join(TMP, n);
const facts = [], fact = (k, v) => { facts.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`); if (process.env.MADI_SHOTS) fs.writeFileSync(path.join(process.env.MADI_SHOTS, 'facts-app.txt'), facts.join('\n') + '\n'); };
/** 타임라인을 "이름@시작+길이/층"으로 줄여 쓴다 */
const brief = async () => (await line()).map(x => `${x[0] === 'gap' ? '갭' : x[1]}@${x[2]}+${x[3]}${x[4] ? '/' + x[4] : ''}`).join(' '), ids = () => js(() => app.L.all.filter(e => !e.owner).map(e => e.it.id));
const go = s => js(s => { app.goto(s * 705600000); app.setFocus('tl'); }, s), head = () => js(() => +(app.head / 705600000).toFixed(3)), pick = i => js(i => { app.setFocus('tl'); app.pick({ items: [app.L.all.filter(e => !e.owner)[i].it.id] }); }, i), undo = () => key(CMD + '+z');
const drag = async (a, b, n = 6) => { const m = D.page.mouse; await m.move(...a); await wait(120); await m.down(); await m.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: n }); await m.move(...b, { steps: n }); await wait(120); await m.up(); await wait(250); };
/** 새 프로젝트에 '파랑' 5초와 '산호' 5초를 이어 둔다 */
const fresh = async (clips = [C.blue, C.coral]) => { for (let i = 0; i < 3 && await js(() => !!document.querySelector('.dlg')); i++) await key('Escape'); await run('project.new', { name: '시험', w: 640, h: 360, fps: '30' }); if (clips.length) await run('edit.append', { clips }); await js(() => { app.pick({ items: [], clips: [], range: null }); app.goto(0); app.setFocus('tl'); app.tl.fit(); if (app.tool !== 'select') { app.tool = 'select'; app.emit('tool'); } }); await wait(250); };
const near = (a, b, d, why) => assert.ok(Math.abs(a - b) <= d, `${why || ''} ${a} ≠ ${b}(±${d})`);

guard(test); test.before(async () => { D = await driver(); await D.launch(DATA); }, { timeout: 120000 });
test.after(async () => { await D.end(); await D.sweep(TMP); });
test.afterEach(() => { const E = D.errors.splice(0); assert.deepEqual(E, [], '화면 코드에서 난 오류'); });

test('처음 켜면 보관함과 이벤트가 있다', async () => {
  const p = await js(() => app.doc.path); assert.ok(fs.existsSync(path.join(p, 'library.json')), p); assert.equal(await js(() => app.lib.events.length), 1); await shot('first');
});
test('영상을 만들어 내보내고, 만든 파일을 가져온다', async () => {
  const beat = M.wav(f('박자.wav'), M.beat(120, 8)), talk = M.wav(f('말.wav'), M.talk([[1, 1.5], [0, 1.2], [1, 1.3], [0, 1.4], [1, 1.6]])), pic = M.png(f('그림.png'), 320, 240, (x, y) => (x - 160) ** 2 + (y - 120) ** 2 < 9000 ? [250, 205, 90, 255] : [0, 0, 0, 0]); [C.beat, C.talk, C.pic] = await D.media(beat, talk, pic);
  const ms = [await M.film(D, f('파랑.mp4'), { sec: 5, c: '#4f6fd0', sound: C.beat }), await M.film(D, f('산호.mp4'), { sec: 5, c: '#d06a5a', sound: C.beat }), await M.film(D, f('세로.mp4'), { sec: 3, w: 360, h: 640, c: '#4aa386', fps: '24' })]; fact('5초 영상을 내보낸 시간(ms)', ms); [C.blue, C.coral, C.tall] = await D.media(f('파랑.mp4'), f('산호.mp4'), f('세로.mp4'));
  const V = await js(L => L.map(id => { const c = app.lib.clips[id], m = app.lib.media[c.media]; return [m.name, m.kind, +(m.dur / 705600000).toFixed(2), m.video?.w, m.video?.h, m.video?.fps, !!m.audio]; }), [C.blue, C.tall, C.beat, C.pic]); fact('가져온 것', V);
  assert.deepEqual(V[0].slice(3), [640, 360, 30, true]); near(V[0][2], 5, .05); assert.deepEqual(V[1].slice(3, 6), [360, 640, 24]); assert.equal(V[2][1], 'audio'); assert.equal(V[3][1], 'image'); await shot('browser');
});
test('⌘N으로 프로젝트를 만들고 E, Q, W, D로 놓는다', async () => {
  const p = D.page; await key(`${CMD}+n`); await p.locator('.dlg input').first().fill('첫 영상'); await key('Enter'); await D.until(() => app.S?.name === '첫 영상'); assert.equal((await line()).length, 0); for (let i = 0; i < 20 && await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()) !== '첫 영상'; i++) await wait(100); assert.equal(await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()), '첫 영상', '창 이름은 프로젝트 이름이다');
  const take = (id, a, b) => js(([id, a, b]) => { app.pick({ clips: [id], items: [] }); app.ranges.set(id, [[a * 705600000, b * 705600000]]); app.setFocus('br'); app.emit('sel'); }, [id, a, b]);
  await take(C.blue, 1, 4); await key('e'); await take(C.coral, 0, 2); await key('e'); assert.equal(await brief(), '파랑@0+3 산호@3+2', 'E는 끝에 붙인다'); assert.deepEqual(await js(() => [app.S.w, app.S.h]), [640, 360], '처음 넣은 영상의 크기를 따른다');
  await go(1); await take(C.pic, 0, 2); await key('q'); assert.equal(await brief(), '파랑@0+3 그림@1+2/1 산호@3+2', 'Q는 위에 연결한다'); await undo(); await go(3); await take(C.tall, 0, 1); await key('w'); assert.equal(await brief(), '파랑@0+3 세로@3+1 산호@4+2', 'W는 끼워 넣는다'); await undo(); await go(2); await take(C.tall, 0, 2); await key('d'); assert.equal(await brief(), '파랑@0+2 세로@2+2 산호@4+1', 'D는 덮어쓴다'); await undo(); assert.equal(await brief(), '파랑@0+3 산호@3+2'); await shot('placed');
});
test('자르고, 지우고, 들어 올리고, 되돌린다', async () => {
  await fresh(); await go(2); await key(`${CMD}+b`); assert.equal(await brief(), '파랑@0+2 파랑@2+3 산호@5+5'); await undo(); assert.equal(await brief(), '파랑@0+5 산호@5+5'); await key(`${CMD}+Shift+z`); assert.equal((await line()).length, 3); await pick(1); await key('Backspace'); assert.equal(await brief(), '파랑@0+2 산호@2+5', '지우면 뒤가 당겨진다');
  await undo(); await pick(1); await key('Shift+Backspace'); assert.equal(await brief(), '파랑@0+2 갭@2+3 산호@5+5', '⇧⌫는 빈자리를 남긴다'); await undo(); await pick(1); await key(`${CMD}+Alt+ArrowUp`); assert.equal(await brief(), '파랑@0+2 갭@2+3 파랑@2+3/1 산호@5+5', '⌥⌘↑는 들어 올린다'); await undo();
  await go(3); await key('Alt+BracketLeft'); assert.equal(await brief(), '파랑@0+2 파랑@2+2 산호@4+5', '⌥[ 앞을 자른다'); await undo(); await go(3); await key('Alt+BracketRight'); assert.equal(await brief(), '파랑@0+2 파랑@2+1 산호@3+5', '⌥] 뒤를 자른다');
  await fresh(); await pick(1); await go(2); await key(`${CMD}+b`); assert.equal(await brief(), '파랑@0+2 파랑@2+3 산호@5+5', '다른 클립을 골라 두었어도 재생선 아래를 자른다'); await fresh(); await run('edit.connect', { clips: [C.pic], at: 1, from: 0, to: 2 }); await js(() => app.pick({ items: [app.L.all.find(e => e.owner).it.id] })); await go(2); await key(`${CMD}+b`); assert.equal((await line()).filter(x => x[4] === 1).length, 2, '재생선에 걸린 연결 클립을 골랐으면 그것을 자른다'); assert.equal((await line()).filter(x => !x[4]).length, 2);
});
test('마우스로 순서를 바꾸고, 끝을 끌어 줄이고, 연결 클립을 옮긴다', async () => {
  await fresh(); let id = await ids(); await drag(await at(id[1], 7.5), await at(id[0], .3)); assert.equal(await brief(), '산호@0+5 파랑@5+5', '앞으로 끌면 순서가 바뀐다'); await undo();
  let p = await at(id[0], 5); const z = await js(() => app.tl.z); await drag([p[0] - 3, p[1]], [p[0] - 3 - z, p[1]]); let L = await line(); near(L[0][3], 4, .12, '끝을 1초 끌었다'); near(L[1][2], L[0][3], .001, '뒤가 따라온다'); await undo();
  await run('edit.connect', { clips: [C.pic], at: 1, from: 0, to: 2 }); const pic = await js(() => app.L.all.find(e => e.owner).it.id); await drag(await at(pic, 1.8), await at(pic, 4.8)); L = await line(); near(L.find(x => x[1] === '그림')[2], 4, .1, '연결 클립을 3초 뒤로'); assert.equal(L.find(x => x[1] === '그림')[4], 1); await shot('drag');
  await pick(0); await key('Backspace'); assert.equal((await line()).some(x => x[1] === '그림'), false, '붙어 있던 클립을 지우면 연결 클립도 지워진다');
});
test('재생, 멈춤, J K L, 화살표', async () => {
  await fresh(); await key('Space'); await D.until(() => app.player.on && app.head > 1.2 * 705600000); const a = await js(() => [performance.now(), app.head / 705600000]); await wait(1500); const b = await js(() => [performance.now(), app.head / 705600000]); const v = (b[1] - a[1]) / ((b[0] - a[0]) / 1000); fact('재생 빠르기(1이 실제 시간)', +v.toFixed(3)); near(v, 1, .06, '실제 시간대로 흐른다'); await shot('play'); await key('Space'); assert.equal(await js(() => app.player.on), false); const h = await head(); await wait(200); assert.equal(await head(), h, '멈춘 자리에 있다');
  await go(2); await key('l'); await wait(300); assert.ok(await js(() => app.player.on)); await key('l'); await wait(150); assert.equal(await js(() => app.player.rate), 2, 'L을 또 누르면 두 배'); await key('k'); assert.equal(await js(() => app.player.on), false); await go(4); await key('j'); await wait(700); assert.ok(await head() < 3.8, 'J는 거꾸로'); await key('k');
  await go(2); await key('ArrowRight'); near(await head(), 2 + 1 / 30, .002); await key('Shift+ArrowRight'); near(await head(), 2 + 11 / 30, .002); await key('ArrowDown'); assert.equal(await head(), 5, '↓ 다음 컷'); await key('End'); assert.equal(await head(), 10); await key('Home'); assert.equal(await head(), 0);
});
test('보이는 프레임이 정확하고, 느리게와 거꾸로도 맞다', async () => {
  await fresh(); const T = [0, .5, 1.7, 3.2, 4.9], got = []; for (const t of T) got.push(+M.whenIs(await M.pixels(D, t), 5).toFixed(3)); fact('보여 준 시각', got); T.forEach((t, i) => near(got[i], Math.floor(t * 30 + 1e-6) / 30, .012, t + '초 프레임')); near(M.whenIs(await M.pixels(D, 7), 5), 2, .012, '둘째 클립');
  const [a, b] = await ids(); await run('speed.set', { items: [a], rate: 50 }); assert.equal(await brief(), '파랑@0+10 산호@10+5'); near(M.whenIs(await M.pixels(D, 4), 5), 2, .02, '절반 속도'); await run('speed.reverse', { items: [b] }); near(M.whenIs(await M.pixels(D, 11), 5), 4, .05, '거꾸로');
});
/** tests/files의 색 판을 읽었을 때 나와야 하는 값. HDR은 표준(BT.2100, BT.2390)의 식으로 따로 계산한 것이다 */
const PATCH = {
  sdr10: [[90, 120, 208], [208, 106, 90], [74, 163, 134], [128, 128, 128]],
  hlg: [[0, 0, 0], [61, 61, 61], [137, 137, 137], [194, 194, 194], [229, 229, 229], [249, 249, 249], [255, 255, 255], [255, 255, 255], [239, 0, 36], [0, 231, 0], [0, 44, 211], [222, 156, 128], [188, 117, 102], [0, 136, 205], [16, 16, 16], [231, 226, 0]],
  pq: [[0, 0, 0], [44, 44, 44], [180, 180, 180], [249, 249, 249], [255, 255, 255], [255, 255, 255], [255, 255, 255], [255, 255, 255], [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 131, 78], [248, 81, 62], [0, 105, 255], [5, 5, 5], [255, 248, 0]],
};
test('영상의 가장자리 줄도 색이 맞다', async () => {
  // 높이가 16의 배수가 아닌 영상은 압축할 때 여백이 붙는다. 여백의 색이 마지막 줄에 섞이면 화면 끝에 초록 줄이 보인다
  const bad = []; for (const [w, h, fmt] of [[640, 360, 'h264'], [360, 632, 'h264'], ...(MAC ? [[1280, 720, 'h264'], [640, 360, 'hevc'], [640, 360, 'prores']] : [])]) {
    const n = f(`가장자리 ${w} ${fmt}.${fmt === 'prores' ? 'mov' : 'mp4'}`); await M.film(D, n, { sec: .5, w, h, c: '#d06a5a', fmt }); const [c] = await D.media(n), p = await M.pixels(D, .2, { view: { id: c }, w, h }), px = (x, y) => [...p.d.slice((y * w + x) * 4, (y * w + x) * 4 + 3)], far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    for (let k = 1; k < 8; k++) { const x = Math.round(w * k / 8), y = Math.round(h * k / 8); for (const [side, a, b] of [['위', px(x, 0), px(x, 3)], ['아래', px(x, h - 1), px(x, h - 4)], ['왼쪽', px(0, y), px(3, y)], ['오른쪽', px(w - 1, y), px(w - 4, y)]]) if (far(a, b) > 14) bad.push([w, fmt, side, k, a.join(), b.join()]); }
  }
  assert.deepEqual(bad, []);
});
test('세워 찍은 영상은 세워서 보인다', async () => {
  // 눕혀 담긴 네 가지 색: 왼쪽 위 파랑, 오른쪽 위 산호, 왼쪽 아래 초록, 오른쪽 아래 회색. 오른쪽으로 90도 돌리면 초록, 파랑, 회색, 산호가 된다
  const [c] = await D.media(path.join(__dirname, 'files/side.mp4')), want = [[74, 163, 134], [90, 120, 208], [128, 128, 128], [208, 106, 90]], see = async (o, w, h, x0 = 0, fw = w) => { const p = await M.pixels(D, .1, { ...o, w, h }); want.forEach((W, k) => { const i = (Math.round(h * (k < 2 ? .25 : .75)) * w + Math.round(x0 + fw * (k % 2 ? .75 : .25))) * 4; [...p.d.slice(i, i + 3)].forEach((v, j) => near(v, W[j], 5, `${w}×${h} ${k}번 칸 ${[...p.d.slice(i, i + 3)]}`)); }); };
  assert.deepEqual(await js(c => { const v = app.lib.media[app.lib.clips[c].media].video; return [v.w, v.h]; }, c), [180, 320]); await see({ view: { id: c } }, 90, 160); for (const [w, h] of [[1080, 1920], [1920, 1080]]) { await run('project.new', { name: '세로', w, h, fps: '30' }); await run('edit.append', { clips: [c] }); if (h > w) await see({}, 90, 160); else await see({}, 320, 180, (320 - 101.25) / 2, 101.25); }
});

test('소리 트랙이 둘이면 읽을 수 있는 것을 쓴다', async () => {
  const [c] = await D.media(path.join(__dirname, 'files/twin.mov')), r = await js(async c => { const m = app.lib.media[app.lib.clips[c].media], { x } = await app.scan.job('pcm', { m: m.id, a: .1, b: .3, rate: 48000 }); let n = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) n++; return [m.audio.codec, m.audio.ok, n / .2]; }, c);
  assert.deepEqual(r.slice(0, 2), ['aac', true]); near(r[2], 880, 12, '둘째 트랙의 높이(Hz)');
});

test('10비트, HDR, 투명한 영상의 색이 맞다', async () => {
  const L = ['sdr10.mov', 'sdr10.webm', 'hlg.webm', 'pq.webm', ...(MAC ? ['sdr10.mp4', 'hlg.mp4', 'pq.mp4'] : [])], got = await D.media(...L.map(n => path.join(__dirname, 'files', n))), bad = [], far = {};
  for (const [i, n] of L.entries()) { const W = PATCH[n.split('.')[0]], cols = W.length / 2, p = await M.pixels(D, .06, { view: { id: got[i] }, w: 160, h: 90 }); far[n] = 0; W.forEach((w, k) => { const x = Math.round((k % cols + .5) * 160 / cols), y = k < cols ? 22 : 67, o = (y * 160 + x) * 4, c = [...p.d.slice(o, o + 3)], d = Math.max(...c.map((v, j) => Math.abs(v - w[j]))); far[n] = Math.max(far[n], d); if (d > (n === 'pq.mp4' ? 8 : 4)) bad.push([n, k, c.join(), w.join()]); }); } // 맥의 전용 장치는 10비트 신호를 8비트로 줄여 넘긴다. PQ는 가팔라서 한 단계만 어긋나도 결과가 일곱까지 벌어진다
  fact('10비트와 HDR 색이 어긋난 정도(0~255)', far); assert.deepEqual(bad, []);
  const [c] = await D.media(path.join(__dirname, 'files/clear.mov')); await run('project.new', { name: '투명', w: 320, h: 180, fps: '30' }); await run('title.gen', { kind: 'solid', at: 0, dur: .1, how: 'append', p: { c: '#2050a0' } }); await run('edit.connect', { clips: [c], at: 0 }); const p = await M.pixels(D, .03), px = x => [...p.d.slice((45 * 160 + x) * 4, (45 * 160 + x) * 4 + 3)]; [[40, [208, 106, 90]], [120, [120, 93, 125]]].forEach(([x, w]) => px(x).forEach((v, k) => near(v, w[k], 4, `투명한 영상 ${x} ${px(x)}`)));
});
test('트랜지션, 색, 효과, 위치와 키프레임', async () => {
  await fresh(); await go(5); await key(`${CMD}+t`); if (MAC || await js(() => !!app.L.all[1].it.tin)) assert.equal(await js(() => app.L.all[1].it.tin?.kind), 'dissolve', '⌘T'); if (!await js(() => !!app.L.all[1].it.tin)) await run('trans.add', { kind: 'dissolve', items: [(await ids())[1]], where: 'start', dur: 1 }); const c = async t => M.mean(await M.pixels(D, t)), [x, y, z] = [await c(4), await c(5), await c(6)]; for (const k of [0, 2]) near(y[k], (x[k] + z[k]) / 2, 9, '가운데는 두 화면의 중간');
  const [a, b] = await ids(); await run('color.adjust', { items: [a], exp: 30 }); assert.ok((await c(1)).reduce((s, v) => s + v) > x.reduce((s, v) => s + v) + 40, '노출을 올리면 밝아진다'); await run('fx.add', { items: [a], kind: 'bw' }); const g = await c(1); near(g[0], g[2], 4, '흑백'); await undo(); await undo();
  await run('pose.set', { items: [b], scale: 50 }); const h = await M.pixels(D, 8); near(h.d[(5 * h.w + 5) * 4], 0, 3, '줄이면 가장자리가 비어 있다'); await run('key.add', { items: [b], param: 'scale', at: 6, v: 50 }); await run('key.add', { items: [b], param: 'scale', at: 9, v: 100 }); const e = await M.pixels(D, 9.5); assert.ok(e.d[(5 * e.w + 5) * 4] > 100, '키프레임으로 다시 커진다'); await js(() => app.goto(8 * 705600000)); await js(b => app.pick({ items: [b] }), b); await wait(500); await shot('inspector');
});
test('타이틀과 자막을 넣고 보관함에 남긴다', async () => {
  await fresh(); await go(1); if (MAC) await key('Control+t'); else await run('title.add', { kind: 'basic', text: '제목', at: 1, dur: 4 }); assert.equal((await line()).filter(x => x[0] === 'title').length, 1); await undo(); const lit = async t => { const p = await M.pixels(D, t, { w: 320, h: 180 }); let n = 0; for (let i = 180 * .7 * 320 * 4 | 0; i < p.d.length; i += 4) if (Math.min(p.d[i], p.d[i + 1], p.d[i + 2]) > 200) n++; return n; }, n0 = await lit(2);
  await run('cap.add', { list: [[1, 3, '안녕하세요'], [3.2, 5, '둘째 자막입니다']] }); assert.ok(await lit(2) > n0 + 40, '자막이 화면 아래에 보인다'); await answer('save', [f('자막.srt')]); await js(async () => (await import('/app/files.js')).exportCaptions(app)); await wait(300); assert.equal(fs.readFileSync(f('자막.srt'), 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '').trim(), '1\n00:00:01,000 --> 00:00:03,000\n안녕하세요\n\n2\n00:00:03,200 --> 00:00:05,000\n둘째 자막입니다'); await go(2); await wait(400); await shot('caption');
});
/* ---------- 한글 입력. 맥의 입력기가 보내는 순서를 흉내 낸다. 까닭은 app/ui/hangul.js에 있다 ---------- */
/** put은 글을 조합 없이 넣거나 조합하던 글을 끝내고, mark는 조합하는 글을 보이고(over는 덮을 자리), told는 글쇠마다 조합을 시작해서 끝낸다. press는 누른 신호만 보낸다 */
const typist = async () => {
  const c = await D.page.context().newCDPSession(D.page), put = text => c.send('Input.insertText', { text }), mark = (text, over) => c.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length, ...(over && { replacementStart: over[0], replacementEnd: over[1] }) });
  return { c, put, mark, told: async (...L) => { for (const x of L) { await mark(x[0]); await mark(x.at(-1)); await put(x.at(-1)); } }, press: k => c.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, windowsVirtualKeyCode: 229 }), end: () => c.detach() };
};
/** 입력기를 새로 시작시켜 달라는 부탁(hangul.js 3번)을 세기만 한다. 맥에서 이 시험을 돌릴 때 진짜로 들어주면 흉내 글자를 치는 사이에 끼어 조합이 끊긴다 */
const renewals = async () => { await D.app.evaluate(({ ipcMain }) => { global.renewed = 0; ipcMain.removeHandler('ime-renew'); ipcMain.handle('ime-renew', () => { global.renewed++; return false; }); }); return () => D.app.evaluate(() => global.renewed); };
/** 글 칸의 왼쪽에서 x만큼 떨어진 곳을 누른다. 맥에서는 누르는 순간 크로미움이 조합을 끝내지만 시험 도구의 마우스는 그러지 않으므로, 누른 채로 칸을 떠났다 돌아오게 해서 끝낸다 */
const jump = async (box, x) => { const b = await box.boundingBox(), m = D.page.mouse; await m.move(b.x + x, b.y + Math.min(14, b.height / 2)); await m.down(); await js(() => { const el = document.activeElement; el.blur(); el.focus(); }); await m.up(); await wait(300); };
/** 풀린 자모와 보이지 않는 글자가 남았으면 번호로 보인다 */
const bare = s => String(s).replace(/[\u1100-\u11ff\u2060]/g, c => `<${c.charCodeAt(0).toString(16)}>`);
/** 대화상자의 이름 칸에 f로 치고 Return을 누른 뒤 저장된 이름. old는 옛 이름이 골라진 채로 열리는 클립 이름, blank는 빈 칸으로 열리는 새 이벤트다 */
const inBox = async f => { await D.until(() => document.activeElement?.matches('.dlg input')); await wait(60); await f(); await key('Enter'); if (await js(() => !!document.querySelector('.dlgwrap'))) await key('Enter'); };
const old = async f => { await js(() => { app.pick({ items: [app.L.all.find(e => !e.owner).it.id] }); app.dlg('renameItem'); }); await inBox(f); return bare(await js(() => app.L.by.get(app.sel.items[0]).it.name)); };
const blank = async f => { const n = await js(() => { app.dlg('newEvent'); return app.lib.events.length; }); await inBox(f); return bare(await js(n => { const e = app.lib.events[n]; if (!e) return '(만들지 못했다)'; app.undo(); app.setEvent(app.lib.events[0].id); return e.name; }, n)); };
test('맥 입력기가 첫 글자를 따로 넣어도 한글이 모인다', async () => {
  // 옛 글이 골라진 채로 열리는 칸에 맥을 켠 뒤 처음 치면, 첫소리가 조합 없이 들어오고 다음 글쇠의 조합이 그것을 덮는다. 실제 입력기가 보내는 순서(mac.test.cjs의 told로 적은 것)를 그대로 흉내 낸다
  await renewals(); await fresh(); const { put, mark, told, end } = await typist(), p = D.page, got = {}, typing = [], long = async () => { const v = await js(() => document.activeElement.value); typing.push(v.length + (v.includes('\u2060') ? '+' : '')); };
  const pop = async (n, f) => { got[n] = await old(async () => { await f(); await long(); }); }, name = async (n, f) => { got[n] = await blank(async () => { await f(); await long(); }); }, four = async () => { await put('ㄷ'); await told('ㅏ', 'ㄹ', 'ㄱ', ['ㄱ', '과 '], 'ㄱ가갑값'); };
  await pop('다음 글쇠가 첫소리를 덮는다', async () => { await put('ㅎ'); await mark('ㅏ', [0, 1]); await put('ㅏ'); await told('ㄴ', 'ㄱ그글'); }); await pop('받침이 둘', async () => { await put('ㄷ'); await mark('ㅏ', [0, 1]); await put('ㅏ'); await told('ㄹ', 'ㄱ', ['ㄱ', '과 '], 'ㄱ가갑값'); });
  await pop('첫 글자만 조합 없이', async () => { await put('ㅎ'); await js(() => document.activeElement.setSelectionRange(0, 1)); await put('하'); await told('ㄴ', 'ㄱ그글'); }); await pop('보통 때', () => told('ㅎ하한', 'ㄱ그글'));
  await name('빈 칸', async () => { await put('ㅎ'); await told('ㅏ', 'ㄴ', 'ㄱ그글'); }); await name('빈 칸: 받침이 둘', four);
  // 느린 맥에서는 조합 방식으로 늦게 갈아탄다. 그동안 낱자가 하나씩 따로 들어오고, 셋째 글쇠부터는 앞 낱자를 제자리에 한 번 더 써넣은 뒤에 온다. 겹을 macOS 27에서 시험하며 적은 차례다
  const redo = async (from, to, text) => { await js(at => document.activeElement.setSelectionRange(...at), [from, to]); await put(text); }, slow = async (keys, ...L) => { for (const [i, k] of [...keys].entries()) { if (i > 1) await redo(i - 1, i, keys[i - 1]); await put(k); } for (const [from, to, text] of L) await redo(from, to, text); };
  await name('느린 맥: 중간에 조합으로 갈아탄다', async () => { await slow('ㄷㅏㄹㄱㄱ', [4, 5, '고']); await told(['ㅏ', 'ㅏ '], 'ㄱ가갑값'); }); await name('느린 맥: 낱말이 끝날 때까지 조합하지 않는다', () => slow('ㅂㅏㄹㄱㄱ', [4, 5, '기'])); await name('느린 맥: 빈칸을 친다', async () => { await slow('ㅎㅏㄴ'); await key('Space'); await put('ㄱ'); await redo(4, 5, '그'); await redo(4, 5, '글'); });
  await pop('느린 맥: 다음 낱자가 첫소리를 덮는다', async () => { await put('ㅎ'); await redo(0, 1, 'ㅏ'); await redo(0, 1, 'ㅏ'); await put('ㄴ'); await told('ㄱ그글'); }); await pop('느린 맥: 지우고 다시 친다', async () => { await slow('ㅎㅏㅁ'); await key('Backspace'); await put('ㄴ'); await told('ㄱ그글'); });
  // 글이 들어간 뒤에 크로미움이 예전 커서 자리를 되살리면, 빈 칸에서도 커서가 첫소리 앞에 남는다. 앱이 커서를 고칠 때까지 예전 자리로 보이게 해서 흉내 낸다
  const behind = async text => { await js(() => { const el = document.activeElement, at = el.selectionStart, L = ['selectionStart', 'selectionEnd', 'setSelectionRange'], back = () => { for (const k of L) delete el[k]; }; window.unstick = () => { if (Object.hasOwn(el, L[0])) { back(); el.setSelectionRange(at, at); } }; for (const k of L.slice(0, 2)) Object.defineProperty(el, k, { configurable: true, get: () => at }); el.setSelectionRange = (...a) => { back(); el.setSelectionRange(...a); }; }); await put(text); await js(() => unstick()); };
  await name('빈 칸에서 커서가 첫소리 앞에 남는다', async () => { await behind('ㅎ'); await mark('ㅏ', [0, 1]); await put('ㅏ'); await told('ㄴ', 'ㄱ그글'); }); await name('빈 칸에서 커서가 숫자 앞에 남는다', async () => { await behind('2'); await put('0'); await behind('2'); await put('6'); await told('ㄴ녀년'); }); await name('글 앞에 쓰는데 커서가 첫소리 앞에 남는다', async () => { await p.keyboard.insertText('ㅎ 뒤'); await js(() => document.activeElement.setSelectionRange(0, 0)); await behind('ㅎ'); await mark('ㅏ', [0, 1]); await put('ㅏ'); await told('ㄴ'); });
  // 채팅에 쓰다가 다른 AI로 넘어갔다 와도 쓰던 글이 온전하고, 첫 글자를 조합하다가 같은 칸의 앞을 눌러도 이어 쓸 수 있다
  const box = p.locator('.cbox textarea'), turn = async w => { await js(w => { app.chat(w, true); }, w); await D.until(w => app.chatWho === w && app.talks[w].ready && document.activeElement?.matches('.cbox textarea'), w); await wait(100); }; await D.keys(); await turn('claude'); await four(); await long(); await turn('gpt'); await turn('claude'); got['채팅: 다른 AI에 다녀온다'] = bare(await box.inputValue());
  await box.fill(''); await wait(60); await put('ㅂ'); await mark('ㅕ'); await put('ㅕ'); await mark('ㄹ'); await jump(box, 8); await told('안'); await wait(60); got['채팅: 첫 글자를 조합하다가 앞에 이어 쓴다'] = bare(await js(() => { const el = document.querySelector('.cbox textarea'); el.blur(); return el.value; })); await box.fill(''); await js(() => app.closeChat()); await end();
  assert.deepEqual(typing, ['3', '6', '3', '2', '4', '7+', '8+', '5', '5', '3', '4', '3', '5', '5', '7+'], '치는 동안에는 입력기가 센 글자 수 그대로다(+는 자리만 채우는 글자가 있다는 뜻)');
  assert.deepEqual(got, { '다음 글쇠가 첫소리를 덮는다': '한글', '받침이 둘': '닭과 값', '첫 글자만 조합 없이': '한글', '보통 때': '한글', '빈 칸': '한글', '빈 칸: 받침이 둘': '닭과 값', '느린 맥: 중간에 조합으로 갈아탄다': '닭과 값', '느린 맥: 낱말이 끝날 때까지 조합하지 않는다': '밝기', '느린 맥: 빈칸을 친다': '한 글', '느린 맥: 다음 낱자가 첫소리를 덮는다': '한글', '느린 맥: 지우고 다시 친다': '한글', '빈 칸에서 커서가 첫소리 앞에 남는다': '한글', '빈 칸에서 커서가 숫자 앞에 남는다': '2026년', '글 앞에 쓰는데 커서가 첫소리 앞에 남는다': '한ㅎ 뒤', '채팅: 다른 AI에 다녀온다': '닭과 값', '채팅: 첫 글자를 조합하다가 앞에 이어 쓴다': '안별' });
});
/** 맥 시험이 기록에 남긴 차례(mac.test.cjs의 brief)를 그대로 되풀이한다. ㄱ298은 누른 글쇠, +ㄷ0~2는 조합 없이 그 자리에 들어온 글, [2~2는 조합 시작, ~ㄱ은 조합하는 글, ]는 조합 끝, _는 빈칸, ⌫은 지우기(조합하던 중이면 신호만), …는 한참 쉬기, ✂는 앱이 스스로 칸을 비우기, ▣는 메뉴 막대를 마우스로 눌러 모두 고르기(글쇠도 마우스도 화면에는 알려 주지 않는다), "2026은 숫자를 그대로 치기. 마지막에 조합하던 글은 입력기처럼 Return보다 먼저 끝낸다 */
const play = async ({ put, mark, press }, log) => {
  let text = '', over, first = true; for (const x of log.split(' ')) {
    const [, s, a, b] = /^[+[](\D*)(\d+)~(\d+)$/.exec(x) || [], say = s => s.replaceAll('_', ' ');
    if (x[0] === '+') { if (!first) await js(at => document.activeElement.setSelectionRange(...at), [+a, +b]); await put(say(s)); first = false; } // 처음에는 칸이 열릴 때 골라진 그대로 덮는다
    else if (x[0] === '[') over = a === b ? null : [+a, +b]; else if (x === ']') { await put(text); text = ''; } else if (x === '…') await wait(900); else if (x === '✂') await js(() => { document.activeElement.value = ''; }); else if (x === '▣') await js(() => document.execCommand('selectAll')); else if (x[0] === '"') await put(x.slice(1));
    else if (x[0] === '~') { text = say(x.slice(1)); await mark(text, over); over = null; } else if (x[0] === '⌫') await (text ? press('Backspace') : key('Backspace')); else await press(say(x[0]));
  }
  if (text) await put(text);
};
test('입력기가 글쇠를 버려도 낱말은 온전하다', async () => {
  // 누른 신호는 왔는데 글이 오지 않은 글쇠가 버려진 글쇠다(hangul.js 2번). 앞의 셋은 겹을 실제 맥(27, 26, 27)에서 시험하다가 틀렸던 차례 그대로다
  await renewals(); await fresh(); const t = await typist(), got = {}, want = {}, pop = async (n, right, log) => { got[n] = await old(() => play(t, log)); want[n] = right; }, name = async (n, right, log) => { got[n] = await blank(() => play(t, log)); want[n] = right; };
  await pop('받침 하나', '닭과 값', '+ㄷ0~2 ㄷ0 ㅏ38 [0~1 ~ㅏ ㄹ138 ~ㅏ ] [1~1 ~ㄹ ㄱ298 ~ㄹ ] ㄱ437 [2~2 ~ㄱ ㅗ768 ~고 ㅏ939 ~과 _1356 ~과_ ] ㄱ1618 [4~4 ~ㄱ ㅏ1891 ~가 ㅂ2198 ~갑 ㅅ2459 ~값');
  await pop('첫소리와 마지막 글쇠', '한글', '+ㅎ0~2 ㅎ0 ㅏ91 [0~1 ~ㅏ ㄴ449 ~ㅏ ] [1~1 ~ㄴ ㄱ783 ~ㄴ ] ㅡ896 [2~2 ~ㅡ ㄹ1203 ~ㅡ ]');
  await name('맨 처음 글쇠', '한글', 'ㅎ0 ㅏ45 +ㅏ0~0 +ㅏ0~1 ㄴ224 +ㄴ1~1 +ㄴ1~2 ㄱ324 +ㄱ2~2 +그2~3 ㅡ512 ㄹ696 [3~3 ~ㄹ'); await name('맨 처음 글쇠, 바로 조합으로 갈아탄다', '한글', 'ㅎ0 ㅏ90 [0~0 ~ㅏ ㄴ180 ~ㅏ ] [1~1 ~ㄴ ㄱ270 ~ㄴ ] [2~2 ~ㄱ ㅡ360 ~그 ㄹ450 ~글');
  // 채우면 안 되는 때: 빠진 것을 보고 다시 쳤다, 지우고 다시 쳤다, 버려진 것이 없다
  await name('빠진 것을 보고 다시 친다', '한글', 'ㅎ0 … ㅎ900 +ㅎ0~0 ㅏ990 [0~1 ~ㅏ ㄴ1080 ~ㅏ ] [1~1 ~ㄴ ㄱ1170 ~ㄴ ] [2~2 ~ㄱ ㅡ1260 ~그 ㄹ1350 ~글'); await name('지우고 다시 친다', '강', 'ㄱ0 +ㄱ0~0 +가0~1 ㅏ90 ㅁ180 ⌫ ㄱ270 +ㄱ0~0 +가0~1 ㅏ360 ㅇ450 [1~1 ~ㅇ');
  await name('평소대로', '하나 ㅋㅋ 갑시', 'ㅎ0 [0~0 ~ㅎ ㅏ90 ~하 ㄴ180 ~한 ㅏ270 ~하 ] [1~1 ~나 _360 ~나_ ] ㅋ450 [3~3 ~ㅋ ㅋ540 ~ㅋ ] [4~4 ~ㅋ _630 ~ㅋ_ ] ㄱ720 [6~6 ~ㄱ ㅏ810 ~가 ㅂ900 ~갑 ㅅ990 ~값 ㅣ1080 ~갑 ] [7~7 ~시');
  await name('빠진 것을 다시 치는데 글이 글쇠보다 먼저 온다', '한글', 'ㅎ0 … +ㅎ0~0 ㅎ900 ㅏ990 [0~1 ~ㅏ ㄴ1080 ~ㅏ ] [1~1 ~ㄴ ㄱ1170 ~ㄴ ] [2~2 ~ㄱ ㅡ1260 ~그 ㄹ1350 ~글'); await name('이어지는 같은 글자 가운데 빠진 것을 다시 친다', '안녕', 'ㅇ0 +ㅇ0~0 ㅏ90 [0~1 ~ㅏ ㄴ180 ~ㅏ ] [1~1 ~ㄴ ㄴ270 … ㄴ1170 ~ㄴ ] [2~2 ~ㄴ ㅕ1260 ~녀 ㅇ1350 ~녕');
  await name('쉬엄쉬엄 친다', '한글', 'ㅎ0 … ㅏ900 [0~0 ~ㅏ … ㄴ1800 ~ㅏ ] [1~1 ~ㄴ ㄱ1890 ~ㄴ ] [2~2 ~ㄱ ㅡ1980 ~그 ㄹ2070 ~글'); await name('앱이 칸을 비운 뒤에 친다', '닭', 'ㄴ0 +ㄴ0~0 ㅔ90 [0~1 ~ㅔ ] ✂ ㄷ180 [0~0 ~ㄷ ㅏ270 ~다 ㄹ360 ~달 ㄱ450 ~닭');
  // 화면이 아주 바쁘면 입력기가 커서 자리를 늦게 알고 앞 글자를 덮는다. 첫 줄은 화면을 40배 느리게 만든 macOS 26에서 겹이 "202녀ㅕㄴ"으로 틀렸던 차례다. 마지막 줄은 앞 글을 잃은 뒤이므로, 늦게 온 글쇠를 버려진 글쇠로 보고 또 넣으면 안 된다
  await pop('자리를 잘못 알고 숫자를 덮는다', '2026년', '"2026 ㄴ0 +ㄴ4~4 +녀3~4 ㅕ468 ㄴ543 [4~5 ~ㄴ'); await name('자리를 잘못 알고 숫자를 덮는데 조합으로 갈아탄다', '3나라', '"3 ㄴ0 +ㄴ1~1 ㅏ90 [0~1 ~ㅏ ㄹ180 ~ㅏ ] [2~2 ~ㄹ ㅏ270 ~라'); await name('자리를 잘못 알고 앞 글자를 덮는다', '가나다', 'ㄱ0 +ㄱ0~0 +가0~1 ㅏ90 ㄴ180 +ㄴ1~1 +나0~1 ㅏ270 ㄷ360 [2~2 ~ㄷ ㅏ450 ~다'); await name('앱이 칸을 비운 뒤에 늦은 글자가 온다', '녀ㄴ', 'ㄴ0 +ㄴ0~0 ✂ +녀0~0 ㅕ90 ㄴ180 [1~1 ~ㄴ');
  // 느린 맥에서는 둘째 낱말에서도 버린다. 화면을 40배 느리게 만든 macOS 27에서 겹이 "안녕하세요 한ㅡㄹㅡㄹ"로 틀렸던 차례다. 둘째 줄은 손으로 지우고 이어 친 것이라 입력기가 넣은 그대로 두어야 한다
  await pop('둘째 낱말에서 글쇠 셋을 버린다', '안녕하세요 한글을', 'ㅇ0 +ㅇ0~3 +아0~1 ㅏ433 ㄴ845 [1~1 ~ㄴ ㄴ888 ~ㄴ ] [2~2 ~ㄴ ㅕ1296 ~녀 ㅇ1404 ~녕 ㅎ1675 ~녕 ] [3~3 ~ㅎ ㅏ1872 ~하 ㅅ2034 ~핫 ㅔ2172 ~하 ] [4~4 ~세 ㅇ2588 ~셍 ㅛ2814 ~세 ] [5~5 ~요 _3078 ~요_ ] ㅎ3531 [7~7 ~ㅎ ㅏ3789 ~하 ㄴ4015 ~한 ㄱ4434 ~한 ] ㅡ4536 [8~8 ~ㅡ ㄹ4756 ~ㅡ ] [9~9 ~ㄹ ㅇ5052 ~ㄹ ] ㅡ5297 [10~10 ~ㅡ ㄹ5391 ~ㅡ ] [11~11 ~ㄹ');
  await name('지우고 이어 친 것은 그대로 둔다', '하ㄴ', 'ㅎ0 [0~0 ~ㅎ ㅏ90 ~하 ㄴ180 ~한 ㅏ270 ~하 ] [1~1 ~나 ⌫ ~ㄴ ⌫ ~ ㄴ450 [1~1 ~ㄴ');
  // 모두 골라 새로 쓰면, 앞서 친 글쇠를 버려진 글쇠로 보고 지운 글을 되살리면 안 된다
  await name('메뉴로 모두 고르고 새로 쓴다', '하루', 'ㅇ0 [0~0 ~ㅇ ㅗ90 ~오 ㄴ180 ~온 ㅡ270 ~오 ] [1~1 ~느 ㄹ360 ~늘 _450 ~늘_ ] ㅇ540 [3~3 ~ㅇ ㅏ630 ~아 ㄴ720 ~안 ㄴ810 ~안 ] [4~4 ~ㄴ ㅕ900 ~녀 ㅇ990 ~녕 ] ▣ ㅎ1080 [0~0 ~ㅎ ㅏ1170 ~하 ㄹ1260 ~할 ㅜ1350 ~하 ] [1~1 ~루');
  await name('한 낱말만 있는 칸을 메뉴로 모두 고르고 새로 쓴다', '사진', 'ㄱ0 [0~0 ~ㄱ ㅏ90 ~가 ] ▣ ㅅ180 [0~0 ~ㅅ ㅏ270 ~사 ㅈ360 ~샂 ㅣ450 ~사 ] [1~1 ~지 ㄴ540 ~진');
  await t.end(); assert.deepEqual(got, want);
});
/** 타이틀과 마커가 하나씩 있는 새 프로젝트에서 글 칸을 여는 도구들. half와 one은 맥을 켠 뒤 처음 치는 '한글'과 '별'이고, 마지막 글자를 조합하는 중에 멈춘다 */
const desk = async t => {
  await fresh(); await D.keys(); const { item } = await run('title.add', { kind: 'lower', text: '제목', at: 0, dur: 4 }), { marker } = await run('mark.add', { at: 1, name: '옛 마커' }), p = D.page, it = k => js(([id, k]) => app.L.by.get(id).it[k], [item, k]).then(bare);
  return { item, marker, box: p.locator('.cbox textarea'), nm: p.locator('#insp input.long').first(), memo: p.locator('#insp textarea').first(), words: p.locator('#insp textarea').first(), it, title: () => js(id => app.L.by.get(id).it.p.t, item).then(bare), mk: () => js(id => app.L.all.flatMap(e => e.it.markers || []).find(m => m.id === id).name, marker).then(bare), ev: () => js(() => app.lib.events[0].name).then(bare),
    tab: async n => { await js(([id, n]) => { document.activeElement?.blur?.(); app.pick({ items: [id] }); app.setPref('inTab', { ...app.prefs.inTab, title: n }); }, [item, n]); await wait(200); }, all: async el => { await el.click(); await key(`${CMD}+a`); }, out: async () => { await p.mouse.click(...await D.bare()); await wait(200); }, chat: async () => { await p.locator('button[aria-label^="Claude와"]').click(); await D.until(() => document.activeElement?.matches('.cbox textarea')); await wait(300); },
    pop: async () => { await run('mark.set', { marker, name: '옛 마커' }); await js(id => app.tl.markerPop({ m: { id } }, 300, 40), marker); await D.until(() => document.activeElement?.matches('.pop input')); await wait(60); }, rename: async (sel, open) => { await open.first().dblclick(); await D.until(s => document.activeElement?.matches(s), sel); await wait(60); }, side: async () => p.locator('#side .nvb', { hasText: await js(() => app.lib.events[0].name) }),
    half: async () => { await t.put('ㅎ'); await t.mark('ㅏ', [0, 1]); await t.put('ㅏ'); await t.told('ㄴ'); await t.mark('ㄱ'); await t.mark('그'); await t.mark('글'); }, one: async () => { await t.put('ㅂ'); await t.mark('ㅕ'); await t.put('ㅕ'); await t.mark('ㄹ'); } };
};
test('조합하던 한글을 두고 다른 칸을 누르면 입력기를 새로 시작시킨다', async () => {
  // 맥에서만 필요한 일이라, 본체에 부탁하는 때와 부탁하면 안 되는 때만 본다(hangul.js 3번)
  const n = await renewals(), t = await typist(), { mark, put } = t, k = await desk(t), p = D.page; await k.tab('title');
  await k.all(k.words); await mark('ㄱ'); await mark('가'); await put('가'); await mark('값'); await wait(150); assert.equal(await n(), 0, '치는 동안'); await k.chat(); assert.equal(await n(), 1, '단추를 눌러 채팅으로 옮겨 갔다'); assert.equal(await k.title(), '가값', '조합하던 글자가 남는다');
  await mark('안'); await jump(k.box, 8); assert.equal(await n(), 2, '같은 칸의 다른 자리를 눌렀다'); assert.deepEqual(await js(() => { const a = document.activeElement; return [a.matches('.cbox textarea'), a.value, a.selectionStart]; }), [true, '안', 0], '누른 자리에서 이어서 쓴다');
  await mark('녕'); await put('녕'); await wait(150); await k.words.click(); await wait(300); assert.equal(await n(), 2, '입력기가 끝낸 뒤에 옮겨 갔다'); assert.equal(await k.box.inputValue(), '녕안');
  await k.pop(); await mark('다'); await k.box.click(); await wait(300); assert.equal(await p.locator('.pop').count(), 0); assert.equal(await n(), 3, '조합하던 칸이 사라졌다(바깥을 누르면 닫히는 칸)'); assert.equal(await js(() => document.activeElement.matches('.cbox textarea')), true); assert.equal(await k.mk(), '다');
  // 초점을 빌려주지 못했으면(다른 앱이 앞에 있을 때) 초점 신호도 숨기지 않는다. 숨기면 바로 떠난 이름 칸이 떠난 줄 모르고 저장하지 않는다
  const was = await k.ev(); await mark('라'); await (await k.side()).first().dblclick(); await js(async () => { const nap = ms => new Promise(ok => setTimeout(ok, ms)); let el; for (let i = 0; i < 600 && !(el = document.activeElement).matches('#side .inl'); i++) await nap(5); await nap(90); el.value = '바로 떠난 이름'; el.blur(); }); await wait(200);
  assert.equal(await n(), 4, '이름 칸으로 옮겨 갔다'); assert.equal(await k.ev(), '바로 떠난 이름'); await run('lib.renameEvent', { event: await js(() => app.lib.events[0].id), name: was });
  await t.end(); await k.box.fill(''); await js(() => app.closeChat());
});
test('한글을 조합하던 중에 누른 ⌘ 단축키도 한 번에 듣는다', async () => {
  // 맥의 입력기는 단축키 신호를 먼저 보내고, 바로 뒤에 조합하던 글자를 마저 넣는다. 그 글자는 치던 칸에 남아야 한다. 신호만 화면에 오고 메뉴 막대에는 가지 않으므로, 글에 쓰는 ⌘A와 ⌘V도 앱이 대신 해야 한다
  await renewals(); const t = await typist(), { mark, put } = t, k = await desk(t), many = () => js(() => app.L.all.length), short = async (key, code, last, more = 0) => { await mark(last); await t.c.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: 229, modifiers: (MAC ? 4 : 2) + more }); await put(last); }; await k.tab('title');
  await k.all(k.words); await mark('가'); await put('가'); await short('9', 'Digit9', '값', 1); await D.until(() => document.activeElement?.matches('.cbox textarea')); await wait(300); assert.equal(await k.title(), '가값', '타이틀을 쓰다가 채팅을 열었다'); assert.equal(await k.box.inputValue(), '');
  await js(() => { app.pick({ items: [] }); app.goto(2 * 705600000); }); const was = await many(); await short('b', 'KeyB', '녕'); await wait(300); assert.equal(await many(), was + 1, '메뉴 막대가 듣는 단축키는 한 번만 실행된다'); assert.equal(await k.box.inputValue(), '녕');
  await short('a', 'KeyA', '하'); await wait(300); await t.told('새'); assert.equal(await k.box.inputValue(), '새', '⌘A로 모두 고르고 새로 쓴다'); await D.app.evaluate(({ clipboard }) => clipboard.writeText('붙인 글')); await short('v', 'KeyV', ' 뒤'); await wait(400); assert.equal(await k.box.inputValue(), '새 뒤붙인 글', '⌘V는 한 번만 붙인다'); await t.end(); await k.box.fill(''); await js(() => app.closeChat());
});
test('이름 칸과 사라지는 칸에도 완성된 한글이 저장된다', async () => {
  // 겹과 달리 마디에는 칸을 떠날 때(change) 저장하는 칸과, 바깥을 누르면 통째로 사라지는 칸이 있다. 마지막 글자를 조합하는 중에 떠난다. change는 blur보다 먼저 온다
  await renewals(); const t = await typist(), k = await desk(t), p = D.page, got = {}, { half, one, out } = k;
  // 저장된 값이 바뀔 때마다 풀린 자모나 자리만 채우는 글자가 섞이지 않았는지도 본다. 뷰어는 이 값을 그린다
  await js(() => { window.odd = []; window.watch = () => { const m = /.{0,12}[\u1100-\u11ff\u2060]+.{0,6}/.exec(JSON.stringify([app.S?.spine, app.lib.events.map(e => e.name)])); if (m) odd.push(m[0]); }; app.on('state lib', () => window.watch()); });
  await k.tab('info'); await k.all(k.nm); await half(); await out(); got['인스펙터 이름: 바깥'] = await k.it('name'); await k.tab('info'); await k.all(k.nm); await one(); await k.chat(); await js(() => app.closeChat()); got['인스펙터 이름: 한 글자, 단추'] = await k.it('name');
  await k.tab('info'); await k.all(k.nm); await half(); const next = (await ids())[0]; await p.mouse.click(...await D.at(next, 2.2, .5)); await wait(300); got['인스펙터 이름: 다른 클립을 누른다'] = await k.it('name'); assert.deepEqual(await js(id => [app.sel.items, app.L.by.get(id).it.name], next), [[next], '파랑'], '누른 클립의 이름은 그대로다');
  await k.tab('info'); await k.memo.click(); await half(); await out(); got['인스펙터 메모: 바깥'] = await k.it('note');
  for (const [n, f] of [['타이틀: 바깥', half], ['타이틀: 한 글자, 바깥', one]]) { await k.tab('title'); await k.all(k.words); const was = await js(() => app.doc.history.length); await f(); await out(); got[n] = await k.title(); assert.equal(await js(() => app.doc.history.length) - was, 1, n + ': 한 번 쓴 글은 되돌리기 하나로 남는다'); }
  for (const [n, f, go] of [['마커: 바깥', half, out], ['마커: 한 글자, 바깥', one, out], ['마커: 한 글자, Esc', one, () => key('Escape')]]) { await k.pop(); await f(); await go(); await wait(100); got[n] = await k.mk(); assert.equal(await p.locator('.pop').count(), 0, n); }
  // 맥에서 조합하던 중에 Return을 누르면 가짜 Return이 먼저 오고, 입력기가 글자를 마저 넣은 뒤에 진짜가 온다
  await k.pop(); await half(); await t.press('Enter'); await wait(60); assert.equal(await p.locator('.pop input').count(), 1, '가짜 Return에는 닫히지 않는다'); await t.put('글'); await key('Enter'); await wait(100); got['마커: Return'] = await k.mk(); assert.equal(await p.locator('.pop').count(), 0);
  await js(() => { app.setPref('index', true); app.setPref('indexTab', 'tags'); }); await wait(200); await k.rename('#index .inl', p.locator('#index .ixr[role=button]')); await one(); await out(); got['색인의 마커 이름: 한 글자, 바깥'] = await k.mk(); await js(() => { app.setPref('index', false); app.setPref('indexTab', 'clips'); });
  const was = await js(() => app.lib.events[0].name); await k.rename('#side .inl', await k.side()); await one(); await out(); got['이벤트 이름: 한 글자, 바깥'] = await k.ev(); await run('lib.renameEvent', { event: await js(() => app.lib.events[0].id), name: was });
  assert.deepEqual(await js(() => { window.watch = () => { }; return odd; }), [], '저장된 글에 풀린 자모가 섞였다'); await t.end();
  assert.deepEqual(got, { '인스펙터 이름: 바깥': '한글', '인스펙터 이름: 한 글자, 단추': '별', '인스펙터 이름: 다른 클립을 누른다': '한글', '인스펙터 메모: 바깥': '한글', '타이틀: 바깥': '한글', '타이틀: 한 글자, 바깥': '별', '마커: 바깥': '한글', '마커: 한 글자, 바깥': '별', '마커: 한 글자, Esc': '별', '마커: Return': '한글', '색인의 마커 이름: 한 글자, 바깥': '별', '이벤트 이름: 한 글자, 바깥': '별' });
});

test('찾기 칸은 치는 중인 첫 낱말로도 찾고, Esc로 비우면 입력기에도 알린다', async () => {
  // 첫 낱말을 치는 동안 칸에는 풀린 자모와 자리만 채우는 글자가 섞여 있다(밝은 네 글쇠). 그대로 찾으면 아무것도 나오지 않는다
  await renewals(); const t = await typist(), k = await desk(t), p = D.page, got = {}, was = await js(id => app.lib.clips[id].name, C.coral), N = '밝기 시험', text = q => js(q => [...document.querySelectorAll(q)].map(e => e.textContent), q);
  await D.app.evaluate(({ ipcMain }) => { global.nudged = 0; global.tally = () => { global.nudged++; }; ipcMain.on('nudge', global.tally); }); const nudged = () => D.app.evaluate(() => global.nudged);
  await run('item.set', { items: [k.item], name: N }); await run('clip.set', { clips: [C.coral], name: N }); await js(() => { app.setPref('index', true); app.setPref('indexTab', 'clips'); app.setPref('fx', 'trans'); }); await wait(300);
  const find = async (n, box, keys, list) => { await box.click(); await t.put(keys[0]); await t.told(...keys.slice(1)); await wait(250); got[n] = [(await box.inputValue()).length, await list()]; }, esc = async (n, box) => { await key('Escape'); await t.told('ㅎ하한'); await wait(100); const n0 = await nudged(); await key('Escape'); await wait(100); got[n].push(await box.inputValue(), await nudged() - n0); }, bright = ['ㅂ', 'ㅏ', 'ㄹ', 'ㄱ', 'ㄱ기'];
  let box = p.locator('#brow .bfind input'); await find('브라우저', box, bright, () => js(() => app.browser.tiles.map(t => t.c.name))); await esc('브라우저', box); box = p.locator('#index .bfind input'); await find('색인', box, bright, async () => (await text('#index .ixl .ixr')).map(x => x.includes(N))); await esc('색인', box);
  box = p.locator('#fx .bfind input'); await find('트랜지션', box, bright, () => text('#fx .fxt')); await esc('트랜지션', box); await key(`${CMD}+Shift+p`); await find('명령 찾기', p.locator('.pal input'), ['ㅎ', 'ㅜ', 'ㄹ', 'ㅌ', 'ㅇ어'], async () => (await text('.pal .pl')).includes('훑어보기')); await key('Escape');
  await t.end(); await D.app.evaluate(({ ipcMain }) => { ipcMain.removeListener('nudge', global.tally); }); await run('clip.set', { clips: [C.coral], name: was }); await js(() => { app.setPref('index', false); app.setPref('fx', ''); });
  assert.deepEqual(got, { '브라우저': [5, [N], '', 1], '색인': [5, [true], '', 1], '트랜지션': [5, ['밝기 순서 디졸브'], '', 1], '명령 찾기': [5, true] });
});
test('소리: 크기 맞추기, 말 없는 곳 자르기, 박자 찾기', async () => {
  await fresh([C.blue]); const peak = await js(async () => { const e = app.L.all[0]; return (await app.run('auto.level', { items: [e.it.id] }, { quiet: true })) || 0; }); fact('크기 맞추기', peak); assert.notEqual(await js(() => app.L.all[0].it.a?.vol ?? 0), 0, '음량이 바뀐다');
  await run('project.new', { name: '말', w: 640, h: 360, fps: '30' }); await run('edit.append', { clips: [C.talk] }); await run('auto.silence', {}); const L = await line(), sum = L.reduce((s, x) => s + x[3], 0); fact('말 없는 곳을 자른 뒤', L.map(x => x.slice(2, 4))); assert.equal(L.length, 3, JSON.stringify(L)); assert.ok(sum > 4.3 && sum < 5.6, '남은 길이 ' + sum);
  await run('project.new', { name: '박자', w: 640, h: 360, fps: '30' }); await run('edit.append', { clips: [C.beat] }); const r = await js(() => app.run('auto.beats', { items: [app.L.all[0].it.id] }, { quiet: true })); fact('박자', r); near(r.bpm, 120, 1.5, 'BPM'); assert.ok(r.n > 12);
  await fresh([C.talk]); await run('edit.connect', { clips: [C.beat], at: 0 }); const mid = await js(() => { const id = app.L.all.find(e => e.it.name === '박자').it.id; app.pick({ items: [id] }); return id; }); await run('auto.duck', {}); const K = await js(id => app.L.by.get(id).it.a?.vol?.k?.map(k => [k[0] / 705600000, k[1]]), mid); fact('말할 때 음악 줄이기', K); assert.ok(K?.length >= 8 && Math.min(...K.map(k => k[1])) === -14, '역할을 정하지 않은 음악도 골라서 시키면 줄인다'); await undo();
  await js(() => app.pick({ items: [] })); await go(1); await js(async () => { const { flat, fire } = await import('app://madi/app/ui/menus.js'); fire(app, flat(app).find(x => x.label === '컷을 박자에 맞추기')); }); await D.until(id => app.L.by.get(id) && app.lib.media[app.L.by.get(id).it.media].beats, mid); await wait(300); assert.deepEqual(D.errors, []);
});
test('내레이션을 녹음해 재생선에 놓는다', async () => {
  await fresh(); await go(2); await js(() => app.setPref('voice', { count: false, mute: true, mic: '' })); await key(`${CMD}+Alt+Digit8`); await D.page.locator('.recbtn').waitFor(); await wait(900); await D.page.locator('.recbtn').click(); await wait(1900); await key('Space'); await D.until(() => app.L.all.some(e => /내레이션/.test(e.it.name))); const n = (await line()).find(x => /내레이션/.test(x[1])); fact('내레이션', n); near(n[2], 2, .001); assert.ok(n[3] > 1 && n[3] < 4); assert.equal(n[4], -1); await wait(300); await shot('voice'); await key('Escape'); await undo(); assert.equal((await line()).some(x => /내레이션/.test(x[1])), false, '한 번에 되돌아간다');
});
test('⌘E 창에서 내보낸 파일이 타임라인과 같다', async () => {
  await fresh(); const [a, b] = await ids(); await run('edit.trim', { item: a, side: 'end', by: -2 }); await run('trans.add', { kind: 'dissolve', items: [b], where: 'start', dur: .5 }); await run('cap.add', { list: [[1, 2, '자막']] }); const out = f('완성.mp4'); await answer('save', [out]); await key(`${CMD}+e`); await D.page.locator('.dlg').waitFor(); await wait(400); await shot('export'); const t = Date.now(); await D.page.locator('.dfoot .pri').click(); await D.until(() => [...document.querySelectorAll('.toast')].some(t => /내보냈습니다: 완성/.test(t.textContent)), null, 90000); fact('8초 영상을 창에서 내보낸 시간(ms)', Date.now() - t);
  const [id] = await D.media(out), m = await js(id => { const m = app.lib.media[app.lib.clips[id].media]; return [m.video.w, m.video.h, m.video.fps, +(m.dur / 705600000).toFixed(2), !!m.audio]; }, id); assert.deepEqual([m[0], m[1], m[2], m[4]], [640, 360, 30, true]); near(m[3], 8, .06); await run('project.new', { name: '확인', w: 640, h: 360, fps: '30' }); await run('edit.append', { clips: [id] }); near(M.whenIs(await M.pixels(D, 2.4), 5), 2.4, .02); near(M.whenIs(await M.pixels(D, 6), 5), 3, .03, '둘째 클립의 3초'); const c = M.mean(await M.pixels(D, 6)); assert.ok(c[0] > c[2] + 40, '산호색 ' + c.map(Math.round));
});
test('FCPXML로 내보내고 다시 읽으면 같은 타임라인이다', async () => {
  await fresh(); await run('edit.connect', { clips: [C.pic], at: 1, from: 0, to: 2 }); await run('speed.set', { items: [(await ids()).at(-1)], rate: 200 }); await run('title.add', { kind: 'basic', text: '제목 & <글>', at: .5, dur: 2 }); await run('cap.add', { list: [[1, 2, '자막 “하나”']] }); const now = () => js(() => app.L.all.map(e => [e.it.type, e.it.type === 'title' || e.it.type === 'cap' ? e.it.p?.t || e.it.t || '' : e.it.name, +(e.abs / 705600000).toFixed(3), +((e.end - e.abs) / 705600000).toFixed(3), e.lane].join(' ')).sort()), was = await now(), out = f('주고받기.fcpxml'); await answer('save', [out]); await js(async () => (await import('/app/files.js')).exportXml(app)); await D.until(() => [...document.querySelectorAll('.toast')].some(t => /저장했습니다/.test(t.textContent))); assert.match(fs.readFileSync(out, 'utf8'), /<fcpxml version="1\.10">/);
  const n = await js(() => app.S.id); await answer('open', [out]); await js(async () => (await import('/app/files.js')).importDialog(app)); await D.until(n => app.S && app.S.id !== n, n); assert.deepEqual(await now(), was);
});
test('FCPXML의 싱크 클립과 멀티캠, 먼저 시작하는 연결 클립을 제자리에 읽는다', async () => {
  const asset = (id, k) => `<asset id="${id}" name="${id}" start="${k}s" duration="20s" ${id[0] === 'v' ? 'hasVideo="1" format="f" ' : ''}hasAudio="1"><media-rep kind="original-media" src="file:///없음/${id}.mov"/></asset>`;
  const got = await js(async text => { const { readXml } = await import('app://madi/app/cmd/fcpxml.js'), { layout } = await import('app://madi/app/model/seq.js'), b = readXml(text).build({ media: {}, clips: {}, projects: {}, events: [{ id: 'e', name: '이벤트', clips: [], projects: [] }] }), SEC = 705600000, show = S => layout(S).all.map(e => [e.it.type === 'gap' ? '빈' : e.it.name, e.lane, e.abs / SEC, e.it.dur / SEC, (e.it.start || 0) / SEC, e.it.only || ''].join(' ')); return { all: show(b.lib.projects[b.project]), ...Object.fromEntries(Object.values(b.lib.clips).filter(c => c.kind === 'comp').map(c => [c.name, show(c)])), skipped: b.skipped, 크기: b.lib.projects[b.project].spine.at(-1).x }; }, `<?xml version="1.0"?><!DOCTYPE fcpxml><fcpxml version="1.10"><resources><format id="f" frameDuration="1/25s" width="1280" height="720"/>${asset('v1', 100)}${asset('v2', 0)}${asset('a1', 50)}<media id="m" name="두 대"><multicam format="f" tcStart="10s"><mc-angle name="왼쪽" angleID="L"><asset-clip ref="v1" name="왼쪽" offset="10s" duration="20s"/></mc-angle><mc-angle name="오른쪽" angleID="R"><gap offset="10s" duration="2s"/><asset-clip ref="v2" name="오른쪽" offset="12s" duration="18s"/></mc-angle></multicam></media></resources><library><event name="이벤트"><project name="읽기"><sequence format="f"><spine>
    <asset-clip ref="v2" name="하나" offset="0s" start="3s" duration="4s"/>
    <asset-clip ref="v2" name="둘" offset="4s" start="10s" duration="4s"><asset-clip ref="v1" name="먼저" lane="1" offset="9s" start="105s" duration="2s"><title name="위의 위" lane="1" offset="106s" duration="1s"/></asset-clip></asset-clip>
    <sync-clip name="맞춘 것" offset="8s" start="103s" duration="5s"><asset-clip ref="v1" name="그림" offset="100s" duration="20s"><asset-clip ref="a1" name="녹음기" lane="-1" offset="101s" start="52s" duration="10s"/></asset-clip><sync-source sourceID="storyline"><audio-role-source role="dialogue" active="0"/></sync-source></sync-clip>
    <mc-clip ref="m" name="두 대" offset="13s" start="13s" duration="6s"><mc-source angleID="R" srcEnable="video"><adjust-transform scale="1.5 1.5"/></mc-source><mc-source angleID="L" srcEnable="audio"/></mc-clip>
  </spine></sequence></project></event></library></fcpxml>`);
  assert.deepEqual(got, { all: ['하나 0 0 4 3 ', '먼저 1 3 2 5 ', '둘 0 4 4 10 ', '위의 위 2 4 1 0 ', '맞춘 것 0 8 5 3 ', '두 대 0 13 6 3 '], '맞춘 것': ['그림 0 0 20 0 v', '녹음기 -1 1 10 2 '], '두 대': ['빈 0 0 2 0 ', '왼쪽 -1 0 20 0 a', '오른쪽 0 2 18 0 v'], skipped: [], 크기: { scale: 150 } });
});

test('보관함은 저절로 저장되고, 다시 켜면 그대로다', async () => {
  await fresh(); await go(3); await key(`${CMD}+b`); await run('project.set', { name: '남길 것' }); const was = await brief(), name = await js(() => app.S.name); await D.until(() => !app.doc.dirty); await wait(400); await D.quit(); await D.launch(DATA); await D.until(() => !!app.S); assert.equal(await js(() => app.S.name), name, '보던 프로젝트가 열린다'); assert.equal(await brief(), was); assert.ok(Object.keys(await js(() => app.lib.clips)).length >= 6); await wait(700); await shot('again');
});
test('옮긴 파일은 없다고 알리고, 다시 연결하면 보인다', async () => {
  await fresh([C.coral]); const c0 = M.mean(await M.pixels(D, 1)), from = f('산호.mp4'), dir = f('옮긴 곳'), to = path.join(dir, '산호.mp4'); fs.mkdirSync(dir); fs.renameSync(from, to); await D.until(() => !app.doc.dirty); await D.quit(); await D.launch(DATA); const gone = () => js(() => Object.values(app.lib.media).filter(m => m.gone).map(m => m.name)); await D.until(() => Object.values(app.lib.media).some(m => m.gone)); assert.deepEqual(await gone(), ['산호.mp4']); await shot('lost');
  await answer('open', [to]); await js(async () => (await import('/app/files.js')).relink(app)); assert.deepEqual(await gone(), []); const c1 = M.mean(await M.pixels(D, 1)); for (const k of [0, 1, 2]) near(c1[k], c0[k], 2, '다시 연결한 화면');
});
test('글을 쓰는 중에도 ⌘ 단축키가 듣고, 채팅을 열면 커서가 바로 옮겨 간다', async () => {
  await fresh(); await D.keys(); await go(1); const { item } = await run('title.add', { kind: 'lower', text: '제목', at: 0, dur: 2 }); await js(id => { app.pick({ items: [id] }); app.talks.claude.link = null; }, item); await D.wait(200); const box = D.page.locator('#insp textarea').first(), text = () => js(id => app.L.by.get(id).it.p.t, item), many = () => js(() => app.L.all.length), type = s => D.page.keyboard.type(s), n = await many();
  await box.click(); await key(`${CMD}+a`); await type('새 제목'); assert.equal(await text(), '새 제목', '⌘A는 글을 고른다'); await key(`${CMD}+b`); assert.equal(await many(), n + 1, '글 칸에서 ⌘B'); await key(`${CMD}+z`); assert.equal(await many(), n + 1, '⌘Z는 글을 되돌린다'); assert.notEqual(await text(), '새 제목');
  await key(`${CMD}+Alt+Digit9`); assert.ok(await js(() => app.chatOpen && document.activeElement.matches('.cbox textarea')), '연결을 확인하기 전에도 채팅 칸에 커서가 있다'); await type('바로 쓴 말'); assert.equal(await js(() => app.talks.claude.draft), '바로 쓴 말'); await D.until(() => app.talks.claude.ready !== null); await D.wait(150);
  assert.equal(await D.page.locator('.cbox textarea').inputValue(), '바로 쓴 말', '확인이 끝나도 쓰던 말이 남는다'); await D.page.locator('.cbox textarea').fill(''); await js(() => app.closeChat());
});

test('작은 창에서도 단추가 창 안에 있다', async () => {
  await fresh(); await D.size(1080, 640); await wait(400); const out = await js(() => [...document.querySelectorAll('button')].filter(b => { const r = b.getBoundingClientRect(), s = getComputedStyle(b); return r.width && s.visibility !== 'hidden' && !b.closest('.scroll, .fxgrid, #tl, #brow, #insp, #side, #fx, #index, .toast') && (r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1); }).map(b => b.getAttribute('aria-label') || b.textContent)); assert.deepEqual(out, []); await shot('small'); await D.size(1440, 900);
});
