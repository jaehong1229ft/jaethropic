// PSD 읽기와 쓰기. 파일 구조 해석은 오픈소스 ag-psd(MIT)에 맡기고, 여기서는 겹의 레이어로 바꾼다.

import { Raster } from './tiles.js';
import { Doc, makeLayer, makeMask, walk } from './doc.js';
import { adjustDefaults, hexToRgb, rgbToHex, HUE_RANGES, SEL_COLORS } from './adjust.js';
import { TEXT_DEFAULT, textQuad } from './vector.js';

const lib = () => { const a = globalThis.agPsd; if (!a) throw new Error('PSD 모듈을 불러오지 못했습니다.'); return a; };
const MODE = {
  'pass through': 'pass', normal: 'normal', dissolve: 'dissolve', darken: 'darken', multiply: 'multiply', 'color burn': 'colorBurn', 'linear burn': 'linearBurn', 'darker color': 'darkerColor',
  lighten: 'lighten', screen: 'screen', 'color dodge': 'colorDodge', 'linear dodge': 'linearDodge', 'lighter color': 'lighterColor', overlay: 'overlay', 'soft light': 'softLight', 'hard light': 'hardLight',
  'vivid light': 'vividLight', 'linear light': 'linearLight', 'pin light': 'pinLight', 'hard mix': 'hardMix', difference: 'difference', exclusion: 'exclusion', subtract: 'subtract', divide: 'divide',
  hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity',
};
const BACK = Object.fromEntries(Object.entries(MODE).map(([a, b]) => [b, a]));
const hex = c => !c ? '#000000' : 'r' in c ? rgbToHex([c.r, c.g, c.b]) : 'fr' in c ? rgbToHex([c.fr * 255, c.fg * 255, c.fb * 255]) : 'k' in c && !('c' in c) ? rgbToHex(Array(3).fill(255 - c.k * 2.55)) : '#808080';
const rgb = h => { const [r, g, b] = hexToRgb(h); return { r, g, b }; };
const px = v => typeof v === 'number' ? v : v?.value ?? 0, U = v => ({ units: 'Pixels', value: v });
const stops = g => {
  const o = g.opacityStops || [], c = g.colorStops || [], op = t => { if (!o.length) return 1; let a = o[0], b = o.at(-1); for (const s of o) { if (s.location <= t) a = s; } for (const s of [...o].reverse()) if (s.location >= t) b = s; return b.location > a.location ? a.opacity + (b.opacity - a.opacity) * (t - a.location) / (b.location - a.location) : a.opacity; };
  const all = c.map(s => [s.location, hex(s.color), op(s.location)]); return all.length ? all : [[0, '#000000'], [1, '#ffffff']];
};
const gradOut = (s, name) => ({ type: 'solid', name, smoothness: 1, colorStops: s.map(([t, c]) => ({ color: rgb(c), location: t, midpoint: .5 })), opacityStops: s.map(([t, , a = 1]) => ({ opacity: a, location: t, midpoint: .5 })) });

