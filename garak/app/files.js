// 새로 만들기, 열기, 저장, 가져오기, 내보내기, 자동 저장

import { Doc } from './model/doc.js';
import { blank, dump, load, endOf, mapOf, region, track, trackOf, span, usePatch, isDrum, COLORS, uid } from './model/project.js';
import { whole, notesOf } from './engine/compile.js';
import { putAudio, unroll, withIds } from './commands.js';
import { patch, PATCHES } from './music/patches.js';
import { readMidi, writeMidi } from './dsp/files.js';
import { SR } from './music/time.js';
import { dialog, toast } from './ui/pop.js';
import { h } from './ui/dom.js';

export const SOUND = /\.(wav|aiff?|mp3|m4a|aac|flac|ogg|caf)$/i, MIDI = /\.midi?$/i, PACK = /\.garak$/i;
const base = p => String(p).split('/').pop().normalize('NFC'), stem = n => n.replace(/\.[^.]+$/, '');
/** 첫 화면과 최근 목록에 그릴 작은 지도 */
export const brief = P => { const T = P.tracks.filter(t => ['audio', 'inst'].includes(t.kind)), m = mapOf(P), e = endOf(P); return { bpm: P.tempo[0].bpm, n: T.length, dur: Math.round(m.sec(e)), end: e, map: T.slice(0, 14).map(t => [t.color, t.regions.slice(0, 40).map(r => [Math.round(r.b * 10) / 10, Math.round(span(r) * 10) / 10])]) }; };

/* ───────── 열고 닫기 ───────── */
export async function show(app, doc) { app.audio.stop(); const bad = await app.assets.loadAll.call(app.assets, doc).catch(e => [e.message]); app.open(doc); app.atHome = false; app.emit('shell'); if (bad.length) toast(`찾지 못한 소리가 있습니다: ${bad.slice(0, 3).join(', ')}`, { kind: 'warn', ms: 7000 }); return doc; }
export async function newProject(app, make) { if (!await settleOld(app)) return null; const P = make ? make(blank()) : blank(); return show(app, new Doc(P)); }
export async function openPath(app, path) { if (!PACK.test(path)) { if (!app.doc) await newProject(app, P => ({ ...P, name: stem(base(path)) })); return importFiles(app, [path]); } if (app.doc?.file === path) { app.atHome = false; app.emit('shell'); return app.doc; } if (!await settleOld(app)) return null; const P = load(JSON.parse(await app.bridge.pack.open(path))), d = new Doc({ ...P, name: stem(base(path)) }, { file: path, label: '열기' }); await show(app, d); await app.bridge.recent.add({ path, name: P.name, info: brief(P) }); app.emit('recent'); return d; }
export async function openWork(app, w) { if (!await settleOld(app)) return null; const P = load(JSON.parse(await app.bridge.work.read(w.id))), d = new Doc(P, { id: w.id, file: w.file, label: '이어서 열기' }); d.savedAt = null; return show(app, d); }
export async function openMany(app, list) { for (const p of list) { try { await openPath(app, p); } catch (e) { app.fail(Object.assign(e, { soft: true, message: `${base(p)}: ${e.message}` })); } } }
/** 지금 프로젝트를 닫아도 되는가. 저장하지 않았으면 묻는다 */
export async function settleOld(app) { const d = app.doc; if (!d) return true; if (d.dirty && (d.history.length > 1 || !d.savedAt)) { let v = null; const r = await dialog({ title: `'${d.name}'을(를) 저장할까요?`, width: 400, okText: '저장', cancelText: '취소', body: () => h('p.dtext', '저장하지 않으면 마지막 저장 뒤에 바꾼 것이 사라집니다.'), foot: x => h('button.btn', { onclick: () => { v = 'drop'; x.shut(true); } }, '저장 안 함') }).closed; if (!r) return false; if (v !== 'drop' && !await save(app)) return false; } clearTimeout(timer); app.audio.stop(); app.open(null); await app.bridge.work?.drop(d.id).catch(() => { }); app.atHome = true; app.emit('shell'); return true; }
export const closeAll = app => settleOld(app);

