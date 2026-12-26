// 마디의 본체 프로그램(Electron). 창을 띄우고 파일, 보관함, 메뉴를 화면 쪽에 이어 준다.
// 화면(app 폴더)은 여기서 허락한 일만 할 수 있다: 사용자가 고른 파일만 읽고, 저장 창에서 고른 자리에만 쓴다.

const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, powerSaveBlocker, protocol, screen, session, shell, systemPreferences, WebContentsView } = require('electron');
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path');
const { randomUUID } = require('node:crypto');

const ROOT = path.join(__dirname, '..'), MAC = process.platform === 'darwin', TEST = process.env.MADI_TEST === '1';
app.setName(TEST && process.env.MADI_NAME || '마디'); nativeTheme.themeSource = 'dark';
if (process.env.MADI_DATA) app.setPath('userData', process.env.MADI_DATA); else app.setPath('userData', path.join(app.getPath('appData'), 'Madi'));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); app.commandLine.appendSwitch('disable-component-update');
if (TEST) { app.commandLine.appendSwitch('enable-unsafe-swiftshader'); app.commandLine.appendSwitch('ignore-gpu-blocklist'); app.commandLine.appendSwitch('use-fake-device-for-media-stream'); app.commandLine.appendSwitch('use-fake-ui-for-media-stream'); }
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

const DATA = app.getPath('userData'), CACHE = process.env.MADI_DATA ? path.join(DATA, 'cache') : MAC ? path.join(app.getPath('home'), 'Library', 'Caches', 'Madi') : path.join(DATA, 'cache');
const readJson = async (p, d) => { try { return JSON.parse(await fsp.readFile(p, 'utf8')); } catch { return d; } };
/** 설정 파일 쓰기. 같은 파일은 한 번에 하나씩, 임시 파일에 다 쓴 뒤 바꿔 놓는다. 쓰는 중에 꺼져도 깨지지 않는다 */
const writing = new Map(), queue = (key, fn) => { const run = (writing.get(key) || Promise.resolve()).catch(() => {}).then(fn); writing.set(key, run); return run; };
const swap = async (p, data) => { await fsp.writeFile(p + '.tmp', data); await fsp.rename(p + '.tmp', p); };
const saveJson = (p, v) => { const t = JSON.stringify(v); return queue(p, () => swap(p, t)).catch(e => console.error('쓰지 못함', path.basename(p), e.code || e.message)); };
let win = null, ready = false, closing = false, waiting = [];

/* ---------- 허락한 파일 ---------- */
const VIDEO = ['mov', 'mp4', 'm4v', 'mkv', 'webm', 'ts', 'mts', 'm2ts', 'avi', 'mpg', 'mpeg', '3gp', 'qt'], AUDIO = ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'aif', 'aiff', 'caf'], IMAGE = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp', 'heic', 'heif', 'tif', 'tiff', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf', 'rw2', 'psd'], TEXT = ['srt', 'vtt', 'cube', 'fcpxml', 'xml', 'txt'];
const MEDIA = new Set([...VIDEO, ...AUDIO, ...IMAGE]), extOf = p => path.extname(String(p)).slice(1).toLowerCase(), norm = p => path.resolve(String(p));
const canRead = new Set(), grant = p => { p = norm(p); canRead.add(p); return p; };
const info = async p => { const s = await fsp.stat(p); return { path: p, name: path.basename(p).normalize('NFC'), size: s.size, mtime: Math.round(s.mtimeMs), ext: extOf(p) }; };
/** 고른 파일과 폴더를 미디어 파일 목록으로 편다. 폴더 이름은 키워드로 쓸 수 있게 함께 준다 */
async function expand(list, folder = null, depth = 0) {
  const out = []; for (const p of list) { let s; try { s = await fsp.stat(p); } catch { continue; } if (s.isDirectory()) { if (depth < 6 && !/\.(madi|app|photoslibrary|fcpbundle)$/i.test(p)) { const sub = (await fsp.readdir(p)).filter(n => !n.startsWith('.')).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })).map(n => path.join(p, n)); out.push(...await expand(sub, path.basename(p).normalize('NFC'), depth + 1)); } } else if (MEDIA.has(extOf(p)) || TEXT.includes(extOf(p))) out.push({ ...await info(grant(p)), folder }); if (out.length > 4000) break; } return out;
}