/* ---------- 조정 레이어 ---------- */
const LV = c => [c.shadowInput, c.midtoneInput, c.highlightInput, c.shadowOutput, c.highlightOutput], VL = v => ({ shadowInput: v[0], midtoneInput: v[1], highlightInput: v[2], shadowOutput: v[3], highlightOutput: v[4] });
const named = (n, a) => Array.isArray(a) ? a[n] : a?.[['rgb', 'red', 'green', 'blue'][n]];
function readAdj(a) {
  const P = (type, p) => ({ type, params: { ...adjustDefaults(type), ...p } }), bal = v => [v?.cyanRed || 0, v?.magentaGreen || 0, v?.yellowBlue || 0], hsl = v => [v?.hue || 0, v?.saturation || 0, v?.lightness || 0];
  switch (a.type) {
    case 'brightness/contrast': return P('brightness', { brightness: a.brightness || 0, contrast: a.contrast || 0, legacy: !!a.useLegacy });
    case 'levels': return P('levels', Object.fromEntries(['rgb', 'r', 'g', 'b'].map((k, i) => [k, named(i, a.channels || a) ? LV(named(i, a.channels || a)) : [0, 1, 255, 0, 255]])));
    case 'curves': return P('curves', Object.fromEntries(['rgb', 'r', 'g', 'b'].map((k, i) => [k, named(i, a.channels || a)?.length ? named(i, a.channels || a).map(p => [p.input, p.output]) : [[0, 0], [255, 255]]])));
    case 'exposure': return P('exposure', { ev: a.exposure || 0, offset: a.offset || 0, gamma: a.gamma || 1 });
    case 'vibrance': return P('vibrance', { vibrance: a.vibrance || 0, saturation: a.saturation || 0 });
    case 'hue/saturation': return P('hue', { ...Object.fromEntries(HUE_RANGES.map(([k]) => [k, hsl(a[k])])), colorize: !!a.colorize, ...(a.colorize && a.colorization ? { master: hsl(a.colorization) } : {}) });
    case 'color balance': { const [s, m, h] = [bal(a.shadows), bal(a.midtones), bal(a.highlights)]; return P('balance', { sr: s[0], sg: s[1], sb: s[2], mr: m[0], mg: m[1], mb: m[2], hr: h[0], hg: h[1], hb: h[2], keep: a.preserveLuminosity !== false }); }
    case 'black & white': return P('bw', { reds: a.reds ?? 40, yellows: a.yellows ?? 60, greens: a.greens ?? 40, cyans: a.cyans ?? 60, blues: a.blues ?? 20, magentas: a.magentas ?? 80, tint: !!a.useTint, ...(a.tintColor ? { tintColor: hex(a.tintColor) } : {}) });
    case 'photo filter': return P('photo', { color: hex(a.color), density: a.density ?? 25, keep: a.preserveLuminosity !== false });
    case 'channel mixer': { const q = c => [c?.red ?? 0, c?.green ?? 0, c?.blue ?? 0, c?.constant ?? 0], r = q(a.monochrome ? a.gray : a.red), g = q(a.green), b = q(a.blue); return P('mixer', { rr: r[0], rg: r[1], rb: r[2], rk: r[3], gr: g[0], gg: g[1], gb: g[2], gk: g[3], br: b[0], bg: b[1], bb: b[2], bk: b[3], mono: !!a.monochrome }); }
    case 'invert': return P('invert', {}); case 'posterize': return P('posterize', { levels: a.levels || 4 }); case 'threshold': return P('threshold', { level: a.level || 128 });
    case 'gradient map': return a.gradientType === 'noise' ? null : P('gradmap', { gradient: stops(a), reverse: !!a.reverse });
    case 'selective color': return P('selective', { ...Object.fromEntries(SEL_COLORS.map(([k]) => [k, [a[k]?.c || 0, a[k]?.m || 0, a[k]?.y || 0, a[k]?.k || 0]])), absolute: a.mode === 'absolute' });
  }
  return null;
}
function writeAdj({ type, params }) {
  const p = { ...adjustDefaults(type), ...params }, H = v => ({ hue: v[0], saturation: v[1], lightness: v[2] }), R = { reds: [315, 345, 15, 45], yellows: [15, 45, 75, 105], greens: [75, 105, 135, 165], cyans: [135, 165, 195, 225], blues: [195, 225, 255, 285], magentas: [255, 285, 315, 345] };
  switch (type) {
    case 'brightness': return { type: 'brightness/contrast', brightness: p.brightness, contrast: p.contrast, useLegacy: p.legacy, meanValue: 127, labColorOnly: false };
    case 'levels': return { type: 'levels', channels: [p.rgb, p.r, p.g, p.b].map(VL), rgb: VL(p.rgb), red: VL(p.r), green: VL(p.g), blue: VL(p.b) };
    case 'curves': { const c = [p.rgb, p.r, p.g, p.b].map(v => v.map(([i, o]) => ({ input: Math.round(i), output: Math.round(o) }))); return { type: 'curves', channels: c, rgb: c[0], red: c[1], green: c[2], blue: c[3] }; }
    case 'exposure': return { type: 'exposure', exposure: p.ev, offset: p.offset, gamma: p.gamma };
    case 'vibrance': return { type: 'vibrance', vibrance: p.vibrance, saturation: p.saturation };
    case 'hue': return { type: 'hue/saturation', colorize: p.colorize, colorization: H(p.colorize ? p.master : [0, 25, 0]), master: H(p.master), ...Object.fromEntries(Object.entries(R).map(([k, [a, b, c, d]]) => [k, { a, b, c, d, ...H(p[k]) }])) };
    case 'balance': { const q = (a, b, c) => ({ cyanRed: a, magentaGreen: b, yellowBlue: c }); return { type: 'color balance', shadows: q(p.sr, p.sg, p.sb), midtones: q(p.mr, p.mg, p.mb), highlights: q(p.hr, p.hg, p.hb), preserveLuminosity: p.keep }; }
    case 'bw': return { type: 'black & white', reds: p.reds, yellows: p.yellows, greens: p.greens, cyans: p.cyans, blues: p.blues, magentas: p.magentas, useTint: p.tint, tintColor: rgb(p.tintColor), presetKind: 1, presetFileName: '' };
    case 'photo': return { type: 'photo filter', color: rgb(p.color), density: p.density, preserveLuminosity: p.keep };
    case 'mixer': { const q = (r, g, b, k) => ({ red: r, green: g, blue: b, constant: k }), r = q(p.rr, p.rg, p.rb, p.rk); return { type: 'channel mixer', monochrome: p.mono, red: r, green: q(p.gr, p.gg, p.gb, p.gk), blue: q(p.br, p.bg, p.bb, p.bk), gray: r }; }
    case 'invert': return { type: 'invert' }; case 'posterize': return { type: 'posterize', levels: p.levels }; case 'threshold': return { type: 'threshold', level: p.level };
    case 'gradmap': return { type: 'gradient map', gradientType: 'solid', dither: false, reverse: p.reverse, name: 'Gyeop', smoothness: 1, colorStops: p.gradient.map(([t, c]) => ({ color: rgb(c), location: t, midpoint: .5 })), opacityStops: [{ opacity: 1, location: 0, midpoint: .5 }, { opacity: 1, location: 1, midpoint: .5 }] };
    case 'selective': return { type: 'selective color', mode: p.absolute ? 'absolute' : 'relative', ...Object.fromEntries(SEL_COLORS.map(([k]) => [k, { c: p[k][0], m: p[k][1], y: p[k][2], k: p[k][3] }])) };
  }
  return null;                            // '빛과 색'은 PSD에 같은 조정이 없다
}

