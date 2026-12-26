// 보관함 열기와 저장, 파일 가져오기, 잃어버린 파일 다시 잇기, 내보내기

import { Doc } from './model/history.js';
import { newLibrary, walk, seqDur } from './model/doc.js';
import { seqOf } from './model/view.js';
import { flick, SEC, rateName } from './model/time.js';
import { runExport } from './engine/scan.js';
import { writeSrt } from './cmd/look.js';
import { writeXml, readXml } from './cmd/fcpxml.js';
import { toast } from './ui/pop.js';

export const base = p => String(p).split('/').pop().normalize('NFC'), stem = n => n.replace(/\.[^.]+$/, '');
const SOUND = /\.(mp3|wav|m4a|aac|flac|ogg|oga|opus|aiff?|caf)$/i, PHOTO = /\.(png|jpe?g|webp|gif|avif|bmp|heic|heif|tiff?|dng|cr[23]|nef|arw|raf|orf|rw2|psd)$/i, PLAIN = /\.(png|jpe?g|webp|gif|avif|bmp)$/i, WORDS = /\.(srt|vtt)$/i, CUBE = /\.cube$/i, XML = /\.(fcpxml|xml)$/i;

/* ───────── 보관함 ───────── */
export async function startLibrary(app) { const got = await app.bridge.lib.start() || await app.bridge.lib.create(JSON.stringify(newLibrary('마디 보관함'))); return useLibrary(app, got); }
export async function useLibrary(app, got) { await flush(app); if (!got.lib.events?.length) got.lib.events = [{ id: 'e1', name: '이벤트', clips: [], projects: [] }]; app.open(new Doc({ ...got.lib, name: got.name }, { path: got.path })); checkFiles(app); return true; }
export async function newLibraryAt(app) { const got = await app.bridge.lib.create(JSON.stringify(newLibrary('새 보관함')), true); if (got) await useLibrary(app, got); }
export async function openLibrary(app, path) { const got = await app.bridge.lib.open(path); if (got && got.path !== app.doc?.path) await useLibrary(app, got); }
let timer, saving = null;
/** 바뀔 때마다 저절로 저장한다. 끄는 동안에는 기다린다 */
export function startAutosave(app) { app.on('state', () => { clearTimeout(timer); timer = setTimeout(() => flush(app), 800); }); }
export async function flush(app) {
  clearTimeout(timer); const d = app.doc; if (!d?.dirty) return saving; if (saving) await saving; const s = d.state; if (d.savedAt === s) return;
  saving = app.bridge.lib.write(d.path, JSON.stringify(s)).then(() => { d.savedAt = s; app.saveError = null; app.emit('saved'); }, e => { app.saveError = e.message; app.emit('saved'); toast('저장하지 못했습니다. ' + e.message, { kind: 'warn', ms: 9000, action: { label: '다시 저장', on: () => flush(app) } }); }).finally(() => { saving = null; }); return saving;
}
/** 닫아도 되는지. 저장하지 못했으면 false */
export async function closeAll(app) { for (let i = 0; i < 6; i++) { await flush(app); if (!app.doc?.dirty) return true; if (app.saveError) return false; } return false; } // 저장하는 동안 또 바뀌었으면 한 번 더 저장한다

