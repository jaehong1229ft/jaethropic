// 가락의 본체 프로그램(Electron). 창을 띄우고 파일, 메뉴, 마이크 허락을 화면 쪽에 이어 준다.
// 화면(app 폴더)은 여기서 허락한 일만 할 수 있다: 사용자가 직접 고른 파일만 읽고 쓴다.

const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, powerSaveBlocker, protocol, screen, session, shell, systemPreferences, WebContentsView } = require('electron');
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const { execFile } = require('node:child_process'), { randomUUID } = require('node:crypto');

const ROOT = path.join(__dirname, '..'), MAC = process.platform === 'darwin', TEST = process.env.GARAK_TEST === '1';
app.setName(TEST && process.env.GARAK_NAME || '가락');
if (process.env.GARAK_DATA) app.setPath('userData', process.env.GARAK_DATA); else app.setPath('userData', path.join(app.getPath('appData'), 'Garak'));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (TEST) { app.commandLine.appendSwitch('use-fake-device-for-media-stream'); app.commandLine.appendSwitch('use-fake-ui-for-media-stream'); }
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

const DATA = app.getPath('userData'), WORK = path.join(DATA, 'work'), RECENT = path.join(DATA, 'recent.json');
const readSync = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };
const readJson = async (p, d) => { try { return JSON.parse(await fsp.readFile(p, 'utf8')); } catch { return d; } };
/** 설정 파일 쓰기. 같은 파일은 한 번에 하나씩, 임시 파일에 다 쓴 뒤 바꿔 놓는다. 동시에 쓰거나 쓰는 중에 꺼져도 깨지지 않는다 */
const writing = new Map(), saveJson = (p, v) => { const t = JSON.stringify(v), run = (writing.get(p) || Promise.resolve()).then(async () => { await fsp.writeFile(p + '.tmp', t); await fsp.rename(p + '.tmp', p); }).catch(e => console.error('쓰지 못함', path.basename(p), e.code || e.message)); writing.set(p, run); return run; };
let win = null, ready = false, closing = false, waiting = [];