/* ---------- 화면에 파일 건네기 ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
// 화면을 다른 곳과 완전히 떼어 놓아야 여러 스레드로 도는 부품(ProRes 해독, 말 받아쓰기)이 켜진다
const APART = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };
const none = (n = 404, t = '없음') => new Response(t, { status: n, headers: APART });
/** 열어 둔 미디어 파일. 조금씩 여러 번 읽으므로 매번 새로 열지 않는다 */
const open = new Map(); async function handle(p) { let h = open.get(p); if (!h) { h = { f: fsp.open(p, 'r') }; h.f.catch(() => open.delete(p)); open.set(p, h); if (open.size > 48) { const [k, o] = open.entries().next().value; open.delete(k); setTimeout(() => o.f.then(f => f.close()).catch(() => {}), 15000); } } else { open.delete(p); open.set(p, h); } return h.f; }
const forget = p => { const h = open.get(p); open.delete(p); h?.f.then(f => f.close()).catch(() => {}); };
async function media(req, u) {
  const p = norm(u.searchParams.get('p') || ''); if (!canRead.has(p)) return none(403, '고른 적이 없는 파일'); let f; try { f = await handle(p); } catch (e) { return none(e.code === 'ENOENT' ? 404 : 403, e.code || '열 수 없음'); }
  const size = (await f.stat()).size, m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || ''), a = m ? +m[1] : 0, b = m && m[2] ? Math.min(+m[2], size - 1) : size - 1, H = { ...APART, 'content-type': 'application/octet-stream', 'accept-ranges': 'bytes', 'x-size': String(size), 'cache-control': 'no-store' };
  if (req.method === 'HEAD') return new Response(null, { headers: { ...H, 'content-length': String(size) } }); if (a >= size) return new Response(null, { status: 416, headers: H });
  const buf = Buffer.allocUnsafe(Math.min(b - a + 1, 64 << 20)); let n = 0; while (n < buf.length) { const r = await f.read(buf, n, buf.length - n, a + n); if (!r.bytesRead) break; n += r.bytesRead; }
  return new Response(buf.subarray(0, n), { status: m ? 206 : 200, headers: { ...H, 'content-length': String(n), 'content-range': `bytes ${a}-${a + n - 1}/${size}` } });
}
/** 썸네일과 파형처럼 다시 만들 수 있는 것을 두는 곳 */
async function cache(req, name) {
  if (!/^[\w-]{1,100}(\.\w{1,5})?$/.test(name)) return none(400); const p = path.join(CACHE, name.slice(0, 2), name);
  if (req.method === 'PUT') { const b = Buffer.from(await req.arrayBuffer()); await queue(p, async () => { await fsp.mkdir(path.dirname(p), { recursive: true }); await swap(p, b); }); return none(204, null); }
  try { return new Response(await fsp.readFile(p), { headers: { ...APART, 'content-type': 'application/octet-stream' } }); } catch { return none(); }
}
async function serve(req) {
  const u = new URL(req.url); if (u.host !== 'madi') return none();
  try {
    if (u.pathname === '/media') return await media(req, u); if (u.pathname.startsWith('/cache/')) return await cache(req, u.pathname.slice(7)); if (u.pathname.startsWith('/out/') && req.method === 'POST') return await outWrite(req, u);
    const p = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname))); if (!['app', ...(TEST ? ['tests'] : [])].some(d => p.startsWith(path.join(ROOT, d) + path.sep))) return none();
    return new Response(await fsp.readFile(p), { headers: { ...APART, 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' } });
  } catch (e) { return e.code === 'ENOENT' ? none() : none(500, e.code || e.message); }
}

/* ---------- 내보내기: 임시 파일에 쓰고, 끝나면 이름을 바꾼다 ---------- */
const outs = new Map(), canWrite = new Set(), WRITE = { ENOSPC: '디스크 공간이 부족합니다.', EACCES: '이 폴더에 쓸 권한이 없습니다. 다른 위치를 골라 주세요.', EPERM: '이 폴더에 쓸 권한이 없습니다. 다른 위치를 골라 주세요.' };
const wfail = e => { throw new Error(WRITE[e.code] || e.message); };
async function outWrite(req, u) { const o = outs.get(u.pathname.slice(5)); if (!o) return none(); const at = +u.searchParams.get('at'), b = Buffer.from(await req.arrayBuffer()); try { let n = 0; while (n < b.length) n += (await o.f.write(b, n, b.length - n, at + n)).bytesWritten; return none(204, null); } catch (e) { return none(507, WRITE[e.code] || e.message); } }
ipcMain.handle('out-open', async (_, p) => { p = norm(p); if (!canWrite.has(p)) throw new Error('이 위치에는 저장할 수 없습니다. 저장 창에서 위치를 골라 주세요.'); const id = randomUUID(), tmp = path.join(path.dirname(p), '.' + path.basename(p) + '.' + id.slice(0, 8)); try { outs.set(id, { f: await fsp.open(tmp, 'w'), tmp, p }); } catch (e) { wfail(e); } return id; });
ipcMain.handle('out-close', async (_, id, ok) => { const o = outs.get(id); if (!o) return null; outs.delete(id); await o.f.close(); if (!ok) { await fsp.rm(o.tmp, { force: true }); return null; } forget(o.p); await fsp.rename(o.tmp, o.p); grant(o.p); return info(o.p); });
ipcMain.handle('save-dialog', async (_, { name = '제목 없음', ext = 'mp4' } = {}) => { const dir = app.getPath('desktop'), r = await dialog.showSaveDialog(win, { defaultPath: path.join(dir, String(name).replace(/[/\\:]/g, '-') + '.' + ext), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }); if (r.canceled || !r.filePath) return null; canWrite.add(norm(r.filePath)); return norm(r.filePath); });
ipcMain.handle('write-text', async (_, p, text) => { p = norm(p); if (!canWrite.has(p)) throw new Error('이 위치에는 저장할 수 없습니다.'); await swap(p, String(text)).catch(wfail); grant(p); });
/** 내보낸 영상 옆에 같은 이름으로 두는 자막 파일. 이번에 만든 것이 아닌 파일이 이미 있으면 덮어쓰지 않고 번호를 붙인다 */
const beside = new Set(); ipcMain.handle('write-beside', async (_, p, ext, text) => { p = norm(p); if (!canWrite.has(p) || !/^(srt|vtt)$/.test(ext)) throw new Error('이 위치에는 저장할 수 없습니다.'); const b = p.replace(/\.[^./\\]+$/, ''); let to = `${b}.${ext}`; for (let i = 2; fs.existsSync(to) && !beside.has(to); i++) to = `${b} ${i}.${ext}`; await swap(to, String(text)).catch(wfail); beside.add(to); grant(to); return to; });
ipcMain.handle('read-text', async (_, p) => { p = norm(p); if (!canRead.has(p)) throw new Error('고른 적이 없는 파일입니다.'); return fsp.readFile(p, 'utf8'); });

/* ---------- 파일 고르기 ---------- */
ipcMain.handle('pick-media', async (_, o = {}) => { const r = await dialog.showOpenDialog(win, { message: '가져올 영상, 소리, 사진이나 폴더를 고르세요', properties: ['openFile', 'openDirectory', ...(o.one ? [] : ['multiSelections'])], filters: [{ name: '미디어', extensions: o.ext || [...MEDIA] }, { name: '모든 파일', extensions: ['*'] }] }); return r.canceled ? [] : expand(r.filePaths); });
ipcMain.handle('expand', (_, list) => expand(list.map(p => norm(p)).filter(p => canRead.has(p))));
ipcMain.on('grant-drop', (_, p) => { if (typeof p === 'string' && p) grant(p); });
ipcMain.handle('stat', async (_, list) => Promise.all(list.slice(0, 5000).map(async p => { p = norm(p); if (!canRead.has(p)) return null; try { const i = await info(p); return i; } catch { return null; } })));
ipcMain.handle('reveal', (_, p) => { p = norm(p); if (canRead.has(p) || canWrite.has(p) || p === norm(libPath || '/')) shell.showItemInFolder(p); });
require('./tools.js').install({ ipcMain, MAC, CACHE, canRead, canWrite, grant, info, send: (...a) => win?.webContents.send(...a) });

/* ---------- 보관함: 이벤트, 프로젝트, 미디어의 자리를 적은 폴더 ---------- */
let libPath = null; const STATE = path.join(DATA, 'state.json'), HOMELIB = () => path.join(process.env.MADI_DATA ? DATA : app.getPath('videos'), '마디 보관함.madi');
const jsonOf = p => path.join(p, 'library.json'), KEEP = 40;
async function openLib(p) {
  p = norm(p); const text = await fsp.readFile(jsonOf(p), 'utf8'); let L; try { L = JSON.parse(text); } catch { L = null; }
  if (!L?.media) { const B = await backups(p); for (const b of B) { const t = await readJson(path.join(p, 'backups', b.file), null); if (t?.media) { L = t; break; } } if (!L?.media) throw new Error('보관함 파일을 읽을 수 없습니다.'); }
  // 원본과, 읽을 수 있게 바꿔 둔 사본(proxy)을 읽게 허락한다
  for (const m of Object.values(L.media)) { if (typeof m.path === 'string' && MEDIA.has(extOf(m.path))) grant(m.path); if (typeof m.proxy === 'string' && norm(m.proxy).startsWith(CACHE + path.sep)) grant(m.proxy); } libPath = p; const s = await readJson(STATE, {}); await saveJson(STATE, { ...s, lib: p, libs: [p, ...(s.libs || []).filter(x => x !== p)].slice(0, 12) }); return { path: p, name: path.basename(p, '.madi').normalize('NFC'), lib: L };
}
const backups = async p => { try { return (await fsp.readdir(path.join(p, 'backups'))).filter(n => /^\d+\.json$/.test(n)).map(n => ({ file: n, t: +n.slice(0, -5) })).sort((a, b) => b.t - a.t); } catch { return []; } };
ipcMain.handle('lib-start', async () => { const s = await readJson(STATE, {}); for (const p of [s.lib, HOMELIB()]) if (p && fs.existsSync(jsonOf(p))) try { return await openLib(p); } catch (e) { console.error('보관함을 열지 못함', e.message); } return null; });
ipcMain.handle('lib-create', async (_, text, ask) => { let p = HOMELIB(); if (ask) { const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('videos'), '새 보관함.madi'), buttonLabel: '만들기' }); if (r.canceled || !r.filePath) return null; p = /\.madi$/i.test(r.filePath) ? r.filePath : r.filePath + '.madi'; } if (fs.existsSync(jsonOf(p))) throw new Error('그 자리에 보관함이 이미 있습니다.'); await fsp.mkdir(path.join(p, 'backups'), { recursive: true }); await swap(jsonOf(p), text); return openLib(p); });
ipcMain.handle('lib-open', async (_, p) => { if (!p) { const r = await dialog.showOpenDialog(win, { message: '열 보관함을 고르세요', properties: ['openFile', 'openDirectory'], filters: [{ name: '마디 보관함', extensions: ['madi'] }], defaultPath: app.getPath('videos') }); if (r.canceled) return null; p = r.filePaths[0]; } if (!fs.existsSync(jsonOf(p))) throw new Error('마디 보관함이 아닙니다.'); return openLib(p); });
ipcMain.handle('lib-write', async (_, p, text) => { p = norm(p); if (p !== libPath) throw new Error('열려 있는 보관함이 아닙니다.'); return queue(p, async () => { try { const B = await backups(p), now = Date.now(); if (!B.length || now - B[0].t > 15 * 60e3) { await fsp.mkdir(path.join(p, 'backups'), { recursive: true }); await fsp.copyFile(jsonOf(p), path.join(p, 'backups', now + '.json')).catch(() => {}); for (const b of B.slice(KEEP - 1)) await fsp.rm(path.join(p, 'backups', b.file), { force: true }); } await swap(jsonOf(p), text); } catch (e) { wfail(e); } }); });
ipcMain.handle('lib-backups', () => libPath ? backups(libPath) : []);
ipcMain.handle('lib-restore', async (_, file) => { if (!libPath || !/^\d+\.json$/.test(file)) throw new Error('없는 백업입니다.'); const t = await fsp.readFile(path.join(libPath, 'backups', file), 'utf8'); JSON.parse(t); await fsp.copyFile(jsonOf(libPath), path.join(libPath, 'backups', Date.now() + '.json')); await swap(jsonOf(libPath), t); return openLib(libPath); });
/** 녹음한 소리나 바꾼 그림처럼 이 앱이 만든 미디어를 보관함 안에 둔다 */
ipcMain.handle('lib-file', async (_, name, bytes) => { if (!libPath) throw new Error('보관함이 열려 있지 않습니다.'); const dir = path.join(libPath, 'media'), e = path.extname(name), b = path.basename(name, e).replace(/[/\\:]/g, '-'); await fsp.mkdir(dir, { recursive: true }); let p = path.join(dir, b + e); for (let n = 2; fs.existsSync(p); n++) p = path.join(dir, `${b} ${n}${e}`); await fsp.writeFile(p, bytes).catch(wfail); return info(grant(p)); });

