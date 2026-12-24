// 임시 실험: 진짜 한글 입력기로 칠 때 첫 글자가 갈라지는 까닭을 찾는다. 찾으면 지운다.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync, spawnSync } = require('node:child_process');
const T = path.join(__dirname, '../../gyeop/tests'), { driver } = require(path.join(T, 'drive.cjs')), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ime-')), HELP = path.join(TMP, 'help');
const sleep = ms => new Promise(r => setTimeout(r, ms)), help = (...a) => { const r = spawnSync(HELP, a, { encoding: 'utf8', timeout: 45000 }); if (r.status) throw new Error(r.stdout || r.stderr); return r.stdout.trim(); };
const KOR = 'com.apple.inputmethod.Korean.2SetKorean', ABC = 'com.apple.keylayout.ABC', KEYS = '5 40 1 15 46 3', type = s => help('keys', s.split(' ').flatMap(k => [k + '+', k + '-']).join(' '));
let D, n = 0; const out = [], js = (f, a) => D.page.evaluate(f, a);
(async () => {
  execFileSync('/usr/bin/swiftc', ['-O', path.join(T, 'mac-help.swift'), '-o', HELP], { stdio: 'pipe' }); D = await driver(); await D.launch(path.join(TMP, 'data'));
  await D.app.evaluate(({ app, BrowserWindow, Menu }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0].focus(); const f = Menu.setApplicationMenu; globalThis.menus = []; Menu.setApplicationMenu = m => { const t = Date.now(), r = globalThis.noMenu ? undefined : f.call(Menu, m); globalThis.menus.push([t, `메뉴${globalThis.noMenu ? '(건너뜀)' : ''} ${Date.now() - t}ms`]); return r; }; }); await sleep(800);
  await js(() => { window.log = []; const S = { compositionstart: '시작', compositionupdate: '조합', compositionend: '끝', beforeinput: '앞', input: '입력', focusin: '초점', focusout: '초점잃음', selectionchange: '선택', keydown: '키' }; for (const k in S) document.addEventListener(k, e => log.push([Date.now(), `${S[k]}${e.data != null ? ':' + e.data : k === 'keydown' ? ':' + e.key + (e.isComposing ? '*' : '') : ''}${k === 'input' ? '/' + (e.inputType || '').replace('Text', '') : ''}`]), true); });
  const trial = async (name, ready, read, after) => {
    await ready(); const t0 = Date.now(); await js(() => { log.length = 0; }); await D.app.evaluate(() => { globalThis.menus.length = 0; }); let err = ''; try { type(KEYS); } catch (e) { err = e.message; } await sleep(500); const v = await read(), L = await js(() => log), M = await D.app.evaluate(() => globalThis.menus);
    out.push([`${v === '한글' ? '통과' : '실패'} ${name}: ${v}${err}`, [...L, ...M].sort((a, b) => a[0] - b[0]).map(e => `${e[0] - t0} ${e[1]}`).join(' | ')]); console.log(out.at(-1).join('\n')); await after?.();
  };
  const chat = { ready: async () => { await D.page.locator('.cbox textarea').click(); await js(() => { const b = document.querySelector('.cbox textarea'); b.value = ''; }); await sleep(300); }, read: () => D.page.locator('.cbox textarea').inputValue(), after: async () => { type('53'); await sleep(200); } };
  const text = (wait, x, before) => ({ ready: async () => { await js(() => { gyeop.finish(false); gyeop.setTool('text'); }); await sleep(500); await before?.(); await D.click(x, 200); await sleep(Math.max(0, wait - 200)); }, read: () => js(() => document.querySelector('.textkey')?.value ?? '칸 없음'), after: async () => { type('53'); await sleep(250); await js(() => gyeop.finish(false)); await sleep(300); } });
  const run = (name, k) => trial(name, k.ready, k.read, k.after);
  await D.run('file.new', { w: 800, h: 600 }); await sleep(600); console.log(help('input', KOR)); await sleep(500);
  await run('글자 도구, 입력기 바꾸고 처음', text(200, 100)); await run('글자 도구, 두 번째', text(200, 150)); await run('글자 도구, 누르고 1.5초 뒤', text(1500, 200));
  await D.app.evaluate(() => { globalThis.noMenu = true; }); await run('글자 도구, 메뉴 막대를 바꾸지 않음', text(200, 250)); await D.app.evaluate(() => { globalThis.noMenu = false; });
  await js(() => { const s = document.createElement('style'); s.id = 'big'; s.textContent = '.textkey { width: 300px !important; height: 40px !important; }'; document.head.append(s); }); await run('글자 도구, 입력 칸을 크게', text(200, 300)); await js(() => document.getElementById('big').remove());
  await js(() => { const s = document.createElement('style'); s.id = 'big'; s.textContent = '.textkey { left: 100px !important; top: 100px !important; }'; document.head.append(s); }); await run('글자 도구, 입력 칸을 옮기지 않음', text(200, 350)); await js(() => document.getElementById('big').remove());
  await D.keys(); await D.key('Meta+Alt+Digit1'); await sleep(900); await run('채팅 칸, 처음', chat); await run('채팅 칸, 두 번째', chat); help('input', ABC); await sleep(400); help('input', KOR); await sleep(400); await run('채팅 칸, 입력기를 다시 바꾼 뒤', chat);
  help('input', ABC); await D.end(); report(); process.exit(0);
})().catch(e => { out.push(['멈춤 ' + e.message, e.stack]); try { help('input', ABC); } catch { /* 없음 */ } report(); process.exit(1); });
function report() { const E = s => s.replace(/%/g, '%25').replace(/\n/g, '%0A'); console.log(`::notice title=요약::${E(out.map(o => o[0]).join('\n'))}`); for (const [i, o] of out.entries()) console.log(`::${i < 9 ? 'notice' : 'warning'} title=실험${i + 1}::${E((o[0] + '\n' + o[1]).slice(0, 3900))}`); }