/* ---------- 앱 파일을 화면에 건네기 ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.onnx': 'application/octet-stream', '.sf2': 'application/octet-stream' };
/** 화면과 소리 장치가 같은 기억을 나눠 쓰려면(SharedArrayBuffer) 이 머리글이 있어야 한다 */
const ISO = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };
async function serve(req) {
  const u = new URL(req.url), p = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
  if (u.host !== 'garak' || !['app', ...(TEST ? ['tests'] : [])].some(d => p.startsWith(path.join(ROOT, d) + path.sep))) return new Response('없음', { status: 404 });
  try { return new Response(await fsp.readFile(p), { headers: { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache', ...ISO } }); } catch { return new Response('없음', { status: 404 }); }
}

/* ---------- 창 ---------- */
function createWindow() {
  let b = {}; try { b = JSON.parse(fs.readFileSync(path.join(DATA, 'window.json'), 'utf8')); } catch { /* 처음 실행 */ }
  const area = screen.getPrimaryDisplay().workAreaSize, w = Math.min(b.width || 1440, area.width), H = Math.min(b.height || 900, area.height), seen = b.x != null && screen.getAllDisplays().some(d => b.x < d.bounds.x + d.bounds.width - 80 && b.x + w > d.bounds.x + 80 && b.y >= d.bounds.y - 10 && b.y < d.bounds.y + d.bounds.height - 60);
  win = new BrowserWindow({
    width: w, height: H, ...(seen ? { x: b.x, y: b.y } : {}), minWidth: 960, minHeight: 620, show: false, title: '가락', titleBarStyle: MAC ? 'hiddenInset' : 'default', trafficLightPosition: { x: 16, y: 15 }, backgroundColor: nativeTheme.shouldUseDarkColors ? '#1d1f24' : '#dfe1e6', autoHideMenuBar: !MAC,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  win.once('ready-to-show', () => { if (b.max) win.maximize(); win.show(); });
  const keep = () => { if (!win || win.isMinimized() || win.isFullScreen()) return; const r = win.getNormalBounds(); saveJson(path.join(DATA, 'window.json'), { ...r, max: win.isMaximized() }); };
  win.on('resized', keep); win.on('moved', keep);
  win.on('close', e => { if (closing || !ready) return; e.preventDefault(); win.webContents.send('close'); });
  win.on('closed', () => { win = null; ready = false; try { side?.webContents?.close(); } catch { /* 창과 함께 닫혔다 */ } side = made = null; });
  win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://garak/')) { e.preventDefault(); external(url); } });
  // 글 칸이나 끌어서 고른 글에서 오른쪽을 누르면 여는 메뉴. 트랙과 조각의 메뉴는 화면이 그린다
  win.webContents.on('context-menu', (_, p) => {
    const f = p.editFlags, E = p.isEditable; if (!E && !p.selectionText.trim()) return;
    Menu.buildFromTemplate([...(E ? [{ role: 'cut', label: '잘라내기', enabled: f.canCut }] : []), { role: 'copy', label: '복사', enabled: f.canCopy }, ...(E ? [{ role: 'paste', label: '붙여넣기', enabled: f.canPaste }, { type: 'separator' }, { role: 'selectAll', label: '모두 선택' }] : [])]).popup({ window: win });
  });
  win.webContents.on('render-process-gone', (_, d) => { if (closing || d.reason === 'clean-exit') return; const a = dialog.showMessageBoxSync({ type: 'error', message: '화면이 멈췄습니다', detail: '마지막 자동 저장까지는 처음 화면에서 되살릴 수 있습니다.', buttons: ['다시 열기', '끝내기'] }); ready = false; if (a === 0) win?.reload(); else { closing = true; app.quit(); } });
  win.webContents.once('did-finish-load', () => setTimeout(() => { if (MAC && win) blank(); }, 1500));
  win.loadURL('app://garak/app/index.html');
}
const external = url => { try { const u = new URL(url); if (u.protocol === 'https:' || (u.protocol === 'x-apple.systempreferences:' && MAC)) shell.openExternal(url); } catch { /* 주소가 아님 */ } };

/* ---------- 허락한 파일만 읽고 쓰기 ---------- */
const canRead = new Set(), canWrite = new Set(), dirs = new Set(), norm = p => path.resolve(String(p));
const grant = (p, write) => { p = norm(p); canRead.add(p); if (write) canWrite.add(p); return p; };
const inDir = p => dirs.has(path.dirname(p));
const isPack = p => /\.garak$/i.test(p);
ipcMain.handle('open-dialog', async (_, o = {}) => { const r = await dialog.showOpenDialog(win, { properties: ['openFile', ...(o.multi ? ['multiSelections'] : []), ...(MAC ? [] : ['openDirectory'])], filters: o.ext ? [{ name: o.name || '가락에서 열 수 있는 파일', extensions: o.ext }, { name: '모든 파일', extensions: ['*'] }] : [] }); return r.canceled ? null : r.filePaths.map(p => grant(p, isPack(p))); });
/** 고른 이름의 확장자를 형식에 맞춘다: MP3로 내보내는데 '노래.wav'라고 적었으면 '노래.mp3'. 그 이름은 저장 창이 묻지 않은 이름이므로, 이미 있으면 덮어쓰지 않고 번호를 붙인다 */
const named = (f, ext) => { if (!ext.length || ext.some(e => f.toLowerCase().endsWith('.' + e))) return f; const b = f.replace(/\.(wav|mp3|m4a|aiff?|midi?|garak)$/i, ''); let out = `${b}.${ext[0]}`; for (let i = 2; fs.existsSync(out); i++) out = `${b} ${i}.${ext[0]}`; return out; };
ipcMain.handle('save-dialog', async (_, { name = '제목 없음', ext = [], near } = {}) => { const dir = near && canRead.has(norm(near)) ? path.dirname(norm(near)) : app.getPath('music'), r = await dialog.showSaveDialog(win, { defaultPath: path.join(dir, String(name).replace(/[/\\:]/g, '-') + (ext.length === 1 ? '.' + ext[0] : '')), filters: ext.map(e => ({ name: { garak: '가락 프로젝트' }[e] || e.toUpperCase(), extensions: [e] })) }); return r.canceled || !r.filePath ? null : grant(named(r.filePath, ext), true); });
ipcMain.handle('read', async (_, p) => { p = norm(p); if (!canRead.has(p) && !inDir(p)) throw new Error('이 파일은 사용자가 고른 적이 없어서 읽을 수 없습니다.'); return fsp.readFile(p); });
const why = e => new Error(e.code === 'ENOSPC' ? '디스크 공간이 부족합니다.' : e.code === 'EACCES' || e.code === 'EPERM' ? '이 폴더에 쓸 권한이 없습니다. 다른 위치를 골라 주세요.' : e.message);
/** 임시 이름으로 다 쓴 뒤 바꿔 놓는다. 쓰다가 꺼져도 예전 파일이 남는다 */
const put = async (p, bytes) => { const tmp = path.join(path.dirname(p), '.' + path.basename(p) + '.' + randomUUID().slice(0, 8)); try { await fsp.writeFile(tmp, bytes); await fsp.rename(tmp, p); } catch (e) { await fsp.rm(tmp, { force: true }); throw why(e); } };
// beside: 사용자가 저장 창에서 고른 파일. 그 옆에 같은 이름으로 시작하는 파일들(트랙마다 내보내기)만 함께 쓸 수 있고, 있던 파일은 덮지 않는다
ipcMain.handle('write', async (_, p, bytes, beside) => { p = norm(p); if (beside && canWrite.has(norm(beside)) && path.dirname(p) === path.dirname(norm(beside)) && path.basename(p).startsWith(path.basename(norm(beside), path.extname(beside))) && path.extname(p) === path.extname(beside)) { const e = path.extname(p), b = p.slice(0, -e.length); for (let i = 2; fs.existsSync(p) && !canWrite.has(p); i++) p = `${b} (${i})${e}`; grant(p, true); } if (!canWrite.has(p)) throw new Error('이 위치에는 저장할 수 없습니다. 저장 창에서 위치를 골라 주세요.'); await put(p, bytes); canRead.add(p); return p; });
ipcMain.handle('reveal', (_, p) => { p = norm(p); if (canRead.has(p)) shell.showItemInFolder(p); });
ipcMain.on('grant-drop', (_, p) => { if (typeof p === 'string' && p) grant(p, isPack(p)); });

/** 내 소리 폴더: 고른 폴더와 그 아래 두 단계까지의 소리 파일 목록 */
const SOUND = /\.(wav|aiff?|mp3|m4a|aac|flac|ogg|caf|mid|midi)$/i;
ipcMain.handle('folder-dialog', async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] }); return r.canceled ? null : norm(r.filePaths[0]); });
const scanned = new Set(readSync(path.join(DATA, 'folders.json'), []));
ipcMain.handle('scan', async (_, dir, picked) => { dir = norm(dir); if (picked) { scanned.add(dir); saveJson(path.join(DATA, 'folders.json'), [...scanned]); } else if (!scanned.has(dir)) throw new Error('고른 적이 없는 폴더입니다.'); const out = [], go = async (d, deep) => { let L = []; try { L = await fsp.readdir(d, { withFileTypes: true }); } catch { return; } dirs.add(d); for (const f of L) { if (f.name.startsWith('.') || out.length >= 3000) continue; const p = path.join(d, f.name); if (f.isDirectory() && deep) await go(p, deep - 1); else if (f.isFile() && SOUND.test(f.name)) out.push({ path: p, name: f.name.normalize('NFC'), dir: path.relative(dir, d).normalize('NFC') }); } }; await go(dir, 2); return out; });

/* ---------- 소리 형식 바꾸기: macOS에 들어 있는 afconvert ---------- */
const conv = async (bytes, inExt, outExt, args) => { if (!MAC) throw new Error('이 형식은 macOS에서만 바꿀 수 있습니다.'); const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'garak-')), a = path.join(dir, 'in.' + inExt), b = path.join(dir, 'out.' + outExt); try { await fsp.writeFile(a, bytes); await new Promise((ok, no) => execFile('/usr/bin/afconvert', [...args, a, b], { timeout: 180000 }, (e, so, se) => e ? no(new Error('소리 형식을 바꾸지 못했습니다. ' + String(se).split('\n')[0])) : ok())); return await fsp.readFile(b); } finally { await fsp.rm(dir, { recursive: true, force: true }); } };
ipcMain.handle('to-wav', (_, name, bytes) => conv(bytes, path.extname(String(name)).replace(/[^\w]/g, '') || 'aif', 'wav', ['-f', 'WAVE', '-d', 'LEI24@48000']));
ipcMain.handle('encode', (_, fmt, bytes, kbps = 256) => { const A = { m4a: ['m4a', ['-f', 'm4af', '-d', 'aac', '-b', String(Math.round(kbps) * 1000), '-q', '127']], alac: ['m4a', ['-f', 'm4af', '-d', 'alac']], aiff: ['aif', ['-f', 'AIFF', '-d', 'BEI24']] }[fmt]; if (!A) throw new Error('모르는 형식입니다.'); return conv(bytes, 'wav', A[0], A[1]); });