/* ---------- 창 ---------- */
function createWindow() {
  let b = {}; try { b = JSON.parse(fs.readFileSync(path.join(DATA, 'window.json'), 'utf8')); } catch { /* 처음 실행 */ }
  const area = screen.getPrimaryDisplay().workAreaSize, w = Math.min(b.width || 1560, area.width), H = Math.min(b.height || 980, area.height), seen = b.x != null && screen.getAllDisplays().some(d => b.x < d.bounds.x + d.bounds.width - 80 && b.x + w > d.bounds.x + 80 && b.y >= d.bounds.y - 10 && b.y < d.bounds.y + d.bounds.height - 60);
  win = new BrowserWindow({
    width: w, height: H, ...(seen ? { x: b.x, y: b.y } : {}), minWidth: 1080, minHeight: 640, show: false, title: '마디', titleBarStyle: MAC ? 'hiddenInset' : 'default', trafficLightPosition: { x: 14, y: 14 }, backgroundColor: '#1b1d21', autoHideMenuBar: !MAC,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  win.once('ready-to-show', () => { if (b.max) win.maximize(); win.show(); });
  const keep = () => { if (!win || win.isMinimized() || win.isFullScreen()) return; const r = win.getNormalBounds(); saveJson(path.join(DATA, 'window.json'), { ...r, max: win.isMaximized() }); };
  win.on('resized', keep); win.on('moved', keep); win.on('enter-full-screen', () => win?.webContents.send('full', true)); win.on('leave-full-screen', () => win?.webContents.send('full', false));
  win.on('close', e => { if (closing || !ready) return; e.preventDefault(); win.webContents.send('close'); });
  win.on('closed', () => { win = null; ready = false; try { side?.webContents?.close(); } catch { /* 창과 함께 닫혔다 */ } side = made = null; });
  win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://madi/')) { e.preventDefault(); external(url); } });
  win.webContents.on('context-menu', (_, p) => {                          // 글 칸에서 오른쪽을 누르면 여는 메뉴. 다른 메뉴는 화면이 그린다
    const f = p.editFlags, E = p.isEditable; if (!E && !p.selectionText.trim()) return;
    Menu.buildFromTemplate([...(E ? [{ role: 'cut', label: '잘라내기', enabled: f.canCut }] : []), { role: 'copy', label: '복사', enabled: f.canCopy }, ...(E ? [{ role: 'paste', label: '붙여넣기', enabled: f.canPaste }, { type: 'separator' }, { role: 'selectAll', label: '모두 선택' }] : [])]).popup({ window: win });
  });
  win.webContents.on('render-process-gone', (_, d) => { if (closing || d.reason === 'clean-exit') return; console.error('화면이 꺼짐', d.reason, d.exitCode); if (TEST) return; const a = dialog.showMessageBoxSync({ type: 'error', message: '화면이 멈췄습니다', detail: '편집한 내용은 바꿀 때마다 저장되므로 다시 열면 그대로 있습니다.', buttons: ['다시 열기', '끝내기'] }); ready = false; if (a === 0) win?.reload(); else { closing = true; app.quit(); } });
  win.webContents.once('did-finish-load', () => setTimeout(() => { if (MAC && win) blank(); }, 1500));
  win.loadURL('app://madi/app/index.html');
}
const external = url => { try { const u = new URL(url); if (u.protocol === 'https:' || (u.protocol === 'x-apple.systempreferences:' && MAC)) shell.openExternal(url); } catch { /* 주소가 아님 */ } };

/* ---------- 창, 글쇠, 모양 ---------- */
ipcMain.on('edit-role', (_, r) => { const w = win?.webContents, f = { copy: 'copy', cut: 'cut', paste: 'paste', selectAll: 'selectAll', undo: 'undo', redo: 'redo' }[r]; if (w && f) w[f](); });
// 화면이 부탁하면 아무 일도 하지 않는 글쇠를 하나 보낸다. 까닭은 app/ui/hangul.js에 있다
ipcMain.on('nudge', () => win?.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F24' }));
/** 맥의 입력기를 새로 시작시킨다. 초점을 빈 화면에 잠깐 주었다가 돌려준다. 다른 앱으로 간 뒤에 부르면 창이 도로 앞에 나오므로 그때는 하지 않는다. 까닭은 app/ui/hangul.js에 있다 */
let side = null, made = null;
/** 빈 화면을 만드는 데 0.2초쯤 걸리고, 초점이 떠나 있는 동안 친 글쇠는 사라진다. 그래서 앱의 화면이 열린 뒤 창에 붙이지 않고 미리 만들어 둔다 */
const blank = () => made ??= (side = new WebContentsView({ webPreferences: { sandbox: true, spellcheck: false } }), side.setBackgroundColor('#00000000'), side.setBounds({ x: 0, y: 0, width: 1, height: 1 }), side.webContents.loadURL('about:blank').catch(() => {}));
ipcMain.handle('ime-renew', async () => {
  const w = win; if (!MAC || !w?.isFocused()) return false; await blank(); if (w.isDestroyed() || !w.isFocused()) return false; const room = w.contentView, back = () => { if (w.isDestroyed()) return; w.webContents.focus(); if (side) room.removeChildView(side); };
  room.addChildView(side); side.webContents.focus(); await new Promise(ok => setTimeout(ok, 40)); if (w.isDestroyed()) return false; if (w.isFocused()) back(); else w.once('focus', back); return true;
});
ipcMain.on('title', (_, t) => win?.setTitle(String(t)));
ipcMain.on('zoom-window', () => win && (win.isMaximized() ? win.unmaximize() : win.maximize()));
ipcMain.on('fullscreen', (_, on) => win?.setFullScreen(on ?? !win.isFullScreen()));
ipcMain.on('external', (_, u) => external(u));
let awake = null; ipcMain.on('awake', (_, on) => { if (on && awake == null) awake = powerSaveBlocker.start('prevent-display-sleep'); else if (!on && awake != null) { powerSaveBlocker.stop(awake); awake = null; } });
/** 내보내는 동안 독 아이콘에 진행 막대를 보이고, 맥이 저절로 잠들지 않게 한다 */
let busy = null; ipcMain.on('progress', (_, v) => { const on = typeof v === 'number' && v >= 0; win?.setProgressBar(on ? Math.min(1, v) : -1); if (on && busy == null) busy = powerSaveBlocker.start('prevent-app-suspension'); else if (!on && busy != null) { powerSaveBlocker.stop(busy); busy = null; } });
ipcMain.handle('mic', async () => MAC && !TEST ? systemPreferences.askForMediaAccess('microphone') : true);
/** 화면이 저장을 마친 뒤의 답. 닫지 않기로 했으면 끝내기도 없던 일로 한다 */
ipcMain.on('close-now', (_, yes) => { if (yes === false) { quitting = false; return; } closing = true; win?.destroy(); if (quitting || !MAC) app.quit(); closing = false; });
/* 단추에 쓰는 두 로고. 사용자가 고른 그림이 먼저고, 없으면 설치할 때 함께 넣은 그림을 쓴다. 그림은 고치지 않고 그대로 보인다 */
const LOGO = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' }, FACES = path.join(DATA, 'logos'), WHO = { claude: 1, gpt: 1 };
const logos = async () => { const out = {}; for (const w in WHO) for (const dir of [FACES, path.join(ROOT, 'assets', 'logos')]) for (const e in LOGO) { if (out[w]) break; try { out[w] = `data:${LOGO[e]};base64,` + (await fsp.readFile(path.join(dir, `${w}.${e}`))).toString('base64'); } catch { /* 없으면 글자로 보인다 */ } } return out; };
const unlogo = async w => { for (const e in LOGO) await fsp.rm(path.join(FACES, `${w}.${e}`), { force: true }); };
ipcMain.handle('logos', logos);
ipcMain.handle('logo-pick', async (_, w) => { if (!WHO[w]) return null; const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: '그림', extensions: Object.keys(LOGO) }] }); if (r.canceled) return null; const f = r.filePaths[0], e = path.extname(f).slice(1).toLowerCase(); if (!LOGO[e]) throw new Error('PNG, JPG, WEBP, SVG 그림만 쓸 수 있습니다.'); if ((await fsp.stat(f)).size > 3e6) throw new Error('3MB보다 작은 그림을 골라 주세요.'); const d = await fsp.readFile(f); await fsp.mkdir(FACES, { recursive: true }); await unlogo(w); await fsp.writeFile(path.join(FACES, `${w}.${e}`), d); return logos(); });
ipcMain.handle('logo-clear', async (_, w) => { if (WHO[w]) await unlogo(w); return logos(); });
ipcMain.on('ready', () => { ready = true; if (waiting.length) { win.webContents.send('open', waiting); waiting = []; } if (later) { win.webContents.send('menu', later); later = null; } });