/** 원본 파일이 그대로 있는지 살핀다. 없어진 것은 빨간 그림으로 보인다 */
export async function checkFiles(app) {
  const M = Object.values(app.lib.media); if (!M.length) return []; const S = await app.bridge.stat(M.map(m => m.path)), gone = new Set(M.filter((m, i) => !S[i]).map(m => m.id)); app.doc.amend(L => { let ch = false; const media = { ...L.media }; for (const id in media) { const g = gone.has(id); if (!!media[id].gone !== g) { ch = true; const { gone: _, ...m } = media[id]; media[id] = g ? { ...m, gone: 1 } : m; } } return ch ? { ...L, media } : L; });
  if (gone.size) toast(`원본 파일 ${gone.size}개를 찾지 못했습니다`, { kind: 'warn', ms: 9000, action: { label: '다시 연결', on: () => app.dlg('relink') } }); await checkCopies(app); return [...gone];
}
/** 폴더나 파일을 골라 이름이 같은 것을 다시 잇는다 */
export async function relink(app, ids) {
  const got = await app.bridge.pickMedia(); if (!got.length) return 0; const by = new Map(got.map(f => [f.name, f])), one = ids?.length === 1 && got.length === 1 ? got[0] : null; let n = 0; const M = {}; for (const m of Object.values(app.lib.media)) { if (ids ? !ids.includes(m.id) : !m.gone) continue; const f = one || by.get(m.name) || by.get(base(m.path)); if (f) { M[m.id] = f; n++; } }
  if (n) app.doc.amend(L => ({ ...L, media: Object.fromEntries(Object.entries(L.media).map(([id, m]) => { if (!M[id]) return [id, m]; const { gone: _, proxy: __, ...r } = m; return [id, { ...r, path: M[id].path, size: M[id].size, mtime: M[id].mtime }]; })) })); for (const id in M) await remake(app, id); toast(n ? `파일 ${n}개를 다시 연결했습니다` : '이름이 같은 파일을 찾지 못했습니다', n ? {} : { kind: 'warn' }); return n;
}
/** 앱이 바로 읽지 못하는 파일(HEIC, AIFF, 옛 영상)의 사본을 다시 만든다. 만드는 동안은 없는 파일로 적어 두어, 끝나면 화면이 새로 읽는다 */
async function remake(app, id) {
  const m = app.lib.media[id], set = f => app.doc.amend(L => L.media[id] ? { ...L, media: { ...L.media, [id]: f(L.media[id]) } } : L); if (!m) return; if (m.proxy) set(r => ({ ...r, gone: 1 }));
  try { const { proxy } = await look(app, m); if (m.proxy || proxy) set(({ gone: _, proxy: __, ...r }) => proxy ? { ...r, proxy } : r); } catch (e) { app.fail(e); }
}
/** 사본이 지워졌으면 다시 만든다. 저장 공간이 모자라면 macOS가 임시 파일을 스스로 지운다 */
export async function checkCopies(app) { const M = Object.values(app.lib.media).filter(m => m.proxy && !m.gone); if (!M.length) return; const S = await app.bridge.stat(M.map(m => m.proxy)); for (const [i, m] of M.entries()) if (!S[i]) await remake(app, m.id); }
/** macOS에 들어 있는 변환기로, 이 앱이 읽지 못하는 영상을 읽을 수 있는 형식으로 바꾼 사본을 만든다. 원본은 그대로 둔다 */
async function convert(app, path, name) { const id = 'c' + Math.random().toString(36).slice(2), off = app.bridge.onJob((j, at) => { if (j === id) app.emit('job:' + id, at); }); try { return await app.work(`읽을 수 있는 형식으로 바꾸는 중: ${name}`, async (on, sig) => { const un = app.on('job:' + id, on); sig.addEventListener('abort', () => app.bridge.stopJob(id)); try { return await app.bridge.avconvert({ id, from: path, preset: 'PresetHighestQuality' }); } finally { un(); } }) || Promise.reject(Object.assign(new Error('취소했습니다.'), { halt: true })); } finally { off(); } }