/* ---------- 효과 ---------- */
function readFx(e) {
  if (!e || e.disabled) return null; const out = [], on = f => f && f.enabled !== false && f.present !== false, m = f => MODE[f.blendMode] || 'normal', ang = f => f.useGlobalLight && f.angle == null ? 120 : f.angle ?? 120;
  for (const f of e.dropShadow || []) if (on(f)) out.push({ type: 'shadow', on: true, color: hex(f.color), op: f.opacity ?? .75, mode: m(f), angle: ang(f), dist: px(f.distance), size: px(f.size), spread: px(f.choke) / 100 });
  for (const f of e.innerShadow || []) if (on(f)) out.push({ type: 'innerShadow', on: true, color: hex(f.color), op: f.opacity ?? .75, mode: m(f), angle: ang(f), dist: px(f.distance), size: px(f.size), spread: px(f.choke) / 100 });
  if (on(e.outerGlow)) out.push({ type: 'glow', on: true, color: hex(e.outerGlow.color), op: e.outerGlow.opacity ?? .75, mode: m(e.outerGlow), size: px(e.outerGlow.size), spread: px(e.outerGlow.choke) / 100 });
  if (on(e.innerGlow)) out.push({ type: 'innerGlow', on: true, color: hex(e.innerGlow.color), op: e.innerGlow.opacity ?? .75, mode: m(e.innerGlow), size: px(e.innerGlow.size), spread: px(e.innerGlow.choke) / 100, from: e.innerGlow.source === 'center' ? 'center' : 'edge' });
  for (const f of e.solidFill || []) if (on(f)) out.push({ type: 'overlay', on: true, color: hex(f.color), op: f.opacity ?? 1, mode: m(f) });
  for (const f of e.gradientOverlay || []) if (on(f) && f.gradient?.type !== 'noise') out.push({ type: 'gradient', on: true, stops: stops(f.gradient || {}), op: f.opacity ?? 1, mode: m(f), angle: f.angle ?? 90, scale: (f.scale ?? 100) / 100, reverse: !!f.reverse, style: { linear: 'linear', radial: 'radial', angle: 'angle', reflected: 'reflected', diamond: 'diamond' }[f.type] || 'linear' });
  if (on(e.bevel)) out.push({ type: 'bevel', on: true, size: px(e.bevel.size), depth: (e.bevel.strength ?? 100) / 100, angle: ang(e.bevel), altitude: e.bevel.altitude ?? 30, hi: hex(e.bevel.highlightColor), hiOp: e.bevel.highlightOpacity ?? .75, sh: hex(e.bevel.shadowColor), shOp: e.bevel.shadowOpacity ?? .75 });
  for (const f of e.stroke || []) if (on(f) && (f.fillType || 'color') === 'color') out.push({ type: 'stroke', on: true, color: hex(f.color), op: f.opacity ?? 1, mode: m(f), size: px(f.size), pos: { inside: 'in', center: 'mid' }[f.position] || 'out' });
  return out.length ? out : null;
}
function writeFx(fx) {
  const e = {}, base = f => ({ present: true, showInDialog: true, enabled: f.on !== false, blendMode: BACK[f.mode || 'normal'], opacity: f.op ?? 1 }), sh = f => ({ ...base(f), color: rgb(f.color), angle: f.angle ?? 120, distance: U(f.dist || 0), size: U(f.size || 0), choke: U((f.spread || 0) * 100), useGlobalLight: false, antialiased: false, layerConceals: true });
  for (const f of fx) switch (f.type) {
    case 'shadow': (e.dropShadow ||= []).push(sh(f)); break; case 'innerShadow': (e.innerShadow ||= []).push(sh(f)); break;
    case 'glow': e.outerGlow = { ...base(f), color: rgb(f.color), size: U(f.size), choke: U((f.spread || 0) * 100), technique: 'softer' }; break;
    case 'innerGlow': e.innerGlow = { ...base(f), color: rgb(f.color), size: U(f.size), choke: U((f.spread || 0) * 100), technique: 'softer', source: f.from === 'center' ? 'center' : 'edge' }; break;
    case 'overlay': (e.solidFill ||= []).push({ ...base(f), color: rgb(f.color) }); break;
    case 'gradient': (e.gradientOverlay ||= []).push({ ...base(f), type: f.style || 'linear', angle: f.angle ?? 90, scale: (f.scale ?? 1) * 100, reverse: !!f.reverse, align: true, gradient: gradOut(f.stops, 'Gyeop') }); break;
    case 'bevel': e.bevel = { present: true, showInDialog: true, enabled: f.on !== false, size: U(f.size), strength: (f.depth ?? 1) * 100, angle: f.angle ?? 120, altitude: f.altitude ?? 30, highlightBlendMode: 'screen', shadowBlendMode: 'multiply', highlightColor: rgb(f.hi || '#ffffff'), shadowColor: rgb(f.sh || '#000000'), highlightOpacity: f.hiOp ?? .75, shadowOpacity: f.shOp ?? .75, style: 'inner bevel', technique: 'smooth', direction: 'up', soften: U(0), useGlobalLight: false }; break;
    case 'stroke': (e.stroke ||= []).push({ ...base(f), color: rgb(f.color), size: U(f.size), position: { in: 'inside', mid: 'center' }[f.pos] || 'outside', fillType: 'color', overprint: false }); break;
  }
  return e;
}

