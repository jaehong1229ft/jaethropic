// AI에게 영상을 알려 주는 부분: 글로 적은 타임라인과 브라우저, 여러 장면을 한 장에 모은 그림, 소리를 재고 받아쓴 글.
// 영상 파일과 소리 파일 자체는 보내지 않는다.

import { hasAudio, hasVideo, seqDur } from '../model/doc.js';
import { layout } from '../model/seq.js';
import { seqOf } from '../model/view.js';
import { SEC, flick, rateName, snapF } from '../model/time.js';
import { speedOf, toSrc } from '../model/speed.js';
import { keyed } from '../model/keys.js';
import { ROLES, roleOf } from '../model/roles.js';
import { POSE } from '../model/pose.js';
import { sounds } from '../model/eval.js';
import { spoken } from '../model/words.js';
import { FX, TRANS, defaults } from '../engine/fxdefs.js';
import { AFX } from '../engine/dsp.js';
import { silence, quietLevel } from '../engine/analysis.js';
import { hear, speechState, voices } from '../speech.js';
import { NAME } from './names.js';

const J = JSON.stringify, r2 = v => +Number(v).toFixed(2), sec = t => r2(t / SEC), same = (a, b) => J(a) === J(b);
/** 이름이나 글은 따옴표로 감싸 자료임을 드러낸다 */
export const Q = (s, n = 60) => { s = String(s ?? ''); return J(s.length > n ? s.slice(0, n) + '…' : s); };
const tidy = v => keyed(v) ? { 키프레임: v.k.map(k => [sec(k[0]), typeof k[1] === 'number' ? r2(k[1]) : k[1], k[2]]) } : typeof v === 'number' ? r2(v) : v;
const only = (v, base = {}) => Object.fromEntries(Object.entries(v || {}).filter(([k, x]) => x !== undefined && !same(x, base[k])).map(([k, x]) => [k, tidy(x)])), some = o => Object.keys(o).length ? J(o) : '';
const KIND = { clip: '영상', title: '타이틀', gen: '생성기', adj: '조정 클립', cap: '자막', gap: '빈 자리', story: '이차 스토리라인' };

