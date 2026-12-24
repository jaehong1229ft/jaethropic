// 임시 실험: 진짜 한글 입력기로 칠 때 첫 글자가 갈라지는 까닭을 찾는다. 찾으면 지운다.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync, spawnSync } = require('node:child_process');
const T = path.join(__dirname, '../../gyeop/tests'), { driver } = require(path.join(T, 'drive.cjs')), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ime-')), HELP = path.join(TMP, 'help'), AX = path.join(TMP, 'ax'), OTHERS = process.argv[2] === 'others';
const sleep = ms => new Promise(r => setTimeout(r, ms)), help = (...a) => { const r = spawnSync(HELP, a, { encoding: 'utf8', timeout: 45000 }); if (r.status) throw new Error(r.stdout || r.stderr); return r.stdout.trim(); };
const KOR = 'com.apple.inputmethod.Korean.2SetKorean', ABC = 'com.apple.keylayout.ABC', KEYS = '5 40 1 15 46 3', type = s => help('keys', s.split(' ').flatMap(k => [k + '+', k + '-']).join(' '));
const toggle = async () => { help('input', ABC); await sleep(400); help('input', KOR); await sleep(400); }, out = [];
const LISTEN = () => { window.log = []; const S = { compositionstart: '시작', compositionupdate: '조합', compositionend: '끝', beforeinput: '앞', input: '입력', focusin: '초점', focusout: '초점잃음', selectionchange: '선택', keydown: '키' }; for (const k in S) document.addEventListener(k, e => log.push([Date.now(), `${S[k]}${e.data != null ? ':' + e.data : k === 'keydown' ? ':' + e.key + (e.isComposing ? '*' : '') : ''}${k === 'input' ? '/' + (e.inputType || '').replace('Text', '') : ''}`]), true); };
let D; const js = (f, a) => D.page.evaluate(f, a), front = async () => { await D.app.evaluate(({ app, BrowserWindow }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0].focus(); }); await sleep(600); };
async function trial(name, ready, read, log, after) { await ready(); const t0 = Date.now(); let err = ''; try { type(KEYS); } catch (e) { err = e.message; } await sleep(600); const v = await read(), L = log ? await log() : []; out.push([`${v === '한글' ? '통과' : '실패'} ${name}: ${v}${err}`, L.filter(e => e[0] >= t0 - 1500).map(e => `${e[0] - t0} ${e[1]}`).join(' | ')]); console.log(out.at(-1).join('\n')); await after?.(); }
async function gyeop() {
  D = await driver(); await D.launch(path.join(TMP, 'data')); await D.app.evaluate(({ Menu }) => { const f = Menu.setApplicationMenu; globalThis.menus = []; Menu.setApplicationMenu = m => { const t = Date.now(), r = globalThis.noMenu ? undefined : f.call(Menu, m); globalThis.menus.push([t, `메뉴${globalThis.noMenu ? '(건너뜀)' : ''} ${Date.now() - t}ms`]); return r; }; }); await js(LISTEN); await D.run('file.new', { w: 800, h: 600 }); await sleep(600); await front();
  const log = async () => { const L = [...await js(() => log.splice(0)), ...await D.app.evaluate(() => globalThis.menus.splice(0))]; return L.sort((a, b) => a[0] - b[0]); };
  const text = (name, wait, x, before) => trial(name, async () => { await js(() => { gyeop.finish(false); gyeop.setTool('text'); }); await sleep(500); await before?.(); await D.click(x, 200); await sleep(Math.max(0, wait - 200)); }, () => js(() => document.querySelector('.textkey')?.value ?? '칸 없음'), log, async () => { type('53'); await sleep(250); await js(() => gyeop.finish(false)); await sleep(300); });
  const chat = (name, before) => trial(name, async () => { await D.page.locator('.cbox textarea').click(); await js(() => { document.querySelector('.cbox textarea').value = ''; }); await sleep(300); await before?.(); }, () => D.page.locator('.cbox textarea').inputValue(), log, async () => { type('53'); await sleep(200); });
  const css = async (t, f) => { await js(t => { const s = document.createElement('style'); s.id = 'big'; s.textContent = t; document.head.append(s); }, t); await f(); await js(() => document.getElementById('big').remove()); };
  await text('겹 글자 도구, 처음', 200, 100); await text('겹 글자 도구, 두 번째', 200, 150); await text('겹 글자 도구, 입력기를 바꾼 뒤', 200, 200, toggle); await text('겹 글자 도구, 바꾼 뒤 누르고 1.5초', 1500, 250, toggle);
  await D.app.evaluate(() => { globalThis.noMenu = true; }); await text('겹 글자 도구, 바꾼 뒤 메뉴 막대를 안 건드림', 200, 300, toggle); await D.app.evaluate(() => { globalThis.noMenu = false; });
  await css('.textkey { width: 300px !important; height: 40px !important; }', () => text('겹 글자 도구, 바꾼 뒤 입력 칸을 크게', 200, 350, toggle)); await css('.textkey { left: 100px !important; top: 100px !important; }', () => text('겹 글자 도구, 바꾼 뒤 입력 칸을 안 옮김', 200, 400, toggle));
  await D.keys(); await D.key('Meta+Alt+Digit1'); await sleep(900); await chat('겹 채팅 칸, 처음'); await chat('겹 채팅 칸, 두 번째'); await chat('겹 채팅 칸, 입력기를 바꾼 뒤', toggle); await D.end(); D = null;
}
async function edit() {
  const open = async n => { const f = path.join(TMP, n + '.txt'); fs.writeFileSync(f, ''); execFileSync('/usr/bin/open', ['-a', 'TextEdit', f]); await sleep(2500); }, read = () => execFileSync(AX, [execFileSync('/usr/bin/pgrep', ['-x', 'TextEdit'], { encoding: 'utf8' }).trim().split('\n')[0]], { encoding: 'utf8' }).trim();
  await trial('텍스트 편집기, 처음', () => open('a'), read); await trial('텍스트 편집기, 두 번째 창', () => open('b'), read); await trial('텍스트 편집기, 입력기를 바꾼 뒤', async () => { await open('c'); await toggle(); }, read); spawnSync('/usr/bin/pkill', ['-x', 'TextEdit']);
}
async function chrome() {
  const { chromium } = require('playwright'), b = await chromium.launch({ channel: 'chrome', headless: false }), p = await b.newPage(); await p.setContent('<textarea style="width:500px;height:200px"></textarea>'); await p.evaluate(LISTEN); execFileSync('/usr/bin/osascript', ['-e', 'tell application "Google Chrome" to activate']); await sleep(900);
  const go = (name, before) => trial(name, async () => { await p.locator('textarea').fill(''); await p.locator('textarea').click(); await sleep(300); await before?.(); }, () => p.locator('textarea').inputValue(), () => p.evaluate(() => log.splice(0)), async () => { type('53'); await sleep(200); });
  await go('크롬, 처음'); await go('크롬, 두 번째'); await go('크롬, 입력기를 바꾼 뒤', toggle); await b.close();
}
(async () => {
  execFileSync('/usr/bin/swiftc', ['-O', path.join(T, 'mac-help.swift'), '-o', HELP], { stdio: 'pipe' }); execFileSync('/usr/bin/swiftc', ['-O', path.join(__dirname, 'ax.swift'), '-o', AX], { stdio: 'pipe' }); console.log(help('input', KOR)); await sleep(500);
  for (const f of OTHERS ? [edit, chrome, gyeop] : [gyeop, edit, chrome]) try { await f(); } catch (e) { out.push([`멈춤 ${f.name}: ${e.message}`, e.stack]); }
  try { help('input', ABC); await D?.end(); } catch { /* 없음 */ } const E = s => s.replace(/%/g, '%25').replace(/\n/g, '%0A'); console.log(`::error title=요약::${E(out.map(o => o[0]).join('\n'))}`); for (const [i, o] of out.entries()) console.log(`::${i < 9 ? 'notice' : i < 18 ? 'warning' : 'error'} title=실험${i + 1}::${E((o[0] + '\n' + o[1]).slice(0, 3900))}`); process.exit(0);
})();