/* ---------- 글자 ---------- */
function readText(t, L) {
  const s = { ...t.style, ...(t.styleRuns?.[0]?.style || {}) }, T = t.transform || [1, 0, 0, 1, 0, 0], just = { ...t.paragraphStyle, ...(t.paragraphStyleRuns?.[0]?.style || {}) }.justification || 'left';
  const name = s.font?.name || '', k = Math.hypot(T[0], T[1]) || 1, size = (s.fontSize || 24) * k, bold = s.fauxBold || /bold|heavy|black/i.test(name) ? 700 : /medium/i.test(name) ? 500 : /light/i.test(name) ? 300 : 400, b = t.shapeType === 'box' && t.boxBounds;
  const v = { ...TEXT_DEFAULT, str: t.text.replace(/\r\n?|\u0003/g, '\n').replace(/\n$/, ''), font: name.replace(/-(Regular|Bold|Medium|Light|Black|Heavy|Thin|SemiBold|ExtraBold|ExtraLight|Roman|Italic)+$/i, '') || TEXT_DEFAULT.font, weight: bold, italic: !!s.fauxItalic || /italic|oblique/i.test(name), size, lead: s.autoLeading === false && s.leading ? s.leading * k / size : 1.2, track: s.tracking || 0, align: just.startsWith('justify') ? 'justify' : just, color: hex(s.fillColor), under: !!s.underline, strike: !!s.strikethrough, m: [T[0] / k, T[1] / k, T[2] / k, T[3] / k], dir: t.orientation === 'vertical' ? 'v' : 'h', box: b ? { w: (b[2] - b[0]) * k, h: (b[3] - b[1]) * k } : null };
  v.x = T[4] + (b ? b[0] * k : 0) - L.x; v.y = T[5] + (b ? b[1] * k : 0) - L.y; return v;
}
function writeText(L) {
  const t = L.text, k = t.sx || 1, font = t.font.replace(/ Variable$/, '').replace(/\s+/g, ''), w = t.weight >= 800 ? 'ExtraBold' : t.weight >= 700 ? 'Bold' : t.weight >= 600 ? 'SemiBold' : t.weight >= 500 ? 'Medium' : t.weight < 350 ? 'Light' : 'Regular';
  return { text: t.str, transform: [t.m[0] * k, t.m[1] * k, t.m[2], t.m[3], t.x + L.x, t.y + L.y], antiAlias: 'smooth', orientation: t.dir === 'v' ? 'vertical' : 'horizontal', ...(t.box ? { shapeType: 'box', boxBounds: [0, 0, t.box.w, t.box.h] } : { shapeType: 'point' }), style: { font: { name: `${font}-${w}` }, fontSize: t.size, autoLeading: false, leading: t.size * t.lead, tracking: t.track, fillColor: rgb(t.color), underline: t.under, strikethrough: t.strike, fauxItalic: t.italic }, paragraphStyle: { justification: t.align === 'justify' ? 'justify-left' : t.align } };
}

