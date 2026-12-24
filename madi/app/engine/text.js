// 글자를 그린다: 타이틀, 자막, 숫자 세기, 타임코드. 2차원 캔버스에 그려 GPU로 올린다.
// 크기는 모두 프로젝트의 화소 기준이고 자리는 화면 가운데가 (0, 0), 위쪽이 +다.

import { tc, SEC } from '../model/time.js';

/** 타이틀의 처음 값 */
export const TEXT = {
  t: '제목', font: 'Pretendard Variable', w: 700, it: false, size: 120, ls: 0, lh: 120, al: 'c', c: '#ffffff', at: [0, 0], wrap: 90,
  olw: 0, olc: '#000000', shop: 40, shr: 18, shd: 6, sha: -90, shc: '#000000', box: false, boxc: '#1f232b', boxop: 80, pad: 32, round: 14,
  in: 'fade', out: 'fade', ind: .5, outd: .5, unit: 'all', deco: 'none', ac: '#8fa6e8', t2: '', size2: 46, w2: 500, c2: '#e9ecf2', gapy: 14, roll: 0,
};
/** 고를 수 있는 타이틀. p는 처음 값과 다른 것만 */
export const TITLES = {
  basic: { name: '기본 제목', cat: '제목', p: {} },
  big: { name: '큰 제목', cat: '제목', p: { t: '큰 제목', size: 240, w: 800, ls: -2, in: 'rise', unit: 'char', ind: .8 } },
  thin: { name: '얇은 제목', cat: '제목', p: { t: '얇고 넓게', size: 130, w: 300, ls: 22, in: 'track', ind: 1.2 } },
  two: { name: '제목과 부제', cat: '제목', p: { t: '제목', t2: '부제를 적으세요', size: 170, in: 'rise', ind: .7 } },
  line: { name: '밑줄 제목', cat: '제목', p: { t: '밑줄이 그어지는 제목', size: 130, deco: 'under', in: 'rise', unit: 'line', ind: .8 } },
  boxed: { name: '상자 제목', cat: '제목', p: { t: '상자 제목', size: 110, box: true, boxc: '#8fa6e8', boxop: 100, c: '#1d2026', shop: 0, in: 'wipe', ind: .6 } },
  outline: { name: '테두리 제목', cat: '제목', p: { t: '테두리', size: 220, w: 900, olw: 8, olc: '#1d2026', in: 'pop', unit: 'char', ind: .7 } },
  lower: { name: '이름 자막(막대)', cat: '아래쪽', p: { t: '이름', t2: '하는 일', size: 72, size2: 40, al: 'l', at: [-820, -330], deco: 'bar', shop: 50, in: 'slide', ind: .6 } },
  lowerbox: { name: '이름 자막(상자)', cat: '아래쪽', p: { t: '이름', t2: '하는 일', size: 64, size2: 36, al: 'l', at: [-820, -350], box: true, boxc: '#1f232b', boxop: 88, pad: 30, round: 10, shop: 0, in: 'wipe', ind: .6 } },
  place: { name: '장소와 시간', cat: '아래쪽', p: { t: '서울 이문동', t2: '오후 3시', size: 60, size2: 36, w: 600, al: 'l', at: [-840, 400], in: 'type', unit: 'char', ind: 1 } },
  sub: { name: '아래 자막', cat: '아래쪽', p: { t: '화면 아래에 놓는 자막', size: 58, w: 600, at: [0, -430], olw: 5, olc: '#000000', shop: 0, in: 'none', out: 'none', wrap: 80 } },
  type: { name: '타자기', cat: '움직이는 글', p: { t: '한 글자씩 나타나는 글', size: 90, w: 500, in: 'type', unit: 'char', ind: 2, out: 'none' } },
  pop: { name: '톡톡 튀는 글', cat: '움직이는 글', p: { t: '톡톡 튀는 글', size: 150, w: 800, in: 'pop', unit: 'char', ind: .9, out: 'pop' } },
  words: { name: '낱말마다', cat: '움직이는 글', p: { t: '낱말마다 하나씩 떠오르는 글', size: 110, in: 'rise', unit: 'word', ind: 1.2 } },
  blur: { name: '흐렸다가 또렷하게', cat: '움직이는 글', p: { t: '또렷해지는 글', size: 130, w: 500, in: 'blur', unit: 'char', ind: 1.1, out: 'blur' } },
  credits: { name: '엔딩 크레딧', cat: '끝', p: { t: '만든 사람\n\n이름을 적으세요\n\n함께한 사람\n\n이름을 적으세요', size: 56, w: 500, lh: 170, roll: 1, in: 'none', out: 'none', shop: 0 } },
  thanks: { name: '끝인사', cat: '끝', p: { t: '봐 주셔서 고맙습니다', size: 110, w: 600, in: 'blur', ind: 1.2, outd: 1 } },
};
for (const k in TITLES) TITLES[k].id = k;
export const TITLE_CATS = ['제목', '아래쪽', '움직이는 글', '끝'];
export const ANIMS = [['none', '없음'], ['fade', '서서히'], ['rise', '떠오르기'], ['drop', '내려앉기'], ['slide', '옆에서'], ['pop', '톡 튀기'], ['blur', '흐렸다가'], ['track', '자간 모이기'], ['type', '한 글자씩'], ['wipe', '닦아 내기'], ['zoom', '확대']];
export const UNITS = [['all', '한꺼번에'], ['line', '줄마다'], ['word', '낱말마다'], ['char', '글자마다']];
/** 자막의 처음 모양 */
export const CAPTION = { t: '', size: 54, w: 600, at: [0, -445], olw: 0, box: true, boxc: '#000000', boxop: 62, pad: 16, round: 8, shop: 0, in: 'none', out: 'none', wrap: 82, lh: 132 };
/** 표의 값은 1920×1080 화면을 두고 정한 것이다. 다른 크기의 프로젝트에서는 화면에 맞게 키우거나 줄인다 */
export function fit(p, S) { const kx = S.w / 1920, ky = S.h / 1080, k = S.w >= S.h ? Math.min(kx, ky) : kx * 1.35; if (Math.abs(k - 1) < .01 && Math.abs(kx - 1) < .01 && Math.abs(ky - 1) < .01) return p; const o = { ...TEXT, ...p }, r = { ...p }; for (const q of ['size', 'size2', 'olw', 'shr', 'shd', 'pad', 'round', 'gapy']) r[q] = Math.round(o[q] * k * 10) / 10; r.at = [Math.round(o.at[0] * kx * (S.w >= S.h ? 1 : .94)), Math.round(o.at[1] * ky)]; return r; }
/** 이 프로젝트에서 쓰는 자막 모양 */
export const capLook = S => ({ ...fit(CAPTION, S), ...S.cap });
/** 프로젝트 크기를 바꿀 때, 화소로 적어 둔 자막 모양도 같은 비율로 바꾼다 */
export function scaleCap(c, w, h, W, H) { if (!c) return c; const k = Math.min(W / w, H / h), r = { ...c }; for (const q of ['size', 'olw', 'shr', 'shd', 'pad', 'round']) if (r[q] != null) r[q] = Math.round(r[q] * k * 10) / 10; if (r.at) r.at = [Math.round(r.at[0] * W / w), Math.round(r.at[1] * H / h)]; return r; }

