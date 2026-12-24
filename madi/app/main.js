// 앱을 시작한다. 부품을 차례로 붙이고, 운영체제(메뉴, 파일 끌어다 놓기, 창 닫기)와 연결한다.

import './ai/esc.js';
import { App } from './app.js';
import { Scan } from './engine/scan.js';
import { frameLogos, mountShell } from './ui/shell.js';
import { Viewer } from './ui/viewer.js';
import { Browser } from './ui/browser.js';
import { mountInspector } from './ui/inspector.js';
import { Timeline } from './ui/timeline.js';
import { mountTlBar, Meters } from './ui/tlbar.js';
import { mountIndex } from './ui/index.js';
import { FxBrowser } from './ui/fxbrowser.js';
import { DIALOGS } from './ui/dialogs.js';
import { AI_DIALOGS } from './ui/ai-dialogs.js';
import { VOICE_DIALOGS } from './ui/voice.js';
import { mountChat } from './ui/chat.js';
import { installTalks } from './ai/chat.js';
import { Hand } from './ai/hand.js';
import { bindKeys, onNativeMenu, nativeTemplate } from './ui/menus.js';
import { installHangul } from './ui/hangul.js';
import { later, calmButtons } from './ui/dom.js';
import { SEC } from './model/time.js';
import { importFiles, startLibrary, startAutosave, closeAll, openLibrary } from './files.js';

const $ = id => document.getElementById(id), bridge = window.md;
installHangul(bridge); const app = window.app = new App(bridge); if (bridge.mac) document.documentElement.dataset.mac = '';

/* ───────── 엔진 ───────── */
/** 작업자들은 화면의 글꼴을 보지 못하므로 앱에 든 글꼴을 따로 준다 */
app.fontList = [{ name: 'Pretendard Variable', url: new URL('/app/vendor/PretendardVariable.woff2', location).href, o: { weight: '45 920' } }];
app.scan = new Scan(); app.scan.fonts(app.fontList);

/* ───────── 여러 부품이 함께 쓰는 기능 ───────── */
app.dialogs = { ...DIALOGS, ...AI_DIALOGS, ...VOICE_DIALOGS };
app.dlg = (id, o = {}) => { const f = app.dialogs[id]; if (!f) return app.fail(new Error(`'${id}' 창이 없습니다.`)); if (!app.doc) return undefined; try { return f(app, o); } catch (e) { return app.fail(e); } };

/* ───────── 화면 ───────── */
mountShell(app, { root: $('root'), top: $('top'), hud: $('hud'), side: $('side'), brow: $('brow'), insp: $('insp'), lower: $('lower'), index: $('index'), fx: $('fx'), meters: $('meters'), chat: $('chat') });
new Viewer(app, $('view')); app.player.fonts(app.fontList); new Browser(app, $('side'), $('brow')); mountInspector(app, $('insp')); new Timeline(app, $('tl')); mountTlBar(app, $('tlbar')); new Meters(app, $('meters')); mountIndex(app, $('index')); app.fxb = new FxBrowser(app, $('fx'));
installTalks(app); app.hand = new Hand(app); mountChat(app, $('chat'));
calmButtons(); bindKeys(app); startAutosave(app);
const tick = () => { requestAnimationFrame(tick); app.emit('frame'); }; requestAnimationFrame(tick); // 다음 차례를 먼저 잡는다. 한 번 오류가 나도 재생선과 미터가 굳지 않는다

/* ───────── 메뉴 막대와 창 이름 ───────── */
if (bridge.mac || bridge.test) { let was = ''; const send = later(() => { const t = nativeTemplate(app), k = JSON.stringify(t); if (k !== was) { was = k; bridge.menu(t); } }); app.on('lib state sel prefs saved shell play view event roles focus zoom', send); addEventListener('focusin', send); addEventListener('focusout', send); bridge.onMenu(k => onNativeMenu(app, k)); send(); }
const title = later(() => bridge.title({ name: app.S?.name || app.doc?.name || '마디', file: app.doc?.path || null, dirty: !!app.doc?.dirty })); app.on('lib state saved view', title);

/* ───────── 파일 끌어다 놓기 ───────── */
let depth = 0; const files = e => [...(e.dataTransfer?.types || [])].includes('Files'), onChat = e => app.chatOpen && !!e.target.closest?.('#chat'), over = (on, chat) => { document.body.classList.toggle('over', on); document.body.classList.toggle('chatover', on && chat); if (!on) app.tl?.clear(); };
/** 타임라인 위라면 놓일 자리를 보여 준다. 길이는 놓기 전에 알 수 없어 3초로 그린다 */
const aim = e => { const T = app.tl, L = [...e.dataTransfer.items].filter(i => i.kind === 'file'); if (!app.doc || onChat(e) || !T?.inside(e.clientX, e.clientY)) { T?.clear(); return null; } return app.S ? T.aim(e.clientX, e.clientY, { k: 'clips', dur: 3 * SEC, audio: L.length > 0 && L.every(i => i.type.startsWith('audio/')) }) : { how: 'new' }; };
addEventListener('dragenter', e => { if (!files(e)) return; depth++; over(true, onChat(e)); });
addEventListener('dragleave', e => { if (files(e) && --depth <= 0) { depth = 0; over(false); } });
addEventListener('dragover', e => { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; over(true, onChat(e)); aim(e); });
addEventListener('drop', async e => {
  if (!files(e)) return; e.preventDefault(); const F = [...e.dataTransfer.files], A = aim(e), event = e.target.closest?.('[data-drop]')?.dataset.drop; depth = 0; over(false); if (onChat(e)) return app.chatDrop?.(F); if (!app.doc) return;
  try { const r = await importFiles(app, await bridge.expand(F.map(f => bridge.pathOf(f)).filter(Boolean)), event ? { event } : {}); if (A && r?.clips.length) await app.browser.place(r.clips, A, e); } catch (x) { app.fail(x); }
});
/** Finder에서 연 것: 보관함이면 그 보관함으로 바꾸고, 영상이나 사진이면 지금 이벤트에 넣는다 */
bridge.onOpen(async list => { await app.started; try { const L = list.filter(p => /\.madi$/i.test(p)); if (L.length) return await openLibrary(app, L[0]); await importFiles(app, await bridge.expand(list)); } catch (e) { app.fail(e); } });
let leaving = false; bridge.onClose(async () => { if (leaving) return; leaving = true; try { bridge.closeNow(await closeAll(app)); } finally { leaving = false; } });
addEventListener('unhandledrejection', e => { console.error(e.reason); });

bridge.logos().then(l => { app.logos = l || {}; app.emit('shell'); return frameLogos(app); }).catch(() => {});
app.started = startLibrary(app).catch(e => { console.error(e); app.fail(e); }).finally(() => { bridge.ready(); app.ready = true; app.emit('shell'); if (!app.prefs.met && !bridge.test && app.lib && !Object.keys(app.lib.clips).length) { app.dlg('start'); app.setPref('met', true); } });
