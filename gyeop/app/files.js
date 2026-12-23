// 파일 열기·저장·내보내기, 자동 저장과 복구, 보기 명령, 매크로.

import { def, COMMANDS } from './commands.js';
import { Doc, makeLayer } from './engine/doc.js';
import { Raster } from './engine/tiles.js';
import { sniff, decodeImage, encodeImage, saveProject, loadProject, projectHead, docFromImage, EXPORTS } from './engine/io.js';
import { histogram } from './commands.js';
import * as LY from './layers.js';
import { ask, dialog, toast } from './ui/pop.js';
import { h } from './ui/dom.js';

const err = (m, fix) => Object.assign(new Error(m), { soft: true, fix });
const base = p => String(p).split(/[\\/]/).pop();
const stem = p => base(p).replace(/\.[^.]+$/, '');
export const OPEN_EXT = ['gyeop', 'psd', 'psb', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'svg', 'heic', 'heif', 'tif', 'tiff', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf', 'rw2'];
let psdReady = null;
/** PSD를 읽고 쓰는 코드는 처음 필요할 때 불러온다 */
export const needPsd = () => psdReady ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/app/vendor/ag-psd.js'; s.onload = async () => ok(await import('./engine/psd.js')); s.onerror = () => { psdReady = null; no(new Error('PSD 읽기 부품을 불러오지 못했습니다.')); }; document.head.append(s); });

/** 바이트를 문서로 바꾼다. notes에는 그대로 옮기지 못한 것이 담긴다 */
export async function bytesToDoc(app, bytes, name) {
  const kind = sniff(bytes, name);
  if (kind === 'gyeop') return { doc: await loadProject(bytes), notes: [], own: true };
  if (kind === 'psd') { const P = await needPsd(); return P.readPsd(bytes, stem(name)); }
  return { doc: docFromImage(await picture(app, bytes, name), stem(name)), notes: [] };
}
/** 사진 파일을 픽셀로. 브라우저가 못 읽는 HEIC·RAW·TIFF는 macOS의 변환 기능에 맡긴다 */
export async function picture(app, bytes, name) {
  try { return await decodeImage(bytes, name, app.comp.g); } catch (e) {
    if (!['heic', 'raw', 'tiff'].includes(e.kind) || !app.bridge.convert) throw e; const png = await app.bridge.convert(name, bytes); return { ...await decodeImage(new Uint8Array(png), name + '.png', app.comp.g), kind: e.kind };
  }
}
export async function openPath(app, path) {
  const had = app.docs.find(d => d.file === path); if (had) { app.show(had); return had; }
  app.busy('여는 중'); try { const b = new Uint8Array(await app.bridge.read(path)); return await openBytes(app, b, base(path), path); } finally { app.busy(null); }
}
export async function openBytes(app, bytes, name, path) {
  const { doc, notes, own } = await bytesToDoc(app, bytes, name); if (own) { doc.file = path || null; doc.name = stem(name); } doc.source = path || null; doc.savedState = doc.state; app.add(doc);
  if (path) remember(app, doc, path); if (notes?.length) toast('일부는 그대로 옮기지 못했습니다: ' + notes.slice(0, 3).join(', ') + (notes.length > 3 ? ` 외 ${notes.length - 3}가지` : ''), { ms: 7000 }); return doc;
}
export async function openMany(app, list) { let d; for (const p of list) { try { d = await openPath(app, p); } catch (e) { app.fail(Object.assign(e, { soft: true, message: `${base(p)}: ${e.message}` })); } } return d; }
/** 작은 미리보기 그림(data URL) */
export async function thumbOf(app, doc, max = 320) {
  const { w, h: H } = doc.state, k = Math.min(1, max / Math.max(w, H)), p = app.comp.pixels(doc.state.layers, { x: 0, y: 0, w, h: H }, k), b = await encodeImage({ data: p.data, w: p.w, h: p.h }, 'webp', { quality: .8 }); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return 'data:image/webp;base64,' + btoa(s);
}
async function remember(app, doc, path) { try { await app.bridge.recent?.add({ path, name: base(path), w: doc.state.w, h: doc.state.h, thumb: await thumbOf(app, doc) }); app.emit('recent'); } catch (e) { console.warn('최근 파일을 적지 못함', e); } }

/* ---------- 파일 ---------- */
const own = { ai: false, doc: false };
export function newDoc(app, { w, h: H, name = '제목 없음', fill = '#ffffff', dpi = 72 }) {
  w = Math.round(w); H = Math.round(H); if (!(w >= 1 && H >= 1 && w <= 16384 && H <= 16384)) throw err('크기는 1~16384px 사이여야 합니다.');
  const L = fill ? makeLayer('raster', { name: '배경', r: Raster.fromData(solidData(w, H, fill), w, H) }) : makeLayer('raster', { name: '레이어 1', r: new Raster(4) }), d = new Doc({ name, w, h: H, dpi, layers: [L] }); d.history[0].label = '새 문서'; return app.add(d);
}
function solidData(w, H, c) { const d = new Uint8ClampedArray(w * H * 4), n = parseInt(c.slice(1), 16), v = (0xff000000 | (n & 255) << 16 | (n >> 8 & 255) << 8 | n >> 16) >>> 0; new Uint32Array(d.buffer).fill(v); return d; }
def('file.new', '새로 만들기', 'w:int 너비; h:int 높이; name:str; fill:color 배경색(비우면 투명)', (c, p) => { if (!p.w) return c.app.open('new'); newDoc(c.app, { w: p.w, h: p.h, name: p.name, fill: p.fill === 'none' || p.fill === null ? null : p.fill ? c.app.color(p.fill) : '#ffffff' }); }, { doc: false });
def('file.open', '열기', '', async c => { const L = await c.app.bridge.openDialog?.({ multi: true, ext: OPEN_EXT }); if (L?.length) await openMany(c.app, L); }, own);
def('file.openPath', '파일 열기', 'path!:str', (c, p) => openPath(c.app, p.path), own);
export async function save(app, doc, as = false) {
  const asGyeop = doc.file && /\.gyeop$/i.test(doc.file) && !as; let path = asGyeop ? doc.file : null;
  if (!path) { path = await app.bridge.saveDialog?.({ name: doc.name + '.gyeop', ext: ['gyeop', 'psd'], near: doc.file || doc.source }); if (!path) return false; }
  app.busy('저장 중'); const at = doc.state;
  try {
    if (/\.ps[db]$/i.test(path)) { const P = await needPsd(), { bytes, notes } = P.writePsd(doc, app.comp); await app.bridge.write(path, bytes); if (notes.length) toast('PSD에 담지 못한 것: ' + notes.slice(0, 3).join(', '), { ms: 7000 }); }
    else { await app.bridge.write(path, await saveProject(doc, await thumbOf(app, doc))); doc.file = path; doc.name = stem(path); }
    doc.savedState = at; app.bridge.autosave?.drop(doc.key); remember(app, doc, path); app.emit('saved', doc); if (doc === app.doc) app.emit('state', doc); toast('저장했습니다'); return true;
  } finally { app.busy(null); }
}
def('file.save', '저장', '', c => save(c.app, c.doc), { ai: false });
def('file.saveAs', '다른 이름으로 저장', '', c => save(c.app, c.doc, true), { ai: false });
/** 내보낼 픽셀을 만든다 */
export async function exportBytes(app, doc, { type = 'png', quality = .92, scale = 1, sel = false, layer = null } = {}) {
  const s = doc.state, R = sel && s.sel ? s.sel.b : { x: 0, y: 0, w: s.w, h: s.h }; if (type === 'psd') return (await needPsd()).writePsd(doc, app.comp).bytes; if (type === 'gyeop') return saveProject(doc, await thumbOf(app, doc));
  let p; const src = layer ? [layer] : s.layers; if (scale >= 1) { const full = app.ops.flatten(src, R); p = { data: full.read(R.x, R.y, R.w, R.h), w: R.w, h: R.h }; if (scale > 1) { const L = app.ops.resize('xp', full, 0, 0, scale, scale, 'lanczos'), w = Math.round(R.w * scale), H = Math.round(R.h * scale); p = { data: L.r.read(Math.round(R.x * scale) , Math.round(R.y * scale), w, H), w, h: H }; } }
  else { const full = app.ops.flatten(src, R), L = app.ops.resize('xp', full, 0, 0, scale, scale, 'auto'), w = Math.max(1, Math.round(R.w * scale)), H = Math.max(1, Math.round(R.h * scale)); p = { data: L.r.read(Math.round(R.x * scale), Math.round(R.y * scale), w, H), w, h: H }; }
  return encodeImage(p, type, { quality, dpi: s.dpi });
}
const EXT = { jpeg: 'jpg', tiff: 'tif' };
export async function exportFile(app, doc, o) {
  const ext = EXT[o.type] || o.type, path = o.path || await app.bridge.saveDialog?.({ name: (o.name || doc.name) + '.' + ext, ext: [ext], near: doc.file || doc.source }); if (!path) return false;
  app.busy('내보내는 중'); try { const b = await exportBytes(app, doc, o); await app.bridge.write(path, b); toast(`내보냈습니다 (${size(b.length)})`, { ms: 5000, action: app.bridge.reveal && { label: 'Finder에서 보기', on: () => app.bridge.reveal(path) } }); return path; } finally { app.busy(null); }
}
export const size = n => n < 1024 ? n + 'B' : n < 1048576 ? (n / 1024).toFixed(0) + 'KB' : (n / 1048576).toFixed(1) + 'MB';
def('file.export', '내보내기', '', c => c.app.open('export'), { ai: false });
def('file.quickExport', 'PNG로 빠르게 내보내기', '', c => exportFile(c.app, c.doc, { type: 'png' }), { ai: false });
def('file.close', '닫기', '', async c => closeDoc(c.app, c.doc), { ai: false });
export async function closeDoc(app, doc) {
  if (doc.dirty) { app.show(doc); const a = await saveQuestion(doc); if (a === 'stay') return false; if (a === 'save' && !await save(app, doc)) return false; }
  app.bridge.autosave?.drop(doc.key); app.remove(doc); return true;
}
const saveQuestion = doc => new Promise(ok => { let out = 'stay'; const d = dialog({ title: `'${doc.name}'에 저장하지 않은 변경이 있습니다`, width: 420, body: () => h('p.dtext', '저장하지 않고 닫으면 마지막 저장 이후의 작업이 사라집니다.'), okText: '저장', foot: () => h('button.btn', { onclick: () => { out = 'drop'; d.shut(true); } }, '저장하지 않음'), ok: () => { out = 'save'; } }); d.closed.then(() => ok(out)); });
export async function closeAll(app) { for (const d of [...app.docs]) if (!await closeDoc(app, d)) return false; return true; }
def('file.revert', '마지막 저장으로 되돌리기', '', async c => { const { app, doc } = c, i = doc.history.findIndex(e => e.state === doc.savedState); if (i >= 0) { doc.jump(i); return; } doc.push('마지막 저장으로 되돌리기', { ...doc.savedState }); doc.savedState = doc.state; app.emit('state', doc); }, { ai: false });
/** 그림을 원본 유지 레이어로 얹는다. 캔버스보다 크면 맞춰 줄인다 */
export async function place(app, bytes, name, at) {
  const kind = sniff(bytes, name), c = app.ctx(); let r, w, H; if (kind === 'gyeop' || kind === 'psd') { const { doc } = await bytesToDoc(app, bytes, name); w = doc.state.w; H = doc.state.h; r = app.ops.flatten(doc.state.layers, { x: 0, y: 0, w, h: H }); } else { const m = await picture(app, bytes, name); w = m.w; H = m.h; r = Raster.fromData(m.data, w, H); }
  const k = Math.min(1, c.s.w / w, c.s.h / H), x = at ? at[0] - w * k / 2 : (c.s.w - w * k) / 2, y = at ? at[1] - H * k / 2 : (c.s.h - H * k) / 2, L = LY.rebuild(makeLayer('smart', { name: stem(name), smart: { src: r, M: [k, 0, Math.round(x), 0, k, Math.round(y), 0, 0, 1] } }), app.ops, c.size); c.add('그림 얹기', L, { patch: c.sel ? { sel: null } : {} }); return L.id;
}
def('file.place', '그림 얹기', '', async c => { const L = await c.app.bridge.openDialog?.({ multi: true, ext: OPEN_EXT }); for (const p of L || []) await place(c.app, new Uint8Array(await c.app.bridge.read(p)), base(p)); if (L?.length) c.app.run('edit.freeTransform'); }, { ai: false });

/* ---------- 자동 저장과 복구 ---------- */
export function startAutosave(app) {
  const at = new WeakMap(); let on = false;
  const tick = async () => { if (on || !app.prefs.autosave || !app.bridge.autosave) return; on = true; try { for (const d of app.docs) if (d.dirty && at.get(d) !== d.state && !app.holds.size) { const s = d.state; const thumb = await thumbOf(app, d, 240); await app.bridge.autosave.write(d.key, await saveProject(d, thumb), { name: d.name, file: d.file, t: Date.now(), thumb }); at.set(d, s); } } catch (e) { console.warn('자동 저장 실패', e); } finally { on = false; } };
  setInterval(tick, 45000); app.autosaveNow = tick;
}
export async function recoverList(app) { return await app.bridge.autosave?.list?.() || []; }
/** 되살린 문서는 새 이름으로 자동 저장본을 먼저 남기고 나서 예전 것을 지운다. 되살리자마자 앱이 꺼져도 잃지 않는다 */
export async function recover(app, x) { const A = app.bridge.autosave, u = new Uint8Array(await A.read(x.id)), d = await loadProject(u); d.name = x.name; d.file = x.file || null; d.savedState = null; app.add(d); await A.write(d.key, u, { name: d.name, file: d.file, t: x.t, thumb: x.thumb }); await A.drop(x.id); return d; }
export { projectHead };

/* ---------- 보기 ---------- */
const V = (id, name, run, o = {}) => def('view.' + id, name, '', (c, p) => run(c.app, p), { ai: false, ...o });
V('fit', '화면에 맞추기', a => a.view.fit()); V('actual', '실제 픽셀(100%)', a => a.view.setZoom(1 / a.view.dpr)); V('in', '확대', a => a.view.step(1)); V('out', '축소', a => a.view.step(-1)); V('fitSel', '선택 영역에 맞추기', a => { const s = a.doc.state.sel, L = a.doc.active; const b = s?.b || (L && a.comp.bounds(L)); if (b) a.view.fit(b, 60); }); V('straight', '화면 회전 풀기', a => a.view.rotate(0));
V('rulers', '자', a => a.setPref('rulers', !a.prefs.rulers), { doc: false }); V('guides', '안내선', a => a.setPref('guidesOn', !a.prefs.guidesOn), { doc: false }); V('snap', '자석', a => a.setPref('snap', !a.prefs.snap), { doc: false }); V('pixelGrid', '픽셀 격자', a => a.setPref('pixelGrid', !a.prefs.pixelGrid), { doc: false }); V('panels', '패널 숨기기', a => a.setPref('showPanels', !a.prefs.showPanels), { doc: false });
V('clearGuides', '안내선 모두 지우기', a => a.doc.push('안내선 지우기', { guides: { h: [], v: [] } })); V('stack', '겹 보기', a => a.open('stack')); V('compare', '처음 모습과 비교', a => a.compare());
def('view.guide', '안내선 놓기', 'dir!:h|v; at!:num 위치(px)', (c, p) => { const G = c.s.guides; c.commit('안내선', { guides: { ...G, [p.dir]: [...new Set([...G[p.dir], Math.round(+p.at)])].sort((a, b) => a - b) } }); });
def('select.quick', '빠른 마스크', '', c => { c.doc.view.quick = !c.doc.view.quick; if (c.doc.view.quick && !['brush', 'eraser', 'pencil'].includes(c.app.tool)) c.app.setTool('brush'); c.app.emit('opts'); c.app.emit('state', c.doc); }, { ai: false });

/* ---------- 읽기: AI가 눈 대신 쓰는 명령 ---------- */
def('doc.pick', '색 읽기', 'x!:num; y!:num; size:int=1 평균 낼 한 변(px)', (c, p) => { const n = Math.max(1, Math.min(101, p.size || 1)), x = Math.floor(p.x - (n - 1) / 2), y = Math.floor(p.y - (n - 1) / 2), m = c.ops.c.pixels(c.s.layers, { x, y, w: n, h: n }), a = [0, 0, 0]; let k = 0; for (let i = 0; i < m.data.length; i += 4) { const w = m.data[i + 3]; for (let j = 0; j < 3; j++) a[j] += m.data[i + j] * w; k += w; } return { color: k ? '#' + a.map(v => Math.round(v / k).toString(16).padStart(2, '0')).join('') : null, alpha: +(k / 255 / n / n).toFixed(2) }; });
def('doc.histogram', '밝기 분포 읽기', '', c => { const m = c.image(), H = histogram(m), out = {}; for (const ch of ['rgb', 'r', 'g', 'b']) { const h1 = H[ch], T = h1.reduce((a, b) => a + b, 0) || 1, q = f => { let s = 0; for (let i = 0; i < 256; i++) { s += h1[i]; if (s >= T * f) return i; } return 255; }; let mean = 0; for (let i = 0; i < 256; i++) mean += i * h1[i]; out[ch] = { mean: Math.round(mean / T), p1: q(.01), p25: q(.25), median: q(.5), p75: q(.75), p99: q(.99), clippedDark: +(h1[0] / T).toFixed(4), clippedLight: +(h1[255] / T).toFixed(4) }; } return out; });

/* ---------- 매크로 ---------- */
def('macro.record', '작업 녹화 시작', '', c => { c.app.rec = { steps: [] }; c.app.emit('macro'); }, own);
def('macro.stop', '녹화 끝내기', '', async c => { const r = c.app.rec; c.app.rec = null; c.app.emit('macro'); if (!r?.steps.length) { toast('녹화한 작업이 없습니다'); return; } c.app.prefs.macros = [...(c.app.prefs.macros || []), { name: '매크로 ' + ((c.app.prefs.macros || []).length + 1), steps: r.steps }]; c.app.savePrefs(); c.app.emit('macro'); }, own);
/** 녹화한 순서대로 다시 실행한다. 레이어 번호는 문서마다 달라서 지우고, 고른 레이어에 적용한다 */
export async function play(app, m, doc = app.doc) { for (const s of m.steps) { if (!COMMANDS[s.id]) continue; const p = { ...s.p }; if (p.layer && !doc.layer(p.layer)) delete p.layer; if (p.layers && !p.layers.every(i => doc.layer(i))) delete p.layers; await app.run(s.id, p, { doc, raise: true, quiet: true }); } }
def('macro.play', '매크로 실행', 'index!:int', async (c, p) => { const m = c.app.prefs.macros[p.index]; if (!m) throw err('매크로가 없습니다.'); await play(c.app, m); }, { ai: false });
export async function batch(app, m, files, dir, o) { let ok = 0; const bad = []; for (const [i, f] of files.entries()) { app.busy(`${i + 1}/${files.length} ${base(f)}`, i / files.length); try { const { doc } = await bytesToDoc(app, new Uint8Array(await app.bridge.read(f)), base(f)); const was = app.doc; app.doc = doc; try { await play(app, m, doc); } finally { app.doc = was; } await app.bridge.write(`${dir}/${stem(f)}.${EXT[o.type] || o.type}`, await exportBytes(app, doc, o)); ok++; } catch (e) { bad.push(base(f) + ': ' + e.message); } } app.busy(null); return { ok, bad }; }
export { base, stem, EXPORTS, ask };