/* ---------- 글로: 타임라인 ---------- */
const kindOf = (it, lib) => { const m = lib.media[it.media]; return it.comp ? '컴파운드 클립' : m ? m.kind === 'image' ? '사진' : m.kind === 'audio' || it.only === 'a' ? '소리' : it.only === 'v' ? '영상(그림만)' : '영상' : KIND[it.type]; };
/** 타임라인 클립 한 줄. full이면 값을 줄이지 않는다 */
export function itemLine(e, lib, { full = false, pad = '' } = {}) {
  const { it } = e, o = [`${pad}- ${it.id} ${it.type === 'cap' || it.type === 'title' ? Q(it.p?.t ?? it.name, full ? 400 : 60) : Q(it.name, 50)} [${kindOf(it, lib)}] ${sec(e.abs)}~${sec(e.end)}초`], K = lib.clips, x = only(it.x, POSE), a = { ...it.a }, cut = it.type === 'clip' && lib.media[it.media]?.kind !== 'image';
  if (cut) { const p = toSrc(it, it.start), q = toSrc(it, it.start + it.dur); o.push(`원본 ${sec(Math.min(p, q))}~${sec(Math.max(p, q))}초`); } if (it.ret) o.push('속도 ' + it.ret.seg.slice(0, 6).map(g => g.a === g.b ? `멈춤(${sec(g.d)}초)` : `${Math.round(speedOf(g) * 100)}%`).join(' → '));
  if (e.owner && !e.story) o.push(`층 ${e.lane}`); if (it.off) o.push('꺼져 있음'); const role = ['cap', 'gap', 'story'].includes(it.type) ? null : hasAudio(it, lib) && !hasVideo(it, lib) ? roleOf(it, lib, 'a') : roleOf(it, lib, 'v'); if (role && role !== 'video' && role !== 'title') o.push(`역할 ${ROLES[role]?.name || role}`);
  if (some(x)) o.push('자리·크기 ' + J(x)); for (const f of it.fx || []) o.push(`효과 ${f.id} ${f.kind}${some(only(f.p, FX[f.kind] ? defaults(FX[f.kind]) : {}))}${f.m ? ' 마스크 있음' : ''}${f.off ? '(꺼짐)' : ''}`); for (const k of ['fi', 'fo']) if (a[k]) a[k] = sec(a[k]); if (a.off) a.off = a.off.map(sec); if (some(only(a))) o.push('소리 ' + J(only(a))); for (const f of it.afx || []) o.push(`소리 효과 ${f.id} ${f.kind}${some(only(f.p, AFX[f.kind] ? defaults(AFX[f.kind]) : {}))}${f.off ? '(꺼짐)' : ''}`);
  if (it.type === 'title' || it.type === 'gen') { const { t, ...p } = it.p || {}; void t; o.push(`모양 ${it.kind || ''}${some(only(p)) && (full || Object.keys(only(p)).length < 9) ? ' ' + J(only(p)).slice(0, full ? 4000 : 300) : ''}`); } for (const k of ['tin', 'tout']) if (it[k]) o.push(`${k === 'tin' ? '앞' : '뒤'} 트랜지션 ${it[k].id} ${it[k].kind}(${TRANS[it[k].kind]?.name}) ${sec(it[k].dur)}초`);
  if (it.markers?.length) o.push('마커 ' + it.markers.slice(0, 8).map(m => `${m.id} ${Q(m.name, 30)}@${sec(e.abs + m.t - it.start)}초${m.kind === 'std' ? '' : `(${m.kind})`}`).join(', ')); if (it.note) o.push('메모 ' + Q(it.note, 120)); if (it.comp && K[it.comp]) o.push(`안에 클립 ${K[it.comp].spine.length}개`); if (it.beat) o.push('박자 눈금 켜짐'); return o.join(', ');
}
/** 타임라인 전체. 기본 스토리라인은 차례로, 매달린 것은 그 아래에 들여 적는다 */
export function outline(S, lib, { from = 0, to = Infinity, max = 160 } = {}) {
  const L = layout(S), out = [], hit = e => e.end > from && e.abs < to, caps = [], under = new Map(); let cut = 0; for (const e of L.all) if (e.owner) { const k = e.owner.id; if (!under.has(k)) under.set(k, []); under.get(k).push(e); }
  const put = (e, d) => { if (out.length >= max) { cut++; return; } if (e.it.type === 'cap') { caps.push(e); return; } out.push(itemLine(e, lib, { pad: '  '.repeat(d) })); }, kids = (e, d) => { for (const k of (under.get(e.it.id) || []).sort((a, b) => a.abs - b.abs || a.lane - b.lane)) if (hit(k)) { put(k, d); kids(k, d + 1); } };
  for (const e of L.all) if (!e.owner) { if (hit(e)) put(e, 0); kids(e, 1); } if (cut) out.push(`(나머지 ${cut}개는 줄였습니다. from과 to로 좁혀 보세요)`);
  if (caps.length) { caps.sort((a, b) => a.abs - b.abs); out.push(`자막 ${caps.length}장: ` + caps.slice(0, 40).map(e => `${e.it.id} ${sec(e.abs)}~${sec(e.end)} ${Q(e.it.p?.t, 40)}`).join(' / ') + (caps.length > 40 ? ' …' : '')); } return out.join('\n') || '(비어 있음)';
}

/* ---------- 글로: 브라우저 ---------- */
function clipLine(c, lib, used) {
  const m = lib.media[c.media], o = [`- ${c.id} ${Q(c.name, 60)}`]; if (c.kind === 'comp') o.push(`컴파운드 클립 ${c.w}×${c.h}, ${sec(seqDur(c))}초`); else if (m) o.push(`${{ video: '영상', audio: '소리', image: '사진' }[m.kind]}${m.kind === 'image' ? '' : ` ${sec(m.dur)}초`}${m.video ? ` ${m.video.w}×${m.video.h}${m.kind === 'video' ? ` ${r2(m.video.fps)}fps` : ''}` : ''}${m.kind === 'video' && !m.audio ? ' 소리 없음' : ''}`); if (m?.gone) o.push('파일을 찾을 수 없음'); if (m?.words) o.push('받아쓴 말 있음'); if (m?.beats) o.push(`${Math.round(m.beats.bpm)} BPM`);
  if (used.has(c.id) || used.has(c.media)) o.push('쓰는 중'); if (c.rate?.length) o.push(c.rate.slice(0, 6).map(r => `${r.v > 0 ? '즐겨찾기' : '거부'} ${sec(r.a)}~${sec(r.b)}초`).join(', ')); if (c.kw?.length) o.push('키워드 ' + c.kw.slice(0, 8).map(k => Q(k.w, 24) + (k.a != null ? `(${sec(k.a)}~${sec(k.b)}초)` : '')).join(', ')); if (c.note) o.push('메모 ' + Q(c.note, 120)); if (c.markers?.length) o.push('마커 ' + c.markers.slice(0, 6).map(k => `${Q(k.name, 24)}@${sec(k.t)}초`).join(', ')); return o.join(', ');
}
export function shelf(app, max = 60) {
  const lib = app.lib, used = new Set(), out = []; if (app.S) for (const e of layout(app.S).all) used.add(e.it.comp || e.it.media); let n = 0;
  for (const e of lib.events) { if (!e.clips.length && !e.projects.length) continue; out.push(`이벤트 ${e.id} ${Q(e.name, 40)}`); for (const id of e.projects) { const p = lib.projects[id]; if (p) out.push(`  - 프로젝트 ${p.id} ${Q(p.name, 40)} ${p.w}×${p.h}, ${sec(seqDur(p))}초${app.view?.id === id ? ' (열려 있음)' : ''}`); } for (const id of e.clips) { if (n++ >= max) continue; const c = lib.clips[id]; if (c) out.push('  ' + clipLine(c, lib, used)); } }
  if (n > max) out.push(`(클립 ${n - max}개는 줄였습니다. get_project에 what:"library"를 주면 모두 봅니다)`); return out.join('\n') || '(가져온 것이 없음)';
}

