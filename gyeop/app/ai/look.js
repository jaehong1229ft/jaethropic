// AI에게 문서를 알려 주는 부분: 글로 적은 레이어 목록과, 크기를 줄인 그림.

import { solo } from '../commands.js';
import { makeLayer, findLayer, flatLayers, TYPE_NAMES } from '../engine/doc.js';
import { adjustDefaults } from '../engine/adjust.js';
import { filterDefaults } from '../engine/filters.js';
import { interRect } from '../engine/tiles.js';
import { NAME } from './names.js';

const J = JSON.stringify, r1 = v => +Number(v).toFixed(1), only = (v, base) => Object.fromEntries(Object.entries(v || {}).filter(([k, x]) => J(x) !== J(base?.[k])));
/** 이름이나 글 내용은 따옴표로 감싸 자료임을 드러낸다 */
const Q = (s, n = 80) => { s = String(s ?? ''); return J(s.length > n ? s.slice(0, n) + '…' : s); };
export const box = b => b ? `x=${Math.round(b.x)} y=${Math.round(b.y)} w=${Math.round(b.w)} h=${Math.round(b.h)}` : '비어 있음';

/* ---------- 글로 ---------- */
const kindOf = {
  adjust: L => `조정 ${L.adj.type} ${J(only(L.adj.params, adjustDefaults(L.adj.type)))}`,
  fill: L => `칠 ${L.fillDef.kind === 'gradient' ? '그레이디언트 ' + J(L.fillDef.stops) : L.fillDef.color}`,
  text: L => `글자 ${Q(L.text.str, 160)} 글꼴 ${Q(L.text.font)} ${L.text.weight} ${r1(L.text.size)}px ${L.text.color}`,
  shape: L => `모양 ${L.shape.geo?.shape || L.shape.geo?.kind || 'path'} 칠 ${L.shape.fill ? L.shape.fill.color || '그레이디언트' : '없음'}${L.shape.stroke ? ` 선 ${L.shape.stroke.color} ${r1(L.shape.stroke.width)}px` : ''}`,
  group: L => `그룹(${L.kids.length}개)`,
};
function line(app, L, depth) {
  const t = [(kindOf[L.type] || (() => TYPE_NAMES[L.type]))(L)]; if (L.type !== 'adjust' && L.type !== 'fill') t.push(box(app.comp.bounds(L)));
  if (L.op !== 1) t.push(`불투명도 ${Math.round(L.op * 100)}%`); if (L.fill !== 1) t.push(`칠 불투명도 ${Math.round(L.fill * 100)}%`); if (L.mode !== (L.type === 'group' ? 'pass' : 'normal')) t.push(`모드 ${L.mode}`);
  if (!L.vis) t.push('숨김'); if (L.clip) t.push('아래 레이어 모양으로 잘림'); if (L.mask) t.push(L.mask.on === false ? '마스크 꺼짐' : '마스크 있음'); const k = Object.entries(L.lock).filter(e => e[1]).map(e => ({ all: '전체', px: '픽셀', alpha: '투명도', pos: '위치' })[e[0]]); if (k.length) t.push(`잠금(${k.join('·')})`);
  const fx = (L.fx || []).filter(f => f.on !== false).map(f => f.type); if (fx.length) t.push(`효과 ${fx.join(', ')}`); if (L.filters?.length) t.push('라이브 필터 ' + L.filters.map((f, i) => `${i}:${f.id}${J(only(f.params, filterDefaults(f.id)))}${f.on === false ? '(꺼짐)' : ''}`).join(' ')); if (L.by !== 'me') t.push(`${NAME[L.by]}가 만듦`);
  return `${'  '.repeat(depth)}- ${L.id} ${Q(L.name, 60)}: ${t.join(', ')}`;
}
export function tree(app, list, max = 120) {
  const out = [], total = flatLayers(list).length, go = (L, d) => { for (const l of [...L].reverse()) { if (out.length >= max) return; out.push(line(app, l, d)); if (l.kids) go(l.kids, d + 1); } };
  go(list, 0); if (total > out.length) out.push(`(나머지 ${total - out.length}개는 줄였습니다)`); return out.join('\n') || '(레이어 없음)';
}
const picked = (S, ids) => ids.map(id => findLayer(S.layers, id)).filter(Boolean).map(l => `${l.id} ${Q(l.name, 40)}`).join(', ') || '없음';
/** 문서의 지금 모습을 글로. since가 있으면 그 뒤에 무슨 일이 있었는지도 적는다 */
export function describe(app, doc, who, { since, brief } = {}) {
  const S = doc.state, me = doc.actor(who), same = me.sel === S.sel, out = [`문서 ${Q(doc.name)} ${S.w}×${S.h}px ${S.dpi}dpi`, '레이어(위에서 아래로):', tree(app, S.layers)];
  out.push(`사용자가 고른 레이어: ${picked(S, S.active)}`, `사용자의 선택 영역: ${S.sel ? box(S.sel.b) : '없음'}`, `네가 고른 레이어: ${picked(S, me.active)}`, `네 선택 영역: ${same ? '사용자와 같음' : me.sel ? box(me.sel.b) : '없음'}`);
  if (S.guides.h.length + S.guides.v.length) out.push(`안내선: 가로 ${S.guides.h.join(', ') || '없음'} / 세로 ${S.guides.v.join(', ') || '없음'}`); if (S.saved.length) out.push(`저장한 선택 영역: ${S.saved.map(s => Q(s.name, 30)).join(', ')}`); if (S.paths.length) out.push(`패스: ${S.paths.map(p => `${p.id} ${Q(p.name, 30)}`).join(', ')}`);
  if (doc === app.doc && app.view?.v) { const v = app.view.visible(); if (v && (v.w < S.w * .98 || v.h < S.h * .98)) out.push(`사용자가 지금 확대해서 보는 곳: ${box(v)}`); }
  if (since) out.push(news(doc, since, who)); else if (!brief) out.push('최근 기록(오래된 것부터): ' + doc.history.slice(Math.max(0, doc.hi - 11), doc.hi + 1).map(e => `${Q(e.label, 40)}(${NAME[e.by] || e.by})`).join(', ') + (doc.hi < doc.history.length - 1 ? `. 그 뒤 ${doc.history.length - 1 - doc.hi}개는 되돌려진 상태` : ''));
  return out.join('\n');
}
/** 이 AI가 마지막으로 본 기록 뒤로 달라진 것 */
function news(doc, since, who) {
  const H = doc.history, i = H.indexOf(since); if (since.dead || i < 0) return '네가 마지막으로 본 뒤 달라진 것: 사용자가 네가 본 상태보다 앞으로 되돌린 다음 다시 고쳤습니다. 위 목록이 지금 상태입니다.';
  if (doc.hi < i) return `네가 마지막으로 본 뒤 달라진 것: 사용자가 ${i - doc.hi}단계를 되돌렸습니다(${H.slice(doc.hi + 1, i + 1).slice(-8).map(e => `${Q(e.label, 30)}(${e.by === who ? '너' : NAME[e.by]})`).join(', ')}).`;
  const L = H.slice(i + 1, doc.hi + 1).filter(e => e.by !== who); return L.length ? `네가 마지막으로 본 뒤 달라진 것: ${L.length > 12 ? `${L.length}개 작업, 마지막 12개: ` : ''}${L.slice(-12).map(e => `${Q(e.label, 40)}(${NAME[e.by] || e.by})`).join(', ')}` : '네가 마지막으로 본 뒤 달라진 것: 없음';
}