/* ───────── 저장 ───────── */
const names = P => Object.values(P.assets).map(a => a.file);
/** 어디에도 쓰이지 않는 소리는 저장본에서 뺀다 */
function lean(P) { const used = new Set(), S = r => { if (r.a) used.add(r.a); for (const t of r.takes || []) used.add(t.a); }; for (const t of P.tracks) { t.regions.forEach(S); Object.values(t.cells).forEach(S); if (t.inst?.p.asset) used.add(t.inst.p.asset); } return { ...P, assets: Object.fromEntries(Object.entries(P.assets).filter(([k]) => used.has(k))) }; }
export async function save(app, as) {
  const d = app.doc; if (!d) return false; let to = d.file; if (!to || as) { to = await app.bridge.saveDialog({ name: d.name, ext: ['garak'], near: d.file }); if (!to) return false; if (!PACK.test(to)) to += '.garak'; } const at = d.history[d.hi]; let P = lean(d.state); const nm = stem(base(to)); if (nm !== P.name) P = { ...P, name: nm }; await app.bridge.pack.save(d.id, d.file, to, dump(P), names(P)); d.file = to; d.savedAt = at; if (d.state.name !== nm) at.state = { ...at.state, name: nm }; await app.bridge.recent.add({ path: to, name: nm, info: brief(P) }); app.emit('saved'); app.emit('recent'); toast('저장했습니다', { ms: 1400 }); return true;
}
let timer; export function startAutosave(app) { const go = () => { const d = app.doc; if (!d || !app.prefs.autosave || !d.dirty) return; app.bridge.work?.json(d.id, dump(d.state), { name: d.name, file: d.file, t: Date.now(), info: { ...brief(d.state), dirty: true } }).catch(e => app.fail(e)); }; app.on('state', () => { clearTimeout(timer); timer = setTimeout(go, 1500); }); app.on('saved', () => { const d = app.doc; clearTimeout(timer); app.bridge.work?.json(d.id, dump(d.state), { name: d.name, file: d.file, t: Date.now(), info: { ...brief(d.state), dirty: false } }).catch(() => { }); }); }
/** 지난번에 저장하지 못하고 꺼진 작업. 저장이 끝난 것은 지운다 */
export async function leftovers(app) { const L = await app.bridge.work?.list().catch(() => []) || [], out = []; for (const w of L) if (w.info?.dirty) out.push(w); else if (w.id !== app.doc?.id) app.bridge.work.drop(w.id).catch(() => { }); return out; }

/* ───────── 가져오기 ───────── */
/** 파일들(경로 또는 File)을 at(박) 자리에 놓는다. 소리는 오디오 트랙, MIDI는 악기 트랙 */
export async function importFiles(app, files, { at, track: t0 } = {}) {
  if (!app.doc) await newProject(app); let b = at ?? app.map.barStart(app.audio.at), n = 0; for (const f of files) { const name = typeof f === 'string' ? base(f) : f.name.normalize('NFC'); try { const bytes = typeof f === 'string' ? await app.bridge.read(f) : new Uint8Array(await f.arrayBuffer()); if (MIDI.test(name)) await importMidi(app, bytes, name, b); else { const ch = await app.work('소리를 읽는 중: ' + name, () => app.assets.decode(bytes, name)); await putAudio(app.ctx('me'), ch, stem(name), { at: b, track: t0 }); if (n === 0 && t0) b += mapOf(app.P).beat(mapOf(app.P).sec(b) + ch[0].length / SR) - b; } n++; } catch (e) { app.fail(Object.assign(new Error(`${name}: ${e.message}`), { soft: true })); } } return n;
}
export async function importMidi(app, bytes, name, b = 0) {
  const M = readMidi(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), P = app.P, empty = !P.tracks.some(t => t.regions.length); if (!M.tracks.length) throw new Error('음이 들어 있지 않은 MIDI 파일입니다.'); const Q = { ...P, ...(empty ? { tempo: M.tempo, sig: M.sig } : {}) }, m = mapOf(Q); let k = 0;
  const T = M.tracks.map(x => { const dr = x.ch === 9, pt = dr ? patch('스튜디오 키트') : PATCHES.find(p => p.inst?.type === 'sf' && p.inst.p.bank === 0 && p.inst.p.prog === (x.prog ?? 0)) || patch('스튜디오 그랜드'), t = usePatch(track('inst', { color: COLORS[(P.tracks.length * 3 + k++ * 2) % 11] }), pt), e = Math.max(...x.notes.map(n => n.b + n.l)), len = Math.max(m.barLen(b), Math.ceil(e / m.barLen(b)) * m.barLen(b)); if (!dr && x.prog != null && pt.inst.p.prog !== x.prog) t.inst = { ...t.inst, p: { ...t.inst.p, prog: x.prog } }; t.name = x.name || pt.name; t.regions = [region('midi', { b, len, name: t.name, notes: withIds(x.notes.map(({ b, l, p, v }) => ({ b, l, p, v }))), cc: x.cc })]; return t; });
  const L = [...P.tracks], i = L.findIndex(t => ['bus', 'master'].includes(t.kind)); L.splice(i, 0, ...T); app.doc.push('MIDI 가져오기', { ...Q, tracks: L, markers: [...P.markers, ...M.markers.map(q => ({ id: uid('m'), b: b + q.b, name: q.name }))] }); app.pick({ tracks: [T[0].id], regions: [T[0].regions[0].id] }); void name;
}