/* ---------- 프로젝트: 작업 폴더(work/번호)와 저장한 묶음(.garak) ---------- */
// 녹음은 끝나자마자 작업 폴더에 쓴다. 저장은 악보(project.json)와 아직 없는 소리만 묶음으로 옮긴다.
// 그래서 저장하기 전에 앱이 꺼져도 녹음이 남고, 긴 곡도 빨리 저장된다.
const okId = id => { if (!/^[\w-]{1,64}$/.test(id)) throw new Error('잘못된 작업 번호'); return path.join(WORK, id); }, okName = n => { if (!/^[\w-]{1,80}\.wav$/.test(n)) throw new Error('잘못된 소리 이름'); return n; };
ipcMain.handle('work-audio', async (_, id, name, bytes) => { const d = path.join(okId(id), 'audio'); try { await fsp.mkdir(d, { recursive: true }); } catch (e) { throw why(e); } await put(path.join(d, okName(name)), bytes); });
ipcMain.handle('work-json', async (_, id, json, meta) => { const d = okId(id); await fsp.mkdir(d, { recursive: true }); await put(path.join(d, 'project.json'), json); await saveJson(path.join(d, 'meta.json'), { name: String(meta.name), file: meta.file ? String(meta.file) : null, t: +meta.t, info: meta.info || null }); });
ipcMain.handle('work-list', async () => { let L = []; try { L = await fsp.readdir(WORK); } catch { return []; } const out = []; for (const id of L) { const m = await readJson(path.join(WORK, id, 'meta.json'), null); if (m && fs.existsSync(path.join(WORK, id, 'project.json'))) out.push({ id, ...m }); } return out.sort((a, b) => b.t - a.t); });
ipcMain.handle('work-read', async (_, id) => { const d = okId(id), m = await readJson(path.join(d, 'meta.json'), {}); if (m.file) grant(m.file, true); return fsp.readFile(path.join(d, 'project.json'), 'utf8'); });
ipcMain.handle('work-drop', async (_, id) => { await fsp.rm(okId(id), { recursive: true, force: true }); });
ipcMain.handle('pack-open', async (_, p) => { p = norm(p); if (!canRead.has(p)) throw new Error('이 파일은 사용자가 고른 적이 없어서 열 수 없습니다.'); try { return await fsp.readFile(path.join(p, 'project.json'), 'utf8'); } catch (e) { throw new Error(e.code === 'ENOENT' || e.code === 'ENOTDIR' ? '가락 프로젝트가 아니거나 안의 파일이 빠졌습니다.' : e.message); } });
const find = async (id, file, name) => { for (const p of [path.join(okId(id), 'audio', name), file && canRead.has(norm(file)) ? path.join(norm(file), 'audio', name) : null]) if (p && fs.existsSync(p)) return p; return null; };
ipcMain.handle('audio-read', async (_, id, file, name) => { const p = await find(id, file, okName(name)); if (!p) throw new Error('프로젝트 안에 소리 파일이 없습니다: ' + name); return fsp.readFile(p); });
ipcMain.handle('pack-save', async (_, id, from, to, json, names) => { to = norm(to); if (!canWrite.has(to) || !isPack(to)) throw new Error('저장할 위치를 다시 골라 주세요.'); const d = path.join(to, 'audio'); try { if (fs.existsSync(to) && !fs.statSync(to).isDirectory()) throw new Error('같은 이름의 다른 파일이 있습니다.'); await fsp.mkdir(d, { recursive: true }); for (const n of names) { const q = path.join(d, okName(n)); if (fs.existsSync(q)) continue; const s = await find(id, from, n); if (!s) throw new Error('소리 파일을 찾지 못했습니다: ' + n); const tmp = q + '.tmp'; await fsp.copyFile(s, tmp, fs.constants.COPYFILE_FICLONE); await fsp.rename(tmp, q); } } catch (e) { throw why(e); } await put(path.join(to, 'project.json'), json); canRead.add(to); });