/* ---------- 그림으로 ---------- */
const NICE = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 16, 20, 25, 30], STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000], clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export async function b64(blob) { const b = new Uint8Array(await blob.arrayBuffer()); if (b.toBase64) return b.toBase64(); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }
let checker = null;
const squares = g => { if (!checker) { checker = new OffscreenCanvas(16, 16); const c = checker.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 16, 16); c.fillStyle = '#dcdee2'; c.fillRect(0, 0, 8, 8); c.fillRect(8, 8, 8, 8); } return g.createPattern(checker, 'repeat'); };

/** 문서를 줄여 찍는다. 문서 좌표 = 그림 좌표 × f + 시작점 이 되도록 f를 떨어지는 수로 고른다 */
export async function shoot(app, doc, { area, layer, original, grid, selection, size, who } = {}) {
  const S = original ? doc.history[0].state : doc.state, D = { x: 0, y: 0, w: S.w, h: S.h }, notes = []; let R = D, layers = S.layers;
  if (area) { const x0 = Math.floor(area.x), y0 = Math.floor(area.y); R = interRect({ x: x0, y: y0, w: Math.ceil(area.x + area.w) - x0, h: Math.ceil(area.y + area.h) - y0 }, D); if (!R || R.w < 1 || R.h < 1) throw new Error(`area가 문서 밖입니다. 문서는 ${S.w}×${S.h}px입니다.`); }
  if (layer) {
    const L = findLayer(S.layers, layer) || flatLayers(S.layers).find(l => l.name === layer); if (!L) throw new Error(`레이어 '${layer}'를 찾을 수 없습니다.`);
    if (L.type === 'adjust') { if (!L.mask) throw new Error('조정 레이어에는 그림이 없고 마스크도 없습니다. 전체에 적용되는 레이어입니다.'); const F = color => makeLayer('fill', { id: 'mk' + color, fillDef: { kind: 'solid', color } }); layers = [F('#000000'), { ...F('#ffffff'), mask: { ...L.mask, on: true } }]; notes.push('조정 레이어의 마스크입니다. 흰 곳에 적용됩니다.'); } else layers = [solo(L)];
  }
  const long = Math.max(R.w, R.h), max = clamp(Math.round(size || 1024), 256, 1568); let f = NICE.find(n => long / n <= max) || Math.ceil(long / max); if (area && long * 2 <= max) f = 1 / Math.min(8, Math.floor(max / long));
  const p = app.comp.pixels(layers, R, 1 / f), d = p.data, W = p.w, H = p.h; let holes = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) holes++; const clear = holes > W * H * .002 + 2 * (W + H);   // 가장자리 한 줄이 살짝 비치는 것은 세지 않는다
  const sel = selection && doc.actors[who]?.sel; if (selection && !sel) notes.push('네 선택 영역은 비어 있습니다.');
  const im = new OffscreenCanvas(W, H); im.getContext('2d').putImageData(new ImageData(d, W, H), 0, 0); const c = new OffscreenCanvas(W, H), g = c.getContext('2d'); if (clear) { g.fillStyle = squares(g); g.fillRect(0, 0, W, H); notes.push('체크무늬는 투명한 곳입니다.'); } g.drawImage(im, 0, 0);
  if (sel) { const m = sel.r.read(R.x, R.y, R.w, R.h), k = new ImageData(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = m[Math.min(R.h - 1, Math.floor((y + .5) * f)) * R.w + Math.min(R.w - 1, Math.floor((x + .5) * f))], i = (y * W + x) * 4; k.data[i] = 24; k.data[i + 1] = 27; k.data[i + 2] = 40; k.data[i + 3] = (255 - v) * .72; } const s = new OffscreenCanvas(W, H); s.getContext('2d').putImageData(k, 0, 0); g.drawImage(s, 0, 0); notes.push('어둡게 덮인 곳은 선택되지 않은 곳입니다.'); }
  if (grid) { const st = STEPS.find(s => long / s <= 12) || 5000; g.font = '600 12px "Pretendard Variable",sans-serif'; g.textBaseline = 'top'; const bar = (x, y, w, h) => { g.fillStyle = 'rgba(20,22,30,.55)'; g.fillRect(x - .5, y - .5, w + 1, h + 1); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x, y, w, h); }, tag = (t, x, y) => { const w = g.measureText(t).width + 6; g.fillStyle = 'rgba(20,22,30,.78)'; g.fillRect(x, y, w, 15); g.fillStyle = '#fff'; g.fillText(t, x + 3, y + 1); };
    const xs = [], ys = []; for (let x = Math.ceil(R.x / st) * st; x <= R.x + R.w; x += st) xs.push(x); for (let y = Math.ceil(R.y / st) * st; y <= R.y + R.h; y += st) ys.push(y); for (const x of xs) bar((x - R.x) / f, 0, 1, H); for (const y of ys) bar(0, (y - R.y) / f, W, 1); for (const x of xs) tag('x ' + x, clamp((x - R.x) / f + 2, 0, W - 40), 0); for (const y of ys) tag('y ' + y, 0, clamp((y - R.y) / f + 2, 16, H - 16)); notes.push(`눈금은 문서 좌표 ${st}px 간격입니다.`); }
  const k = +f.toFixed(4), eq = (n, o) => `문서 ${n} = 그림 ${n}${k === 1 ? '' : ' × ' + k}${o ? ' + ' + o : ''}`;
  return { image: { type: 'image', mime: 'image/jpeg', data: await b64(await c.convertToBlob({ type: 'image/jpeg', quality: .86 })) }, w: W, h: H, text: `그림 ${W}×${H}px${original ? ' (처음 열었을 때)' : ''}. ${eq('x', R.x)}, ${eq('y', R.y)}. ${notes.join(' ')}`.trim(), whole: R === D && !layer && !original };
}