/* ---------- 메뉴 막대 ---------- */
const std = r => ({ role: r }), appMenu = () => ({ label: '마디', submenu: [{ label: '마디에 대하여', click: () => send('app.about') }, { type: 'separator' }, { label: '설정…', accelerator: 'Cmd+,', click: () => send('app.settings') }, { type: 'separator' }, { label: '마디 가리기', role: 'hide' }, { label: '기타 가리기', role: 'hideOthers' }, { label: '모두 보기', role: 'unhide' }, { type: 'separator' }, { label: '마디 종료', role: 'quit' }] });
/** 고른 메뉴를 화면에 알린다. 맥에서는 창을 닫아도 메뉴가 남으므로, 창이 없으면 새로 연 다음에 알린다 */
let later = null; const send = k => { if (win && ready) return win.webContents.send('menu', k); later = k; if (!win) createWindow(); };
/** 화면이 보낸 메뉴 정의를 실제 메뉴로 만든다. 단축키는 보여 주기만 하고, 누른 키는 화면이 먼저 받는다 */
const build = list => list.slice(0, 120).map(x => x.type === 'separator' ? { type: 'separator' } : { label: String(x.label), enabled: x.enabled !== false, ...(x.submenu ? { submenu: build(x.submenu) } : { ...(x.accelerator ? { accelerator: x.accelerator, registerAccelerator: false } : {}), ...(x.type === 'checkbox' ? { type: 'checkbox', checked: !!x.checked } : {}), click: () => send(x.key) }) });
ipcMain.on('menu', (_, t) => { if (!MAC || !Array.isArray(t)) return; try { Menu.setApplicationMenu(Menu.buildFromTemplate([appMenu(), ...build(t.slice(0, -1)), { label: '윈도우', submenu: [{ label: '최소화', role: 'minimize' }, { label: '확대/축소', role: 'zoom' }, std('togglefullscreen')] }, ...build(t.slice(-1))])); } catch (e) { console.error('메뉴를 만들지 못함', e); } });

