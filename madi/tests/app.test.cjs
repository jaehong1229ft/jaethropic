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
test('맥 입력기가 첫 글자를 따로 넣어도 한글이 모인다', async () => {
  // 맥을 켠 뒤 이 앱에서 처음 치는 한글은 첫소리가 조합 없이 들어온다. 실제 입력기가 보내는 순서(mac.test.cjs의 told로 적은 것)를 그대로 흉내 낸다
  const ime = await D.page.context().newCDPSession(D.page), put = text => ime.send('Input.insertText', { text }), mark = (text, over) => ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length, ...(over && { replacementStart: over[0], replacementEnd: over[1] }) }), told = async (...L) => { for (const x of L) { await mark(x[0]); await mark(x.at(-1)); await put(x.at(-1)); } }, got = {};
  await fresh(); const id = (await ids())[0], name = async (n, f) => { await js(id => { app.pick({ items: [id] }); app.dlg('renameItem'); }, id); await wait(300); await f(); await key('Enter'); if (await js(() => !!document.querySelector('.dlgwrap'))) await key('Enter'); got[n] = await js(id => app.L.by.get(id).it.name, id); };
  await name('다음 글쇠가 첫소리를 덮는다', async () => { await put('ㅎ'); await mark('ㅏ', [0, 1]); await put('ㅏ'); await told('ㄴ', 'ㄱ그글'); }); await name('받침이 둘', async () => { await put('ㄷ'); await mark('ㅏ', [0, 1]); await put('ㅏ'); await told('ㄹ', 'ㄱ', ['ㄱ', '과 '], 'ㄱ가갑값'); });
  await name('첫 글자만 조합 없이', async () => { await put('ㅎ'); await js(() => document.activeElement.setSelectionRange(0, 1)); await put('하'); await told('ㄴ', 'ㄱ그글'); }); await name('보통 때', () => told('ㅎ하한', 'ㄱ그글'));
  await ime.detach(); assert.deepEqual(got, { '다음 글쇠가 첫소리를 덮는다': '한글', '받침이 둘': '닭과 값', '첫 글자만 조합 없이': '한글', '보통 때': '한글' });
});

test('조합하던 한글을 두고 다른 칸을 누르면 입력기를 새로 시작시킨다', async () => {
  // 맥에서만 필요한 일이라, 본체에 부탁하는 때와 부탁하면 안 되는 때만 본다(hangul.js 3번)
  await fresh(); await D.keys(); await go(1); const { item } = await run('title.add', { kind: 'lower', text: '제목', at: 0, dur: 2 }); await js(id => app.pick({ items: [id] }), item); await wait(200); const ime = await D.page.context().newCDPSession(D.page), mark = text => ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }), put = text => ime.send('Input.insertText', { text });
  await D.app.evaluate(({ ipcMain }) => { global.renewed = 0; ipcMain.removeHandler('ime-renew'); ipcMain.handle('ime-renew', () => { global.renewed++; return false; }); }); const n = () => D.app.evaluate(() => global.renewed), title = D.page.locator('#insp textarea').first(), box = D.page.locator('.cbox textarea'), text = () => js(id => app.L.by.get(id).it.p.t, item);
  await title.click(); await key(`${CMD}+a`); await mark('ㄱ'); await mark('가'); await put('가'); await mark('값'); await wait(150); assert.equal(await n(), 0, '치는 동안'); await D.page.locator('button[aria-label^="Claude와"]').click(); await D.until(() => document.activeElement?.matches('.cbox textarea')); await wait(300); assert.equal(await n(), 1, '단추를 눌러 옮겨 갔다'); assert.equal(await text(), '가값', '조합하던 글자가 남는다');
  await mark('안'); await put('안'); await wait(150); await title.click(); await wait(300); assert.equal(await n(), 1, '입력기가 끝낸 뒤에 옮겨 갔다'); assert.equal(await box.inputValue(), '안'); await ime.detach(); await box.fill(''); await js(() => app.closeChat());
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