/* ───────── 가져오기 ───────── */
/** 파일 하나를 읽어 보고 미디어 정보를 만든다 */
export async function look(app, f) {
  const b = { path: f.path, name: f.name, size: f.size, mtime: f.mtime, folder: f.folder };
  if (PHOTO.test(f.name)) { const proxy = PLAIN.test(f.name) ? null : await app.bridge.toPng(f.path), r = await fetch('/media?p=' + encodeURIComponent(proxy || f.path)); if (!r.ok) throw new Error('파일을 열 수 없습니다.'); const i = await createImageBitmap(await r.blob(), { imageOrientation: 'from-image' }).catch(() => { throw new Error('이 그림은 읽을 수 없습니다.'); }), o = { ...b, kind: 'image', dur: 0, t0: 0, ...(proxy ? { proxy } : {}), video: { w: i.width, h: i.height, rot: 0, fps: 30, ok: true, alpha: /\.(png|webp|gif|avif|psd)$/i.test(f.name) } }; i.close(); return o; }
  let proxy = null, q; const mac = app.bridge.mac, snd = SOUND.test(f.name); try { q = await app.scan.job('probe', { path: f.path }); } catch (e) { if (!mac) throw e; q = snd ? { audio: { ok: false } } : { video: { ok: false } }; }
  if (mac && !q.video && q.audio?.ok === false) { proxy = await app.bridge.toWav(f.path); q = { ...await app.scan.job('probe', { path: proxy }), artist: q.artist }; } // AIFF, CAF, 애플 무손실
  if (q.video && q.video.ok === false) { if (!app.bridge.mac) throw new Error('이 영상의 압축 방식은 읽을 수 없습니다.'); proxy = (await convert(app, f.path, f.name)).path; q = await app.scan.job('probe', { path: proxy }); if (q.video?.ok === false) throw new Error('이 영상의 압축 방식은 읽을 수 없습니다.'); }
  return { ...b, kind: q.video ? 'video' : 'audio', dur: flick(q.dur), t0: q.t0, ...(proxy ? { proxy } : {}), ...(q.video ? { video: { ...q.video, dur: flick(q.video.dur) } } : {}), ...(q.audio ? { audio: q.audio } : {}), ...(q.date ? { shot: q.date } : {}), ...(q.artist ? { artist: q.artist } : {}) };
}
/** 고른 파일들을 보관함에 넣는다. 원본은 옮기지도 복사하지도 않는다. { clips, bad } */
export async function importFiles(app, files, { event, keywords, quiet } = {}) {
  const words = files.filter(f => WORDS.test(f.name)), cubes = files.filter(f => CUBE.test(f.name)), xml = files.filter(f => XML.test(f.name)), M = files.filter(f => !WORDS.test(f.name) && !CUBE.test(f.name) && !XML.test(f.name) && !/\.txt$/i.test(f.name)), bad = [], infos = [];
  if (M.length) { const have = new Set(Object.values(app.lib.media).map(m => m.path)); await app.work(M.length > 1 ? `파일 ${M.length}개를 읽는 중` : `읽는 중: ${M[0].name}`, async (on, sig) => { let i = 0, n = 0; const next = async () => { while (i < M.length && !sig.aborted) { const k = i++, f = M[k]; try { infos[k] = have.has(f.path) ? { path: f.path, name: f.name } : await look(app, f); } catch (e) { if (!e.halt) bad.push([f.name, e.message]); } on(++n / M.length); } }; await Promise.all([next(), next(), next()]); }); }
  const got = infos.filter(Boolean), dumb = got.filter(i => i.kind === 'video' && i.audio?.ok === false); let r = { clips: [], again: [] }; if (got.length) r = await app.run('lib.add', { infos: got, event, keywords: keywords ?? new Set(got.map(i => i.folder).filter(Boolean)).size > 0 }) || r;
  for (const f of words) if (app.S) await app.run('cap.import', { text: await app.bridge.readText(f.path) }); for (const f of cubes) await addLut(app, f); for (const f of xml) await importXml(app, f);
  if (dumb.length && !quiet) toast(`${dumb[0].name}${dumb.length > 1 ? ` 등 ${dumb.length}개` : ''}: 소리의 압축 방식을 읽을 수 없어 그림만 나옵니다`, { kind: 'warn', ms: 8000 });
  if (bad.length && !quiet) toast(bad.length > 1 ? `파일 ${bad.length}개를 읽지 못했습니다: ${bad.slice(0, 2).map(b => b[0]).join(', ')}` : `${bad[0][0]}: ${bad[0][1]}`, { kind: 'warn', ms: 8000 }); const all = [...r.clips, ...r.again]; if (all.length && !quiet) { app.pick({ clips: all.slice(0, 1) }); if (!r.clips.length) toast('이미 보관함에 있는 파일입니다'); } return { clips: all, made: r.clips, bad };
}
export async function importDialog(app) { const L = await app.bridge.pickMedia(); if (L.length) return importFiles(app, L); }
async function addLut(app, f) { const it = app.sel.items.length; if (!it) return toast('LUT를 입힐 클립을 타임라인에서 먼저 고르세요', { kind: 'warn' }); await app.run('fx.add', { kind: 'lut', p: { file: { path: f.path, name: stem(f.name) } } }); }