const seg = globalThis.Intl?.Segmenter ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null, chars = s => seg ? [...seg.segment(s)].map(x => x.segment) : [...s];
const hex = (h, a = 1) => { const x = parseInt(String(h).replace('#', ''), 16) || 0; return `rgba(${x >> 16},${x >> 8 & 255},${x & 255},${a})`; }, clamp = x => Math.min(1, Math.max(0, x));
const out3 = x => 1 - (1 - x) ** 3, back = x => { const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
export const fontOf = (p, size, w = p.w) => `${p.it ? 'italic ' : ''}${Math.round(w)} ${size}px "${String(p.font).replace(/"/g, '')}", "Pretendard Variable", "Apple SD Gothic Neo", "Noto Sans CJK KR", sans-serif`;

/** 줄로 나누고 글자마다 자리를 잡는다. 화소 단위 */
function shape(g, p, W, k) {
  const L = [], put = (text, size, w, c) => { const ls = size * p.ls / 100; g.font = fontOf(p, size * k, w); g.letterSpacing = ls * k + 'px'; const most = W * p.wrap / 100; for (const raw of String(text).split('\n')) { let line = ''; const flush = () => { L.push({ t: line, size, w, c, wd: Math.max(0, g.measureText(line).width - ls * k), h: size * p.lh / 100 * k, asc: size * .74 * k, ls }); line = ''; }; for (const word of raw.match(/\s*\S+|\s+$/g) || ['']) { if (line && g.measureText(line + word).width > most) { flush(); line = word.trimStart(); while (g.measureText(line).width > most && chars(line).length > 1) { const C = chars(line); let n = C.length; while (n > 1 && g.measureText(C.slice(0, n).join('')).width > most) n--; const rest = C.slice(n).join(''); line = C.slice(0, n).join(''); flush(); line = rest; } } else line += word; } flush(); } };
  put(p.t, p.size, p.w, p.c); const main = L.length; if (p.t2) { put(p.t2, p.size2, p.w2, p.c2); L[main].gap = p.gapy * k; } const wide = Math.max(1, ...L.map(l => l.wd)); let y = 0; for (const l of L) { y += l.gap || 0; l.y = y; y += l.h; } return { L, wd: wide, h: y };
}
/** 움직임 하나의 순간 모습. u는 진행(0 숨음, 1 다 나타남) */
function pose(kind, u, size) {
  if (u >= 1) return null; const e = out3(u), o = { a: 1, x: 0, y: 0, s: 1, b: 0, clip: 1 };
  switch (kind) { case 'fade': o.a = u; break; case 'rise': o.a = clamp(u * 1.6); o.y = (1 - e) * size * .55; break; case 'drop': o.a = clamp(u * 1.6); o.y = -(1 - e) * size * .55; break; case 'slide': o.a = clamp(u * 1.5); o.x = -(1 - e) * size * 1.1; break; case 'pop': o.a = clamp(u * 3); o.s = Math.max(.01, back(u)); break; case 'blur': o.a = u; o.b = (1 - e) * size * .28; break; case 'track': o.a = u; o.x = 0; o.tr = (1 - e); break; case 'type': o.a = u > 0 ? 1 : 0; break; case 'wipe': o.clip = e; break; case 'zoom': o.a = clamp(u * 1.6); o.s = .6 + .4 * e; break; default: return null; } return o;
}
/** 타이틀 하나를 그린다. T는 { t: 시작부터 흐른 초, left: 끝까지 남은 초, dur } */
export function drawText(g, P, W, H, k, T = { t: 1e9, left: 1e9, dur: 1 }) {
  const p = { ...TEXT, ...P }; const S = shape(g, p, W, k), pad = p.box ? p.pad * k : 0, cx = W / 2 + p.at[0] * k; let cy = H / 2 - p.at[1] * k; if (p.roll) cy = H + S.h / 2 - (H + S.h) * clamp(T.t / Math.max(.01, T.dur)) * p.roll;
  const x0 = p.al === 'l' ? cx : p.al === 'r' ? cx - S.wd : cx - S.wd / 2, y0 = cy - S.h / 2, inn = p.in !== 'none' && T.t < p.ind, ot = p.out !== 'none' && T.left < p.outd, kind = inn ? p.in : ot ? p.out : null, prog = inn ? clamp(T.t / Math.max(.001, p.ind)) : ot ? clamp(T.left / Math.max(.001, p.outd)) : 1, whole = kind && (p.unit === 'all' || kind === 'track' || kind === 'wipe') ? pose(kind, prog, p.size * k) : null; g.save();
  const enter = kind ? out3(prog) : 1, decoA = kind ? clamp(prog * 1.6) : 1;
  if (p.box) { g.save(); g.globalAlpha = p.boxop / 100 * (whole && whole.a < 1 ? whole.a : kind && !whole ? decoA : 1); g.fillStyle = p.boxc; const bw = (S.wd + pad * 2) * (kind === 'wipe' ? enter : 1); g.beginPath(); g.roundRect(x0 - pad, y0 - pad * .55, Math.max(0, bw), S.h + pad * 1.1, Math.min(p.round * k, (S.h + pad) / 2)); g.fill(); g.restore(); }
  if (p.deco === 'bar') { const w = Math.max(2, p.size * .09 * k); g.save(); g.globalAlpha = decoA; g.fillStyle = p.ac; const h = S.h * enter; g.beginPath(); g.roundRect(x0 - w * 4, y0 + (S.h - h) / 2, w, h, w / 2); g.fill(); g.restore(); }
  if (p.deco === 'under') { const h = Math.max(2, p.size * .055 * k), w = S.wd * enter; g.save(); g.globalAlpha = decoA; g.fillStyle = p.ac; g.beginPath(); g.roundRect(p.al === 'l' ? x0 : p.al === 'r' ? x0 + S.wd - w : x0 + (S.wd - w) / 2, y0 + S.h + h * .8, w, h, h / 2); g.fill(); g.restore(); }
  if (whole?.clip < 1) { g.beginPath(); g.rect(x0 - pad - p.size * k, y0 - p.size * k, (S.wd + pad * 2) * whole.clip + p.size * k, S.h + p.size * 2 * k); g.clip(); } if (whole) { g.translate(cx + whole.x, cy + whole.y); g.scale(whole.s, whole.s); g.translate(-cx, -cy); g.globalAlpha *= whole.a; if (whole.b > .3) g.filter = `blur(${whole.b.toFixed(1)}px)`; }
  const N = p.unit === 'line' ? S.L.length : S.L.reduce((n, l) => n + (p.unit === 'word' ? l.t.split(/\s+/).filter(Boolean).length : chars(l.t).filter(c => c.trim()).length), 0), lag = kind === 'type' ? .98 : .55; let idx = 0;
  const each = i => { if (!kind || whole) return null; const st = N > 1 ? i / (N - 1) * lag : 0; return kind === 'type' ? (prog >= (i + 1) / (N + 1) ? null : { a: 0, x: 0, y: 0, s: 1, b: 0 }) : pose(kind, clamp((prog - st) / (1 - lag)), p.size * k); };
  for (const l of S.L) {
    g.font = fontOf(p, l.size * k, l.w); const ls = (l.ls + (whole?.tr ? whole.tr * l.size * .45 : 0)) * k; g.letterSpacing = ls + 'px'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; const wd = whole?.tr ? g.measureText(l.t).width - ls : l.wd, lx = p.al === 'l' ? x0 : p.al === 'r' ? x0 + S.wd - wd : x0 + (S.wd - wd) / 2, base = y0 + l.y + l.h / 2 + l.asc / 2;
    const paint = (s, x) => { if (p.shop > 0) { g.save(); g.shadowColor = hex(p.shc, p.shop / 100); g.shadowBlur = p.shr * k; g.shadowOffsetX = Math.cos(p.sha * Math.PI / 180) * p.shd * k; g.shadowOffsetY = -Math.sin(p.sha * Math.PI / 180) * p.shd * k; g.fillStyle = l.c; g.fillText(s, x, base); g.restore(); } if (p.olw > 0) { g.strokeStyle = p.olc; g.lineWidth = p.olw * 2 * k * l.size / p.size; g.strokeText(s, x, base); } g.fillStyle = l.c; g.fillText(s, x, base); };
    if (!kind || whole) { paint(l.t, lx); continue; } const U = p.unit === 'line' ? [l.t] : p.unit === 'word' ? l.t.match(/\s*\S+/g) || [] : chars(l.t); let done = ''; const li = p.unit === 'line' ? idx++ : 0;
    for (const s of U) { const x = lx + (done ? g.measureText(done).width : 0); done += s; if (p.unit !== 'line' && !s.trim()) continue; const q = each(p.unit === 'line' ? li : idx++); if (!q) { paint(s, x); continue; } if (q.a <= 0) continue; const w = g.measureText(s).width; g.save(); g.globalAlpha *= q.a; g.translate(x + w / 2 + q.x, base - l.asc / 2 + q.y); g.scale(q.s, q.s); g.translate(-(x + w / 2), -(base - l.asc / 2)); if (q.b > .3) g.filter = `blur(${q.b.toFixed(1)}px)`; paint(s, x); g.restore(); }
  }
  g.restore(); return { x: x0 - pad, y: y0 - pad * .55, w: S.wd + pad * 2, h: S.h + pad * 1.1 };
}
/** 움직이지 않는 동안인지. 그렇다면 한 번 그린 것을 다시 쓴다 */
export const still = (P, T) => { const p = { ...TEXT, ...P }; return !p.roll && (p.in === 'none' || T.t >= p.ind) && (p.out === 'none' || T.left >= p.outd); };

/** 글자가 들어가는 생성기. u는 진행(0에서 1), t는 클립 시작부터의 초 */
export function drawGen(g, kind, p, W, H, k, { t, dur, abs, fd }) {
  const mid = () => { g.textAlign = 'center'; g.textBaseline = 'middle'; }; g.save();
  if (kind === 'counter') { const u = clamp(t / Math.max(.01, dur - fd / SEC)), x = p.from + (p.to - p.from) * u, s = x.toFixed(p.dec); mid(); g.font = fontOf(p, p.size * k); g.fillStyle = p.c; g.fillText(p.pre + (p.sep ? (+s).toLocaleString('ko-KR', { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec }) : s) + p.suf, W / 2, H / 2); }
  else if (kind === 'timecode') { const s = tc(abs, fd), z = p.size * k; mid(); g.font = `600 ${z}px "Pretendard Variable"`; g.fontVariantCaps = 'normal'; const w = g.measureText('00:00:00:00').width + z, x = W / 2 + p.at[0] * k, y = H / 2 - p.at[1] * k; g.fillStyle = hex(p.bg, .7); g.beginPath(); g.roundRect(x - w / 2, y - z * .8, w, z * 1.6, z * .25); g.fill(); g.fillStyle = p.c; const cw = g.measureText('0').width; g.textAlign = 'center'; [...s].forEach((c, i) => g.fillText(c, x + (i - 5) * cw, y)); }
  else if (kind === 'slate') { const left = Math.max(0, dur - t), n = Math.ceil(left), f = left - Math.floor(left), R = H * .32; g.fillStyle = p.bg; g.fillRect(0, 0, W, H); g.fillStyle = hex(p.c, .12); g.beginPath(); g.moveTo(W / 2, H / 2); g.arc(W / 2, H / 2, W, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - f)); g.fill(); g.strokeStyle = p.c; g.lineWidth = 3 * k; for (const r of [R, R * .86]) { g.beginPath(); g.arc(W / 2, H / 2, r, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.globalAlpha = .5; g.stroke(); g.globalAlpha = 1; mid(); g.font = `700 ${R * 1.05}px "Pretendard Variable"`; g.fillStyle = p.c; g.fillText(String(n), W / 2, H / 2 + R * .05); }
  else if (kind === 'place') { g.fillStyle = p.bg; g.fillRect(0, 0, W, H); g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3 * k; const m = 60 * k; g.strokeRect(m, m, W - m * 2, H - m * 2); g.beginPath(); g.moveTo(m, m); g.lineTo(W - m, H - m); g.moveTo(W - m, m); g.lineTo(m, H - m); g.stroke(); drawText(g, { t: p.t, size: 72, w: 600, shop: 0, wrap: 80, box: true, boxc: p.bg, boxop: 100, in: 'none', out: 'none' }, W, H, k); }
  g.restore();
}
/** 도형 하나 */
export function drawShape(g, p, W, H, k) {
  const w = p.w * k, h = p.h * k, x = -w / 2, y = -h / 2; g.save(); g.translate(W / 2 + p.at[0] * k, H / 2 - p.at[1] * k); g.rotate(-p.rot * Math.PI / 180); g.beginPath(); const poly = L => L.forEach((q, i) => i ? g.lineTo(q[0] * w / 2, q[1] * h / 2) : g.moveTo(q[0] * w / 2, q[1] * h / 2));
  switch (p.kind) { case 'oval': g.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); break; case 'line': g.roundRect(x, -Math.max(2, h * .02), w, Math.max(4, h * .04), h * .02); break; case 'arrow': poly([[-1, -.28], [.35, -.28], [.35, -1], [1, 0], [.35, 1], [.35, .28], [-1, .28]]); g.closePath(); break; case 'tri': poly([[0, -1], [1, 1], [-1, 1]]); g.closePath(); break; case 'star': poly(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? .42 : 1, a = i * Math.PI / 5 - Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; })); g.closePath(); break; case 'heart': { const s = Math.min(w, h) / 2; g.moveTo(0, s * .95); g.bezierCurveTo(-s * 1.6, -s * .1, -s * .95, -s * 1.25, 0, -s * .45); g.bezierCurveTo(s * .95, -s * 1.25, s * 1.6, -s * .1, 0, s * .95); break; } default: g.roundRect(x, y, w, h, Math.min(w, h) / 2 * p.round / 100); }
  g.fillStyle = p.c; g.fill(); if (p.line > 0) { g.strokeStyle = p.lc; g.lineWidth = p.line * k; g.lineJoin = 'round'; g.stroke(); } g.restore();
}
