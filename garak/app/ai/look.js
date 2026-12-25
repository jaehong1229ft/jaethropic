// AI에게 곡을 알려 주는 부분: 글로 적은 트랙·조각·음 목록과, 소리를 재서 만든 숫자와 그림.
// 소리 파일 자체는 보내지 않는다.

import { mapOf, span, trackOf, findRegion, isDrum, endOf } from '../model/project.js';
import { FX, INST, MFX, defaults, ROOTS, SCALES } from '../ui/params.js';
import { DRUMS } from '../engine/inst.js';
import { notesOf } from '../engine/compile.js';
import { PLAYERS } from '../music/players.js';
import { chordName, noteName } from '../music/theory.js';
import { measure } from '../files.js';
import { NAME } from './names.js';

const J = JSON.stringify, r1 = v => +Number(v).toFixed(1), r3 = v => +Number(v).toFixed(3), only = (v, base) => Object.fromEntries(Object.entries(v || {}).filter(([k, x]) => J(x) !== J(base?.[k])).map(([k, x]) => [k, typeof x === 'number' ? r3(x) : x]));
/** 이름은 따옴표로 감싸 자료임을 드러낸다 */
export const Q = (s, n = 60) => { s = String(s ?? ''); return J(s.length > n ? s.slice(0, n) + '…' : s); };
export const posOf = (P, b) => { const m = mapOf(P), s = m.barStart(b + 1e-6); return `${m.pos(s + 1e-6).bar}:${r3(1 + Math.max(0, b - s) / m.sigAt(s + 1e-6).beat)}`; };
const drumName = p => DRUMS.find(d => d[0] === p)?.[1], fxLine = (f, D) => `${f.id} ${f.type}${J(only(f.p, defaults(D[f.type]?.params || [])))}${f.on === false ? '(꺼짐)' : ''}${f.sc ? ` 사이드체인 ${f.sc}` : ''}`;

