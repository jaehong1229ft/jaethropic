// 앱을 시작한다. 부품을 차례로 붙이고, 운영체제(메뉴, 파일 끌어다 놓기, 창 닫기)와 연결한다.

import './ai/esc.js';
import { App } from './app.js';
import { View } from './ui/view.js';
import { installTools } from './ui/tools/view.js';
import { mountShell } from './ui/shell.js';
import { mountPanels } from './ui/panels.js';
import { mountHome, openStack } from './ui/home.js';
import { DIALOGS } from './ui/dialogs.js';
import { AI_DIALOGS } from './ui/ai-dialogs.js';
import { mountChat } from './ui/chat.js';
import { installTalks } from './ai/chat.js';
import { Hand } from './ai/hand.js';
import { bindKeys, canvasMenu, onNativeMenu, nativeTemplate } from './ui/menus.js';
import { installHangul } from './ui/hangul.js';
import { setDropper } from './ui/controls.js';
import { dialog, toast } from './ui/pop.js';
import { h, later, render } from './ui/dom.js';
import { makeLayer } from './engine/doc.js';
import { sampleAt } from './ui/tools/paint.js';
import { loupe } from './ui/tools/view.js';
import { openMany, openBytes, openPath, place, startAutosave, closeAll } from './files.js';
import './extra.js';

// 글자 레이어가 대체 글꼴로 그려지지 않도록, 앱 글꼴을 먼저 읽는다
await Promise.race([document.fonts.load('600 20px "Pretendard Variable"', '가A1'), new Promise(r => setTimeout(r, 4000))]).catch(() => {});

const $ = id => document.getElementById(id), bridge = window.gy || { mac: false };
/** 그래픽 장치를 쓸 수 없으면 빈 창 대신 까닭과 할 일을 보여 준다 */
const start = () => { try { return new App($('gl'), bridge); } catch (e) { document.body.className = 'stuck'; document.body.replaceChildren(); render(document.body, h('h1', '그래픽 장치를 쓸 수 없어 시작하지 못했습니다'), h('p', '겹을 끝내고(⌘Q) 맥을 다시 시작한 뒤 켜 보세요. 저장해 둔 파일은 그대로 있습니다.'), h('p.faint', '원격 접속이나 가상 컴퓨터에는 그래픽 장치가 없어 켜지지 않을 수 있습니다.')); throw e; } };
installHangul(bridge);
const app = window.gyeop = start(); app.atHome = true; app.recents = [];
if (bridge.mac) document.documentElement.dataset.mac = '';
const view = new View(app, $('canvas'), $('gl'));
installTools(app);

/* ---------- 여러 부품이 함께 쓰는 기능 ---------- */
app.open = (id, o = {}) => { const f = id === 'stack' ? () => openStack(app) : app.dialogs[id]; if (!f) return app.fail(new Error(`'${id}' 창이 없습니다.`)); try { return f(app, o); } catch (e) { app.fail(e); } };
app.dialogs = { ...DIALOGS, ...AI_DIALOGS, about: () => dialog({ title: '겹에 대하여', width: 440, okText: '닫기', cancelText: null, body: () => h('div.stackv', h('p.dtext', '혼자 쓰려고 만든 레이어 사진 편집기입니다. 어도비와 관계가 없으며, 포토샵의 코드나 그림, 화면을 쓰지 않았습니다.'), h('p.faint', '들어간 공개 부품: Electron(MIT), ag-psd(MIT), MediaPipe(Apache-2.0), Tabler Icons(MIT), Pretendard(OFL), Anthropic SDK와 OpenAI SDK(Apache-2.0). 자세한 조건은 앱 폴더의 LICENSES.md에 있습니다.')) }) };
/** 누르고 있는 동안 예전 모습(정하지 않으면 처음 모습)을 보여 준다 */
/* 전 모습 겹쳐 보기. hold면 누르고 있는 동안만, 아니면 다음에 누르거나 글쇠를 뗄 때까지 */
app.compare = (state, { hold } = {}) => {
  const d = app.doc, was = state || d.history[0].state; if (app.comparing) return app.comparing();
  if (was.w !== d.state.w || was.h !== d.state.h) return toast('캔버스 크기가 달라져 겹쳐 볼 수 없습니다. 작업 기록에서 그때를 누르면 볼 수 있습니다.', { ms: 5000 });
  const on = ['keyup', 'pointerdown', 'blur', ...(hold ? ['pointerup', 'pointercancel'] : [])], end = e => { if (!app.comparing || (e?.type === 'blur' && e.target !== window)) return; app.comparing = null; for (const k of on) removeEventListener(k, end, true); if (app.doc === d) d.setLive(null); view.draw(true); };
  d.setLive({ layers: was.layers }); view.draw(true); app.comparing = end; for (const k of on) addEventListener(k, end, true);
};
app.probe = (x, y) => { const s = app.doc?.state; return s && x >= 0 && y >= 0 && x < s.w && y < s.h ? sampleAt(app, x, y, 1) : null; };
/** 지금 보이는 그림을 한 장의 레이어로(같은 상태에서는 다시 만들지 않는다) */
app.flatOnce = () => { const s = app.doc.state; if (app.flat?.of !== s.layers) app.flat = { of: s.layers, L: makeLayer('raster', { id: 'flat', name: '합친 그림', r: app.ops.flatten(s.layers, { x: 0, y: 0, w: s.w, h: s.h }) }) }; return app.flat.L; };
/* 색 고르기 판의 스포이트: 다음 한 번의 클릭을 캔버스 색으로 쓴다 */
setDropper((onPick, onEnd) => { if (!app.doc) return; const ov = view.ov, at = e => { const p = view.event(e); return sampleAt(app, p.x, p.y, 1); }, stop = () => { ov.removeEventListener('pointerdown', down, true); removeEventListener('keydown', key, true); view.over = null; ov.style.cursor = ''; view.draw(); onEnd?.(); }, down = e => { e.preventDefault(); e.stopImmediatePropagation(); const c = at(e); if (c) onPick(c); stop(); }, key = e => { if (e.key === 'Escape') { e.stopImmediatePropagation(); stop(); } }; view.over = (g, v) => { if (v.mouse) loupe(g, v, sampleAt(app, ...v.doc(...v.mouse), 1)); }; ov.addEventListener('pointerdown', down, true); addEventListener('keydown', key, true); ov.style.cursor = 'crosshair'; });

