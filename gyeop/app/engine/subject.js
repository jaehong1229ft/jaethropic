// 물체 고르기. 구글 MediaPipe(Apache-2.0)의 작은 인식 모델을 이 컴퓨터 안에서 돌린다. 사진은 밖으로 나가지 않는다.
// 모델이 낸 거친 마스크는 사진의 윤곽에 맞춰 다시 다듬는다.

import { guidedRefine, distanceTo } from './select.js';

const DIR = '/app/vendor/vision/';
let lib, touch, classes;
const wasm = { wasmLoaderPath: DIR + 'vision_wasm_internal.js', wasmBinaryPath: DIR + 'vision_wasm_internal.wasm' };
async function load(kind) {
  const { InteractiveSegmenter, ImageSegmenter } = await (lib ||= import(DIR + 'vision_bundle.mjs')), base = m => ({ baseOptions: { modelAssetPath: DIR + m, delegate: 'CPU' } });
  try {
    if (kind === 'touch') return await (touch ||= InteractiveSegmenter.createFromOptions(wasm, { ...base('magic_touch.tflite'), outputConfidenceMasks: true, outputCategoryMask: false }));
    return await (classes ||= ImageSegmenter.createFromOptions(wasm, { ...base('deeplab_v3.tflite'), runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false }));
  } catch (e) { if (kind === 'touch') touch = null; else classes = null; throw new Error('물체 인식 모델을 불러오지 못했습니다. 설치 때 내려받지 못했을 수 있으니 설치 스크립트를 다시 실행해 보세요. (' + (e?.message || e) + ')'); }
}
export const NAMES = ['배경', '비행기', '자전거', '새', '배', '병', '버스', '자동차', '고양이', '의자', '소', '식탁', '개', '말', '오토바이', '사람', '화분', '양', '소파', '기차', '모니터'];

/** 사진의 한 부분을 잘라 작은 캔버스로 */
function crop(img, r, max) {
  const k = Math.min(1, max / Math.max(r.w, r.h)), w = Math.max(16, Math.round(r.w * k)), h = Math.max(16, Math.round(r.h * k)), s = new OffscreenCanvas(img.w, img.h);
  s.getContext('2d').putImageData(new ImageData(img.data, img.w, img.h), 0, 0);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(s, r.x, r.y, r.w, r.h, 0, 0, w, h);
  return { c, g, w, h, k };
}
async function run(img, r, pts, max = 1024) {
  const t = await load('touch'), q = crop(img, r, max), P = pts.map(([x, y]) => ({ x: Math.max(0, Math.min(1, (x - r.x) / r.w)), y: Math.max(0, Math.min(1, (y - r.y) / r.h)) }));
  const res = t.segment(q.c, P.length > 1 ? { scribble: P } : { keypoint: P[0] }), m = res.confidenceMasks.at(-1), o = { d: Float32Array.from(m.getAsFloat32Array()), w: m.width, h: m.height, q, r }; res.close(); return o;
}
const boxOf = (o, th = .5) => { let x0 = o.w, y0 = o.h, x1 = -1, y1 = -1, n = 0; for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) if (o.d[y * o.w + x] > th) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const a = o.r.w / o.w, b = o.r.h / o.h; return n ? { x: o.r.x + x0 * a, y: o.r.y + y0 * b, w: (x1 - x0 + 1) * a, h: (y1 - y0 + 1) * b, n: n / (o.w * o.h) } : null; };
const grow = (b, k, W, H) => { const m = Math.max(b.w, b.h) * k, x = Math.max(0, Math.floor(b.x - m)), y = Math.max(0, Math.floor(b.y - m)); return { x, y, w: Math.min(W, Math.ceil(b.x + b.w + m)) - x, h: Math.min(H, Math.ceil(b.y + b.h + m)) - y }; };

