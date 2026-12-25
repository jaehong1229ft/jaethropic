// 겹의 본체 프로그램(Electron). 창을 띄우고 파일, 메뉴, 클립보드를 화면 쪽에 이어 준다.
// 화면(app 폴더)은 여기서 허락한 일만 할 수 있다: 사용자가 직접 고른 파일만 읽고 쓴다.

const { app, BrowserWindow, ClipboardItem, Menu, clipboard, dialog, ipcMain, nativeImage, nativeTheme, protocol, screen, session, shell, WebContentsView } = require('electron');
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const { execFile } = require('node:child_process'), { randomUUID } = require('node:crypto');

const ROOT = path.join(__dirname, '..'), MAC = process.platform === 'darwin', TEST = process.env.GYEOP_TEST === '1';
app.setName(TEST && process.env.GYEOP_NAME || '겹');
if (process.env.GYEOP_DATA) app.setPath('userData', process.env.GYEOP_DATA); else app.setPath('userData', path.join(app.getPath('appData'), 'Gyeop'));
if (TEST) { app.commandLine.appendSwitch('enable-unsafe-swiftshader'); app.commandLine.appendSwitch('ignore-gpu-blocklist'); }
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

const DATA = app.getPath('userData'), AUTO = path.join(DATA, 'autosave'), RECENT = path.join(DATA, 'recent.json');
const readJson = async (p, d) => { try { return JSON.parse(await fsp.readFile(p, 'utf8')); } catch { return d; } };
/** 설정 파일 쓰기. 같은 파일은 한 번에 하나씩, 임시 파일에 다 쓴 뒤 바꿔 놓는다. 동시에 쓰거나 쓰는 중에 꺼져도 깨지지 않는다 */
const writing = new Map(), saveJson = (p, v) => { const t = JSON.stringify(v), run = (writing.get(p) || Promise.resolve()).then(async () => { await fsp.writeFile(p + '.tmp', t); await fsp.rename(p + '.tmp', p); }).catch(e => console.error('쓰지 못함', path.basename(p), e.code || e.message)); writing.set(p, run); return run; };
let win = null, ready = false, closing = false, waiting = [];

