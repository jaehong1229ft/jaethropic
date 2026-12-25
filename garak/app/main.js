// 앱을 시작한다. 부품을 차례로 붙이고, 운영체제(메뉴, 파일 끌어다 놓기, 창 닫기)와 연결한다.

import './ai/esc.js';
import { App } from './app.js';
import { Audio } from './audio.js';
import { Assets } from './assets.js';
import { mountTop } from './ui/top.js';
import { Arrange } from './ui/arrange.js';
import { mountLive } from './ui/live.js';
import { mountBottom } from './ui/editors.js';
import { mountLibrary } from './ui/library.js';
import { mountInspector } from './ui/inspector.js';
import { mountLoops } from './ui/loops.js';
import { mountTyping } from './ui/typing.js';
import { mountHome } from './ui/home.js';
import { DIALOGS, demo, exportMidi } from './ui/dialogs.js';
import { AI_DIALOGS } from './ui/ai-dialogs.js';
import { mountChat } from './ui/chat.js';
import { installTalks } from './ai/chat.js';
import { Hand } from './ai/hand.js';
import { bindKeys, onNativeMenu, nativeTemplate } from './ui/menus.js';
import { closeWins } from './ui/fxwin.js';
import { installHangul } from './ui/hangul.js';
import { toast } from './ui/pop.js';
import { readColors } from './ui/paint.js';
import { h, later, render, clamp } from './ui/dom.js';
import { importFiles, openMany, openPath, startAutosave, closeAll, save, mixdown, SOUND, MIDI, PACK } from './files.js';

const $ = id => document.getElementById(id), bridge = window.garak || { mac: false };
installHangul(bridge); const app = window.app = new App(bridge); app.atHome = true; app.recents = []; app.logos = {}; app.frame = 0;
if (bridge.mac) document.documentElement.dataset.mac = '';

/* ───────── 밝기 ───────── */
const dark = matchMedia('(prefers-color-scheme: dark)'), theme = () => { const t = app.prefs.theme; document.documentElement.dataset.theme = t === 'auto' ? dark.matches ? 'dark' : 'light' : t; bridge.theme?.(t); readColors(); };
theme(); dark.addEventListener('change', () => { theme(); app.emit('prefs', 'theme'); });
{ const fns = app.listeners.prefs ||= new Set(); fns.add(k => { if (k === 'theme') theme(); }); }

/* ───────── 소리 ───────── */
app.assets = new Assets(app); app.audio = new Audio(app);
app.assets.loadFont().then(() => app.audio.refont()).catch(e => app.fail(e));

/* ───────── 여러 부품이 함께 쓰는 기능 ───────── */
app.dialogs = { ...DIALOGS, ...AI_DIALOGS };
app.dlg = (id, o = {}) => { const f = app.dialogs[id]; if (!f) return app.fail(new Error(`'${id}' 창이 없습니다.`)); try { return f(app, o); } catch (e) { app.fail(e); } };
app.demo = () => demo(app).catch(e => app.fail(e)); app.exportMidi = () => exportMidi(app).catch(e => app.fail(e)); app.mixdown = o => mixdown(app, o); app.save = as => save(app, as).catch(e => { app.fail(e); return false; });
app.openPath = p => openPath(app, p).catch(e => app.fail(Object.assign(e, { soft: true }))); app.openFiles = async () => { const L = await bridge.openDialog({ multi: true, ext: ['garak', 'wav', 'aif', 'aiff', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'caf', 'mid', 'midi'] }); if (L?.length) await openMany(app, L); };
app.importTo = (list, at, track) => importFiles(app, list, { at, track }).catch(e => app.fail(e)); app.importDialog = async () => { const L = await bridge.openDialog({ multi: true, ext: ['wav', 'aif', 'aiff', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'caf', 'mid', 'midi'] }); if (L?.length) return app.importTo(L, app.map.barStart(app.audio.at), app.track?.kind === 'audio' ? app.track.id : undefined); };
app.zoomBy = (x, y) => { if (app.noteFocus && app.roll) { const r = app.roll, b = r.bAt(r.W / 2); r.zx = clamp(r.zx * x, 6, 600); r.zy = clamp(r.zy * y, 7, 30); r.x = b * r.zx - r.W / 2; r.lim(); r.draw(); return; } if (x !== 1) app.arr.setZoom({ x: app.prefs.zoom.x * x }); if (y !== 1) app.arr.setZoom({ y: app.prefs.zoom.y * y }); };
app.toggleLoops = () => { if (app.chatOpen) app.closeChat(); app.setPref('sideR', app.prefs.sideR === 'loops' ? '' : 'loops'); };
/** 오래 걸리는 일을 진행 막대와 함께 한다. 멈추면 undefined */
app.work = async (title, fn) => { const el = document.createElement('div'); el.className = 'working'; el.setAttribute('role', 'status'); document.body.append(el); const ac = new AbortController(); let p = 0; const draw = later(() => render(el, h('div', h('b', title), h('div.wbar', h('i', { style: { width: Math.round(p * 100) + '%' } }))), h('button.btn.sm', { onclick: () => ac.abort() }, '멈추기'))); draw(); app.emit('working', 1); try { return await fn(q => { p = clamp(q, 0, 1); draw(); }, ac.signal); } catch (e) { if (ac.signal.aborted) return undefined; throw e; } finally { el.remove(); app.emit('working', -1); } };

