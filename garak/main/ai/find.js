// 이 맥에 설치된 Claude Code와 Codex를 찾는다. 앱이 내려받거나 로그인을 대신하지 않는다:
// 사용자가 직접 설치하고 직접 로그인한 프로그램을 부르기만 한다.

const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { execFile } = require('node:child_process');

const HOME = os.homedir(), J = (...a) => path.join(HOME, ...a), TEST = process.env.GARAK_TEST === '1';
const KNOWN = [J('.local/bin'), J('.claude/local'), '/opt/homebrew/bin', '/usr/local/bin', J('.npm-global/bin'), J('.bun/bin'), J('.volta/bin'), J('.asdf/shims'), J('.local/share/mise/shims'), J('Library/pnpm'), '/usr/bin', '/bin', '/usr/sbin', '/sbin'];
const APPS = { codex: ['/Applications/Codex.app/Contents/Resources/codex', '/Applications/ChatGPT.app/Contents/Resources/codex', J('Applications/Codex.app/Contents/Resources/codex')], claude: [] };
/** nvm과 fnm은 버전마다 폴더가 따로 있다. 새 버전부터 본다 */
const versions = () => [[J('.nvm/versions/node'), 'bin'], [J('Library/Application Support/fnm/node-versions'), 'installation/bin']].flatMap(([d, s]) => { try { return fs.readdirSync(d).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map(v => path.join(d, v, s)); } catch { return []; } });

let shellDirs = null;
/** Finder에서 켠 앱은 터미널의 PATH를 모른다. 로그인 셸에게 한 번 물어본다 */
function askShell(again) {
  if (shellDirs && !again) return shellDirs;
  return shellDirs = new Promise(ok => {
    if (TEST || process.platform !== 'darwin') return ok([]);
    execFile(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "\\n<<%s>>\\n" "$PATH"'], { timeout: 6000, env: { ...process.env, DISABLE_AUTO_UPDATE: 'true' } }, (e, out) => ok((/<<(.*)>>/.exec(String(out || ''))?.[1] || '').split(':').filter(d => d.startsWith('/'))));
  });
}
async function dirs(again) { const seen = new Set(), all = [...(process.env.PATH || '').split(':'), ...await askShell(again), ...KNOWN, ...versions()]; return all.filter(d => d && d.startsWith('/') && !seen.has(d) && seen.add(d)); }

const runs = f => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } };
/** 실행 파일 위치. 없으면 null */
async function find(name, again) {
  if (TEST) { const f = process.env['GARAK_' + name.toUpperCase()]; return f && runs(f) ? f : null; }
  for (const f of [...(await dirs(again)).map(d => path.join(d, name)), ...APPS[name]]) if (runs(f)) return f;
  return null;
}
/** 터미널에 붙여 넣을 실행 파일 자리. 막 설치한 프로그램은 터미널이 이름만으로 찾지 못할 수 있어 자리를 다 적는다 */
const spell = file => { const s = file.startsWith(HOME + '/') ? '~' + file.slice(HOME.length) : file; return /^[\w./~@+-]+$/.test(s) ? s : `'${file.replaceAll("'", `'\\''`)}'`; };
/** 자식 프로그램에 줄 환경 변수. API 키는 뺀다: 구독으로 쓰려고 켰는데 API 요금이 나가는 일을 막는다 */
async function childEnv(extra) {
  const e = { ...process.env, PATH: (await dirs()).join(':'), HOME };
  for (const k of Object.keys(e)) if (/^(ANTHROPIC_|CLAUDE_CODE_USE_|OPENAI_|CODEX_API|GARAK_|ELECTRON_|NODE_OPTIONS$)/.test(k)) delete e[k];
  return { ...e, ...extra };
}
/** 짧은 명령 하나를 돌리고 결과를 받는다 */
const quick = async (file, args, ms = 15000) => { const env = await childEnv(); return new Promise(ok => execFile(file, args, { timeout: ms, env, maxBuffer: 4e6 }, (e, out, err) => ok({ ok: !e, code: e ? e.code ?? 1 : 0, out: String(out || ''), err: String(err || '') }))); };

module.exports = { find, spell, childEnv, quick };