/* ---------- 앱 파일을 화면에 건네기 ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.tflite': 'application/octet-stream' };
async function serve(req) {
  const u = new URL(req.url), p = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
  if (u.host !== 'gyeop' || !['app', ...(TEST ? ['tests'] : [])].some(d => p.startsWith(path.join(ROOT, d) + path.sep))) return new Response('없음', { status: 404 });
  try { return new Response(await fsp.readFile(p), { headers: { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' } }); } catch { return new Response('없음', { status: 404 }); }
}

/* ---------- 창 ---------- */
function createWindow() {
  let b = {}; try { b = JSON.parse(fs.readFileSync(path.join(DATA, 'window.json'), 'utf8')); } catch { /* 처음 실행 */ }
  const area = screen.getPrimaryDisplay().workAreaSize, w = Math.min(b.width || 1440, area.width), H = Math.min(b.height || 900, area.height), seen = b.x != null && screen.getAllDisplays().some(d => b.x < d.bounds.x + d.bounds.width - 80 && b.x + w > d.bounds.x + 80 && b.y >= d.bounds.y - 10 && b.y < d.bounds.y + d.bounds.height - 60);
  win = new BrowserWindow({
    width: w, height: H, ...(seen ? { x: b.x, y: b.y } : {}), minWidth: 960, minHeight: 620, show: false, title: '겹', titleBarStyle: MAC ? 'hiddenInset' : 'default', trafficLightPosition: { x: 16, y: 15 }, backgroundColor: nativeTheme.shouldUseDarkColors ? '#2b2c2f' : '#d6d8db', autoHideMenuBar: !MAC,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  win.once('ready-to-show', () => { if (b.max) win.maximize(); win.show(); });
  const keep = () => { if (!win || win.isMinimized() || win.isFullScreen()) return; const r = win.getNormalBounds(); saveJson(path.join(DATA, 'window.json'), { ...r, max: win.isMaximized() }); };
  win.on('resized', keep); win.on('moved', keep);
  win.on('close', e => { if (closing || !ready) return; e.preventDefault(); win.webContents.send('close'); });
  win.on('closed', () => { win = null; ready = false; try { side?.webContents?.close(); } catch { /* 창과 함께 닫혔다 */ } side = made = null; });
  win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://gyeop/')) { e.preventDefault(); external(url); } });
  // 글 칸이나 끌어서 고른 글에서 오른쪽을 누르면 여는 메뉴. 캔버스와 레이어의 메뉴는 화면이 그린다
  win.webContents.on('context-menu', (_, p) => {
    const f = p.editFlags, E = p.isEditable; if (!E && !p.selectionText.trim()) return;
    Menu.buildFromTemplate([...(E ? [{ role: 'cut', label: '잘라내기', enabled: f.canCut }] : []), { role: 'copy', label: '복사', enabled: f.canCopy }, ...(E ? [{ role: 'paste', label: '붙여넣기', enabled: f.canPaste }, { type: 'separator' }, { role: 'selectAll', label: '모두 선택' }] : [])]).popup({ window: win });
  });
  win.webContents.on('render-process-gone', (_, d) => { if (closing || d.reason === 'clean-exit') return; const a = dialog.showMessageBoxSync({ type: 'error', message: '화면이 멈췄습니다', detail: '마지막 자동 저장까지는 처음 화면에서 되살릴 수 있습니다.', buttons: ['다시 열기', '끝내기'] }); ready = false; if (a === 0) win?.reload(); else { closing = true; app.quit(); } });
  win.webContents.once('did-finish-load', () => setTimeout(() => { if (MAC && win) blank(); }, 1500));
  win.loadURL('app://gyeop/app/index.html');
}
const external = url => { try { const u = new URL(url); if (u.protocol === 'https:' || (u.protocol === 'x-apple.systempreferences:' && MAC)) shell.openExternal(url); } catch { /* 주소가 아님 */ } };

/* ---------- 허락한 파일만 읽고 쓰기 ---------- */
const canRead = new Set(), canWrite = new Set(), dirs = new Set(), norm = p => path.resolve(String(p));
const grant = (p, write) => { p = norm(p); canRead.add(p); if (write) canWrite.add(p); return p; };
const inDir = p => dirs.has(path.dirname(p));
ipcMain.handle('open-dialog', async (_, o = {}) => { const r = await dialog.showOpenDialog(win, { properties: ['openFile', ...(o.multi ? ['multiSelections'] : [])], filters: o.ext ? [{ name: '사진과 겹 문서', extensions: o.ext }, { name: '모든 파일', extensions: ['*'] }] : [] }); return r.canceled ? null : r.filePaths.map(p => grant(p)); });
ipcMain.handle('folder-dialog', async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return null; dirs.add(norm(r.filePaths[0])); return norm(r.filePaths[0]); });
ipcMain.handle('save-dialog', async (_, { name = '제목 없음', ext = [], near } = {}) => { const dir = near && canRead.has(norm(near)) ? path.dirname(norm(near)) : app.getPath('pictures'), r = await dialog.showSaveDialog(win, { defaultPath: path.join(dir, String(name).replace(/[/\\:]/g, '-')), filters: ext.map(e => ({ name: { gyeop: '겹 문서', psd: 'PSD 문서' }[e] || e.toUpperCase(), extensions: [e] })) }); return r.canceled || !r.filePath ? null : grant(r.filePath, true); });
ipcMain.handle('read', async (_, p) => { p = norm(p); if (!canRead.has(p)) throw new Error('이 파일은 사용자가 고른 적이 없어서 읽을 수 없습니다.'); return fsp.readFile(p); });
ipcMain.handle('write', async (_, p, bytes) => {
  p = norm(p); if (!canWrite.has(p) && !inDir(p)) throw new Error('이 위치에는 저장할 수 없습니다. 저장 창에서 위치를 골라 주세요.');
  const tmp = path.join(path.dirname(p), '.' + path.basename(p) + '.' + randomUUID().slice(0, 8)); try { await fsp.writeFile(tmp, bytes); await fsp.rename(tmp, p); } catch (e) { await fsp.rm(tmp, { force: true }); throw new Error(e.code === 'ENOSPC' ? '디스크 공간이 부족합니다.' : e.code === 'EACCES' || e.code === 'EPERM' ? '이 폴더에 쓸 권한이 없습니다. 다른 위치를 골라 주세요.' : e.message); } canRead.add(p);
});
ipcMain.handle('reveal', (_, p) => { p = norm(p); if (canRead.has(p) || inDir(p)) shell.showItemInFolder(p); });
ipcMain.on('grant-drop', (_, p) => { if (typeof p === 'string' && p) grant(p, /\.gyeop$/i.test(p)); });
/** HEIC, RAW, TIFF는 macOS에 들어 있는 sips로 PNG로 바꾼다 */
ipcMain.handle('convert', async (_, name, bytes) => {
  if (!MAC) throw new Error('이 형식은 macOS에서만 열 수 있습니다.'); const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'gyeop-')), a = path.join(dir, 'in' + path.extname(String(name)).replace(/[^.\w]/g, '')), b = path.join(dir, 'out.png');
  try { await fsp.writeFile(a, bytes); await new Promise((ok, no) => execFile('/usr/bin/sips', ['-s', 'format', 'png', a, '--out', b], { timeout: 90000 }, (e, so, se) => e ? no(new Error('이 사진을 변환하지 못했습니다. ' + String(se).split('\n')[0])) : ok())); return await fsp.readFile(b); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
});