/** 거친 결과를 원래 크기 마스크로. 가장자리는 사진의 윤곽을 따른다 */
function finish(o, W, H) {
  const { q, r } = o, w = q.w, h = q.h, m = new Uint8ClampedArray(w * h), sx = o.w / w, sy = o.h / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = Math.max(0, Math.min(o.w - 1.001, (x + .5) * sx - .5)), fy = Math.max(0, Math.min(o.h - 1.001, (y + .5) * sy - .5)), i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, p = j * o.w + i;
    m[y * w + x] = 255 * ((o.d[p] * (1 - a) + o.d[p + 1] * a) * (1 - b) + (o.d[p + o.w] * (1 - a) + o.d[p + o.w + 1] * a) * b);
  }
  const g = guidedRefine(m, q.g.getImageData(0, 0, w, h).data, w, h, Math.max(3, Math.round(Math.max(w, h) / 110)), 4e-4);
  for (let i = 0; i < g.length; i++) g[i] = m[i] > 242 ? 255 : m[i] < 8 ? 0 : g[i] < 26 ? 0 : g[i] > 229 ? 255 : g[i];
  const c = new OffscreenCanvas(w, h), d = new ImageData(w, h); for (let i = 0; i < g.length; i++) { d.data[i * 4 + 3] = g[i]; } c.getContext('2d').putImageData(d, 0, 0);
  const big = new OffscreenCanvas(r.w, r.h), G = big.getContext('2d'); G.imageSmoothingQuality = 'high'; G.drawImage(c, 0, 0, r.w, r.h);
  const e = G.getImageData(0, 0, r.w, r.h).data, out = new Uint8ClampedArray(r.w * r.h); for (let i = 0; i < out.length; i++) out[i] = e[i * 4 + 3];
  return { d: out, x: r.x, y: r.y, w: r.w, h: r.h };
}

/** 찍은 점(들)의 물체를 고른다. img = { data, w, h }. area를 주면 그 안에서만 찾는다 */
export async function objectAt(img, pts, area = null) {
  const all = { x: 0, y: 0, w: img.w, h: img.h }, R = area ? grow(area, .12, img.w, img.h) : all; let a = await run(img, R, pts);
  const b = boxOf(a); if (!b) return null;
  if (b.w * b.h < R.w * R.h * .45) { const z = grow(b, .22, img.w, img.h), c = await run(img, z, pts), d = boxOf(c); if (d && d.w * d.h > b.w * b.h * .5) a = c; }   // 작은 물체는 가까이 당겨 다시 본다
  return finish(a, img.w, img.h);
}
/** 사진의 주인공을 고른다. 아는 물체가 있으면 그 자리를, 없으면 가운데를 찍는다 */
export async function mainSubject(img) {
  const s = await load('classes'), q = crop(img, { x: 0, y: 0, w: img.w, h: img.h }, 512), res = s.segment(q.c), m = res.categoryMask, c = Uint8Array.from(m.getAsUint8Array()), w = m.width, h = m.height; res.close?.();
  const n = new Array(21).fill(0); for (let i = 0; i < c.length; i++) if (c[i] < 21) n[c[i]] += 1 - .5 * Math.hypot((i % w) / w - .5, Math.floor(i / w) / h - .5);
  let k = 0; for (let i = 1; i < 21; i++) if (n[i] > c.length * .012 && (!k || n[i] > n[k])) k = i;
  let pts = [[img.w / 2, img.h / 2]];
  if (k) {                                // 물체 안쪽 깊은 곳들을 이어 찍는다
    const d = distanceTo(c, w, h, v => v !== k), top = Array.from(d, (v, i) => [v, i]).filter(a => a[0] > 2).sort((a, b) => b[0] - a[0]), pick = [];
    for (const [v, i] of top) { const x = i % w, y = Math.floor(i / w); if (v < top[0][0] * .35 || pick.length > 7) break; if (pick.every(p => Math.hypot(p[0] - x, p[1] - y) > Math.max(w, h) * .09)) pick.push([x, y]); }
    if (pick.length) pts = pick.sort((a, b) => a[1] - b[1]).map(([x, y]) => [(x + .5) / w * img.w, (y + .5) / h * img.h]);
  }
  const o = await objectAt(img, pts); return o && { ...o, name: k ? NAMES[k] : '가운데 물체' };
}
