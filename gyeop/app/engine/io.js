// 파일 읽기와 쓰기: 사진 열기, 내보내기, .gyeop 저장 파일.

import { Raster, Tile, TS, solidTile } from './tiles.js';
import { Doc, makeLayer, reserveIds, walk } from './doc.js';
import { packer } from './worker.js';

const u8 = b => b instanceof Uint8Array ? b : new Uint8Array(b);
const td = new TextDecoder(), te = new TextEncoder();

/** 파일 앞부분으로 종류를 알아낸다 */
export function sniff(b, name = '') {
  const s = (o, n) => td.decode(b.subarray(o, o + n)), ext = (name.split('.').pop() || '').toLowerCase();
  if (s(0, 6) === 'GYEOP1') return 'gyeop'; if (s(0, 4) === '8BPS') return 'psd'; if (b[0] === 0x89 && s(1, 3) === 'PNG') return 'png'; if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg';
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'webp'; if (s(0, 3) === 'GIF') return 'gif'; if (s(0, 2) === 'BM') return 'bmp';
  if (s(4, 4) === 'ftyp') { const k = s(8, 4); return k.startsWith('avi') ? 'avif' : ['heic', 'heix', 'hevc', 'mif1', 'msf1', 'heim', 'heis'].includes(k) ? 'heic' : 'raw'; }
  if (/^\s*(<\?xml|<svg|<!--)/.test(s(0, 200)) || ext === 'svg') return 'svg';
  if (s(0, 2) === 'II' || s(0, 2) === 'MM') return ['tif', 'tiff'].includes(ext) ? 'tiff' : 'raw';
  return ext === 'psb' ? 'psd' : ext || 'unknown';
}
function dpiOf(b, kind) {
  try {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (kind === 'png') { for (let p = 8; p < Math.min(b.length, 4096);) { const n = v.getUint32(p), t = td.decode(b.subarray(p + 4, p + 8)); if (t === 'pHYs' && b[p + 16] === 1) return Math.round(v.getUint32(p + 8) * .0254); if (t === 'IDAT') break; p += n + 12; } }
    if (kind === 'jpeg' && td.decode(b.subarray(6, 10)) === 'JFIF') { const u = b[13], d = v.getUint16(14); if (d > 1) return u === 2 ? Math.round(d * 2.54) : u === 1 ? d : 72; }
  } catch { /* 해상도 정보가 깨져 있으면 기본값을 쓴다 */ }
  return 72;
}
/** 그림 파일 → { w, h, data(RGBA), dpi }. 휴대폰 사진의 회전 정보를 반영하고 sRGB로 바꾼다 */
export async function decodeImage(bytes, name, g) {
  bytes = u8(bytes); const kind = sniff(bytes, name);
  if (kind === 'svg') return { ...await decodeSvg(td.decode(bytes)), dpi: 72, kind };
  const type = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif' }[kind];
  if (!type) throw Object.assign(new Error('이 형식은 바로 열 수 없습니다: ' + kind), { kind });
  let bmp; try { bmp = await createImageBitmap(new Blob([bytes], { type }), { imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'default' }); } catch { throw new Error('파일이 손상되었거나 읽을 수 없는 그림입니다.'); }
  return { ...readBitmap(bmp, g), dpi: dpiOf(bytes, kind), kind };
}
export function readBitmap(bmp, g) {
  const w = bmp.width, h = bmp.height;
  if (g && !g.lost && w <= g.max && h <= g.max) {   // 그래픽 카드로 읽으면 반투명 픽셀의 색이 보존된다
    const gl = g.gl, t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const d = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.deleteTexture(t); gl.deleteFramebuffer(f); bmp.close?.();
    return { w, h, data: new Uint8ClampedArray(d.buffer) };
  }
  const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.drawImage(bmp, 0, 0); bmp.close?.();
  return { w, h, data: x.getImageData(0, 0, w, h).data };
}
async function decodeSvg(text) {
  const img = new Image(), url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('SVG를 읽을 수 없습니다.')); img.src = url; });
    let w = img.naturalWidth || 1000, h = img.naturalHeight || 1000; const k = Math.max(1, 1600 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h); return { w, h, data: x.getImageData(0, 0, w, h).data };
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- 내보내기 ---------- */
export const EXPORTS = [['png', 'PNG', '투명 배경, 무손실'], ['jpeg', 'JPEG', '사진 공유용, 용량이 작다'], ['webp', 'WebP', '웹용, 투명도 지원'], ['tiff', 'TIFF', '인쇄용 무손실'], ['pdf', 'PDF', '한 쪽짜리 문서'], ['psd', 'PSD', '레이어를 살려 다른 편집기에서 연다']];
export async function encodeImage({ data, w, h }, type, { quality = .92, dpi = 72, matte = '#ffffff' } = {}) {
  if (type === 'png') return packer.run('png', { data, w, h, dpi, text: 'Gyeop' });
  if (type === 'tiff') return tiff(data, w, h, dpi);
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  if (type === 'webp') g.putImageData(new ImageData(data, w, h), 0, 0);
  else { const t = new OffscreenCanvas(w, h); t.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0); g.fillStyle = matte; g.fillRect(0, 0, w, h); g.drawImage(t, 0, 0); }
  const b = new Uint8Array(await (await c.convertToBlob({ type: type === 'webp' ? 'image/webp' : 'image/jpeg', quality })).arrayBuffer());
  if (type !== 'webp' && td.decode(b.subarray(6, 10)) === 'JFIF') { b[13] = 1; b[14] = b[16] = dpi >> 8; b[15] = b[17] = dpi & 255; }
  return type === 'pdf' ? pdf(b, w, h, dpi) : b;
}
function tiff(d, w, h, dpi) {
  const n = w * h * 4, off = 8 + n, tags = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, 4, 0], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, 8], [277, 3, 1, 4], [278, 4, 1, h], [279, 4, 1, n], [282, 5, 1, 0], [283, 5, 1, 0], [296, 3, 1, 2], [338, 3, 1, 2]];
  const ifd = off, ex = ifd + 2 + tags.length * 12 + 4, o = new Uint8Array(ex + 24), v = new DataView(o.buffer);
  o.set([0x49, 0x49, 42, 0]); v.setUint32(4, ifd, true); o.set(d, 8); v.setUint16(ifd, tags.length, true);
  tags.forEach(([t, ty, c, x], i) => { const p = ifd + 2 + i * 12; v.setUint16(p, t, true); v.setUint16(p + 2, ty, true); v.setUint32(p + 4, c, true); if (t === 258) x = ex; if (t === 282) x = ex + 8; if (t === 283) x = ex + 16; if (ty === 3 && c === 1) v.setUint16(p + 8, x, true); else v.setUint32(p + 8, x, true); });
  for (let i = 0; i < 4; i++) v.setUint16(ex + i * 2, 8, true); for (const p of [ex + 8, ex + 16]) { v.setUint32(p, dpi, true); v.setUint32(p + 4, 1, true); }
  return o;
}
function pdf(jpg, w, h, dpi) {
  const W = (w * 72 / dpi).toFixed(2), H = (h * 72 / dpi).toFixed(2), parts = [], at = []; let n = 0; const put = x => { x = typeof x === 'string' ? te.encode(x) : x; parts.push(x); n += x.length; }, obj = (i, x) => { at[i] = n; put(`${i} 0 obj\n${x}`); };
  put('%PDF-1.4\n'); obj(1, '<</Type/Catalog/Pages 2 0 R>>\nendobj\n'); obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n');
  obj(3, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>\nendobj\n`);
  obj(4, `<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`); put(jpg); put('\nendstream\nendobj\n');
  const c = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`; obj(5, `<</Length ${c.length}>>\nstream\n${c}\nendstream\nendobj\n`);
  const x = n; put(`xref\n0 6\n0000000000 65535 f \n${at.slice(1).map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  const o = new Uint8Array(n); let p = 0; for (const a of parts) { o.set(a, p); p += a.length; } return o;
}

/* ---------- .gyeop 저장 파일 ----------
   'GYEOP1\n' + 설명(JSON) 길이 4바이트 + 설명 + 레이어별 압축 데이터. 설명에는 각 데이터의 위치가 적혀 있다 */
const packed = new WeakMap();             // 바뀌지 않은 레이어는 다시 압축하지 않는다
async function packRaster(r) {
  let p = packed.get(r); if (p) return p;
  const keys = [...r.map.keys()], solid = {}, rest = [];
  for (const k of keys) { const t = r.map.get(k); if (r.ch === 1 && t === solidTile(t.d[0])) solid[k] = t.d[0]; else rest.push(k); }
  const data = [];
  for (let i = 0; i < rest.length; i += 24) data.push(packer.run('pack', { ch: r.ch, tiles: rest.slice(i, i + 24).map(k => r.map.get(k).d) }));
  p = { ch: r.ch, fill: r.fill, keys: rest, solid, parts: await Promise.all(data) };
  packed.set(r, p); return p;
}
export async function saveProject(doc, thumb = null) {
  const s = doc.state, list = [], idx = new Map();
  const json = JSON.stringify({ name: doc.name, state: s, thumb }, (k, v) => {
    if (v instanceof Raster) { if (!idx.has(v)) { idx.set(v, list.length); list.push(v); } return { $r: idx.get(v) }; }
    return ['baked', 'T', 'noMask'].includes(k) ? undefined : v;
  });
  const rs = [], blobs = []; let off = 0;
  for (const r of list) { const p = await packRaster(r), parts = p.parts.map(d => { const a = [off, d.length]; off += d.length; blobs.push(d); return a; }); rs.push({ ch: p.ch, fill: p.fill, keys: p.keys, solid: p.solid, parts }); }
  const head = te.encode(JSON.stringify({ v: 1, app: 'gyeop', doc: JSON.parse(json), rasters: rs })), len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, head.length);
  return new Uint8Array(await new Blob([te.encode('GYEOP1\n'), len, head, ...blobs]).arrayBuffer());
}
export function projectHead(b) {
  b = u8(b); if (td.decode(b.subarray(0, 6)) !== 'GYEOP1') throw new Error('겹 저장 파일이 아닙니다.');
  const n = new DataView(b.buffer, b.byteOffset).getUint32(7); return { head: JSON.parse(td.decode(b.subarray(11, 11 + n))), at: 11 + n };
}
export async function loadProject(bytes) {
  bytes = u8(bytes); const { head, at } = projectHead(bytes);
  if (head.v > 1) throw new Error('더 새로운 버전의 겹에서 저장한 파일입니다.');
  const rs = await Promise.all(head.rasters.map(async m => {
    const r = new Raster(m.ch, m.fill); for (const k in m.solid) r.map.set(+k, solidTile(m.solid[k]));
    const got = await Promise.all(m.parts.map(([o, n]) => packer.run('unpack', { ch: m.ch, data: bytes.slice(at + o, at + o + n) }))), S = TS * TS * m.ch; let i = 0;
    for (const d of got) for (let p = 0; p < d.length; p += S) r.map.set(m.keys[i++], new Tile(new Uint8ClampedArray(d.buffer, d.byteOffset + p, S)));
    return r;
  }));
  const live = v => { if (!v || typeof v !== 'object') return v; if (v.$r != null) return rs[v.$r]; for (const k in v) v[k] = live(v[k]); return v; };
  const s = live(head.doc.state), d = new Doc({ name: head.doc.name, w: s.w, h: s.h, dpi: s.dpi });
  reserveIds([...walk(s.layers)].map(e => e.layer.id));
  d.state = d.savedState = { ...d.state, ...s }; d.history[0].state = d.state; return d;
}

/** 사진 한 장을 '배경' 레이어 하나짜리 문서로 */
export function docFromImage(img, name) {
  const l = makeLayer('raster', { name: '배경', r: Raster.fromData(img.data, img.w, img.h) });
  return new Doc({ name, w: img.w, h: img.h, dpi: img.dpi || 72, layers: [l] });
}