/* ---------- 최근 파일과 자동 저장 ---------- */
let recents = null, reading = null; const loadRecent = async () => { reading ||= readJson(RECENT, []).then(L => { recents = (Array.isArray(L) ? L : []).filter(r => r && typeof r.path === 'string'); }); await reading; return recents; };
const saveRecent = () => saveJson(RECENT, recents);
ipcMain.handle('recent-list', async () => { const L = await loadRecent(), ok = L.filter(r => fs.existsSync(r.path)); ok.forEach(r => grant(r.path, /\.gyeop$/i.test(r.path))); return ok; });
ipcMain.handle('recent-add', async (_, r) => { await loadRecent(); const p = norm(r.path); if (!canRead.has(p)) return; recents = [{ path: p, name: String(r.name), w: +r.w, h: +r.h, thumb: String(r.thumb || '').startsWith('data:image/') ? r.thumb : null, t: Date.now() }, ...recents.filter(x => x.path.normalize('NFC') !== p.normalize('NFC'))].slice(0, 40); await saveRecent(); app.addRecentDocument(p); });
ipcMain.handle('recent-drop', async (_, p) => { await loadRecent(); recents = recents.filter(r => r.path !== p); await saveRecent(); return recents; });
const autoId = id => { if (!/^[\w-]{1,64}$/.test(id)) throw new Error('잘못된 자동 저장 번호'); return path.join(AUTO, id); };
ipcMain.handle('auto-write', async (_, id, bytes, meta) => { const p = autoId(id); await fsp.mkdir(AUTO, { recursive: true }); await fsp.writeFile(p + '.tmp', bytes); await fsp.rename(p + '.tmp', p + '.gyeop'); await saveJson(p + '.json', { name: String(meta.name), file: meta.file ? String(meta.file) : null, t: +meta.t, thumb: String(meta.thumb || '').startsWith('data:image/') ? meta.thumb : null }); });
ipcMain.handle('auto-list', async () => { let f = []; try { f = await fsp.readdir(AUTO); } catch { return []; } const out = []; for (const n of f.filter(n => n.endsWith('.json'))) { const id = n.slice(0, -5), m = await readJson(path.join(AUTO, n), null); if (m && fs.existsSync(path.join(AUTO, id + '.gyeop'))) out.push({ id, ...m }); } return out.sort((a, b) => b.t - a.t); });
ipcMain.handle('auto-read', async (_, id) => { const b = await fsp.readFile(autoId(id) + '.gyeop'), m = await readJson(autoId(id) + '.json', {}); if (m.file) grant(m.file, true); return b; });
ipcMain.handle('auto-drop', async (_, id) => { for (const e of ['.gyeop', '.json', '.tmp']) await fsp.rm(autoId(id) + e, { force: true }); });

/* ---------- 클립보드, 창, 모양 ---------- */
let clipOwn = null; const imgKey = im => { if (im.isEmpty()) return null; const z = im.getSize(), b = im.toBitmap(); let k = 0; for (let i = 0; i < b.length; i += Math.max(4, Math.floor(b.length / 4000) & ~3)) k = Math.imul(k ^ b[i] ^ b[i + 1] << 8 ^ b[i + 2] << 16, 16777619); return `${z.width}x${z.height}:${k}`; };
ipcMain.handle('clip-write', async (_, png) => { png = Buffer.from(png); await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]); clipOwn = imgKey(nativeImage.createFromBuffer(png)); });
/** 클립보드의 그림. 이 앱에서 복사한 것이면 own만 알린다(레이어째 다시 붙일 수 있게). 화면이 다시 열려 레이어를 잃었으면 raw로 부탁한다 */
ipcMain.handle('clip-read', async (_, raw) => { for (const it of await clipboard.read()) { const t = it.types.find(t => /^image\/(png|jpeg|webp|tiff)$/.test(t)); if (!t) continue; const im = nativeImage.createFromBuffer(Buffer.from(await (await it.getType(t)).arrayBuffer())), k = imgKey(im); if (!k) continue; const own = k === clipOwn && !raw; return { own, png: own ? null : im.toPNG() }; } return null; });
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
ipcMain.on('theme', (_, t) => { nativeTheme.themeSource = ['light', 'dark'].includes(t) ? t : 'system'; });
ipcMain.on('title', (_, o) => { if (!win) return; win.setTitle(String(o.name)); if (MAC) { win.setRepresentedFilename(o.file && canRead.has(norm(o.file)) ? o.file : ''); win.setDocumentEdited(!!o.dirty); } });
ipcMain.on('zoom-window', () => win && (win.isMaximized() ? win.unmaximize() : win.maximize()));
ipcMain.on('external', (_, u) => external(u));
/** 화면이 저장 여부를 다 물어본 뒤의 답. 닫지 않기로 했으면 끝내기도 없던 일로 한다 */
ipcMain.on('close-now', (_, yes) => { if (yes === false) { quitting = false; return; } closing = true; win?.destroy(); if (quitting || !MAC) app.quit(); closing = false; });
ipcMain.handle('logos', async () => { const out = {}; for (const [k, f] of [['claude', 'claude.png'], ['gpt', 'gpt.png']]) { try { out[k] = 'data:image/png;base64,' + (await fsp.readFile(path.join(ROOT, 'assets', 'logos', f))).toString('base64'); } catch { /* 로고 파일이 없으면 글자로 보인다 */ } } return out; });
ipcMain.on('ready', () => { ready = true; if (waiting.length) { win.webContents.send('open', waiting); waiting = []; } if (later) { win.webContents.send('menu', later); later = null; } });

