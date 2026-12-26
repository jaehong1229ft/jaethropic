// 앱을 띄우고 마우스와 키보드로 다루는 도구. app.test.cjs와 mac.test.cjs가 함께 쓴다.
//   MADI_APP       설치한 앱의 실행 파일(맥)
//   MADI_ELECTRON  Electron 실행 파일(리눅스). 이때는 이 폴더의 코드를 바로 띄운다
//   MADI_ARGS      앱에 덧붙일 크로미엄 옵션
//   MADI_SHOTS     화면을 그림으로 남길 폴더
//   MADI_SLOW      느린 곳에서 기다리는 시간을 몇 배로 할지
//   MADI_LOG=1     앱이 콘솔에 쓰는 말을 모두 보여 준다
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process'), { _electron } = require('playwright'), mock = require('./mock-ai.cjs');
const ROOT = path.join(__dirname, '..'), MAC = process.platform === 'darwin', CMD = MAC ? 'Meta' : 'Control';
const SLOW = +process.env.MADI_SLOW || 1;      // 느린 곳에서는 기다리는 시간을 이만큼 늘린다

const live = new Set(), sleep = ms => new Promise(ok => setTimeout(ok, ms)), limit = ms => new Promise(ok => setTimeout(ok, ms * SLOW).unref()); // live는 띄워 둔 앱의 프로세스, limit는 기다릴 한계
/** 이 시험이 띄운 프로그램들의 번호 */
const children = () => spawnSync('pgrep', ['-P', String(process.pid)], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(Number);
/** 이어지지 못한 앱을 끄면 Playwright 안에서 "Process failed to launch!"가 뒤늦게 터진다. 다시 띄우면 되는 일이므로 시험의 실패로 세지 않게 흘려보낸다 */
let hushed = false; const hush = () => { if (hushed) return; hushed = true; const emit = process.emit; process.emit = function (name, e) { return name === 'unhandledRejection' && /failed to launch/.test(e?.message) || emit.apply(this, arguments); }; };
/** 맥의 확인 창(키체인 암호, 권한)이 앱을 붙잡으면 시험도 끝없이 기다린다. 시험 하나가 sec초를 넘기면 화면을 찍고 띄운 앱을 모두 꺼서, 어느 시험이 멈췄는지 남긴다 */
function guard(test, sec = 150) {
  let clock; test.afterEach(() => clearTimeout(clock)); test.beforeEach(t => { clock = setTimeout(() => {
    console.log(`멈춤: '${t.name}'이 ${sec * SLOW}초 안에 끝나지 않아 앱을 끈다`); if (MAC && process.env.MADI_SHOTS) spawnSync('/usr/sbin/screencapture', ['-x', path.join(process.env.MADI_SHOTS, 'stuck.png')], { timeout: 10000 }); for (const p of live) p.kill('SIGKILL');
  }, sec * 1000 * SLOW); });
}
/** Claude와 GPT는 이 컴퓨터 안의 가짜 서버가 대신한다(요금이 나가지 않는다) */
async function driver() {
  const claude = await mock.anthropic(), gpt = await mock.openai(), D = { claude, gpt, errors: [], ROOT, MAC, CMD, app: null, page: null };
  /** 앱을 띄운다. 설정과 보관함은 시험용 폴더에 둔다 */
  D.launch = async (data, { w = 1440, h = 900, env: more, exe = process.env.MADI_APP } = {}) => {
    const env = { ...process.env, MADI_TEST: '1', MADI_DATA: data, MADI_CLAUDE_URL: claude.url, MADI_OPENAI_URL: gpt.url + '/v1', ...more };
    // 여러 개를 한꺼번에 띄우면 Playwright가 앱의 메인 프로세스와 이어지지 못하고 끝없이 기다릴 때가 있다(앱은 멀쩡히 떠 있다). 답이 없으면 이번에 띄운 것을 끄고 다시 띄운다
    const how = { ...(exe ? { executablePath: exe, args: (process.env.MADI_ARGS || '').split(' ').filter(Boolean) } : { executablePath: process.env.MADI_ELECTRON, args: ['--no-sandbox', ROOT] }), env, timeout: 40000 * SLOW }; // 한계를 적지 않으면 Playwright가 3분을 재느라, 다시 띄운 때에는 시험이 끝난 뒤에도 그만큼 꺼지지 않는다
    for (let n = 1; ; n++) {
      const old = new Set(children()), up = await Promise.race([_electron.launch(how).catch(e => e), limit(40000)]); D.app = up?.evaluate ? up : null;
      if (D.app) { const p = D.app.process(); live.add(p); p.once('exit', () => live.delete(p)); if (await Promise.race([D.app.evaluate(() => true).catch(() => false), limit(10000)])) break; }
      hush(); for (const id of children()) if (!old.has(id)) try { process.kill(id, 'SIGKILL'); } catch { /* 이미 꺼졌다 */ }
      if (n === 3) throw up instanceof Error ? up : new Error('띄운 앱과 이어지지 못했다'); console.log('앱과 이어지지 못해 다시 띄운다');
    }
    if (process.env.MADI_LOG) { D.app.process().stdout.on('data', b => process.stdout.write('[앱] ' + b)); D.app.process().stderr.on('data', b => process.stdout.write('[앱] ' + b)); }
    await D.attach(await D.app.firstWindow()); await D.size(w, h);
  };
  D.size = async (w, h) => { await D.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [w, h]); await D.wait(300); };
  /** 창을 새로 열었을 때도 이어서 다룬다 */
  D.attach = async page => {
    D.page = page; page.setDefaultTimeout(10000 * SLOW); page.on('pageerror', e => D.errors.push(e.stack || String(e))); page.on('console', m => { if (process.env.MADI_LOG) console.log('[화면]', m.type(), m.text()); if (m.type() === 'error' && !/XNNPACK|Failed to load resource/.test(m.text())) D.errors.push(m.text()); });
    await page.waitForFunction(() => window.app?.ready, null, { timeout: 30000 * SLOW });
  };
  /** 앱을 끄고, 완전히 끝날 때까지 기다린다. 답이 없으면 강제로 끈다 */
  D.quit = async () => { let c; try { c = D.app.process(); } catch { return; /* 이미 꺼졌다 */ } const gone = new Promise(ok => { if (c.exitCode != null || c.signalCode) ok(); else c.once('exit', ok); }); D.app.evaluate(({ app }) => app.exit(0)).catch(() => {}); await Promise.race([gone, sleep(8000 * SLOW).then(() => c.kill('SIGKILL') && gone)]); };
  D.end = async () => { await D.quit(); claude.close(); gpt.close(); };
  /** 시험용 폴더를 지운다. 크롬의 다른 프로세스가 끝나면서 파일을 더 쓸 수 있으므로, 남아 있으면 처음부터 다시 지운다 */
  D.sweep = async dir => { for (let i = 0; ; i++) try { return fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { if (i > 12) throw e; await sleep(250); } };
  D.wait = ms => D.page.waitForTimeout(ms * SLOW); D.js = (f, a) => D.page.evaluate(f, a);
  /** 조건이 맞을 때까지 기다린다. 얼마나 걸릴지 모르는 일에는 wait 대신 이것을 쓴다 */
  D.until = (f, a = null, ms = 20000) => D.page.waitForFunction(f, a, { timeout: ms * SLOW });
  /** 명령을 바로 실행한다. 실패하면 오류를 던진다 */
  D.run = (id, p = {}) => D.js(([id, p]) => app.run(id, p, { quiet: true }), [id, p]); D.key = async k => { await D.page.keyboard.press(k); await D.wait(160); };
  D.shot = async n => { if (process.env.MADI_SHOTS) await D.page.screenshot({ path: path.join(process.env.MADI_SHOTS, n + '.png') }); };
  /** 눌러도 아무 일이 없는 자리: 뷰어의 왼쪽 위 구석. 창 크기는 맥마다 다르므로(깃허브의 맥은 1440×683으로 줄어든다) 숫자로 적어 두면 단추에 닿는다 */
  D.bare = () => D.js(() => { const r = document.querySelector('canvas.ov').getBoundingClientRect(); return [r.x + 4, r.y + 4]; });
  /** 여는 창과 저장 창에 미리 답해 둔다 */
  D.answer = (kind, list) => D.app.evaluate(({ dialog }, [kind, list]) => { if (kind === 'open') dialog.showOpenDialog = async () => ({ canceled: false, filePaths: list }); else dialog.showSaveDialog = async () => ({ canceled: false, filePath: list[0] }); }, [kind, list]);
  /** 미디어를 가져오고, 다 읽을 때까지 기다린다. 넣은 순서대로 클립 번호를 준다 */
  D.media = async (...f) => { await D.answer('open', f); await D.page.locator('button[aria-label="미디어 가져오기"]').first().click(); await D.until(L => { const M = Object.values(app.lib.media); return L.every(p => M.some(m => m.path === p)); }, f); return D.js(L => L.map(p => Object.values(app.lib.clips).find(c => app.lib.media[c.media]?.path === p).id), f); };
  /** 타임라인에 놓인 것을 [종류, 이름, 시작 초, 길이 초, 층]으로 */
  D.line = () => D.js(() => app.L.all.map(e => [e.it.type, e.it.name || e.it.p?.t || '', +(e.abs / 705600000).toFixed(3), +((e.end - e.abs) / 705600000).toFixed(3), e.lane]));
  /** 타임라인 안에서 그 시각과 항목의 자리(창 좌표). f는 항목 높이 가운데 어디인지 */
  D.at = (id, sec, f = .3) => D.js(([id, sec, f]) => { const T = app.tl, b = T.top.getBoundingClientRect(), r = T.A.by.get(id); return [b.left + T.X(sec * 705600000), b.top + 26 + r.y - T.y + r.h * f]; }, [id, sec, f]);
  D.talk = async (who, text) => { const p = D.page, n = await D.js(w => app.talks[w].items.length, who); await p.locator('.cbox textarea').click(); await p.locator('.cbox textarea').fill(text); await p.keyboard.press('Enter'); await D.answered(who, n); };
  D.answered = async (who, n) => { await D.page.waitForFunction(([w, n]) => !app.talks[w].busy && app.talks[w].items.length > n, [who, n], { timeout: 25000 * SLOW }); await D.wait(200); };
  /** 시험용 API 키를 넣고 두 AI를 API 방식으로 돌려 둔다 */
  D.keys = () => D.js(async () => { await md.ai.ask('setKey', 'claude', 'sk-ant-test-0123456789'); await md.ai.ask('setKey', 'gpt', 'sk-test-0123456789abcdef'); app.setPref('ai', { ...app.prefs.ai, mode: { claude: 'api', gpt: 'api' } }); });
  return D;
}
/** 가짜 AI에게 '이 도구들을 이 순서로 써라'라고 시키는 글 */
const order = calls => `{{${JSON.stringify(calls)}}}`;
module.exports = { driver, order, guard, ROOT, MAC, CMD };