/* ---------- 글로: 지금 모습 ---------- */
export const headOf = S => `${Q(S.name)} ${S.w}×${S.h}, ${rateName(S.fd)}fps, 길이 ${sec(seqDur(S))}초`;
export function describe(app, doc, who, { since, what, item, from, to } = {}) {
  const lib = doc.state, S = app.S, cx = S && app.ctx(who), a = cx && from != null ? cx.time(from) : 0, b = cx && to != null ? cx.time(to) : Infinity; if (what === 'library') return shelf(app, 400);
  if (item) { const e = cx?.item(item); if (!e) throw new Error('열린 프로젝트가 없습니다.'); return itemLine(e, lib, { full: true }) + (e.it.p ? `\n글과 모양의 모든 값: ${J(e.it.p)}` : '') + (e.it.type === 'story' ? '\n' + e.it.items.map(i => itemLine(layout(S).by.get(i.id), lib, { pad: '  ' })).join('\n') : ''); }
  const s = app.sel, out = [`보관함 ${Q(lib.name)}`]; if (!S) out.push('열린 프로젝트가 없습니다. project.new로 만들거나 project.open으로 여세요.'); else {
    out.push(`${app.view.kind === 'project' ? '열린 프로젝트' : '열린 컴파운드 클립'} ${app.view.id} ${headOf(S)}${S.auto && !S.spine.length ? ' (첫 영상을 넣으면 크기와 프레임 수가 그 영상에 맞춰집니다)' : ''}`, '타임라인(기본 스토리라인 차례, 매달린 클립은 들여쓰기):', outline(S, lib, { from: a, to: b, max: what === 'timeline' || from != null ? 400 : 120 }));
    const p = s.items.filter(id => layout(S).by.has(id)); out.push(`재생선 ${sec(app.head)}초`, `사용자가 고른 클립: ${p.slice(0, 20).join(', ') || '없음'}${s.range ? `, 고른 구간 ${sec(s.range[0])}~${sec(s.range[1])}초` : ''}`);
  }
  if (what !== 'timeline') out.push('브라우저(가져온 것):', shelf(app)); if (s.clips.length) out.push(`사용자가 브라우저에서 고른 클립: ${s.clips.slice(0, 20).map(id => id + (app.ranges.get(id) ? `(${app.ranges.get(id).map(r => `${sec(r[0])}~${sec(r[1])}초`).join(', ')})` : '')).join(', ')}`);
  if (since) out.push(news(doc, since, who)); else out.push('최근 기록(오래된 것부터): ' + doc.history.slice(Math.max(0, doc.hi - 11), doc.hi + 1).map(e => `${Q(e.label, 40)}(${NAME[e.by] || e.by})`).join(', ') + (doc.hi < doc.history.length - 1 ? `. 그 뒤 ${doc.history.length - 1 - doc.hi}개는 되돌려진 상태` : '')); return out.join('\n');
}
/** 이 AI가 마지막으로 본 기록 뒤로 달라진 것 */
function news(doc, since, who) {
  while (since.next) since = since.next; const H = doc.history, i = H.indexOf(since), T = '네가 마지막으로 본 뒤 달라진 것: ', say = L => L.map(e => `${Q(e.label, 40)}(${e.by === who ? '너' : NAME[e.by] || e.by})`).join(', '); if (since.dead || i < 0) return T + '사용자가 네가 본 상태보다 앞으로 되돌린 다음 다시 고쳤습니다. 위 목록이 지금 상태입니다.';
  if (doc.hi < i) return `${T}사용자가 ${i - doc.hi}단계를 되돌렸습니다(${say(H.slice(doc.hi + 1, i + 1).slice(-8))}).`; const L = H.slice(i + 1, doc.hi + 1).filter(e => e.by !== who); return T + (L.length ? `${L.length > 12 ? `${L.length}개 작업, 마지막 12개: ` : ''}${say(L.slice(-12))}` : '없음');
}