/* ---------- 글로 ---------- */
export function regionLine(P, r, t) {
  const o = [`${r.id} ${Q(r.name || t.name, 40)}`, `${posOf(P, r.b)}~${posOf(P, r.b + span(r))}${r.lp && r.lp > r.len ? `(${r3(r.len)}박을 되풀이)` : ''}`];
  if (r.kind === 'midi') o.push(`MIDI 음 ${r.notes.length}개`); else if (r.kind === 'player') o.push(`${PLAYERS[r.player.role].name} ${J(only(r.player, PLAYERS[r.player.role].def))} style=${r.player.style}`); else if (r.kind === 'steps') o.push(`스텝 ${r.steps.n}칸×${r.steps.rate}박`); else { o.push(`소리 ${Q(P.assets[r.a]?.name, 40)}`); for (const [k, n] of [['g', 'dB'], ['st', '반음']]) if (r[k]) o.push(`${r[k]}${n}`); if (r.takes?.length) o.push(`테이크 ${r.takes.length}개`); if (r.tune) o.push('음정 고침'); if (r.warp) o.push('박자 맞춤'); if (r.follow) o.push('곡 빠르기를 따라감'); if (r.rev) o.push('거꾸로'); }
  if (r.q) o.push(`맞춤 ${r.q}`); if (r.tr) o.push(`반음 ${r.tr}`); if (r.mute) o.push('음소거'); if (r.by) o.push(`${NAME[r.by]}가 만듦`); return `    · ${o.join(', ')}`;
}
function trackLine(P, t, max = 14) {
  const K = { audio: '오디오', inst: '악기', stack: '묶음', bus: '버스', master: '마스터' }, o = [`- ${t.id} ${Q(t.name)} [${K[t.kind]}]`]; if (t.inst) o.push(`${t.inst.type}${t.patch ? ` 소리 ${Q(t.patch)}` : ''}${isDrum(t) ? ' (타악기)' : ''}`);
  o.push(`음량 ${r1(t.vol)}dB`); if (t.pan) o.push(`팬 ${t.pan}`); if (t.mute) o.push('음소거'); if (t.solo) o.push('솔로'); if (t.in) o.push(`묶음 ${t.in} 안`); if (t.out && t.out !== 'master') o.push(`출력 ${t.out}`);
  const L = [o.join(', ')]; if (t.mfx?.length) L.push('    음 효과: ' + t.mfx.map(f => fxLine(f, MFX)).join(' → ')); if (t.fx.length) L.push('    효과: ' + t.fx.map(f => fxLine(f, FX)).join(' → ')); if (t.sends?.length) L.push('    보내기: ' + t.sends.map(s => `${s.to} ${r1(s.vol)}dB`).join(', ')); const A = Object.entries(t.auto || {}).filter(([, a]) => a.pts.length); if (A.length) L.push('    오토메이션: ' + A.map(([k, a]) => `${k} ${a.pts.length}점`).join(', '));
  const R = [...t.regions].sort((a, b) => a.b - b.b); L.push(...R.slice(0, max).map(r => regionLine(P, r, t))); if (R.length > max) L.push(`    (조각 ${R.length - max}개는 줄였습니다)`); const c = Object.entries(t.cells || {}); if (c.length) L.push('    라이브 루프 칸: ' + c.map(([s, r]) => `${P.scenes.find(x => x.id === s)?.name || s}=${Q(r.name, 24)}`).join(', ')); return L.join('\n');
}
/** 음 목록: 번호 음높이@자리 길이 세기 */
export function noteLines(P, r, t, max = 400) {
  const live = r.kind === 'midi', N = live ? [...r.notes].sort((a, b) => a.b - b.b || a.p - b.p) : notesOf(r, P), dr = isDrum(t), S = N.slice(0, max).map(n => `${live ? n.i + ' ' : ''}${dr && drumName(n.p) ? drumName(n.p) : noteName(n.p)}@${r3(n.b - (live ? r.off || 0 : 0))} ${r3(n.l)} ${n.v}${n.m ? ' 음소거' : ''}`);
  return `${live ? '음(번호 높이@조각 안의 박 길이 세기)' : '이 조각이 연주하는 음(고치려면 region.toMidi로 바꾼다. 높이@박 길이 세기)'}:\n${S.join('\n') || '(없음)'}${N.length > max ? `\n(나머지 ${N.length - max}개는 줄였습니다. from과 to로 좁혀 보세요)` : ''}`;
}
/** 곡의 지금 모습을 글로. since가 있으면 그 뒤에 무슨 일이 있었는지도 적는다 */
export function describe(app, doc, who, { since, track, region, from, to } = {}) {
  const P = doc.state, m = mapOf(P), s = app.sel, head = `곡 ${Q(doc.name)}: ${P.tempo.map((e, i) => (i ? posOf(P, e.b) + '부터 ' : '') + r3(e.bpm) + ' BPM').join(', ')}, ${P.sig.map((e, i) => (i ? posOf(P, e.b) + '부터 ' : '') + e.n + '/' + e.d).join(', ')}, 조 ${ROOTS[P.key.root]} ${SCALES[P.key.scale]?.[0] || P.key.scale}, 끝 ${posOf(P, endOf(P))} (${Math.round(m.sec(endOf(P)))}초)`;
  if (region) { const f = findRegion(P, region) || P.tracks.flatMap(t => t.regions.map(r => ({ t, r }))).find(x => x.r.name === region); if (!f) throw new Error(`조각 '${region}'를 찾을 수 없습니다.`); let r = f.r; const a = from == null ? -1e9 : app.ctx(who).at(from) - r.b, b = to == null ? 1e9 : app.ctx(who).at(to) - r.b; if (r.kind === 'midi' && (from != null || to != null)) r = { ...r, notes: r.notes.filter(n => n.b - (r.off || 0) >= a && n.b - (r.off || 0) < b) }; return [head, `트랙 ${f.t.id} ${Q(f.t.name)}`, regionLine(P, f.r, f.t).trim(), f.r.kind === 'audio' ? (f.r.tune ? '찾은 음(번호 높이→고친 높이): ' + f.r.tune.slice(0, 200).map((n, i) => `${i} ${r1(n.p)}→${r1(n.to ?? n.p)}`).join(', ') : '소리 조각입니다. 소리를 재려면 listen을 쓰세요.') : f.r.kind === 'steps' ? '줄:\n' + f.r.steps.rows.map(w => `${drumName(w.p) && isDrum(f.t) ? drumName(w.p) : noteName(w.p)}: ${w.on.map(v => !v ? '.' : v > 100 ? 'x' : v > 60 ? 'o' : 'g').join('')}`).join('\n') : noteLines(P, r, f.t)].join('\n'); }
  if (track) { const t = trackOf(P, track) || P.tracks.find(t => t.name === track); if (!t) throw new Error(`트랙 '${track}'를 찾을 수 없습니다.`); const D = t.inst ? INST[t.inst.type] : null; return [head, trackLine(P, t, 80), D ? `악기 값: ${J(Object.fromEntries(Object.entries(t.inst.p).filter(([, v]) => typeof v !== 'object').map(([k, v]) => [k, typeof v === 'number' ? r3(v) : v])))}` : '', ...t.fx.map(f => `효과 ${f.id} ${FX[f.type].name}: ${J(f.p)}`), ...Object.entries(t.auto || {}).map(([k, a]) => `오토메이션 ${k}: ${J(a.pts.slice(0, 60).map(p => [r3(p.b), r3(p.v)]))}`)].filter(Boolean).join('\n'); }
  const out = [head]; if (P.chords.length) { const L = P.chords.slice(0, 64); out.push('화음 트랙: ' + L.map(c => `${posOf(P, c.b)} ${chordName(c)}`).join(' | ') + (P.chords.length > 64 ? ' …' : '')); } else out.push('화음 트랙: 비어 있음'); if (P.markers.length) out.push('구간: ' + P.markers.map(k => `${posOf(P, k.b)} ${Q(k.name, 24)}`).join(', ')); if (P.cycle.on) out.push(`되풀이 구간: ${posOf(P, P.cycle.a)}~${posOf(P, P.cycle.b)}`);
  const T = P.tracks.filter(t => !['bus', 'master'].includes(t.kind)); out.push(T.length ? '트랙(위에서 아래로):' : '트랙이 없습니다.', ...T.map(t => trackLine(P, t)), '버스와 마스터:', ...P.tracks.filter(t => ['bus', 'master'].includes(t.kind)).map(t => trackLine(P, t)));
  const R = s.regions.map(id => findRegion(P, id)).filter(Boolean); out.push(`사용자가 고른 트랙: ${s.tracks.map(id => trackOf(P, id)).filter(Boolean).map(t => `${t.id} ${Q(t.name, 30)}`).join(', ') || '없음'}`, `사용자가 고른 조각: ${R.slice(0, 12).map(f => `${f.r.id} ${Q(f.r.name, 24)}`).join(', ') || '없음'}${s.edit && s.notes.size ? `. 편집기에서 고른 음: ${s.edit}의 ${[...s.notes].slice(0, 60).join(', ')}번` : ''}`, `재생선: ${posOf(P, app.audio?.beat || 0)}${app.audio?.playing ? ' (재생 중)' : ''}`);
  if (since) out.push(news(doc, since, who)); else out.push('최근 기록(오래된 것부터): ' + doc.history.slice(Math.max(0, doc.hi - 9), doc.hi + 1).map(e => `${Q(e.label, 40)}(${NAME[e.by] || e.by})`).join(', ')); return out.join('\n');
}
/** 이 AI가 마지막으로 본 기록 뒤로 달라진 것 */
function news(doc, since, who) {
  while (since.next) since = since.next; const H = doc.history, i = H.indexOf(since), say = L => L.slice(-12).map(e => `${Q(e.label, 40)}(${e.by === who ? '너' : NAME[e.by] || e.by})`).join(', '); if (since.dead || i < 0) return '네가 마지막으로 본 뒤 달라진 것: 사용자가 네가 본 상태보다 앞으로 되돌린 다음 다시 고쳤습니다. 위 목록이 지금 상태입니다.';
  if (doc.hi < i) return `네가 마지막으로 본 뒤 달라진 것: 사용자가 ${i - doc.hi}단계를 되돌렸습니다(${say(H.slice(doc.hi + 1, i + 1))}).`; const L = H.slice(i + 1, doc.hi + 1).filter(e => e.by !== who); return `네가 마지막으로 본 뒤 달라진 것: ${L.length ? (L.length > 12 ? `${L.length}개 작업, 마지막 12개: ` : '') + say(L) : '없음'}`;
}

