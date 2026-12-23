// 여러 부품을 함께 쓰는 명령: 자유 변형, 배경 지우기, 붙여넣기, 연습용 그림.

import { def } from './commands.js';
import { Raster } from './engine/tiles.js';
import { Doc, makeLayer } from './engine/doc.js';
import { mainSubject } from './engine/subject.js';
import * as S from './engine/select.js';
import * as V from './engine/vector.js';
import * as LY from './layers.js';
import { Transform } from './ui/tools/move.js';
import { openBytes, openMany, newDoc } from './files.js';

const err = m => Object.assign(new Error(m), { soft: true });

def('edit.freeTransform', '자유 변형', '', c => { c.app.enter(new Transform(c.app)); }, { ai: false });
def('edit.freeWarp', '휘기', '', c => { c.app.enter(new Transform(c.app, { warp: true })); }, { ai: false });

def('layer.cutout', '배경 지우기', 'layer:layer; soft:num=0 가장자리 흐림(px)', async (c, p) => {
  const L = c.free(c.one(p)); if (!LY.hasPixels(L)) throw err('사진이 있는 레이어를 고르세요.'); c.app.busy('주인공 찾는 중');
  try {
    const o = await mainSubject(c.image(L)); if (!o) throw err('주인공을 찾지 못했습니다. 물체 선택(W)으로 고른 뒤 마스크를 더해 보세요.'); let s = S.selFrom(o.d, o.w, o.h, o.x, o.y); if (p.soft > 0) s = S.feather(s, +p.soft, c.s.w, c.s.h);
    c.commit('배경 지우기', { layers: c.app.mapLayers(c.s.layers, l => l.id === L.id ? { ...l, mask: LY.maskFromSel(s) } : l), active: [L.id], target: 'mask', sel: null }); return { layer: L.id, found: o.name, note: '마스크로 가렸을 뿐이라 언제든 되살릴 수 있습니다.' };
  } finally { c.app.busy(null); }
}, { hint: '사진의 주인공만 남기고 배경을 마스크로 가린다' });

/** ⌘V: 문서가 없으면 새 문서로 연다 */
def('app.paste', '붙여넣기', '', async c => {
  const { app } = c; if (app.doc) return app.run('edit.paste', {}); const k = await app.readClip(); if (!k) throw err('클립보드에 그림이 없습니다.');
  if (k.files) await openMany(app, k.files.map(x => x.path)); else if (k.png) await openBytes(app, k.png, '붙인 그림.png');
  else { newDoc(app, { w: k.size.w, h: k.size.h, name: '붙인 그림', fill: null }); return app.run('edit.paste', { place: true }); }
}, { ai: false, doc: false });