/* ---------- 그림으로 ---------- */
export async function b64(blob) { const b = new Uint8Array(await blob.arrayBuffer()); if (b.toBase64) return b.toBase64(); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }
const check = s => { if (s?.aborted) throw new Error('멈췄습니다.'); };
/** 무엇을 볼지: 브라우저 클립이면 그 클립, 아니면 열린 타임라인 */
function target(app, who, clip) { if (clip) { const c = app.ctx(who).clip(clip), view = { kind: 'clip', id: c.id }; return { view, S: seqOf(app.lib, view), name: `브라우저 클립 ${c.id} ${Q(c.name, 40)}`, c }; } if (!app.S) throw new Error('열린 프로젝트가 없습니다. clip에 브라우저 클립 번호를 주세요.'); return { view: app.view, S: app.S, name: `타임라인 ${Q(app.S.name, 40)}` }; }
/** 여러 장면을 한 장에 모은다. 칸마다 번호와 시각을 적는다 */
export async function frames(app, who, { clip, from, to, count, times, size, signal } = {}) {
  const T = target(app, who, clip), end = seqDur(T.S), cx = app.ctx(who), at = v => Math.max(0, Math.min(end - T.S.fd, T.c ? snapF(flick(+v || 0), T.S.fd) : cx.time(v))); if (!end) throw new Error('아직 비어 있어 볼 장면이 없습니다.'); if (T.c && app.lib.media[T.c.media]?.kind === 'audio') throw new Error('소리만 있는 클립이라 볼 장면이 없습니다. listen을 쓰세요.');
  let L; if (times?.length) L = times.slice(0, 24).map(at); else { const a = from != null ? at(from) : 0, b = to != null ? Math.max(a + T.S.fd, T.c ? flick(+to) : cx.time(to)) : end, n = Math.max(1, Math.min(24, Math.round(count || (from != null && to == null ? 1 : 12)))); L = from != null && to == null && !count ? [a] : Array.from({ length: n }, (_, i) => at((a + (b - a) * (i + .5) / n) / SEC)); }
  const n = L.length, R = T.S.w / T.S.h, big = size === 'big' && n <= 4, total = 1536, cols = n === 1 ? 1 : R < .8 ? Math.min(n, big ? 2 : 6) : Math.min(n, big ? 2 : n <= 4 ? 2 : n <= 9 ? 3 : 4), lab = 26; let w = Math.floor((total - (cols + 1) * 6) / cols), hh = Math.round(w / R); const rows = Math.ceil(n / cols), room = Math.floor((1536 - (rows + 1) * 6) / rows) - lab; if (hh > room) { hh = room; w = Math.round(hh * R); }
  const c = new OffscreenCanvas(cols * (w + 6) + 6, rows * (hh + lab + 6) + 6), g = c.getContext('2d'); g.fillStyle = '#f3f4f7'; g.fillRect(0, 0, c.width, c.height); const say = [];
  for (const [i, t] of L.entries()) { check(signal); const r = await app.scan.shot({ view: T.view, t, w, h: hh, bitmap: true, caps: true }), x = 6 + i % cols * (w + 6), y = 6 + Math.floor(i / cols) * (hh + lab + 6); g.drawImage(r.b, x, y, w, hh); r.b.close(); g.fillStyle = '#20242c'; g.font = '600 17px "Pretendard Variable", sans-serif'; g.textBaseline = 'middle'; g.fillText(`${i + 1}  ${sec(t)}초`, x + 4, y + hh + lab / 2 + 1); say.push(`${i + 1}: ${sec(t)}초`); }
  check(signal); return { text: `${T.name} (전체 ${sec(end)}초, 화면 ${T.S.w}×${T.S.h}) 장면 ${n}장. 그림의 칸 번호: 시각\n${say.join(', ')}`, image: { type: 'image', mime: 'image/jpeg', data: await b64(await c.convertToBlob({ type: 'image/jpeg', quality: .84 })), w: c.width, h: c.height } };
}

