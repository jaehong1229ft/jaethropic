// 타임라인의 그림. 어디에 무엇이 놓이는지 계산하고(자리), 캔버스에 그린다(그림). 누르고 끄는 일은 timeline.js에 있다.

import { tracks } from '../model/eval.js';
import { toSrc, speedOf } from '../model/speed.js';
import { hasVideo, hasAudio, srcDur } from '../model/doc.js';
import { ROLES, roleOf } from '../model/roles.js';
import { val, keyed } from '../model/keys.js';
import { SEC, tc } from '../model/time.js';
import { ICONS } from './icons.js';

export const RULER = 26, PAD = 16, HEAD = 16, EDGE = 7;
export const C = { base: '#1a1d22', band: '#20242b', rule: '#22262d', line: '#2e343d', tick: '#4b5361', ink: '#eceff5', soft: '#aeb6c4', muted: '#828a99', pick: '#f2cf72', head: '#f4f6fa', skim: '#ff9d9d', gap: '#262a32', gapLine: '#363d48', off: 'rgba(26,29,34,.62)', red: '#c9696a', join: '#6d7686', claude: '#f0a283', gpt: '#7fd0aa' };
const fontOf = (px, w = 500) => `${w} ${px}px "Pretendard Variable", "Apple SD Gothic Neo", sans-serif`;
const mixHex = (a, b, t) => { const f = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), [x, y] = [f(a), f(b)]; return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join()})`; };
const tint = {}; for (const k in ROLES) tint[k] = { c: ROLES[k].c, body: mixHex(ROLES[k].c, '#1a1d22', .7), top: mixHex(ROLES[k].c, '#1a1d22', .36), wave: mixHex(ROLES[k].c, '#ffffff', .1), dim: mixHex(ROLES[k].c, '#1a1d22', .82) };
const paths = {}; const glyph = (g, name, x, y, s, color, w = 1.7) => { const P = paths[name] ||= [...(ICONS[name] || '').matchAll(/<path d="([^"]+)"/g)].map(m => new Path2D(m[1])); g.save(); g.translate(x, y); g.scale(s / 24, s / 24); g.strokeStyle = color; g.lineWidth = w * 24 / s / 1.4; g.lineCap = g.lineJoin = 'round'; for (const p of P) g.stroke(p); g.restore(); };
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, Math.max(.5, w), h, Math.min(r, w / 2, h / 2)); };
/** 이름을 칸에 맞게 줄인다 */
const cutText = (g, s, w) => { if (w < 14) return ''; if (g.measureText(s).width <= w) return s; let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.measureText(s.slice(0, m) + '…').width <= w) lo = m; else hi = m - 1; } return lo > 0 ? s.slice(0, lo) + '…' : ''; };

/** 클립 하나의 종류별 높이. 모드: 0 파형만, 1 큰 파형, 2 반반, 3 큰 화면, 4 화면만, 5 이름만 */
const FILM = [0, .3, .5, .72, 1, 0];
export function heightOf(it, lib, p) { const H = p.clipH; if (it.type === 'cap') return 20; if (it.type === 'story') return Math.max(...it.items.map(x => heightOf(x, lib, p))) + 9; if (p.clipMode === 5) return 24; if (['title', 'adj'].includes(it.type)) return Math.max(24, Math.round(H * .4)); if (it.type === 'gap') return H; if (it.type === 'clip' && !hasVideo(it, lib)) return Math.max(28, Math.round(H * .62)); return H; }

/** 화면에 놓일 자리들. { items:[{ e, y, h, prim }], prim:{ y, h }, top, bottom } y는 스크롤하기 전 */
export function arrange(S, lib, p, viewH) {
  const T = tracks(S), P = { h: p.clipMode === 5 ? 26 : p.clipH }, up = new Map(), down = new Map(), GAP = 5; let caps = 0; const capRow = [], capY = new Map();
  for (const e of T.caps) { let r = 0; while (capRow[r] > e.abs) r++; capRow[r] = e.end; capY.set(e.it.id, r); caps = Math.max(caps, r + 1); }
  for (const g of T.tops) { const it = g.one ? g.items[0].it : g.items[0]?.story, m = g.row > 0 ? up : down, k = Math.abs(g.row), h = heightOf(it, lib, p); m.set(k, Math.max(m.get(k) || 0, h)); }
  const sum = m => { let s = 0; for (const h of m.values()) s += h + GAP; return s; }, A = sum(up) + caps * 23 + (caps ? 4 : 0), B = sum(down), all = A + P.h + B + 28, room = Math.max(0, viewH - all), y0 = room ? Math.max(A + 14, Math.min(viewH - B - P.h - 14, Math.round((viewH - P.h) / 2 + (A - B) * .18))) : A + 14; P.y = y0;
  const items = [], yUp = new Map(), yDn = new Map(); let y = y0; for (let k = 1; up.has(k); k++) { y -= up.get(k) + GAP; yUp.set(k, y); } const capTop = y - 4; y = y0 + P.h + GAP; for (let k = 1; down.has(k); k++) { yDn.set(k, y); y += down.get(k) + GAP; }
  for (const e of T.prim) items.push({ e, y: y0, h: P.h, prim: true });
  for (const g of T.tops) { const k = Math.abs(g.row), base = g.row > 0 ? yUp.get(k) : yDn.get(k), rh = (g.row > 0 ? up : down).get(k); if (g.one) { const e = g.items[0], h = heightOf(e.it, lib, p); items.push({ e, y: g.row > 0 ? base + rh - h : base, h, row: g.row }); } else { const st = T.L.by.get(g.items[0].story.id), h = heightOf(st.it, lib, p), y1 = g.row > 0 ? base + rh - h : base; items.push({ e: st, y: y1, h, row: g.row, story: true }); for (const e of g.items) { const hh = heightOf(e.it, lib, p); items.push({ e, y: y1 + 9, h: Math.min(hh, h - 9), row: g.row, inStory: true }); } } }
  for (const e of T.caps) items.push({ e, y: capTop - 23 * (caps - capY.get(e.it.id)), h: 20, cap: true });
  return { items, by: new Map(items.map(x => [x.e.it.id, x])), prim: P, total: room ? viewH : all, T };
}

/** 소리 부분과 그림 부분을 나눈다. y는 클립의 위쪽 */
export function split(it, lib, p, y, h) {
  const bar = p.names || it.type !== 'clip' ? HEAD : 4, ret = it.type === 'clip' && h > 34 && (it.ret || (p.retime && lib.media[it.media]?.kind !== 'image')) ? 13 : 0, y1 = y + bar + ret, room = h - bar - ret; if (!['clip', 'gen'].includes(it.type) || p.clipMode === 5 || room < 8) return { bar, ret, film: null, wave: null };
  const V = hasVideo(it, lib), A = hasAudio(it, lib), k = !V ? 0 : !A ? 1 : FILM[p.clipMode], fh = Math.round(room * k); return { bar, ret, film: fh > 5 ? { y: y1, h: fh } : null, wave: A && room - fh > 5 ? { y: y1 + fh, h: room - fh } : null };
}

/* ---------- 그리기 ---------- */
/** AI가 방금 고친 클립의 테두리. 2.6초에 걸쳐 옅어진다 */
export const GLOW = 2600, AIC = { claude: '#f0a283', gpt: '#7fd0aa' };
/** v: { g, w, h, X(t), T(x), y, z, S, lib, prefs, sel:Set, scan, comp(clip, t, h), bad, dragging:Set, off:Set } */
export function drawBase(v) {
  const { g, w, h, S } = v; g.clearRect(0, 0, w, h); g.fillStyle = C.base; g.fillRect(0, 0, w, h); if (!S) return; const A = v.A, py = A.prim.y - v.y + RULER;
  g.save(); g.beginPath(); g.rect(0, RULER, w, h - RULER); g.clip(); g.fillStyle = C.band; g.fillRect(0, py - 7, w, A.prim.h + 14); const x0 = v.X(0); if (x0 > 0) { g.fillStyle = '#15171b'; g.fillRect(0, RULER, x0, h); }
  const see = A.items.filter(q => { const a = v.X(q.e.abs), b = v.X(q.e.end), y = q.y - v.y + RULER; return b > -40 && a < w + 40 && y < h && y + q.h > RULER - 30; });
  // 이음선: 매달린 클립에서 붙은 클립까지. 끝의 둥근 마디가 어디에 매달렸는지 알려 준다
  g.lineWidth = 1.25; for (const q of see) { const e = q.e; if (!e.owner || e.story || q.inStory) continue; const x = Math.round(v.X(e.abs)) + 3.5, on = v.sel.has(e.it.id), y1 = q.y - v.y + RULER, up = y1 < py, a = up ? y1 + q.h : y1, b = up ? py : py + A.prim.h; g.strokeStyle = g.fillStyle = on ? C.pick : C.join; g.globalAlpha = q.cap ? .55 : 1; g.beginPath(); g.moveTo(x, a); g.lineTo(x, b); g.stroke(); g.beginPath(); g.arc(x, b, 3, 0, 7); g.fill(); g.globalAlpha = 1; }
  for (const q of see) if (q.story) drawStory(v, q); for (const q of see) if (!q.story) drawItem(v, q); for (const q of see) if (!q.story) drawTrans(v, q);
  g.restore(); drawRuler(v);
}
function drawStory(v, q) { const { g } = v, a = v.X(q.e.abs), b = v.X(q.e.end), y = q.y - v.y + RULER, on = v.sel.has(q.e.it.id); rr(g, a, y, b - a, q.h + 1, 6); g.fillStyle = on ? '#4b4530' : '#3a414d'; g.fill(); if (on) { g.strokeStyle = C.pick; g.lineWidth = 2; g.stroke(); } }
const label = it => it.type === 'title' ? String(it.p?.t ?? '').replace(/\s+/g, ' ').trim() || it.name : it.type === 'cap' ? it.p?.t || '자막' : it.name;
function drawItem(v, q) {
  const { g, lib, prefs: p } = v, e = q.e, it = e.it, a = v.X(e.abs), b = v.X(e.end), x = a, W = Math.max(1, b - a), y = q.y - v.y + RULER, H = q.h, on = v.sel.has(it.id), drag = v.dragging?.has(it.id);
  if (it.type === 'gap') { rr(g, x + .5, y + .5, W - 1, H - 1, 5); g.fillStyle = on ? '#2e2d29' : C.gap; g.fill(); g.strokeStyle = on ? C.pick : C.gapLine; g.lineWidth = on ? 2 : 1; g.stroke(); if (W > 46) { g.font = fontOf(11); g.fillStyle = C.muted; g.fillText('빈 자리', x + 8, y + 13.5); } marks(v, q, x, y); return; }
  const r = roleOf(it, lib, it.type === 'clip' && !hasVideo(it, lib) ? 'a' : 'v'), k = tint[r] || tint.video, m = it.media && lib.media[it.media], gone = m?.gone, s = split(it, lib, p, y, H); if (drag) g.globalAlpha = .55;
  g.save(); rr(g, x, y, W - (W > 3 ? 1 : 0), H, 5); g.fillStyle = gone ? '#5a3336' : it.type === 'adj' ? '#3a4253' : k.body; g.fill(); g.clip();
  if (it.type === 'adj') { g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 5; g.beginPath(); for (let i = Math.max(x, -20) - (Math.max(x, -20) - x) % 14 - H; i < Math.min(x + W, v.w + 20); i += 14) { g.moveTo(i, y + H); g.lineTo(i + H, y); } g.stroke(); }
  if (s.film) drawFilm(v, q, s.film, x, W); if (s.wave) drawWave(v, q, s.wave, x, W);
  g.fillStyle = it.type === 'clip' ? gone ? C.red : k.top : it.type === 'adj' ? '#5d6880' : k.top; g.fillRect(x, y, W, s.bar); if (s.ret) drawSpeed(v, q, x, y + s.bar, W, s.ret);
  if (s.bar > 8 && W > 18) { g.font = fontOf(11, 560); g.fillStyle = r === 'video' || r === 'title' ? '#f3f5fb' : '#f1f6f4'; let tx = Math.max(x, 0) + 7, room = Math.min(x + W, v.w) - tx - 5; if (it.type === 'clip' && it.comp) { glyph(g, 'comp', tx - 1, y + 2, 12, '#eef1f8'); tx += 15; room -= 15; } const note = gone ? '파일 없음  ' : ''; g.fillText(cutText(g, note + label(it), room), tx, y + 11.8); }
  if (it.fx?.length && W > 60 && s.bar > 8) { /* 효과가 있으면 오른쪽 위에 작은 점 */ g.fillStyle = '#ffffff'; g.globalAlpha *= .8; g.beginPath(); g.arc(x + W - 8, y + 8, 2.2, 0, 7); g.fill(); g.globalAlpha = drag ? .55 : 1; }
  if (it.off) { g.fillStyle = C.off; g.fillRect(x, y, W, H); } g.restore();
  if (on) { g.strokeStyle = C.pick; g.lineWidth = 2; rr(g, x + 1, y + 1, Math.max(1, W - 3), H - 2, 4); g.stroke(); }
  if (it.by) { g.fillStyle = it.by === 'gpt' ? C.gpt : C.claude; rr(g, x + 5, y + H - 5, Math.min(18, W - 8), 2.5, 1.2); g.fill(); }
  g.globalAlpha = 1; marks(v, q, x, y);
}
/** 필름처럼 이어진 작은 화면들. 원본의 시각에 맞춰 놓으므로 앞을 잘라내도 그림이 흔들리지 않는다 */
function drawFilm(v, q, f, x, W) {
  const { g, lib, scan } = v, it = q.e.it, m = it.media && lib.media[it.media], c = it.comp && lib.clips[it.comp];
  if (it.type === 'gen') { const im = v.gen(it); if (im) { const tw = im.width * f.h / im.height, a = Math.max(0, Math.floor(-x / tw)); for (let X = x + a * tw; X < Math.min(x + W, v.w); X += tw) g.drawImage(im, X, f.y, tw + .5, f.h); } return; }
  if (!m && !c) return; const vw = m ? m.video.w : c.w, vh = m ? m.video.h : c.h, tw = Math.max(18, Math.round(f.h * Math.min(2.4, Math.max(.4, vw / vh)))), px = v.z / SEC, TD = tw / px, H = f.h > 74 ? 120 : 60;
  const i0 = Math.floor((Math.max(0, -x) / px + it.start) / TD), i1 = Math.floor((Math.min(W, v.w - x) / px + it.start) / TD), Q = 2 ** Math.round(Math.log2(TD / SEC * 2)) / 2; let last = null; const D = m ? srcDur(it, lib) : Infinity;
  for (let i = i0; i <= i1; i++) {
    const X = x + (i * TD - it.start) * px; let t = i * TD; if (it.ret) t = toSrc(it, Math.max(0, t)); else if (t < 0) t = 0; if (D !== Infinity) t = Math.min(t, D - SEC / 30); let b;
    if (m) { if (m.gone) return; const s = m.kind === 'image' ? 0 : Math.max(0, Math.round(t / SEC / Q) * Q); b = scan.thumb(m.id, s, H, Math.min(.5, Q / 2)); } else b = v.comp(c, Math.max(0, t), H); if (b) last = b; const im = b || last; if (im) { const s = Math.max(tw / im.width, f.h / im.height), sw = tw / s, sh = f.h / s; g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, X, f.y, tw + .5, f.h); }
  }
}
/** 파형. 클립의 볼륨과 페이드가 그림에도 나타난다 */
function drawWave(v, q, f, x, W) {
  const { g, lib, scan } = v, it = q.e.it, m = it.media && lib.media[it.media], r = tint[roleOf(it, lib, 'a')] || tint.dialogue; g.fillStyle = r.dim; g.fillRect(x, f.y, W, f.h); const w = m ? scan.wave(m.id) : null, pk = w?.pk, bot = f.y + f.h, px = v.z / SEC, vol = it.a?.vol, A0 = Math.max(0, Math.floor(-x)), A1 = Math.min(Math.ceil(W), v.w - Math.floor(x)); const top = f.h - 3;
  const lift = t => { const d = val(vol, t, 0); return it.a?.mute || d <= -96 ? 0 : 10 ** (d / 40); }, fi = it.a?.fi || 0, fo = it.a?.fo || 0;
  if (pk) {
    const n = pk.length / 2, cols = [], fixed = !keyed(vol) ? lift(0) : null; let t0 = it.start + A0 / px, s0 = (it.ret ? toSrc(it, t0) : t0) / SEC * 100;
    for (let i = A0; i < A1; i++) { const t1 = it.start + (i + 1) / px, s1 = (it.ret ? toSrc(it, t1) : t1) / SEC * 100; let a = Math.floor(Math.min(s0, s1)), b = Math.max(a + 1, Math.ceil(Math.max(s0, s1))), P = 0, R = 0, c = 0; const st = Math.max(1, Math.floor((b - a) / 24)); for (let j = a; j < b; j += st) if (j >= 0 && j < n) { const u = pk[j * 2], z = pk[j * 2 + 1]; if (u > P) P = u; R += z; c++; } const L = i / px, fade = Math.min(1, fi ? L / fi : 1, fo ? (it.dur - L) / fo : 1), k = (fixed ?? lift(t0)) * Math.sqrt(Math.max(0, fade)) / 255; cols.push([Math.min(1.02, P * k), c ? Math.min(1, R / c * k) : 0]); s0 = s1; t0 = t1; }
    const area = (j, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x + A0, bot); cols.forEach((c, i) => g.lineTo(x + A0 + i + .5, bot - c[j] * top)); g.lineTo(x + A0 + cols.length, bot); g.closePath(); g.fill(); }; g.globalAlpha *= it.a?.mute ? .3 : 1; area(0, r.top); area(1, r.c); g.fillStyle = '#ff8f86'; cols.forEach((c, i) => { if (c[0] >= 1) g.fillRect(x + A0 + i, bot - top, 1.2, 3); }); g.globalAlpha = v.dragging?.has(it.id) ? .55 : 1;
  } else if (it.comp) { g.strokeStyle = r.c; g.globalAlpha = .4; g.beginPath(); g.moveTo(x, bot - f.h * .35); g.lineTo(x + W, bot - f.h * .35); g.stroke(); g.globalAlpha = 1; }
  if (f.h > 18 && !q.cap) { const Y = d => volY(f, d); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1; g.beginPath(); if (keyed(vol)) { const K = vol.k; g.moveTo(x, Y(val(vol, it.start, 0))); for (let i = Math.max(0, A0); i <= A1; i += 3) g.lineTo(x + i, Y(val(vol, it.start + i / px, 0))); g.stroke(); for (const [t, d] of K) { const X = x + (t - it.start) * px; if (X < x - 2 || X > x + W + 2) continue; g.fillStyle = '#fff'; g.beginPath(); g.moveTo(X, Y(d) - 4); g.lineTo(X + 4, Y(d)); g.lineTo(X, Y(d) + 4); g.lineTo(X - 4, Y(d)); g.fill(); } } else { const yy = Math.round(Y(it.a?.mute ? -96 : vol ?? 0)) + .5; g.moveTo(x, yy); g.lineTo(x + W, yy); g.stroke(); }
    if (W > 40) { for (const [L, side] of [[fi, 1], [fo, -1]]) { const X = side > 0 ? x + L * px : x + W - L * px; if (L) { g.fillStyle = 'rgba(14,16,19,.42)'; g.beginPath(); if (side > 0) { g.moveTo(x, f.y); g.lineTo(X, f.y); g.quadraticCurveTo(x + L * px * .25, f.y + f.h * .2, x, bot); } else { g.moveTo(x + W, f.y); g.lineTo(X, f.y); g.quadraticCurveTo(x + W - L * px * .25, f.y + f.h * .2, x + W, bot); } g.fill(); } if (v.hover?.id === it.id || L) { g.fillStyle = '#fff'; g.globalAlpha = v.hover?.id === it.id ? .95 : .5; rr(g, X - (side > 0 ? 0 : 5) + (L ? -2.5 : side > 0 ? 1 : -1), f.y + 2, 5, 9, 2.5); g.fill(); g.globalAlpha = 1; } } } }
}
/** 볼륨 줄의 높이. 0dB는 위에서 3분의 1 */
export const volY = (f, d) => { const u = d >= 0 ? .34 - .3 * Math.min(1, d / 12) : .34 + .62 * Math.min(1, (d / -60) ** .62); return f.y + u * f.h; };
export const volAt = (f, y) => { const u = Math.min(1, Math.max(0, (y - f.y) / f.h)); if (u <= .34) return Math.min(12, (.34 - u) / .3 * 12); const k = (u - .34) / .62; return k >= 1 ? -96 : -60 * k ** (1 / .62); };
const SPEED = v => v === 0 ? '#e58d8d' : v < 0 ? '#c79be6' : v < .999 ? '#e9b47e' : v > 1.001 ? '#8db4ee' : '#8fd0a4';
function drawSpeed(v, q, x, y, W, h) { const { g } = v, it = q.e.it, px = v.z / SEC; let p = 0; const S = it.ret?.seg || [{ a: 0, b: 1, d: Infinity }]; for (const s of S) { const a = Math.max(x, x + (p - it.start) * px), b = Math.min(x + W, x + (p + s.d - it.start) * px); p += s.d; if (b <= a) continue; const k = s.d === Infinity ? 1 : speedOf(s); g.fillStyle = SPEED(k); g.fillRect(a, y, b - a - (b < x + W ? 1 : 0), h); if (b - a > 40) { g.font = fontOf(10, 620); g.fillStyle = '#20242b'; const t = k === 0 ? '멈춤' : k < 0 ? `거꾸로 ${Math.round(-k * 100)}%` : `${Math.round(k * 100)}%`; g.fillText(cutText(g, t, b - a - 10), Math.max(a, 0) + 6, y + 9.6); } } }
function drawTrans(v, q) {
  const { g } = v, it = q.e.it, px = v.z / SEC; for (const [k, tr] of [['in', it.tin], ['out', it.tout]]) { if (!tr) continue; const e = q.e, first = !e.arr || !e.i || (e.owner && !e.story), w = Math.max(6, tr.dur * px), x = k === 'out' ? v.X(e.end) - w : first ? v.X(e.abs) : v.X(e.abs) - w / 2, y = q.y - v.y + RULER, on = v.sel.has(tr.id); rr(g, x, y, w, q.h, 5); g.fillStyle = on ? 'rgba(120,104,52,.94)' : 'rgba(92,100,116,.88)'; g.fill(); g.strokeStyle = on ? C.pick : 'rgba(255,255,255,.22)'; g.lineWidth = on ? 2 : 1; g.stroke(); if (w > 20 && q.h > 22) glyph(g, 'transition', x + w / 2 - 8, y + q.h / 2 - 8, 16, '#eef1f7'); }
}
const MARK = { note: '#a9b9f7', todo: '#ff9b94', done: '#8fd6a4', chapter: '#f0b27f' };
function marks(v, q, x, y) { const { g } = v, it = q.e.it, px = v.z / SEC; for (const m of it.markers || []) { const X = x + (m.t - it.start) * px; if (X < -10 || X > v.w + 10) continue; const on = v.mark === m.id; g.fillStyle = MARK[m.kind || 'note'] || MARK.note; g.beginPath(); g.moveTo(X, y + 8); g.lineTo(X - 5, y + 2); g.lineTo(X - 5, y - 6); g.lineTo(X + 5, y - 6); g.lineTo(X + 5, y + 2); g.closePath(); g.fill(); g.strokeStyle = on ? '#fff' : 'rgba(15,17,20,.55)'; g.lineWidth = on ? 1.6 : 1; g.stroke(); } }

/** 눈금 간격: 글자가 겹치지 않는 가장 촘촘한 간격 */
const STEPS = [1 / 30, 1 / 15, 1 / 6, 1 / 3, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
function drawRuler(v) {
  const { g, w, S } = v; g.fillStyle = C.rule; g.fillRect(0, 0, w, RULER); g.fillStyle = C.line; g.fillRect(0, RULER - 1, w, 1); const fd = S.fd, fps = Math.round(SEC / fd); let step = STEPS.find(s => s * v.z >= 92) || 3600; const st = step < 1 ? Math.max(1, Math.round(step * fps)) * fd : Math.round(step * fps) * fd, sub = step < 1 ? Math.max(1, Math.round(st / fd / (st / fd > 6 ? 5 : st / fd))) : 0, minor = sub ? sub * fd : st / (step === 15 || step === 30 ? 3 : step === 60 || step === 120 ? 4 : 5);
  g.font = fontOf(10.5, 500); g.textAlign = 'left'; const a = Math.max(0, Math.floor(v.T(0) / minor) - 1), b = Math.ceil(v.T(w) / minor) + 1; for (let i = a; i <= b; i++) { const t = i * minor, x = Math.round(v.X(t)) + .5, big = Math.abs(t / st - Math.round(t / st)) < 1e-6; if (x < 0) continue; g.fillStyle = big ? C.muted : C.tick; g.fillRect(x - .5, big ? RULER - 9 : RULER - 5, 1, big ? 8 : 4); if (big) { g.fillStyle = C.soft; g.fillText(tc(t, fd, { short: true }), x + 4, 11.5); } }
}
/** 위에 겹치는 그림: 재생선, 스키머, 고른 구간, 끌 때의 안내 */
export function drawOver(v) {
  const { g, w, h, S } = v; g.clearRect(0, 0, w, h); if (!S) return; const A = v.A, py = A.prim.y - v.y + RULER;
  if (v.range) { const [a, b] = v.range.map(v.X); g.fillStyle = 'rgba(242,207,114,.13)'; g.fillRect(a, py - 3, b - a, A.prim.h + 6); g.strokeStyle = C.pick; g.lineWidth = 2; for (const [x, k] of [[a, 1], [b, -1]]) { g.beginPath(); g.moveTo(x + 6 * k, py - 3); g.lineTo(x + k, py - 3); g.lineTo(x + k, py + A.prim.h + 3); g.lineTo(x + 6 * k, py + A.prim.h + 3); g.stroke(); } }
  if (v.glow?.size) { const now = performance.now(); g.save(); g.beginPath(); g.rect(0, RULER, w, h - RULER); g.clip(); for (const [id, m] of v.glow) { const q = A.by.get(id), k = 1 - (now - m.t) / GLOW; if (!q || k <= 0) continue; const y = q.y - v.y + RULER, a = v.X(q.e.abs), W = Math.max(3, v.X(q.e.end) - a); g.globalAlpha = Math.min(1, k * 1.6); g.strokeStyle = AIC[m.who]; g.lineWidth = 2.5; rr(g, a + 1, y + 1, W - 2, q.h - 2, 5); g.stroke(); } g.restore(); }
  const edge = v.edge; if (edge) { const q = A.by.get(edge.id); if (q) { const L = edge.side !== 'r', x = v.X(L ? q.e.abs : q.e.end), y = q.y - v.y + RULER; g.strokeStyle = edge.end ? '#ff9b94' : C.pick; g.lineWidth = 3; const br = k => { g.beginPath(); g.moveTo(x + 7 * k, y + 1.5); g.lineTo(x + 1.5 * k, y + 1.5); g.lineTo(x + 1.5 * k, y + q.h - 1.5); g.lineTo(x + 7 * k, y + q.h - 1.5); g.stroke(); }; if (edge.side === 'c') { br(1); br(-1); } else br(L ? 1 : -1); } }
  if (v.ghost) { const G = v.ghost; g.save(); g.globalAlpha = .8; rr(g, G.x, G.y, G.w, G.h, 5); g.fillStyle = '#4c5567'; g.fill(); g.strokeStyle = C.pick; g.lineWidth = 1.5; g.stroke(); g.font = fontOf(11, 600); g.fillStyle = '#fff'; g.fillText(cutText(g, G.label, G.w - 12), G.x + 7, G.y + 14); g.restore(); }
  if (v.drop) { const D = v.drop; g.strokeStyle = g.fillStyle = C.pick; g.lineWidth = 2.5; if (D.box) { rr(g, D.box.x, D.box.y, D.box.w, D.box.h, 5); g.globalAlpha = .18; g.fill(); g.globalAlpha = 1; g.stroke(); } else { g.beginPath(); g.moveTo(D.x, py - 8); g.lineTo(D.x, py + A.prim.h + 8); g.stroke(); g.beginPath(); g.arc(D.x, py - 9, 4, 0, 7); g.fill(); } }
  if (v.marquee) { const M = v.marquee; g.fillStyle = 'rgba(169,185,247,.14)'; g.strokeStyle = 'rgba(169,185,247,.8)'; g.lineWidth = 1; g.fillRect(M.x, M.y, M.w, M.h); g.strokeRect(M.x + .5, M.y + .5, M.w, M.h); }
  if (v.snapped != null) { const x = Math.round(v.X(v.snapped)) + .5; g.strokeStyle = C.pick; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, RULER); g.lineTo(x, h); g.stroke(); g.setLineDash([]); }
  const line = (t, c, wd, cap) => { const x = Math.round(v.X(t)) + .5; if (x < -8 || x > w + 8) return; g.strokeStyle = c; g.lineWidth = wd; g.beginPath(); g.moveTo(x, cap ? 12 : RULER); g.lineTo(x, h); g.stroke(); if (cap) { g.fillStyle = c; g.beginPath(); g.moveTo(x - 6, 3); g.lineTo(x + 6, 3); g.lineTo(x + 6, 11); g.lineTo(x, 18); g.lineTo(x - 6, 11); g.closePath(); g.fill(); } };
  line(v.head, C.head, 1.3, true); if (v.skim != null && v.skim !== v.head) line(v.skim, C.skim, 1.2);
  if (v.tip) { const T = v.tip; g.font = fontOf(11.5, 600); const L = T.text.split('\n'), tw = Math.max(...L.map(s => g.measureText(s).width)) + 16, th = 8 + L.length * 16, x = Math.min(w - tw - 6, Math.max(6, T.x - tw / 2)), y = Math.max(RULER + 4, T.y - th - 12); rr(g, x, y, tw, th, 6); g.fillStyle = 'rgba(15,17,20,.92)'; g.fill(); g.fillStyle = '#fff'; g.textAlign = 'left'; L.forEach((s, i) => g.fillText(s, x + 8, y + 16 + i * 16)); }
}