/* ---------- 메뉴 막대 ---------- */
const std = r => ({ role: r }), appMenu = () => ({ label: '겹', submenu: [{ label: '겹에 대하여', click: () => send('도움말/겹에 대하여…') }, { type: 'separator' }, { label: '설정…', accelerator: 'Cmd+,', click: () => send('편집/설정…') }, { type: 'separator' }, { label: '겹 가리기', role: 'hide' }, { label: '기타 가리기', role: 'hideOthers' }, { label: '모두 보기', role: 'unhide' }, { type: 'separator' }, { label: '겹 종료', role: 'quit' }] });
/** 고른 메뉴를 화면에 알린다. 맥에서는 창을 닫아도 메뉴가 남으므로, 창이 없으면 새로 연 다음에 알린다 */
let later = null; const send = k => { if (win && ready) return win.webContents.send('menu', k); later = k; if (!win) createWindow(); };
/** 화면이 보낸 메뉴 정의를 실제 메뉴로 만든다. 단축키는 보여 주기만 하고, 누른 키는 화면이 먼저 받는다 */
const build = list => list.slice(0, 80).map(x => x.type === 'separator' ? { type: 'separator' } : { label: String(x.label), enabled: x.enabled !== false, ...(x.submenu ? { submenu: build(x.submenu) } : { ...(x.accelerator ? { accelerator: x.accelerator } : {}), ...(x.type === 'checkbox' ? { type: 'checkbox', checked: !!x.checked } : {}), click: () => send(x.key) }) });
ipcMain.on('menu', (_, t) => { if (!MAC || !Array.isArray(t)) return; try { Menu.setApplicationMenu(Menu.buildFromTemplate([appMenu(), ...build(t.slice(0, -1)), { label: '윈도우', submenu: [{ label: '최소화', role: 'minimize' }, { label: '확대/축소', role: 'zoom' }, std('togglefullscreen')] }, ...build(t.slice(-1))])); } catch (e) { console.error('메뉴를 만들지 못함', e); } });

/* ---------- 시작과 끝 ---------- */
let quitting = false; const openFile = p => { grant(p, /\.gyeop$/i.test(p)); if (ready) win.webContents.send('open', [norm(p)]); else { waiting.push(norm(p)); if (app.isReady() && !win) createWindow(); } };
app.on('open-file', (e, p) => { e.preventDefault(); openFile(p); });
app.on('second-instance', (_, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } argv.slice(1).filter(a => !a.startsWith('-') && /\.\w+$/.test(a) && fs.existsSync(a)).forEach(openFile); });
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (!MAC || quitting) app.quit(); });
app.on('activate', () => { if (!win && app.isReady()) createWindow(); });
app.whenReady().then(() => {
  protocol.handle('app', serve); app.setAccessibilitySupportEnabled(true);   // Claude 컴퓨터 사용이나 스카이다이브가 단추 이름을 읽을 수 있게 한다
  session.defaultSession.setPermissionRequestHandler((_, perm, ok) => ok(['local-fonts', 'clipboard-sanitized-write', 'pointerLock'].includes(perm))); session.defaultSession.setPermissionCheckHandler((_, perm) => ['local-fonts', 'clipboard-sanitized-write'].includes(perm));
  if (MAC && !app.isPackaged) try { app.dock?.setIcon(path.join(ROOT, 'assets', 'icon.png')); } catch { /* 아이콘 없음 */ }
  try { require('./ai/index.js').install({ getWin: () => win, DATA, ROOT, MAC, TEST, external }); } catch (e) { console.error('AI 연결을 준비하지 못함', e); }
  createWindow(); for (const a of process.argv.slice(app.isPackaged ? 1 : 2)) if (!a.startsWith('-') && /\.(gyeop|psd|png|jpe?g|webp|heic|tiff?)$/i.test(a) && fs.existsSync(a)) openFile(a);
});