/* ---------- 소리: 잰 숫자와 받아쓴 글 ---------- */
const lines = W => { const out = []; let cur = null; for (const w of W) { if (!cur || w.a - cur.b > .7 * SEC || cur.t.length > 90 || w.id !== cur.id || /[.!?。]$/.test(cur.t)) out.push(cur = { a: w.a, b: w.b, t: w.w, id: w.id }); else { cur.b = w.b; cur.t += (w.glue ? '' : ' ') + w.w; } } return out; };
/** 클립마다의 크기와 조용한 곳, 말한 내용. words가 false면 받아쓰지 않는다 */
export async function listen(app, who, { clip, from, to, words = true, signal } = {}) {
  const T = target(app, who, clip), lib = app.lib, cx = app.ctx(who), end = seqDur(T.S), pt = v => T.c ? flick(+v) : cx.time(v), a = from != null ? pt(from) : 0, b = to != null ? pt(to) : end, out = [`${T.name} ${sec(a)}~${sec(Math.min(b, end))}초`], E = sounds(T.S, lib).filter(e => e.to > a && e.from < b); if (!E.length) return { text: out[0] + '에는 소리가 없습니다.' }; let n = 0;
  for (const e of E) {
    check(signal); if (n++ >= 40) { out.push(`(클립 ${E.length - 40}개는 줄였습니다)`); break; } const { it } = e, m = lib.media[it.media]; if (!m) { out.push(`- ${it.id} ${Q(it.name, 40)} 컴파운드 클립 ${sec(e.from)}~${sec(e.to)}초`); continue; } const w = app.scan.wave(it.media); if (!w) continue; await w.job; if (!w.pk) { out.push(`- ${it.id} ${Q(it.name, 40)}: ${w.err || '읽지 못했습니다'}`); continue; }
    const p = toSrc(it, it.start + e.from - e.abs) / SEC, q = toSrc(it, it.start + e.to - e.abs) / SEC, lo = Math.max(0, Math.min(p, q)), hi = Math.max(p, q), db = quietLevel(w.pk, lo, hi), Z = silence(w.pk, { db, min: .6, pad: .05, from: lo, to: hi }), back = s => T.c ? r2(s) : sec(e.abs + (s - p) * SEC * (e.to - e.from) / ((q - p) * SEC || 1) + (e.from - e.abs)), vol = it.a?.mute ? '꺼짐' : keyed(it.a?.vol) ? '움직임' : `${r2(it.a?.vol || 0)}dB`;
    out.push(`- ${T.c ? '' : it.id + ' '}${Q(it.name, 40)} ${sec(e.from)}~${sec(e.to)}초, ${ROLES[roleOf(it, lib, 'a')]?.name || ''}, 원본 전체의 크기 ${w.lufs > -70 ? r2(w.lufs) : '무음'} LUFS, 가장 큰 곳 ${r2(20 * Math.log10(Math.max(1e-5, w.peak)))}dB, 음량 ${vol}${m.beats ? `, ${Math.round(m.beats.bpm)} BPM` : ''}${Z.length ? `, 조용한 곳(${db}dB 아래) ` + Z.slice(0, 24).map(z => `${back(z[0])}~${back(z[1])}`).join(' ') + (Z.length > 24 ? ` 외 ${Z.length - 24}곳` : '') : ', 0.6초 넘게 조용한 곳 없음'}`);
  }
  if (words !== false) {
    const st = await speechState(app); if (!st.have) out.push(`말한 내용: 받아쓰기 모델(약 ${st.mb}MB)이 아직 없습니다. 사용자가 편집 > 자막 > 말을 받아써서 자막 만들기에서 한 번 내려받으면 그 뒤로 말한 내용을 글로 볼 수 있습니다. 필요하면 사용자에게 알리세요.`);
    else { const V = voices(T.S, lib, T.c ? E.map(e => e.it.id) : null); if (!V.size) out.push('말한 내용: 소리가 든 클립이 없습니다.'); else { await hear(app, V, { lang: app.prefs.speech?.lang || 'auto', by: who }); check(signal); const S = T.c ? seqOf(app.lib, T.view) : app.S, W = lines(spoken(S, app.lib).filter(w => w.b > a && w.a < b)); out.push('말한 내용(시작~끝초, 기계가 받아써서 틀린 낱말이 있을 수 있음):', W.slice(0, 400).map(l => `${sec(l.a)}~${sec(l.b)} ${Q(l.t, 200)}`).join('\n') || '(말이 없음)'); if (W.length > 400) out.push(`(나머지 ${W.length - 400}줄은 줄였습니다. from과 to로 좁혀 보세요)`); } }
  }
  return { text: out.join('\n') };
}
