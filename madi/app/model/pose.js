// 클립의 자리: 화면에 맞추기, 자르기, 모서리 옮기기, 크기와 회전. 그리기(render.js)와 뷰어의 손잡이가 같은 계산을 쓴다.
// 좌표는 프로젝트의 화소 단위이고 화면 가운데가 (0, 0), 위쪽이 +다.

import { val } from './keys.js';

export const mat = {
  id: () => [1, 0, 0, 0, 1, 0, 0, 0, 1], mul: (a, b) => { const r = new Array(9); for (let c = 0; c < 3; c++) for (let i = 0; i < 3; i++) r[c * 3 + i] = a[i] * b[c * 3] + a[3 + i] * b[c * 3 + 1] + a[6 + i] * b[c * 3 + 2]; return r; }, chain: (...L) => L.reduce(mat.mul),
  move: (x, y) => [1, 0, 0, 0, 1, 0, x, y, 1], scale: (x, y = x) => [x, 0, 0, 0, y, 0, 0, 0, 1], rot: d => { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [c, s, 0, -s, c, 0, 0, 0, 1]; },
  inv: m => { const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C; if (Math.abs(D) < 1e-12) return null; return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(x => x / D); },
  at: (m, x, y) => { const w = m[2] * x + m[5] * y + m[8]; return [(m[0] * x + m[3] * y + m[6]) / w, (m[1] * x + m[4] * y + m[7]) / w]; },
  /** 네모 (0,0)-(1,1)의 네 귀퉁이를 q로 보내는 행렬. q는 왼아래, 오른아래, 오른위, 왼위 */
  quad: q => { const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, D = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (dx3 * dy2 - dx2 * dy3) / D, h = (dx1 * dy3 - dx3 * dy1) / D; return [x1 - x0 + g * x1, y1 - y0 + g * y1, g, x3 - x0 + h * x3, y3 - y0 + h * y3, h, x0, y0, 1]; },
};

/** 클립 화면 설정(it.x)의 처음 값 */
export const POSE = { pos: [0, 0], scale: 100, sx: 100, sy: 100, rot: 0, anchor: [0, 0], op: 100, blend: 'normal', crop: 'trim', cl: 0, cr: 0, ct: 0, cb: 0, ken: null, corners: [0, 0, 0, 0, 0, 0, 0, 0], conform: 'fit' };
/** 시각 t의 화면 설정 */
export const poseAt = (it, t) => { const x = it.x, o = { ...POSE }; if (x) for (const k in x) o[k] = val(x[k], t, POSE[k]); return o; };
/** 원본(cw×ch)을 프로젝트(W×H)에 맞춘 크기 */
export const conform = (kind, cw, ch, W, H) => { const s = kind === 'none' ? 1 : kind === 'fill' ? Math.max(W / cw, H / ch) : Math.min(W / cw, H / ch); return [cw * s, ch * s]; };
const ease = u => u * u * (3 - 2 * u);
/** 켄 번스 효과의 처음 값. 전체에서 시작해 조금 다가간다. 값은 [가운데 x, 가운데 y, 너비] */
export const kenDefault = (dw, dh, W, H) => { const w = Math.min(dw, dh * W / H); return { a: [0, 0, w], b: [0, 0, w * .82] }; };

/** 클립의 원본 자리를 화면 자리로 보내는 행렬 M과, 보이는 네모 crop [왼, 아래, 오른, 위] */
export function place(it, t, cw, ch, W, H, P = poseAt(it, t)) {
  const [dw, dh] = conform(P.conform, cw, ch, W, H); let box = [-dw / 2, -dh / 2, dw / 2, dh / 2], C = null;
  if (P.crop === 'ken') { const K = P.ken || kenDefault(dw, dh, W, H), u = ease(Math.min(1, Math.max(0, (t - it.start) / Math.max(1, it.dur - 1)))), r = K.a.map((x, i) => x + (K.b[i] - x) * u), s = W / Math.max(1, r[2]); C = mat.mul(mat.scale(s), mat.move(-r[0], -r[1])); const h = r[2] * H / W; box = [Math.max(box[0], r[0] - r[2] / 2), Math.max(box[1], r[1] - h / 2), Math.min(box[2], r[0] + r[2] / 2), Math.min(box[3], r[1] + h / 2)]; }
  else if (P.cl || P.cr || P.ct || P.cb) { box = [box[0] + P.cl, box[1] + P.cb, box[2] - P.cr, box[3] - P.ct]; if (P.crop === 'crop') { const w = Math.max(1, box[2] - box[0]), h = Math.max(1, box[3] - box[1]), s = Math.max(W / w, H / h); C = mat.mul(mat.scale(s), mat.move(-(box[0] + box[2]) / 2, -(box[1] + box[3]) / 2)); } }
  let M = mat.chain(mat.move(P.pos[0] + P.anchor[0], P.pos[1] + P.anchor[1]), mat.rot(P.rot), mat.scale(P.scale * P.sx / 1e4, P.scale * P.sy / 1e4), mat.move(-P.anchor[0], -P.anchor[1])); const c = P.corners;
  if (c.some(x => x)) { const [a, b] = [dw / 2, dh / 2]; M = mat.chain(M, mat.quad([[-a + c[0], -b + c[1]], [a + c[2], -b + c[3]], [a + c[4], b + c[5]], [-a + c[6], b + c[7]]]), mat.move(.5, .5), mat.scale(1 / dw, 1 / dh)); }
  if (C) M = mat.mul(M, C); return { M, box, dw, dh, P };
}
/** 화면에 보이는 네 귀퉁이(왼아래, 오른아래, 오른위, 왼위) */
export const corners = ({ M, box }) => [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map(p => mat.at(M, ...p));
/** 점 q가 네 귀퉁이 안에 있는지 */
export const inside = (Q, [x, y]) => { let s = 0; for (let i = 0; i < 4; i++) { const [a, b] = [Q[i], Q[(i + 1) % 4]], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (c) { if (s && Math.sign(c) !== s) return false; s = Math.sign(c); } } return true; };