/* ---------- 최근 프로젝트 ---------- */
let recents = null, reading = null; const loadRecent = async () => { reading ||= readJson(RECENT, []).then(L => { recents = (Array.isArray(L) ? L : []).filter(r => r && typeof r.path === 'string'); }); await reading; return recents; };
const saveRecent = () => saveJson(RECENT, recents);
ipcMain.handle('recent-list', async () => { const L = await loadRecent(), ok = L.filter(r => fs.existsSync(r.path)); ok.forEach(r => grant(r.path, true)); return ok; });
ipcMain.handle('recent-add', async (_, r) => { await loadRecent(); const p = norm(r.path); if (!canRead.has(p)) return; recents = [{ path: p, name: String(r.name), info: r.info || null, t: Date.now() }, ...recents.filter(x => x.path.normalize('NFC') !== p.normalize('NFC'))].slice(0, 40); await saveRecent(); app.addRecentDocument(p); });
ipcMain.handle('recent-drop', async (_, p) => { await loadRecent(); recents = recents.filter(r => r.path !== p); await saveRecent(); return recents; });

/* ---------- 마이크, 창, 모양 ---------- */
ipcMain.handle('mic', async () => { if (!MAC || TEST) return 'granted'; const s = systemPreferences.getMediaAccessStatus('microphone'); if (s === 'not-determined') return (await systemPreferences.askForMediaAccess('microphone')) ? 'granted' : 'denied'; return s; });
let awake = null; ipcMain.on('busy', (_, on) => { if (on && awake == null) awake = powerSaveBlocker.start('prevent-app-suspension'); else if (!on && awake != null) { powerSaveBlocker.stop(awake); awake = null; } });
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
// 단추 로고: 설정에서 고른 그림이 먼저고, 없으면 설치할 때 넣은 것을 쓴다. 고른 파일은 고치지 않고 그대로 복사해 둔다
const LOGO = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' }, KEEP = path.join(DATA, 'logos'), WHO = { claude: 1, gpt: 1 };
const logos = async () => { const out = {}; for (const w in WHO) for (const e in LOGO) { if (out[w]) break; try { out[w] = `data:${LOGO[e]};base64,` + (await fsp.readFile(path.join(KEEP, `${w}.${e}`))).toString('base64'); } catch { /* 없으면 글자로 보인다 */ } } return out; };
const unlogo = async w => { for (const e in LOGO) await fsp.rm(path.join(KEEP, `${w}.${e}`), { force: true }); };
ipcMain.handle('logos', logos);
ipcMain.handle('logo-pick', async (_, w) => { if (!WHO[w]) return null; const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: '그림', extensions: Object.keys(LOGO) }] }); if (r.canceled) return null; const f = r.filePaths[0], e = path.extname(f).slice(1).toLowerCase(); if (!LOGO[e]) throw new Error('PNG, JPG, WEBP, SVG 그림만 쓸 수 있습니다.'); if ((await fsp.stat(f)).size > 3e6) throw new Error('3MB보다 작은 그림을 골라 주세요.'); const b = await fsp.readFile(f); await fsp.mkdir(KEEP, { recursive: true }); await unlogo(w); await put(path.join(KEEP, `${w}.${e}`), b); return logos(); });
ipcMain.handle('logo-clear', async (_, w) => { if (WHO[w]) await unlogo(w); return logos(); });
ipcMain.on('ready', () => { ready = true; if (waiting.length) { win.webContents.send('open', waiting); waiting = []; } if (later) { win.webContents.send('menu', later); later = null; } });