/* ---------- 시작과 끝 ---------- */
let quitting = false; const openFile = p => { p = norm(p); if (!/\.madi$/i.test(p)) grant(p); if (ready) win.webContents.send('open', [p]); else { waiting.push(p); if (app.isReady() && !win) createWindow(); } };
app.on('open-file', (e, p) => { e.preventDefault(); openFile(p); });
app.on('second-instance', (_, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } argv.slice(1).filter(a => !a.startsWith('-') && /\.\w+$/.test(a) && fs.existsSync(a)).forEach(openFile); });
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (!MAC || quitting) app.quit(); });
app.on('activate', () => { if (!win && app.isReady()) createWindow(); });
app.whenReady().then(() => {
  protocol.handle('app', serve); app.setAccessibilitySupportEnabled(true);   // Claude 컴퓨터 사용이나 스카이다이브가 단추 이름을 읽을 수 있게 한다
  session.defaultSession.setSpellCheckerEnabled(false); if (!MAC) session.defaultSession.setSpellCheckerLanguages([]); // 켜 두면 리눅스에서 맞춤법 사전을 바깥에서 받으려 한다
  const OK = ['local-fonts', 'clipboard-sanitized-write', 'pointerLock', 'media', 'speaker-selection', 'fullscreen']; session.defaultSession.setPermissionRequestHandler((_, perm, ok) => ok(OK.includes(perm))); session.defaultSession.setPermissionCheckHandler((_, perm) => OK.includes(perm));
  if (MAC && !app.isPackaged) try { app.dock?.setIcon(path.join(ROOT, 'assets', 'icon.png')); } catch { /* 아이콘 없음 */ }
  try { require('./ai/index.js').install({ getWin: () => win, DATA, ROOT, MAC, TEST, external }); } catch (e) { console.error('AI 연결을 준비하지 못함', e); }
  createWindow(); for (const a of process.argv.slice(app.isPackaged ? 1 : 2)) if (!a.startsWith('-') && (MEDIA.has(extOf(a)) || /\.madi$/i.test(a)) && fs.existsSync(a)) openFile(a);
});
