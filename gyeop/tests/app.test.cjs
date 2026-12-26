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
test('맥 입력기가 첫 글자를 따로 넣어도 한글이 모인다', async () => {
  // 옛 글이 골라진 채로 열리는 칸에 맥을 켠 뒤 처음 치면, 첫소리가 조합 없이 들어오고 다음 글쇠의 조합이 그것을 덮는다. 실제 입력기가 보내는 순서(mac.test.cjs의 told로 적은 것)를 그대로 흉내 낸다
  // 흉내 글자를 치는 사이에 진짜 갱신(hangul.js 3번)이 끼면 조합이 끊긴다. 이 시험에서는 꺼 둔다
  await D.app.evaluate(({ ipcMain }) => { ipcMain.removeHandler('ime-renew'); ipcMain.handle('ime-renew', () => false); });
  const ime = await D.page.context().newCDPSession(D.page), put = text => ime.send('Input.insertText', { text }), mark = (text, over) => ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length, ...(over && { replacementStart: over[0], replacementEnd: over[1] }) }), told = async (...L) => { for (const x of L) { await mark(x[0]); await mark(x.at(-1)); await put(x.at(-1)); } }, got = {};
  const nm = D.page.locator('.lr .nm').first(), two = async () => { await put('ㄷ'); await mark('ㅏ', [0, 1]); await put('ㅏ'); await told('ㄹ', 'ㄱ', ['ㄱ', '과 '], 'ㄱ가갑값'); }, name = async (n, f) => { await nm.dblclick(); await D.page.locator('input.rename').waitFor(); await wait(60); await f(); await key('Enter'); got[n] = (await layers()).at(-1).name; };
  await run('file.new', { w: 900, h: 600 }); await js(() => gyeop.setTool('move')); await name('다음 글쇠가 첫소리를 덮는다', async () => { await put('ㅎ'); await mark('ㅏ', [0, 1]); await put('ㅏ'); await told('ㄴ', 'ㄱ그글'); }); await name('받침이 둘', two);
  await name('첫 글자만 조합 없이', async () => { await put('ㅎ'); await js(() => document.activeElement.setSelectionRange(0, 1)); await put('하'); await told('ㄴ', 'ㄱ그글'); }); await name('보통 때', () => told('ㅎ하한', 'ㄱ그글'));
  await nm.dblclick(); await D.page.locator('input.rename').waitFor(); await wait(60); await put('ㅂ'); await mark('ㅕ', [0, 1]); await put('ㅕ'); await mark('ㄹ'); await click(450, 300); got['한 글자를 치고 바깥을 누른다'] = (await layers()).at(-1).name;
  // 느린 맥에서는 조합 방식으로 늦게 갈아탄다. 그동안 낱자가 하나씩 따로 들어오고, 셋째 글쇠부터는 앞 낱자를 제자리에 한 번 더 써넣은 뒤에 온다. macOS 27에서 적은 차례다
  const redo = async (from, to, text) => { await js(at => document.activeElement.setSelectionRange(...at), [from, to]); await put(text); }, slow = async (keys, ...L) => { for (const [i, k] of [...keys].entries()) { if (i > 1) await redo(i - 1, i, keys[i - 1]); await put(k); } for (const [from, to, text] of L) await redo(from, to, text); };
  await name('느린 맥: 낱말이 끝날 때까지 조합하지 않는다', () => slow('ㅂㅏㄹㄱㄱ', [4, 5, '기'])); await name('느린 맥: 빈칸을 친다', async () => { await slow('ㅎㅏㄴ'); await key('Space'); await put('ㄱ'); await redo(4, 5, '그'); await redo(4, 5, '글'); });
  await name('느린 맥: 다음 낱자가 첫소리를 덮는다', async () => { await put('ㅎ'); await redo(0, 1, 'ㅏ'); await redo(0, 1, 'ㅏ'); await put('ㄴ'); await told('ㄱ그글'); }); await name('느린 맥: 지우고 다시 친다', async () => { await slow('ㅎㅏㅁ'); await key('Backspace'); await put('ㄴ'); await told('ㄱ그글'); });
  // 글이 들어간 뒤에 크로미움이 예전 커서 자리를 되살리면, 빈 칸에서도 커서가 첫소리 앞에 남는다(느리게 만든 macOS 26에서 72번에 한 번). 앱이 커서를 고칠 때까지 예전 자리로 보이게 해서 흉내 낸다
  const behind = async text => { await js(() => { const el = document.activeElement, at = el.selectionStart, L = ['selectionStart', 'selectionEnd', 'setSelectionRange'], back = () => { for (const k of L) delete el[k]; }; window.unstick = () => { if (Object.hasOwn(el, L[0])) { back(); el.setSelectionRange(at, at); } }; for (const k of L.slice(0, 2)) Object.defineProperty(el, k, { configurable: true, get: () => at }); el.setSelectionRange = (...a) => { back(); el.setSelectionRange(...a); }; }); await put(text); await js(() => unstick()); };
  // 캔버스의 글을 모두 골라 새로 치고, 빈 자리에도 친다. 빈 자리에 네 글쇠로 치는 첫 글자(닭)는 입력기가 세는 글자 수를 맞추느라 보이지 않는 글자(U+2060)를 품는다. 메뉴 막대로 끝내면 글쇠도 누름도 오지 않지만, 그 글자가 문서에 남으면 안 된다
  const canvas = async (n, y, f) => { await click(80, y); await f(); const v = await js(() => document.activeElement.value); await js(() => gyeop.finish(true)); got[n] = (await layers()).at(-1).text; return v.length + (v.includes('\u2060') ? '+' : ''); }, typing = []; await key('t');
  typing.push(await canvas('캔버스의 고른 글', 90, async () => { await D.page.keyboard.insertText('옛 글'); await key(`${CMD}+a`); await two(); })); typing.push(await canvas('캔버스의 빈 자리', 300, async () => { await put('ㄷ'); await told('ㅏ', 'ㄹ', 'ㄱ', ['ㄱ', '과 '], 'ㄱ가갑값'); }));
  await canvas('한 글자를 조합하다가 메뉴 막대로 끝낸다', 180, async () => { await put('ㅂ'); await mark('ㅕ'); await put('ㅕ'); await mark('ㄹ'); }); await canvas('첫 글자를 조합하다가 같은 글의 앞에 이어 쓴다', 420, async () => { await put('ㅂ'); await mark('ㅕ'); await put('ㅕ'); await mark('ㄹ'); await click(82, 412); await told('안'); });
  await canvas('빈 칸에서 커서가 첫소리 앞에 남는다', 480, async () => { await behind('ㅎ'); await mark('ㅏ', [0, 1]); await put('ㅏ'); await told('ㄴ', 'ㄱ그글'); }); await canvas('빈 칸에서 커서가 숫자 앞에 남는다', 510, async () => { await behind('2'); await put('0'); await behind('2'); await put('6'); await told('ㄴ녀년'); }); await canvas('글 앞에 쓰는데 커서가 첫소리 앞에 남는다', 540, async () => { await D.page.keyboard.insertText('ㅎ 뒤'); await js(() => document.activeElement.setSelectionRange(0, 0)); await behind('ㅎ'); await mark('ㅏ', [0, 1]); await put('ㅏ'); await told('ㄴ'); });
  await canvas('느린 맥: 중간에 조합으로 갈아탄다', 240, async () => { await slow('ㄷㅏㄹㄱㄱ', [4, 5, '고']); await told(['ㅏ', 'ㅏ '], 'ㄱ가갑값'); });
  // 치는 중인 글에는 자리만 채우는 글자가 섞여 있다. 그래도 찾아야 한다
  await key(`${CMD}+k`); await D.page.locator('.pal input').waitFor(); await wait(60); await put('ㅂ'); await told('ㅏ', 'ㄹ', 'ㄱ', 'ㄱ기'); await wait(150); const pal = await js(() => [document.querySelector('.pal input').value.length, document.querySelector('.pal').textContent.includes('밝기와 대비')]); await key('Escape');
  await ime.detach(); assert.deepEqual(typing, ['6', '7+'], '치는 동안에는 입력기가 센 글자 수 그대로다'); assert.deepEqual(pal, [5, true], '명령 찾기'); assert.deepEqual(got, { '다음 글쇠가 첫소리를 덮는다': '한글', '받침이 둘': '닭과 값', '첫 글자만 조합 없이': '한글', '보통 때': '한글', '한 글자를 치고 바깥을 누른다': '별', '캔버스의 고른 글': '닭과 값', '캔버스의 빈 자리': '닭과 값', '한 글자를 조합하다가 메뉴 막대로 끝낸다': '별', '첫 글자를 조합하다가 같은 글의 앞에 이어 쓴다': '안별', '빈 칸에서 커서가 첫소리 앞에 남는다': '한글', '빈 칸에서 커서가 숫자 앞에 남는다': '2026년', '글 앞에 쓰는데 커서가 첫소리 앞에 남는다': '한ㅎ 뒤', '느린 맥: 중간에 조합으로 갈아탄다': '닭과 값', '느린 맥: 낱말이 끝날 때까지 조합하지 않는다': '밝기', '느린 맥: 빈칸을 친다': '한 글', '느린 맥: 다음 낱자가 첫소리를 덮는다': '한글', '느린 맥: 지우고 다시 친다': '한글' }); await js(() => { gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
/** 맥 시험이 기록에 남긴 차례(mac.test.cjs의 brief)를 그대로 되풀이한다. ㄱ298은 누른 글쇠, +ㄷ0~2는 조합 없이 그 자리에 들어온 글, [2~2는 조합 시작, ~ㄱ은 조합하는 글, ]는 조합 끝, _는 빈칸, ⌫은 지우기, …는 한참 쉬기, ✂는 앱이 스스로 칸을 비우기, "2026은 숫자를 그대로 치기. 돌려주는 것은 아직 조합하는 글이다. 맥에서 엔터를 치면 입력기가 이것부터 끝낸다 */
const play = async (ime, log) => {
  let text = '', over, first = true; for (const x of log.split(' ')) {
    const [, put, a, b] = /^[+[](\D*)(\d+)~(\d+)$/.exec(x) || [], say = s => s.replaceAll('_', ' ');
    if (x[0] === '+') { if (!first) await js(at => document.activeElement.setSelectionRange(...at), [+a, +b]); await ime.send('Input.insertText', { text: say(put) }); first = false; } // 처음에는 칸이 열릴 때 골라진 그대로 덮는다
    else if (x[0] === '[') over = a === b ? null : [+a, +b]; else if (x === ']') { await ime.send('Input.insertText', { text }); text = ''; } else if (x === '…') await wait(900); else if (x === '✂') await js(() => { document.activeElement.value = ''; }); else if (x[0] === '"') await ime.send('Input.insertText', { text: x.slice(1) });
    else if (x[0] === '~') { text = say(x.slice(1)); await ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length, ...(over && { replacementStart: over[0], replacementEnd: over[1] }) }); over = null; }
    else if (x[0] === '⌫') await key('Backspace'); else await ime.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: say(x[0]), windowsVirtualKeyCode: 229 });
  }
  return text;
}, enter = async (ime, log) => { const text = await play(ime, log); if (text) await ime.send('Input.insertText', { text }); await key('Enter'); };
test('입력기가 글쇠를 버려도 글이 온전하다', async () => {
  // 누른 신호는 왔는데 글이 오지 않은 글쇠가 버려진 글쇠다(hangul.js 2번). 앞의 셋은 실제 맥(27, 26, 27)에서 틀렸던 차례 그대로다
  await D.app.evaluate(({ ipcMain }) => { ipcMain.removeHandler('ime-renew'); ipcMain.handle('ime-renew', () => false); });
  const ime = await D.page.context().newCDPSession(D.page), nm = D.page.locator('.lr .nm').first(), got = {}, want = {}, name = async (n, right, log) => { await nm.dblclick(); await D.page.locator('input.rename').waitFor(); await wait(60); await enter(ime, log); got[n] = (await layers()).at(-1).name; want[n] = right; }, canvas = async (n, right, y, log, x = 80) => { await click(x, y); await wait(60); await play(ime, log); await js(() => gyeop.finish(true)); got[n] = (await layers()).at(-1).text; want[n] = right; };
  await run('file.new', { w: 900, h: 600 }); await js(() => gyeop.setTool('move'));
  await name('받침 하나', '닭과 값', '+ㄷ0~2 ㄷ0 ㅏ38 [0~1 ~ㅏ ㄹ138 ~ㅏ ] [1~1 ~ㄹ ㄱ298 ~ㄹ ] ㄱ437 [2~2 ~ㄱ ㅗ768 ~고 ㅏ939 ~과 _1356 ~과_ ] ㄱ1618 [4~4 ~ㄱ ㅏ1891 ~가 ㅂ2198 ~갑 ㅅ2459 ~값');
  await name('첫소리와 마지막 글쇠', '한글', '+ㅎ0~2 ㅎ0 ㅏ91 [0~1 ~ㅏ ㄴ449 ~ㅏ ] [1~1 ~ㄴ ㄱ783 ~ㄴ ] ㅡ896 [2~2 ~ㅡ ㄹ1203 ~ㅡ ]'); await key('t');
  await canvas('맨 처음 글쇠', '한글', 90, 'ㅎ0 ㅏ45 +ㅏ0~0 +ㅏ0~1 ㄴ224 +ㄴ1~1 +ㄴ1~2 ㄱ324 +ㄱ2~2 +그2~3 ㅡ512 ㄹ696 [3~3 ~ㄹ'); await canvas('맨 처음 글쇠, 바로 조합으로 갈아탄다', '한글', 180, 'ㅎ0 ㅏ90 [0~0 ~ㅏ ㄴ180 ~ㅏ ] [1~1 ~ㄴ ㄱ270 ~ㄴ ] [2~2 ~ㄱ ㅡ360 ~그 ㄹ450 ~글');
  // 채우면 안 되는 때: 빠진 것을 보고 다시 쳤다, 지우고 다시 쳤다, 버려진 것이 없다
  await canvas('빠진 것을 보고 다시 친다', '한글', 270, 'ㅎ0 … ㅎ900 +ㅎ0~0 ㅏ990 [0~1 ~ㅏ ㄴ1080 ~ㅏ ] [1~1 ~ㄴ ㄱ1170 ~ㄴ ] [2~2 ~ㄱ ㅡ1260 ~그 ㄹ1350 ~글'); await canvas('지우고 다시 친다', '강', 360, 'ㄱ0 +ㄱ0~0 +가0~1 ㅏ90 ㅁ180 ⌫ ㄱ270 +ㄱ0~0 +가0~1 ㅏ360 ㅇ450 [1~1 ~ㅇ');
  await canvas('평소대로', '하나 ㅋㅋ 갑시', 450, 'ㅎ0 [0~0 ~ㅎ ㅏ90 ~하 ㄴ180 ~한 ㅏ270 ~하 ] [1~1 ~나 _360 ~나_ ] ㅋ450 [3~3 ~ㅋ ㅋ540 ~ㅋ ] [4~4 ~ㅋ _630 ~ㅋ_ ] ㄱ720 [6~6 ~ㄱ ㅏ810 ~가 ㅂ900 ~갑 ㅅ990 ~값 ㅣ1080 ~갑 ] [7~7 ~시');
  await canvas('빠진 것을 다시 치는데 글이 글쇠보다 먼저 온다', '한글', 90, 'ㅎ0 … +ㅎ0~0 ㅎ900 ㅏ990 [0~1 ~ㅏ ㄴ1080 ~ㅏ ] [1~1 ~ㄴ ㄱ1170 ~ㄴ ] [2~2 ~ㄱ ㅡ1260 ~그 ㄹ1350 ~글', 560); await canvas('이어지는 같은 글자 가운데 빠진 것을 다시 친다', '안녕', 180, 'ㅇ0 +ㅇ0~0 ㅏ90 [0~1 ~ㅏ ㄴ180 ~ㅏ ] [1~1 ~ㄴ ㄴ270 … ㄴ1170 ~ㄴ ] [2~2 ~ㄴ ㅕ1260 ~녀 ㅇ1350 ~녕', 560);
  await canvas('쉬엄쉬엄 친다', '한글', 480, 'ㅎ0 … ㅏ900 [0~0 ~ㅏ … ㄴ1800 ~ㅏ ] [1~1 ~ㄴ ㄱ1890 ~ㄴ ] [2~2 ~ㄱ ㅡ1980 ~그 ㄹ2070 ~글'); await canvas('앱이 칸을 비운 뒤에 친다', '닭', 540, 'ㄴ0 +ㄴ0~0 ㅔ90 [0~1 ~ㅔ ] ✂ ㄷ180 [0~0 ~ㄷ ㅏ270 ~다 ㄹ360 ~달 ㄱ450 ~닭');
  // 화면이 아주 바쁘면 입력기가 커서 자리를 늦게 알고 앞 글자를 덮는다. 첫 줄은 화면을 40배 느리게 만든 macOS 26에서 겹이 "202녀ㅕㄴ"으로 틀렸던 차례다. 마지막 줄은 앞 글을 잃은 뒤이므로, 늦게 온 글쇠를 버려진 글쇠로 보고 또 넣으면 안 된다
  await canvas('자리를 잘못 알고 숫자를 덮는다', '2026년', 270, '"2026 ㄴ0 +ㄴ4~4 +녀3~4 ㅕ468 ㄴ543 [4~5 ~ㄴ', 560); await canvas('자리를 잘못 알고 숫자를 덮는데 조합으로 갈아탄다', '3나라', 360, '"3 ㄴ0 +ㄴ1~1 ㅏ90 [0~1 ~ㅏ ㄹ180 ~ㅏ ] [2~2 ~ㄹ ㅏ270 ~라', 560); await canvas('자리를 잘못 알고 앞 글자를 덮는다', '가나다', 450, 'ㄱ0 +ㄱ0~0 +가0~1 ㅏ90 ㄴ180 +ㄴ1~1 +나0~1 ㅏ270 ㄷ360 [2~2 ~ㄷ ㅏ450 ~다', 560); await canvas('앱이 칸을 비운 뒤에 늦은 글자가 온다', '녀ㄴ', 540, 'ㄴ0 +ㄴ0~0 ✂ +녀0~0 ㅕ90 ㄴ180 [1~1 ~ㄴ', 560);
  // 화면이 아주 바쁘면 뒤의 낱말에서도 버린다. 첫 줄은 화면을 40배 느리게 만든 macOS 27에서 겹이 "안녕하세요 한ㅡㄹㅡㄹ 적습니다"로 틀렸던 차례다. 마지막은 조합하던 낱말을 두 번 눌러 고르고 새로 쓰는 때다. 앞서 적어 둔 글쇠를 버리지 않으면 지운 글자가 되살아난다("몫ㅇ")
  await js(() => { gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); }); await run('file.new', { w: 900, h: 600 }); await js(() => gyeop.setTool('text')); await canvas('뒤의 낱말에서 버린다', '안녕하세요 한글을 적습니다', 90, 'ㅇ0 +ㅇ0~3 +아0~1 ㅏ433 ㄴ845 [1~1 ~ㄴ ㄴ888 ~ㄴ ] [2~2 ~ㄴ ㅕ1296 ~녀 ㅇ1404 ~녕 ㅎ1675 ~녕 ] [3~3 ~ㅎ ㅏ1872 ~하 ㅅ2034 ~핫 ㅔ2172 ~하 ] [4~4 ~세 ㅇ2588 ~셍 ㅛ2814 ~세 ] [5~5 ~요 _3078 ~요_ ] ㅎ3531 [7~7 ~ㅎ ㅏ3789 ~하 ㄴ4015 ~한 ㄱ4434 ~한 ] ㅡ4536 [8~8 ~ㅡ ㄹ4756 ~ㅡ ] [9~9 ~ㄹ ㅇ5052 ~ㄹ ] ㅡ5297 [10~10 ~ㅡ ㄹ5391 ~ㅡ ] [11~11 ~ㄹ _5682 ~ㄹ_ ] ㅈ5899 [13~13 ~ㅈ ㅓ6290 ~저 ㄱ6466 ~적 ㅅ6769 ~젃 ㅡ6920 ~적 ] [14~14 ~스 ㅂ7151 ~습 ㄴ7444 ~습 ] [15~15 ~ㄴ ㅣ7679 ~니 ㄷ7998 ~닏 ㅏ8129 ~니 ] [16~16 ~다'); await canvas('뒤 낱말의 마지막 글쇠를 버린다', '가 닭 나', 180, 'ㄱ0 [0~0 ~ㄱ ㅏ90 ~가 _180 ~가_ ] ㄷ270 [2~2 ~ㄷ ㅏ360 ~다 ㄹ450 ~달 ㄱ540 ~달 ] _630 +_3~3 ㄴ720 [4~4 ~ㄴ ㅏ810 ~나'); await canvas('뒤 낱말에서 빠진 것을 보고 다시 친다', '가 웬일', 270, 'ㄱ0 [0~0 ~ㄱ ㅏ90 ~가 _180 ~가_ ] ㅇ270 [2~2 ~ㅇ ㅜ360 ~우 ㅔ450 ~웨 ㄴ540 ~웨 ] … ㄴ1540 [3~3 ~ㄴ ㅇ1630 ~ㄴ ] [4~4 ~ㅇ ㅣ1720 ~이 ㄹ1810 ~일');
  const ren = D.page.locator('input.rename'); await js(() => gyeop.setTool('move')); await nm.dblclick(); await ren.waitFor(); await wait(60); await play(ime, 'ㅁ0 [0~0 ~ㅁ ㅗ90 ~모 ㄱ180 ~목'); await ren.dblclick({ position: { x: 10, y: 8 } }); await enter(ime, 'ㅅ900 ~ㅅ ㅇ990 ~ㅅ ] [1~1 ~ㅇ'); assert.equal((await layers()).at(-1).name, 'ㅅㅇ', '고르고 새로 쓴다');
  await ime.detach(); assert.deepEqual(got, want); await js(() => { gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('조합하던 한글을 두고 다른 칸을 누르면 입력기를 새로 시작시킨다', async () => {
  // 맥에서만 필요한 일이라, 본체에 부탁하는 때와 부탁하면 안 되는 때만 본다(hangul.js 3번)
  await D.keys(); await run('file.new', { w: 900, h: 600 }); const ime = await D.page.context().newCDPSession(D.page), mark = text => ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }), put = text => ime.send('Input.insertText', { text }), box = D.page.locator('.cbox textarea'), now = () => js(() => [document.activeElement.className, document.querySelector('.textkey')?.value]);
  await D.app.evaluate(({ ipcMain }) => { global.renewed = 0; ipcMain.removeHandler('ime-renew'); ipcMain.handle('ime-renew', () => { global.renewed++; return false; }); }); const n = () => D.app.evaluate(() => global.renewed);
  await key('t'); await click(80, 90); await mark('ㄱ'); await mark('가'); await put('가'); await mark('값'); await wait(150); assert.equal(await n(), 0, '치는 동안'); await click(82, 82); await wait(300); assert.equal(await n(), 1, '같은 글의 다른 자리를 눌렀다'); assert.deepEqual(await now(), ['textkey', '가값'], '조합하던 글자가 남고 이어서 쓴다');
  await mark('안'); await D.page.locator('.aib.claude').click(); await D.until(() => document.activeElement?.matches('.cbox textarea')); await wait(300); assert.equal(await n(), 2, '단추를 눌러 채팅으로 옮겨 갔다'); assert.equal((await now())[1].length, 3);
  await mark('녕'); await put('녕'); await wait(150); await click(84, 82); await wait(300); assert.equal(await n(), 2, '입력기가 끝낸 뒤에 옮겨 갔다'); assert.equal(await box.inputValue(), '녕');
  await mark('다'); await js(() => gyeop.finish(false)); await click(80, 300); await wait(300); assert.equal(await n(), 3, '조합하던 칸이 사라졌다(글쓰기를 취소한 때)'); await key('Escape');
  await ime.detach(); await box.fill(''); await js(() => { gyeop.chat('claude'); gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('한글을 조합하던 중에 누른 ⌘ 단축키도 한 번에 듣는다', async () => {
  // 맥의 입력기는 단축키 신호를 먼저 보내고, 바로 뒤에 조합하던 글자를 마저 넣는다. 그 글자는 치던 칸에 남아야 한다
  await D.keys(); await run('file.new', { w: 900, h: 600 }); const p = D.page, ime = await p.context().newCDPSession(p), mark = text => ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }), put = text => ime.send('Input.insertText', { text }), box = p.locator('.cbox textarea'), short = async (code, vk, alt, last) => { await mark(last); await Promise.all([ime.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: code.at(-1).toLowerCase(), windowsVirtualKeyCode: vk, modifiers: (CMD === 'Meta' ? 4 : 2) + alt }), put(last)]); };
  await key('t'); await click(80, 90); await D.until(() => document.activeElement?.matches('.textkey')); await mark('가'); await put('가'); await short('Digit1', 49, 1, '값'); await D.until(() => document.activeElement?.matches('.cbox textarea')); await wait(300); assert.equal(await js(() => document.querySelector('.textkey').value), '가값', '캔버스에서 채팅을 열었다'); assert.equal(await box.inputValue(), '');
  await js(() => gyeop.finish(true)); await box.click(); const n = (await layers()).length; await short('KeyJ', 74, 0, '녕'); await wait(300); assert.equal((await layers()).length, n + 1, '메뉴 막대가 듣는 단축키는 한 번만 실행된다'); assert.equal(await box.inputValue(), '녕');
  await ime.detach(); await box.fill(''); await js(() => { gyeop.chat('claude'); gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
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
test('회전 중심, 자르기, 숫자 칸, 대화상자를 손으로 쓴다', async () => {
  const p = D.page, m = p.mouse, size = () => js(() => [gyeop.doc.state.w, gyeop.doc.state.h]), W = p.locator('.dlg input[aria-label="너비"]'), picked = () => js(() => { const a = document.activeElement; return [a.selectionStart, a.selectionEnd, a.value.length]; });
  await run('file.new', { w: 800, h: 600 }); await run('layer.shape', { kind: 'rect', x: 200, y: 200, w: 200, h: 100, fill: '#88aacc', name: '네모' }); await js(() => { gyeop.prefs.snap = false; gyeop.setTool('move'); });
  // 자유 변형: ⌥를 누르고 안쪽을 누르면 그 자리가 회전 중심이 되고, 끌어서 옮길 수 있다
  const pivot = () => js(() => gyeop.modal.pivot.map(Math.round)); await key(`${CMD}+t`); await p.keyboard.down('Alt'); await click(230, 230); await p.keyboard.up('Alt'); assert.deepEqual(await pivot(), [230, 230]); await drag([230, 230], [210, 210]); assert.deepEqual(await pivot(), [210, 210]); await drag([210, 330], [330, 210]); assert.deepEqual(await pivot(), [210, 210], '돌려도 중심은 그대로다'); await key('Escape');
  // 자르기: 두 번 눌러 자르고, 되돌리면 그림 전체가 다시 화면에 들어온다
  const seen = () => js(() => { const v = gyeop.view, s = gyeop.doc.state, a = v.scr(0, 0), b = v.scr(s.w, s.h); return a[0] >= 0 && a[1] >= 0 && b[0] <= v.w && b[1] <= v.h; }); await key('c'); await drag([200, 200], [500, 400]); await m.dblclick(...await D.at(350, 300)); await wait(300); assert.deepEqual(await size(), [300, 200]); await key(`${CMD}+z`); assert.deepEqual(await size(), [800, 600]); assert.ok(await seen(), '되돌린 그림이 화면에 맞는다');
  // 숫자 칸: 미리 골라 둔 칸을 눌러도 통째로 골라진 채 남아 바로 고쳐 쓴다. Return은 단위 고르기 위에서도 확인이다
  await key(`${CMD}+Alt+KeyI`); await wait(150); await W.click(); assert.deepEqual(await picked(), [0, 3, 3]); await p.keyboard.type('200*2'); await key('Tab'); assert.equal(await W.inputValue(), '400'); await key('Enter'); await wait(300); assert.deepEqual(await size(), [400, 300]); assert.equal(await p.locator('.dlg').count(), 0); await key(`${CMD}+z`); assert.deepEqual(await size(), [800, 600]);
  // 글 도구에서 두 번 누르면 낱말이 골라진다
  await key('t'); await click(60, 450); await p.keyboard.insertText('긴 글자들'); await m.dblclick(...await D.at(120, 440)); await wait(100); const w = await js(() => { const t = gyeop.modal.ta; return t.value.slice(t.selectionStart, t.selectionEnd); }); assert.ok(w && !/\s/.test(w), w); await key('Escape');
  await js(() => { gyeop.prefs.snap = true; gyeop.setTool('move'); gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('글 칸에서 오른쪽을 누르면 글 메뉴가, 캔버스에서는 앱의 메뉴가 뜬다', async () => {
  // 맥의 메뉴는 화면 밖에서 뜨므로, 뜨는 대신 무엇이 뜨려 했는지만 적어 둔다
  await D.app.evaluate(({ Menu }) => { global.shown = []; global.popup = Menu.prototype.popup; Menu.prototype.popup = function () { global.shown.push(this.items.map(i => i.label).filter(Boolean)); }; }); const shown = () => D.app.evaluate(() => global.shown.splice(0)), p = D.page, right = { button: 'right' }, WORDS = [['잘라내기', '복사', '붙여넣기', '모두 선택']];
  await run('file.new', { w: 400, h: 300 }); await run('layer.new'); await p.locator('.lr .nm').first().dblclick(); await p.locator('input.rename').click(right); await wait(200); assert.deepEqual(await shown(), WORDS, '레이어 이름 칸'); await key('Escape');
  await p.locator('input.num').first().click(right); await wait(200); assert.deepEqual(await shown(), WORDS, '숫자 칸'); await key('Escape');
  await js(() => gyeop.setTool('move')); await p.mouse.click(...await D.at(200, 150), right); await wait(200); assert.deepEqual(await shown(), []); assert.ok(await p.locator('.menupop .ml').count() > 2); await key('Escape');
  await D.app.evaluate(({ Menu }) => { Menu.prototype.popup = global.popup; }); await js(() => { gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('글을 쓰다가 옵션을 만져도 이어서 쓴다', async () => {
  const p = D.page, m = p.mouse, size = p.locator('.opts [aria-label="글자 크기"]'), T = f => js(f), str = () => T(() => gyeop.modal.t.str), type = async t => { await p.keyboard.insertText(t); await wait(40); };
  await run('file.new', { w: 800, h: 600 }); await key('t'); await click(100, 200); await type('가'); await size.click(); await p.keyboard.type('80'); await p.keyboard.press('Enter'); await wait(60); await type('나');
  await size.click(); for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowUp'); await wait(40); } assert.deepEqual([await T(() => gyeop.modal.t.size), await size.inputValue()], [80.3, '80.3px'], '화살표를 이어 누르면 계속 커진다'); await p.keyboard.press('Escape'); await wait(60); await type('다');
  await p.locator('.opts [aria-label^="글꼴"]').click(); await wait(200); await p.keyboard.press('Escape'); await wait(60); await type('라'); await p.locator('.opts [aria-label="기울임"]').click(); await wait(60); await type('마 바사'); assert.equal(await str(), '가나다라마 바사', '무엇을 닫든 초점이 글 칸으로 돌아온다');
  await p.keyboard.press('Home'); await type('첫'); await p.keyboard.press('End'); await type('끝'); assert.equal(await str(), '첫가나다라마 바사끝'); await wait(600);
  const y = 170, x = await T(() => gyeop.modal.t.x); await m.click(...await D.at(120, y)); await m.move(...await D.at(120, y)); await m.down(); await m.move(...await D.at(780, y), { steps: 5 }); await m.up(); assert.equal(await T(() => { const t = gyeop.modal.ta; return t.value.slice(t.selectionStart, t.selectionEnd); }), '첫가나다라마 바사끝', '두 번 누른 채 끌면 낱말씩 고른다');
  await p.keyboard.down(CMD); await m.move(...await D.at(150, y)); await m.down(); await m.move(...await D.at(190, y + 30), { steps: 4 }); await m.up(); await p.keyboard.up(CMD); assert.equal(await T(() => gyeop.modal.t.x) - x, 40, '⌘를 누르고 끌면 옮긴다');
  await js(() => { gyeop.modal.ta.blur(); }); await key('Escape'); assert.equal((await layers()).at(-1).text, '첫가나다라마 바사끝', '초점이 글 칸 밖이어도 esc는 쓴 글을 남긴다'); await js(() => { gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('막대를 한 번 끌면 기록도 하나 남는다', async () => {
  // 판이 다시 그려지는 틈에 요소를 놓칠 수 있어 몇 번 더 찾는다
  const box = async s => { for (let i = 0; ; i++) try { await s.scrollIntoViewIfNeeded({ timeout: 3000 }); const b = await s.boundingBox(); if (b) return b; } catch (e) { if (i > 4) throw e; await wait(150); } };
  const m = D.page.mouse, out = {}, pull = async (name, sel) => { const s = D.page.locator(sel).first(); await wait(200); const b = await box(s), h0 = await js(() => gyeop.doc.hi), v0 = await s.getAttribute('aria-valuenow'); for (const to of [.8, .3]) { await m.move(b.x + b.width / 2, b.y + b.height / 2); await m.down(); await m.move(b.x + b.width * to, b.y + b.height / 2, { steps: 5 }); await m.up(); await wait(80); } out[name] = [await js(() => gyeop.doc.hi) - h0, v0 !== await s.getAttribute('aria-valuenow')]; };
  await run('file.new', { w: 600, h: 400 }); await run('layer.shape', { kind: 'rect', x: 100, y: 100, w: 200, h: 200, fill: '#5b8def' }); await js(() => gyeop.setTool('move')); await wait(100); await pull('모서리', '.props [aria-label="모서리"]'); await pull('불투명도', '.lp [aria-label="불투명도"]');
  await D.page.locator('[aria-label="효과 더하기"]').click(); await wait(120); await D.page.locator('.menupop .mi', { hasText: '그림자' }).first().click(); await wait(150); await pull('그림자', '.fxb [aria-label="거리"]'); await run('layer.mask'); await wait(100); await js(() => gyeop.doc.soft({ target: 'px' })); await wait(100); await pull('마스크', '.props [aria-label="진하기"]');
  await run('layer.adjust', { type: 'exposure' }); await wait(150); await pull('조정', '.props .sl [role=slider]'); assert.deepEqual(out, Object.fromEntries(Object.keys(out).map(k => [k, [2, true]])), '두 번 끌었으니 기록은 둘이다'); assert.equal(Object.keys(out).length, 5);
  await js(() => { gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('메뉴가 마우스 아래에서 열려도 저절로 골라지지 않는다', async () => {
  const p = D.page, m = p.mouse, mode = () => js(() => [gyeop.doc.active.mode, !!gyeop.doc.live]); await run('file.new', { w: 600, h: 400 }); await run('layer.shape', { kind: 'rect', x: 100, y: 100, w: 200, h: 200, fill: '#5b8def' }); await wait(150);
  const b = await p.locator('.lp [aria-label^="혼합 모드"]').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await m.move(x, y); await m.down(); await m.up(); await wait(200); assert.equal(await p.locator('.menupop').count(), 1); assert.deepEqual(await mode(), ['normal', false], '움직이기 전에는 미리 보지 않는다');
  await m.down({ clickCount: 2 }); await m.up({ clickCount: 2 }); await wait(150); assert.deepEqual(await mode(), ['normal', false], '두 번 눌러도 값이 그대로다'); await p.locator('.menupop .mi', { hasText: '곱하기' }).first().hover(); await wait(100); assert.deepEqual(await mode(), ['normal', true], '올려놓으면 미리 보고'); await key('Escape'); assert.deepEqual(await mode(), ['normal', false], 'esc로 되돌아온다');
  await js(() => { gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('메뉴를 자판만으로 쓴다', { skip: MAC && '맥에서는 화면 위 메뉴 막대를 쓴다' }, async () => {
  const p = D.page, on = async n => (await p.locator('.menupop').nth(n).locator('.mi.on .ml').allInnerTexts())[0], b = p.locator('[aria-label="메뉴"]').first(); await run('file.new', { w: 300, h: 200 }); await b.focus(); await p.keyboard.press('Enter'); await wait(150); for (let i = 0; i < 2; i++) await p.keyboard.press('ArrowDown'); assert.equal(await on(0), '편집'); await p.keyboard.press('ArrowRight'); await wait(120);
  assert.ok(await p.locator('.menupop').nth(1).locator('.mi').first().isDisabled(), '되돌릴 것이 없다'); assert.ok(!(await p.locator('.menupop').nth(1).locator('.mi.on').isDisabled()), '쓸 수 없는 항목은 건너뛴다'); await p.keyboard.press('ArrowLeft'); await wait(80); assert.equal(await p.locator('.menupop').count(), 1); await key('Escape'); assert.equal(await js(() => document.activeElement.getAttribute('aria-label')), '메뉴', '연 단추로 돌아간다');
  await js(() => { document.activeElement.blur(); gyeop.doc.savedState = gyeop.doc.state; gyeop.remove(gyeop.doc); });
});
test('선택하고 자유 변형으로 옮긴다', async () => {
  await key('v'); const id = (await layers()).find(l => l.name === '열기구').id; await run('layer.select', { layers: [id] }); const box = () => js(id => { const b = gyeop.comp.bounds(gyeop.doc.layer(id)); return [b.x, b.y].map(Math.round); }, id), a = await box(); await key(`${CMD}+t`); const m = await js(() => ({ ...gyeop.modal.box })); await drag([m.x + m.w / 2 + 20, m.y + m.h / 2 + 20], [m.x + m.w / 2 + 120, m.y + m.h / 2 + 60]); await key('Enter'); const b = await box(); assert.ok(Math.abs(b[0] - a[0] - 100) <= 12 && Math.abs(b[1] - a[1] - 40) <= 12, JSON.stringify([a, b]));
});
test('물체를 알아보고 고른다', { skip: !fs.existsSync(path.join(ROOT, 'app/vendor/vision/magic_touch.tflite')) }, async () => {
  await js(() => gyeop.setTool('object')); const m = await js(() => { const l = gyeop.doc.state.layers.find(l => l.name === '열기구'), b = gyeop.comp.bounds(l); return [b.x + b.w / 2, b.y + b.h * .35]; }); await click(...m); await D.until(() => gyeop.doc.state.sel); const s = await js(() => { const b = gyeop.doc.state.sel.b, l = gyeop.doc.state.layers.find(l => l.name === '열기구'), k = gyeop.comp.bounds(l); return { s: [b.x, b.y, b.w, b.h], k: [k.x, k.y, k.w, k.h] }; }); await shot('object'); assert.ok(s.s[2] > s.k[2] * .7 && s.s[2] < s.k[2] * 1.4, JSON.stringify(s)); await key(`${CMD}+d`);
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
  await run('layer.text', { text: '되살릴 글', x: 60, y: 90, size: 52, color: '#ffffff' });
  // 45초마다 도는 자동 저장과 겹치면 autosaveNow()는 하는 일 없이 돌아온다. 저장된 것을 보고, 글을 쓰기 전에 시작한 저장이었을 수 있으므로 한 번 더 부른다
  const t = await js(() => Date.now()), save = () => js(async t => { await gyeop.autosaveNow(); return (await gyeop.bridge.autosave.list()).some(x => x.t >= t); }, t); for (let i = 0; i < 100 && !await save(); i++) await wait(100); await save(); await D.quit(); await new Promise(r => setTimeout(r, 900)); await D.launch(DATA); await shot('recover'); await D.page.locator('.recsec .btn', { hasText: '되살리기' }).first().click(); await D.until(() => gyeop.doc); await wait(300); assert.ok((await layers()).some(l => l.text === '되살릴 글'));
});
test('쓰는 동안 오류가 없었다', () => { assert.deepEqual(D.errors, []); });