/* ---------- 메뉴 막대 ---------- */
const std = r => ({ role: r }), appMenu = () => ({ label: '가락', submenu: [{ label: '가락에 대하여', click: () => send('도움말/가락에 대하여…') }, { type: 'separator' }, { label: '설정…', accelerator: 'Cmd+,', click: () => send('편집/설정…') }, { type: 'separator' }, { label: '가락 가리기', role: 'hide' }, { label: '기타 가리기', role: 'hideOthers' }, { label: '모두 보기', role: 'unhide' }, { type: 'separator' }, { label: '가락 종료', role: 'quit' }] });
/** 고른 메뉴를 화면에 알린다. 맥에서는 창을 닫아도 메뉴가 남으므로, 창이 없으면 새로 연 다음에 알린다 */
let later = null; const send = k => { if (win && ready) return win.webContents.send('menu', k); later = k; if (!win) createWindow(); };
/** 화면이 보낸 메뉴 정의를 실제 메뉴로 만든다. 단축키는 보여 주기만 하고, 누른 키는 화면이 먼저 받는다 */
const build = list => list.slice(0, 80).map(x => x.type === 'separator' ? { type: 'separator' } : { label: String(x.label), enabled: x.enabled !== false, ...(x.submenu ? { submenu: build(x.submenu) } : { ...(x.accelerator ? { accelerator: x.accelerator } : {}), ...(x.type === 'checkbox' ? { type: 'checkbox', checked: !!x.checked } : {}), click: () => send(x.key) }) });
ipcMain.on('menu', (_, t) => { if (!MAC || !Array.isArray(t)) return; try { Menu.setApplicationMenu(Menu.buildFromTemplate([appMenu(), ...build(t.slice(0, -1)), { label: '윈도우', submenu: [{ label: '최소화', role: 'minimize' }, { label: '확대/축소', role: 'zoom' }, std('togglefullscreen')] }, ...build(t.slice(-1))])); } catch (e) { console.error('메뉴를 만들지 못함', e); } });