/* ---------- 문서 ---------- */
export function readPsd(bytes, name) {
  const P = lib().readPsd(bytes, { useImageData: true, skipThumbnail: true, logMissingFeatures: false }), notes = new Set();
  if (P.colorMode != null && P.colorMode !== 3 && P.colorMode !== 1) notes.add('RGB가 아닌 색상 모드라 색이 조금 다르게 보일 수 있습니다.');
  const img = (d, ch = 4) => { if (!d) return null; const { width: w, height: h } = d; let a = d.data; if (!(a instanceof Uint8ClampedArray)) { const o = new Uint8ClampedArray(a.length), k = a instanceof Uint16Array ? 255 / 65535 : a instanceof Float32Array ? 255 : 1; for (let i = 0; i < o.length; i++) o[i] = a[i] * k; a = o; } if (ch === 1) { const o = new Uint8ClampedArray(w * h); for (let i = 0; i < o.length; i++) o[i] = a[i * 4]; a = o; } return Raster.fromData(a, w, h, ch); };
  const conv = p => {
    let mask = null;
    if (p.mask?.imageData) { const m = p.mask, r = img(m.imageData, 1), q = new Raster(1, m.defaultColor ?? 0).withRegion(0, 0, m.imageData.width, m.imageData.height, r.read(0, 0, m.imageData.width, m.imageData.height)); mask = { ...makeMask(q, (m.left || 0) + (m.positionRelativeToLayer ? p.left || 0 : 0), (m.top || 0) + (m.positionRelativeToLayer ? p.top || 0 : 0)), on: !m.disabled, ...(m.userMaskDensity != null ? { density: m.userMaskDensity } : {}) }; }
    const c = { name: p.name || '레이어', vis: !p.hidden, op: p.opacity ?? 1, fill: p.fillOpacity ?? 1, mode: MODE[p.blendMode] || 'normal', clip: !!p.clipping, mask, fx: readFx(p.effects), lock: { all: false, px: !!p.protected?.composite, alpha: !!(p.transparencyProtected || p.protected?.transparency), pos: !!p.protected?.position } };
    if (p.children) return makeLayer('group', { ...c, kids: p.children.map(conv).filter(Boolean), open: p.opened !== false });
    if (c.mode === 'pass') c.mode = 'normal';
    if (p.adjustment) { const adj = readAdj(p.adjustment); if (!adj) { notes.add(`조정 '${p.adjustment.type}'은 지원하지 않아 뺐습니다.`); return null; } return makeLayer('adjust', { ...c, adj }); }
    const f = p.vectorFill, r = img(p.imageData);
    if (f?.type === 'color' && (!r || !p.vectorMask)) return makeLayer('fill', { ...c, fillDef: { kind: 'solid', color: hex(f.color) } });
    const l = { ...c, x: p.left || 0, y: p.top || 0, r: r || new Raster(4) };
    if (p.text?.text && !p.text.warp?.style?.match(/arc|flag|wave|bulge|fish|rise|squeeze|twist|inflate|shell/)) return makeLayer('text', { ...l, text: readText(p.text, l), stale: true });
    if (p.placedLayer) notes.add('스마트 오브젝트는 보이는 그림으로 가져왔습니다.');
    return makeLayer('raster', l);
  };
  let layers = (P.children || []).map(conv).filter(Boolean);
  if (!layers.length) layers = [makeLayer('raster', { name: '배경', r: img(P.imageData) || new Raster(4) })];
  return { doc: new Doc({ name, w: P.width, h: P.height, dpi: Math.round(P.imageResources?.resolutionInfo?.horizontalResolution || 72), layers }), notes: [...notes] };
}