/* ───────── 화면 ───────── */
mountTyping(app); mountTop(app, $('top'), $('tools')); new Arrange(app, $('arrange')); mountLive(app, $('arrange')); mountBottom(app, $('bottom')); mountLibrary(app, $('library')); mountInspector(app, $('inspector')); mountLoops(app, $('side')); mountHome(app, $('home'));
installTalks(app); app.hand = new Hand(app); mountChat(app, $('chat')); bindKeys(app); startAutosave(app);
app.on('doc', () => closeWins()); app.on('shell', () => { if (app.atHome) closeWins(); }); let n = 0; app.on('working', d => { n = Math.max(0, n + d); document.body.classList.toggle('busy', n > 0); });
const tick = () => { requestAnimationFrame(tick); app.frame++; app.emit('frame'); }; // 다음 차례를 먼저 잡는다. 한 번 오류가 나도 재생선과 미터가 굳지 않는다
requestAnimationFrame(tick);

/* ───────── 메뉴 막대 ───────── */
if (bridge.menu) { let was = ''; const send = later(() => { const t = nativeTemplate(app), k = JSON.stringify(t); if (k !== was) { was = k; bridge.menu(t); } }); app.on('doc state sel prefs saved shell menu transport', send); addEventListener('focusin', send); addEventListener('focusout', send); bridge.onMenu?.(k => onNativeMenu(app, k)); send(); }
const title = later(() => bridge.title?.({ name: app.doc && !app.atHome ? app.doc.name : '가락', file: app.doc?.file || null, dirty: !!app.doc?.dirty })); app.on('doc state saved closed shell', title);

/* ───────── 파일 끌어다 놓기 ───────── */
let depth = 0; const files = e => [...(e.dataTransfer?.types || [])].includes('Files'), onChat = e => app.chatOpen && !!e.target.closest?.('#chat');
addEventListener('dragenter', e => { if (!files(e)) return; depth++; document.body.classList.add('over'); });
addEventListener('dragleave', e => { if (files(e) && --depth <= 0) { depth = 0; document.body.classList.remove('over'); } });
addEventListener('dragover', e => { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
/** 트랙 화면이 놓은 자리를 알려 준다(박, 트랙) */
app.dropped = async (e, at, track) => {
  document.body.classList.remove('over'); depth = 0; const g = e.dataTransfer.getData('text/garak'); if (g) { const d = JSON.parse(g); if (d.loop) return app.run('loop.add', { loop: d.loop, at: app.map.barStart(Math.max(0, at)), ...(track && app.P.tracks.find(t => t.id === track)?.kind === 'inst' ? { track } : {}) }); return app.importTo([d.path], Math.max(0, at), track); }
  const L = [...e.dataTransfer.files].map(f => bridge.pathOf?.(f) || f), P = L.filter(f => PACK.test(typeof f === 'string' ? f : f.name)); if (P.length) return openMany(app, P); const bad = L.filter(f => { const n = typeof f === 'string' ? f : f.name; return !SOUND.test(n) && !MIDI.test(n); }); if (bad.length === L.length) return toast('소리나 MIDI 파일만 넣을 수 있습니다', { kind: 'warn' }); await importFiles(app, L.filter(f => !bad.includes(f)), { at: Math.max(0, at), track }).catch(x => app.fail(x));
};
addEventListener('drop', e => { if (!files(e) || e.defaultPrevented) return; e.preventDefault(); if (onChat(e)) { depth = 0; document.body.classList.remove('over'); return app.chatDrop?.(e.dataTransfer.files); } app.dropped(e, app.P && !app.atHome ? app.map.barStart(app.audio.at) : 0); });
bridge.onOpen?.(async list => { await openMany(app, list); });
let leaving = false; bridge.onClose?.(async () => { if (leaving) return; leaving = true; try { bridge.closeNow(await closeAll(app)); } finally { leaving = false; } });
bridge.onError?.(m => toast(m, { kind: 'warn', ms: 6000 })); addEventListener('unhandledrejection', e => { console.error(e.reason); });
bridge.logos?.().then(l => { app.logos = l || {}; app.emit('shell'); });
app.audio.start().then(() => app.audio.midi()).catch(e => { console.error(e); app.fail(new Error('소리 장치를 켜지 못했습니다: ' + e.message)); }).finally(() => { bridge.ready?.(); app.ready = true; });