/* ───────── 내보내기 ───────── */
/** 엔진에 넘길 재료: 트랙마다의 음과 소리, 그 소리들의 원본 */
async function stuff(app, P) { await app.assets.loadFont(); const cx = app.assets.ctx(); whole(P, cx); await app.assets.settle(); const strips = whole(P, cx).map(s => ({ ...s, mon: false })), need = new Map(); for (const s of strips) { for (const c of s.clips) need.set(c.a, app.assets.raw(c.a)); s.cells = {}; } return { P: { tempo: P.tempo, sig: P.sig }, strips, assets: [...need].filter(x => x[1]) }; }
/** 곡(또는 넘겨준 프로젝트)을 워커에서 끝까지 계산한다 */
export async function mixdown(app, { P = app.P, from = 0, to, out = 'raw', tail = 4, bits, kbps, norm, on, signal }) { return app.assets.job('bounce', { ...await stuff(app, P), from, to: to ?? endOf(P), tail, out, bits, kbps, norm }, { on, signal }); }
/** 듣는 대신 재기(AI의 listen 도구) */
export async function measure(app, { P = app.P, from, to, marks, tail = 0, signal }) { return app.assets.job('listen', { ...await stuff(app, P), from, to, tail, marks }, { signal }); }
/** 고른 형식의 파일 바이트를 만든다 */
export async function encode(app, o, on, signal) { const fmt = o.fmt; if (fmt === 'mp3') return mixdown(app, { ...o, out: 'mp3', on, signal }); const r = await mixdown(app, { ...o, out: 'wav', bits: fmt === 'wav' ? o.bits : 24, on, signal }); return fmt === 'wav' ? r : { ...r, bytes: await app.bridge.encode(fmt, r.bytes, o.kbps) }; }
export function midiBytes(P) { const T = P.tracks.filter(t => t.kind === 'inst' && t.regions.length).map(t => { const N = [], C = []; for (const r of t.regions.filter(r => !r.mute).flatMap(unroll)) { for (const n of notesOf(r, P)) if (!n.m) N.push({ ...n, b: n.b + r.b }); for (const c of r.cc || []) C.push({ ...c, b: c.b - (r.off || 0) + r.b }); } return { name: t.name, notes: N.sort((a, b) => a.b - b.b), cc: C, drum: isDrum(t), prog: t.inst.type === 'sf' && t.inst.p.bank < 120 ? t.inst.p.prog : null }; }); return new Uint8Array(writeMidi({ tempo: P.tempo, sig: P.sig, tracks: T, markers: P.markers })); }
/** 트랙마다 따로 */
export function stemProjects(P) { const T = P.tracks.filter(t => ['audio', 'inst'].includes(t.kind) && t.regions.length && !t.mute); return T.map(t => ({ name: t.name, P: { ...P, tracks: P.tracks.map(x => x.id === t.id ? { ...x, solo: true, mute: false } : { ...x, solo: false }) } })); }
export { trackOf };