export function writePsd(doc, comp) {
  const s = doc.state, notes = new Set();
  const pix = (r, x, y) => { const b = r.bounds(); return b ? { left: b.x + x, top: b.y + y, right: b.x + x + b.w, bottom: b.y + y + b.h, imageData: { width: b.w, height: b.h, data: r.read(b.x, b.y, b.w, b.h) } } : {}; };
  const conv = L => {
    const o = { name: L.name, hidden: !L.vis, opacity: L.op, blendMode: BACK[L.mode] || 'normal', clipping: !!L.clip, transparencyProtected: !!L.lock.alpha, protected: { transparency: !!L.lock.alpha, composite: !!L.lock.px, position: !!L.lock.pos } };
    if (L.fill < 1) o.fillOpacity = L.fill; if (L.fx?.length) o.effects = writeFx(L.fx);
    if (L.mask) { const m = L.mask, b = m.r.fill ? { x: -m.x, y: -m.y, w: s.w, h: s.h } : m.r.bounds() || { x: 0, y: 0, w: 1, h: 1 }, g = m.r.read(b.x, b.y, b.w, b.h), d = new Uint8ClampedArray(g.length * 4); for (let i = 0; i < g.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g[i]; d[i * 4 + 3] = 255; } o.mask = { left: b.x + m.x, top: b.y + m.y, right: b.x + m.x + b.w, bottom: b.y + m.y + b.h, defaultColor: m.r.fill, disabled: !m.on, imageData: { width: b.w, height: b.h, data: d }, ...(m.density != null ? { userMaskDensity: m.density } : {}) }; }
    if (L.type === 'group') return { ...o, opened: L.open, children: L.kids.map(conv).filter(Boolean) };
    if (L.type === 'adjust') { const a = writeAdj(L.adj); if (!a) { notes.add(`'${L.name}' 조정은 PSD에 같은 기능이 없어 뺐습니다. 합쳐진 미리보기에는 들어 있습니다.`); return null; } return { ...o, adjustment: a }; }
    if (L.type === 'fill') { if (L.fillDef.kind === 'solid') return { ...o, vectorFill: { type: 'color', color: rgb(L.fillDef.color) } }; const d = comp.pixels([{ ...L, vis: true, op: 1, fill: 1, mode: 'normal', clip: false, mask: null, fx: null }], { x: 0, y: 0, w: s.w, h: s.h }); return { ...o, left: 0, top: 0, right: s.w, bottom: s.h, imageData: { width: s.w, height: s.h, data: d.data } }; }
    if (L.type === 'smart') { const b = comp.bounds(L), d = b && comp.pixels([{ ...L, vis: true, op: 1, fill: 1, mode: 'normal', clip: false, mask: null, fx: null }], b); return d ? { ...o, left: b.x, top: b.y, right: b.x + b.w, bottom: b.y + b.h, imageData: { width: b.w, height: b.h, data: d.data } } : o; }
    return { ...o, ...pix(L.r, L.x, L.y), ...(L.type === 'text' && !L.text.warp ? { text: writeText(L) } : {}) };
  };
  const flat = comp.pixels(s.layers, { x: 0, y: 0, w: s.w, h: s.h });
  const psd = { width: s.w, height: s.h, children: s.layers.map(conv).filter(Boolean), imageData: { width: s.w, height: s.h, data: flat.data }, imageResources: { resolutionInfo: { horizontalResolution: s.dpi, horizontalResolutionUnit: 'PPI', widthUnit: 'Centimeters', verticalResolution: s.dpi, verticalResolutionUnit: 'PPI', heightUnit: 'Centimeters' } } };
  const hasText = [...walk(s.layers)].some(e => e.layer.type === 'text');
  return { bytes: new Uint8Array(lib().writePsd(psd, { invalidateTextLayers: hasText, noBackground: true })), notes: [...notes] };
}
export { textQuad };