/* ---------- 화면 ---------- */
mountPanels(app, $('panels'));
mountShell(app, { title: $('title'), stage: $('stage'), rail: $('rail'), opts: $('opts'), stat: $('stat') });
mountHome(app, $('home'));
installTalks(app); app.hand = new Hand(app); mountChat(app, $('chat'));
bindKeys(app); app.context = e => canvasMenu(app, e); startAutosave(app);
app.on('doc', d => { if (d) { app.atHome = false; app.emit('shell'); } });

/* ---------- 메뉴 막대 ---------- */
if (bridge.menu) { let was = ''; const send = later(() => { const t = nativeTemplate(app), k = JSON.stringify(t); if (k !== was) { was = k; bridge.menu(t); } }); app.on('doc state tool prefs saved shell menu macro recent', send); addEventListener('focusin', send); addEventListener('focusout', send); bridge.onMenu?.(k => onNativeMenu(app, k)); send(); }
const title = later(() => bridge.title?.({ name: app.doc?.name || '겹', file: app.doc?.file || null, dirty: app.docs.some(d => d.dirty) })); app.on('doc state saved closed', title);

/* ---------- 파일 끌어다 놓기, 붙여넣기 ---------- */
let depth = 0; const files = e => [...(e.dataTransfer?.types || [])].includes('Files');
const onChat = e => app.chatOpen && !!e.target.closest?.('#chat');
addEventListener('dragenter', e => { if (!files(e)) return; depth++; document.body.classList.add('over'); document.body.classList.toggle('has', !!app.doc && !app.atHome); });
addEventListener('dragleave', e => { if (files(e) && --depth <= 0) { depth = 0; document.body.classList.remove('over'); } });
addEventListener('dragover', e => { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; document.body.classList.toggle('overchat', onChat(e)); } });
addEventListener('drop', async e => {
  if (!files(e)) return; e.preventDefault(); depth = 0; document.body.classList.remove('over', 'overchat'); if (onChat(e)) return app.chatDrop(e.dataTransfer.files); const L = [...e.dataTransfer.files], onTabs = e.clientY < 44, at = view.v ? view.doc(e.clientX - view.x0, e.clientY - view.y0) : null, asLayer = app.doc && !app.atHome && !onTabs;
  for (const f of L) { try { const path = bridge.pathOf?.(f); if (!asLayer && path) await openPath(app, path); else { const b = new Uint8Array(await f.arrayBuffer()); if (asLayer && !/\.gyeop$/i.test(f.name)) await place(app, b, f.name, at); else await openBytes(app, b, f.name, path); } } catch (x) { app.fail(Object.assign(x, { soft: true, message: `${f.name}: ${x.message}` })); } }
});
bridge.onOpen?.(async list => { await openMany(app, list); });
let leaving = false; bridge.onClose?.(async () => { if (leaving) return; leaving = true; try { app.finish(false); bridge.closeNow(await closeAll(app)); } finally { leaving = false; } });
app.place = (bytes, name, at) => place(app, bytes, name, at);
bridge.onError?.(m => toast(m, { kind: 'warn', ms: 6000 }));
addEventListener('unhandledrejection', e => { console.error(e.reason); });
bridge.logos?.().then(l => { app.logos = l || {}; app.emit('shell'); });
bridge.ready?.(); app.ready = true;