/* ---------- 연습용 그림: 코드로 그린 풍경. 겹마다 따로 고쳐 볼 수 있다 ---------- */
const W = 1600, H = 1070;
/** 언덕 능선. 여러 물결을 더해 만든다 */
const ridge = (x, base, waves) => base + waves.reduce((y, [a, l, p]) => y + Math.sin(x / l + p) * a, 0);
function sheet(draw) { const c = new OffscreenCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); draw(g); return Raster.fromData(g.getImageData(0, 0, W, H).data, W, H); }
const grad = (g, x0, y0, x1, y1, stops) => { const q = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([t, c]) => q.addColorStop(t, c)); return q; };
function hill(g, top, base, waves, stops) { g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W + 6; x += 6) g.lineTo(x, ridge(x, base, waves)); g.lineTo(W + 6, H); g.closePath(); g.fillStyle = grad(g, 0, top, 0, H, stops); g.fill(); }
/** 종이처럼 보이게 하는 고운 결 */
function grain(r, amount, seed) { let s = seed; const d = r.read(0, 0, W, H); for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; const n = ((s >>> 8 & 255) / 255 - .5) * amount; d[i] += n; d[i + 1] += n; d[i + 2] += n; } return Raster.fromData(d, W, H); }
function tree(g, x, y, k, a, b) { g.fillStyle = a; g.fillRect(x - 2.2 * k, y - 8 * k, 4.4 * k, 12 * k); g.fillStyle = grad(g, x - 16 * k, 0, x + 16 * k, 0, [[0, b[0]], [1, b[1]]]); g.beginPath(); g.moveTo(x, y - 62 * k); g.bezierCurveTo(x + 15 * k, y - 38 * k, x + 17 * k, y - 8 * k, x, y - 6 * k); g.bezierCurveTo(x - 17 * k, y - 8 * k, x - 15 * k, y - 38 * k, x, y - 62 * k); g.fill(); }
const cloud = (g, x, y, k, c) => { g.fillStyle = c; g.beginPath(); for (const [a, b, r] of [[0, 0, 34], [44, -20, 46], [98, -8, 38], [138, 6, 26], [-34, 10, 22]]) { g.moveTo(x + (a + r) * k, y + b * k); g.arc(x + a * k, y + b * k, r * k, 0, 7); } g.rect(x - 42 * k, y + 2 * k, 190 * k, 30 * k); g.fill(); };
export function sampleDoc(ops) {
  const sky = grain(sheet(g => { g.fillStyle = grad(g, 0, 0, 0, H * .72, [[0, '#a9c4e8'], [.55, '#d5dff0'], [1, '#fbe6d6']]); g.fillRect(0, 0, W, H); }), 5, 7),
    far = grain(sheet(g => { hill(g, 470, 560, [[46, 210, .4], [16, 74, 1.3], [5, 27, 0]], [[0, '#b6c6dc'], [.4, '#cfd8e2'], [1, '#e4e3e4']]); }), 5, 11),
    mid = grain(sheet(g => { const w = [[38, 260, 2.2], [14, 88, .6], [4, 31, 1]]; hill(g, 600, 690, w, [[0, '#a5c9bd'], [.5, '#c3dbca'], [1, '#d7e6d3']]); for (const [x, k] of [[212, 1], [262, .78], [301, .92], [1120, .86], [1168, 1.06], [1230, .8]]) tree(g, x, ridge(x, 690, w) + 6, k, '#8a7f86', ['#7fb0a4', '#93c0b0']); }), 5, 13),
    near = grain(sheet(g => { const w = [[52, 340, 4.1], [12, 101, 2], [4, 37, 3]]; hill(g, 760, 850, w, [[0, '#7fae9f'], [.55, '#94bfa6'], [1, '#b5d3ad']]); for (let i = 0; i < 260; i++) { const x = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 * W, k = Math.abs(Math.sin(i * 78.233) * 12543.123) % 1, y = ridge(x, 850, w) + 22 + k * 190, r = .9 + k * 2.3; g.fillStyle = ['#fbf3ec', '#f6cfd5', '#f8e3b0', '#d9d3f2'][i % 4]; g.beginPath(); g.arc(x, y, r * 1.6, 0, 7); g.fill(); } }), 6, 17),
    balloon = grain(sheet(g => { const x = 560, y = 330, R = 118, cols = ['#f3b8bd', '#fbe9dc', '#f3b8bd', '#fbe9dc', '#f3b8bd']; g.save(); g.beginPath(); g.moveTo(x - 30, y + 168); g.bezierCurveTo(x - 58, y + 118, x - R, y + 74, x - R, y); g.arc(x, y, R, Math.PI, 0); g.bezierCurveTo(x + R, y + 74, x + 58, y + 118, x + 30, y + 168); g.closePath(); g.clip(); cols.forEach((c, i) => { g.fillStyle = c; const a = [-R, -R * .62, -R * .22, R * .22, R * .62, R][i], b = [-R, -R * .62, -R * .22, R * .22, R * .62, R][i + 1]; g.beginPath(); g.moveTo(x, y - R); g.bezierCurveTo(x + a * 1.25, y - R * .7, x + a * 1.1, y + 70, x + a * .27, y + 170); g.lineTo(x + b * .27, y + 170); g.bezierCurveTo(x + b * 1.1, y + 70, x + b * 1.25, y - R * .7, x, y - R); g.fill(); }); const q = g.createRadialGradient(x - 42, y - 52, 8, x, y + 10, R * 1.5); q.addColorStop(0, 'rgba(255,255,255,.5)'); q.addColorStop(.5, 'rgba(255,255,255,0)'); q.addColorStop(1, 'rgba(120,70,96,.34)'); g.fillStyle = q; g.fillRect(x - R - 4, y - R - 4, R * 2 + 8, 300); g.restore(); g.strokeStyle = '#a08d92'; g.lineWidth = 2; for (const a of [-1, -.34, .34, 1]) { g.beginPath(); g.moveTo(x + a * 28, y + 167); g.lineTo(x + a * 19, y + 206); g.stroke(); } g.fillStyle = grad(g, x - 22, 0, x + 22, 0, [[0, '#c99f7c'], [1, '#a97f62']]); g.beginPath(); g.roundRect(x - 22, y + 204, 44, 32, [3, 3, 9, 9]); g.fill(); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x - 22, y + 204, 44, 5); }), 5, 19),
    clouds = sheet(g => { g.filter = 'blur(1.4px)'; cloud(g, 860, 214, 1.18, 'rgba(255,255,255,.93)'); cloud(g, 1290, 330, .8, 'rgba(255,255,255,.82)'); cloud(g, 150, 178, .74, 'rgba(255,255,255,.8)'); });
  const px = (name, r, o = {}) => makeLayer('raster', { name, r, ...o }), sun = makeLayer('shape', { name: '해', shape: { geo: { kind: 'ellipse', x: 1078, y: 214, w: 188, h: 188 }, paths: [], fill: { kind: 'solid', color: '#f9cfae' }, stroke: null, rule: 'nonzero' }, fx: [{ type: 'glow', on: true, mode: 'screen', color: '#fff0dc', op: .8, size: 90, spread: .1 }] }), text = makeLayer('text', { name: '느린 오후', text: { ...V.TEXT_DEFAULT, str: '느린 오후', size: 92, weight: 700, color: '#fffdf9', track: 20, align: 'left', m: [1, 0, 0, 1], x: 0, y: 0 }, x: 118, y: 968 });
  sun.shape.paths = V.geoPath(sun.shape.geo); const D = { w: W, h: H }, d = new Doc({ name: '연습용 그림', w: W, h: H, dpi: 144, layers: [px('하늘', sky), LY.rebuild(sun, ops, D), px('먼 산', far), px('구름', clouds), px('언덕', mid), px('열기구', balloon), px('꽃밭', near), LY.rebuild(text, ops, D)] }); d.history[0].label = '연습용 그림'; d.savedState = d.state; return d;
}
def('app.sample', '연습용 그림 열기', '', c => { const d = sampleDoc(c.app.ops); d.state.active = [d.state.layers[5].id]; c.app.atHome = false; c.app.add(d); c.app.emit('shell'); }, { ai: false, doc: false });