/* ---------- 재서 ---------- */
export async function b64(blob) { const b = new Uint8Array(await blob.arrayBuffer()); if (b.toBase64) return b.toBase64(); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }
const BAND = ['초저음 20~60', '저음 60~120', '중저음 120~250', '중저음 250~500', '중음 500~2k', '중고음 2~4k', '고음 4~8k', '초고음 8~16k'], WARM = [[0, [24, 26, 34]], [90, [74, 68, 122]], [150, [148, 124, 200]], [205, [243, 190, 147]], [255, [252, 244, 214]]];
const heat = v => { for (let i = 1; i < WARM.length; i++) if (v <= WARM[i][0]) { const [a, x] = WARM[i - 1], [b, y] = WARM[i], t = (v - a) / (b - a); return x.map((c, k) => Math.round(c + (y[k] - c) * t)); } return WARM.at(-1)[1]; };
/** 곡의 한 구간을 끝까지 계산해 크기, 음역, 트랙마다의 몫을 잰다. 그림은 위가 파형, 아래가 시간×높낮이(밝을수록 큰 소리) */
export async function listen(app, doc, { from, to, tracks, picture = true, signal } = {}) {
  let P = doc.state; const m = mapOf(P), c = app.ctx('me'), a = from == null ? 0 : c.at(from), end = endOf(P); let b = to == null ? Math.min(end, from == null ? end : a + m.barLen(a) * 8) : c.at(to); b = Math.min(b, end); if (!(b > a)) throw new Error('그 구간에는 소리가 없습니다.'); if (m.sec(b) - m.sec(a) > 420) b = m.beat(m.sec(a) + 420);
  if (tracks?.length) { const S = new Set(tracks.map(x => (trackOf(P, x) || P.tracks.find(t => t.name === x))?.id)); if (S.has(undefined)) throw new Error('tracks에 없는 트랙이 있습니다.'); P = { ...P, tracks: P.tracks.map(t => ({ ...t, solo: S.has(t.id), mute: S.has(t.id) ? false : t.mute })) }; }
  const n0 = m.pos(a).bar, n1 = m.pos(b - 1e-4).bar, step = Math.max(1, Math.ceil((n1 - n0 + 1) / 16)), marks = [], names = []; for (let k = n0; k <= n1; k += step) { const x = Math.max(a, m.bar(k)), y = Math.min(b, m.bar(k + step)); marks.push([m.sec(x) - m.sec(a), m.sec(y) - m.sec(a)]); names.push(step > 1 ? `${k}~${Math.min(n1, k + step - 1)}마디` : `${k}마디`); }
  const r = await measure(app, { P, from: a, to: b, marks, signal }), f = v => v <= -90 ? '소리 없음' : r1(v) + 'dB', pc = v => Math.round(v * 100) + '%', pk = 20 * Math.log10(Math.max(1e-5, r.info.peak)), L = [`${posOf(P, a)}~${posOf(P, b)}을(를) 쟀습니다. 재기만 했고 음악적으로 좋은지는 숫자로 알 수 없습니다.`, `전체 크기 ${r.info.lufs < -69 ? '소리 없음' : r1(r.info.lufs) + ' LUFS'}, 가장 큰 곳 ${r1(pk)}dBFS${pk > -.1 ? ' (찌그러질 수 있음)' : ''}`];
  L.push('음역마다의 크기(가장 큰 음역이 0dB): ' + r.bal.bands.map((x, i) => `${BAND[i]}Hz ${r1(x.db - Math.max(...r.bal.bands.map(q => q.db)))}`).join(', ')); L.push(`좌우가 닮은 정도 ${r.bal.corr} (1 모노, 0 넓음, 0보다 작으면 모노로 들을 때 소리가 지워짐)`);
  const T = r.tracks.map(x => ({ ...x, t: trackOf(P, x.id) })).filter(x => x.t && x.t.kind !== 'master' && x.rms > -80).sort((x, y) => y.rms - x.rms); if (T.length) L.push('트랙마다(평균 크기 / 가장 큰 곳 / 저음 200Hz 아래·중음·고음 3kHz 위의 몫):', ...T.map(x => `- ${x.id} ${Q(x.t.name, 30)}: ${f(x.rms)} / ${f(x.peak)} / ${pc(x.lo)}·${pc(x.mid)}·${pc(x.hi)}${Math.abs(x.side) > .15 ? `, ${x.side > 0 ? '오른쪽' : '왼쪽'}으로 치우침` : ''}`)); L.push('흐름(크기 LUFS): ' + r.parts.map((p, i) => `${names[i]} ${!p || p.lufs < -69 ? (p ? f(p.rms) : '-') : r1(p.lufs)}`).join(', '));
  let image = null; if (picture) { const { W, H, spec, top } = r.pic, TH = 70, cv = new OffscreenCanvas(W, H + TH + 22), g = cv.getContext('2d'), im = new ImageData(W, H); for (let i = 0; i < W * H; i++) { const [x, y, z] = heat(spec[i]); im.data[i * 4] = x; im.data[i * 4 + 1] = y; im.data[i * 4 + 2] = z; im.data[i * 4 + 3] = 255; } g.fillStyle = '#181a22'; g.fillRect(0, 0, W, H + TH + 22); g.fillStyle = '#B9A7E6'; for (let x = 0; x < W; x++) { const v = Math.max(1, top[x] * (TH - 4)); g.fillRect(x, (TH - v) / 2, 1, v); } g.putImageData(im, 0, TH); g.font = '600 11px "Pretendard Variable",sans-serif'; g.textBaseline = 'middle'; const D = m.sec(b) - m.sec(a); marks.forEach(([s], i) => { const x = s / (r.info.dur || D) * W; g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x, 0, 1, H + TH); g.fillStyle = '#cfd3de'; if (i % Math.ceil(marks.length / 12) === 0) g.fillText(names[i], x + 3, H + TH + 11); }); g.fillStyle = '#cfd3de'; for (const hz of [100, 1000, 10000]) { const y = TH + H - Math.log(hz / 30) / Math.log(600) * H; g.fillRect(0, y, 5, 1); g.fillText(hz >= 1000 ? hz / 1000 + 'kHz' : hz + 'Hz', 8, y); } image = { type: 'image', mime: 'image/png', data: await b64(await cv.convertToBlob({ type: 'image/png' })) }; }
  return { text: L.join('\n'), image };
}