/* ---------- 시작과 끝 ---------- */
let quitting = false; const openFile = p => { grant(p, isPack(p)); if (ready) win.webContents.send('open', [norm(p)]); else { waiting.push(norm(p)); if (app.isReady() && !win) createWindow(); } };
app.on('open-file', (e, p) => { e.preventDefault(); openFile(p); });
app.on('second-instance', (_, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } argv.slice(1).filter(a => !a.startsWith('-') && /\.\w+$/.test(a) && fs.existsSync(a)).forEach(openFile); });
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (!MAC || quitting) app.quit(); });
app.on('activate', () => { if (!win && app.isReady()) createWindow(); });
app.whenReady().then(() => {
  protocol.handle('app', serve); app.setAccessibilitySupportEnabled(true);   // Claude 컴퓨터 사용이나 스카이다이브가 단추 이름을 읽을 수 있게 한다
  session.defaultSession.setPermissionRequestHandler((_, perm, ok) => ok(['media', 'midi', 'clipboard-sanitized-write', 'speaker-selection'].includes(perm))); session.defaultSession.setPermissionCheckHandler((_, perm) => ['media', 'midi', 'clipboard-sanitized-write', 'speaker-selection'].includes(perm));
  if (MAC && !app.isPackaged) try { app.dock?.setIcon(path.join(ROOT, 'assets', 'icon.png')); } catch { /* 아이콘 없음 */ }
  try { require('./ai/index.js').install({ getWin: () => win, DATA, ROOT, MAC, TEST, external }); } catch (e) { console.error('AI 연결을 준비하지 못함', e); }
  createWindow(); for (const a of process.argv.slice(app.isPackaged ? 1 : 2)) if (!a.startsWith('-') && (isPack(a) || SOUND.test(a)) && fs.existsSync(a)) openFile(a);
});