/* ───────── 내보내기 ───────── */
export const FORMATS = {
  h264: { name: 'H.264 (어디서나 열린다)', ext: 'mp4', codec: 'avc' }, hevc: { name: 'HEVC (같은 화질에 더 작다)', ext: 'mp4', codec: 'hevc' }, mov: { name: 'H.264 MOV', ext: 'mov', codec: 'avc' },
  prores: { name: 'Apple ProRes 422', ext: 'mov', preset: 'PresetAppleProRes422LPCM' }, m4a: { name: 'AAC 소리', ext: 'm4a', kind: 'audio' }, mp3: { name: 'MP3 소리', ext: 'mp3', kind: 'audio' }, wav: { name: 'WAV 소리 (원본 그대로)', ext: 'wav', kind: 'audio' },
};
/** 화면 비율은 그대로 두고, 짧은 변을 고른 값에 맞춘 크기 */
export const sizeFor = (S, short) => { if (!short) return [S.w & ~1, S.h & ~1]; const k = short / Math.min(S.w, S.h); return [Math.round(S.w * k / 2) * 2, Math.round(S.h * k / 2) * 2]; };
/** o: { fmt, short, q, fps, a, b, caps, srt, view, to } */
export async function exportFile(app, o) {
  const F = FORMATS[o.fmt], view = o.view || app.view, S = seqOf(app.lib, view), lib = app.lib, [w, h] = sizeFor(S, o.short), to = o.to || await app.bridge.saveDialog({ name: o.name || S.name, ext: F.ext }); if (!to) return null; await flush(app); const t0 = performance.now(), name = base(to);
  // ProRes는 크롬이 만들지 못한다. 높은 화질로 한 번 만든 뒤 맥의 변환기(avconvert)로 바꾼다. 앞 단계가 전체의 6할쯤 걸린다.
  // 이때 소리는 압축하지 않는다. AAC는 끝에 꼬리가 붙는데, 소리가 그림보다 길면 변환기가 마지막 화면을 한 장 더 붙인다
  const mid = F.preset ? await app.bridge.scratch(name) : to, part = F.preset ? .6 : 1, r = await app.work(`내보내는 중: ${name}`, async (on, sig) => {
    const show = (at, text) => { on(at, text); app.bridge.progress(at); }, id = await app.bridge.out.open(mid); let q = null, made = null, was = 0;
    try {
      try {
        const j = runExport({ lib, view, out: id, fonts: app.fontList || [], o: { kind: F.kind, ext: F.preset ? 'mov' : F.ext, codec: F.codec || 'avc', w, h, fd: o.fps, a: o.a, b: o.b, q: F.preset ? 92 : o.q ?? 60, audio: F.preset ? 'pcm-s24' : 'aac', caps: o.caps !== false, off: app.off, title: S.name } }, m => { was = m.at ?? was; show(was * part, m.text || (m.left != null ? left(m.left) : '')); });
        sig.addEventListener('abort', j.stop); q = await j;
      } finally { made = await app.bridge.out.close(id, !!q); }
      if (F.preset) { const jid = 'x' + Date.now(), off = app.bridge.onJob((k, at) => { if (k === jid) show(part + at * (1 - part), 'ProRes로 바꾸는 중'); }); sig.addEventListener('abort', () => app.bridge.stopJob(jid)); try { await app.bridge.avconvert({ id: jid, from: made.path, to, preset: F.preset }); } finally { off(); app.bridge.dropFile(made.path); } }
      return q;
    } finally { app.bridge.progress(-1); }
  }, { back: true });
  if (!r) return null; if (o.srt) { const t = writeSrt(S); if (t.trim()) await app.bridge.writeBeside(to, 'srt', t).catch(e => app.fail(e)); }
  toast(`내보냈습니다: ${name}${r.bad?.length ? ` (읽지 못한 파일 ${r.bad.length}개)` : ''}`, { ms: 12000, action: { label: '폴더에서 보기', on: () => app.bridge.reveal(to) } }); app.emit('exported', { path: to, sec: (performance.now() - t0) / 1000, ...r }); return { path: to, ...r };
}
const left = s => s < 60 ? `${Math.max(1, Math.round(s))}초 남음` : `${Math.round(s / 60)}분 남음`;
/** 지금 화면을 그림 파일로 */
export async function exportStill(app, kind = 'png') { const s = app.shown; if (!s.S) return; const to = await app.bridge.saveDialog({ name: `${s.S.name} 정지 화면`, ext: kind }); if (!to) return; const r = await app.scan.shot({ view: s.view, t: s.t, w: s.S.w, kind: kind === 'png' ? 'image/png' : 'image/jpeg', q: .94 }), id = await app.bridge.out.open(to); let ok = false; try { const q = await fetch(`/out/${id}?at=0`, { method: 'POST', body: r.blob }); ok = q.ok; } finally { await app.bridge.out.close(id, ok); } if (ok) toast('정지 화면을 저장했습니다', { ms: 8000, action: { label: '폴더에서 보기', on: () => app.bridge.reveal(to) } }); }
export async function exportCaptions(app, vtt = false) { const S = app.S, t = S && writeSrt(S, vtt); if (!S || t.replace('WEBVTT', '').trim() === '') return toast('내보낼 자막이 없습니다', { kind: 'warn' }); const to = await app.bridge.saveDialog({ name: S.name, ext: vtt ? 'vtt' : 'srt' }); if (to) { await app.bridge.writeText(to, t); toast('자막 파일을 저장했습니다', { ms: 8000, action: { label: '폴더에서 보기', on: () => app.bridge.reveal(to) } }); } }
/** 진짜 파이널 컷 프로에서 열 수 있는 파일로 내보낸다 */
export async function exportXml(app) { const S = app.S; if (!S || app.view.kind !== 'project') return toast('프로젝트를 먼저 여세요', { kind: 'warn' }); const to = await app.bridge.saveDialog({ name: S.name, ext: 'fcpxml' }); if (!to) return; const r = writeXml(app.lib, S); await app.bridge.writeText(to, r.xml); toast(r.lost.length ? `저장했습니다. 옮길 수 없어 뺀 것: ${r.lost.slice(0, 4).join(', ')}` : 'FCPXML을 저장했습니다', { ms: 10000, action: { label: '폴더에서 보기', on: () => app.bridge.reveal(to) } }); }
async function importXml(app, f) { const x = readXml(await app.bridge.readText(f.path)); const need = x.files.filter(p => !Object.values(app.lib.media).some(m => m.path === p)); const got = need.length ? (await app.bridge.stat(need)).filter(Boolean) : []; if (got.length) await importFiles(app, got, { quiet: true }); const r = x.build(app.lib), miss = r.missing.length; app.doc.push('FCPXML 가져오기', r.lib); app.openView({ kind: 'project', id: r.project }); const out = r.skipped, left = out.length ? ` 옮길 수 없어 뺀 것: ${out.slice(0, 4).join(', ')}${out.length > 4 ? ` 외 ${out.length - 4}가지` : ''}.` : ''; toast(`프로젝트를 가져왔습니다.${miss ? ` 파일 ${miss}개는 직접 가져온 뒤 다시 연결해야 합니다.` : ''}${left}`, { ms: 8000, kind: miss || left ? 'warn' : '' }); }
export const usage = lib => { const M = new Set(); for (const p of Object.values(lib.projects)) walk(p.spine, x => { if (x.media) M.add(x.media); }); return M; };
export { SEC, rateName, seqDur };
