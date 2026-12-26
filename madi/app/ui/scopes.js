// 비디오 스코프: 화면의 밝기와 색을 그래프로 보여 준다. 작업자가 256×144로 줄여 보낸 그림을 센다.

export const SCOPES = [['wave', '파형(밝기)'], ['parade', 'RGB 퍼레이드'], ['vector', '벡터스코프'], ['hist', '히스토그램']];
const lum = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
let img = null;
/** g는 w×h 화소짜리 캔버스, d는 화소 배율 */
export function drawScope(g, kind, { d: P, w: iw, h: ih }, w, h, d) {
  g.fillStyle = '#14161a'; g.fillRect(0, 0, w, h); const L = 30 * d, T = 12 * d, R = 8 * d, B = 12 * d, W = Math.max(8, Math.round(w - L - R)), H = Math.max(8, Math.round(h - T - B)); g.font = `${10 * d}px "Pretendard Variable"`; g.textBaseline = 'middle'; g.lineWidth = 1;
  if (kind === 'vector') {
    const s = Math.min(w - 16 * d, h - 16 * d) / 2, cx = w / 2, cy = h / 2; g.strokeStyle = 'rgba(255,255,255,.12)'; for (const k of [.25, .5, .75, 1]) { g.beginPath(); g.arc(cx, cy, s * k, 0, 7); g.stroke(); } const uv = (r, g2, b) => { const y = lum(r, g2, b); return [(b - y) / 1.8556, (r - y) / 1.5748]; }, z = s * 1.72;
    // 살색이 놓이는 줄. 사람 얼굴의 색이 이 선 가까이 모이면 자연스럽다
    const a = 123 * Math.PI / 180; g.strokeStyle = 'rgba(242,185,138,.6)'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * s, cy - Math.sin(a) * s); g.stroke(); const N = [['R', 1, 0, 0, '#ff9d9d'], ['Yl', 1, 1, 0, '#f2cf72'], ['G', 0, 1, 0, '#8fd6a4'], ['Cy', 0, 1, 1, '#79bfe0'], ['B', 0, 0, 1, '#8fa6e8'], ['Mg', 1, 0, 1, '#e79ab4']]; for (const [n, r, q, b, c] of N) { const [u, v] = uv(r * .75, q * .75, b * .75), x = cx + u * z, y = cy - v * z; g.strokeStyle = c; g.strokeRect(x - 4 * d, y - 4 * d, 8 * d, 8 * d); g.fillStyle = c; g.fillText(n, x + 7 * d, y); }
    g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(190,215,255,.10)'; const q = Math.max(1, Math.round(d)); for (let i = 0; i < P.length; i += 8) { const [u, v] = uv(P[i] / 255, P[i + 1] / 255, P[i + 2] / 255); g.fillRect(cx + u * z, cy - v * z, q, q); } g.globalCompositeOperation = 'source-over'; return;
  }
  if (kind === 'hist') {
    const C = [new Float32Array(256), new Float32Array(256), new Float32Array(256), new Float32Array(256)]; for (let i = 0; i < P.length; i += 4) { C[0][P[i]]++; C[1][P[i + 1]]++; C[2][P[i + 2]]++; C[3][Math.round(lum(P[i], P[i + 1], P[i + 2]))]++; } let top = 1; for (const c of C) { const s = [...c].sort((a, b) => b - a); top = Math.max(top, s[6]); } g.strokeStyle = 'rgba(255,255,255,.1)'; g.fillStyle = '#929aaa'; for (const v of [0, 25, 50, 75, 100]) { const x = L + v / 100 * W; g.beginPath(); g.moveTo(x, T); g.lineTo(x, T + H); g.stroke(); g.textAlign = 'center'; g.fillText(v, x, h - B / 2 + 1); } g.textAlign = 'left';
    g.globalCompositeOperation = 'lighter'; ['rgba(255,110,110,.5)', 'rgba(110,220,140,.5)', 'rgba(110,150,255,.5)', 'rgba(200,205,215,.28)'].forEach((c, n) => { g.fillStyle = c; g.beginPath(); g.moveTo(L, T + H); for (let i = 0; i < 256; i++) g.lineTo(L + i / 255 * W, T + H - Math.min(1, C[n][i] / top) * H); g.lineTo(L + W, T + H); g.fill(); }); g.globalCompositeOperation = 'source-over'; return;
  }
  g.fillStyle = '#929aaa'; g.strokeStyle = 'rgba(255,255,255,.1)'; for (const v of [0, 25, 50, 75, 100]) { const y = T + H - v / 100 * H; g.beginPath(); g.moveTo(L, Math.round(y) + .5); g.lineTo(L + W, Math.round(y) + .5); g.stroke(); g.textAlign = 'right'; g.fillText(v, L - 5 * d, y); } g.textAlign = 'left';
  // 가로는 화면의 가로, 세로는 밝기. 겹치는 점이 많을수록 밝다
  const cols = kind === 'parade' ? 3 : 1, cw = Math.floor(W / cols), hh = 256, acc = new Float32Array(iw * hh * cols), step = (r, g2, b, x) => { if (cols === 1) acc[Math.round(lum(r, g2, b)) * iw + x]++; else { acc[r * iw * 3 + x]++; acc[g2 * iw * 3 + iw + x]++; acc[b * iw * 3 + iw * 2 + x]++; } }; for (let y = 0, i = 0; y < ih; y++) for (let x = 0; x < iw; x++, i += 4) step(P[i], P[i + 1], P[i + 2], x);
  const sw = iw * cols; if (!img || img.width !== sw) img = new OffscreenCanvas(sw, hh); const c = img.getContext('2d'), I = c.createImageData(sw, hh), col = cols === 1 ? [[205, 220, 240]] : [[255, 130, 130], [130, 225, 155], [130, 165, 255]]; for (let v = 0; v < hh; v++) for (let x = 0; x < sw; x++) { const n = acc[v * sw + x]; if (!n) continue; const k = ((hh - 1 - v) * sw + x) * 4, a = Math.min(1, .22 + n / 14), q = col[Math.floor(x / iw)]; I.data[k] = q[0]; I.data[k + 1] = q[1]; I.data[k + 2] = q[2]; I.data[k + 3] = a * 255; } c.putImageData(I, 0, 0); g.imageSmoothingEnabled = true; for (let i = 0; i < cols; i++) g.drawImage(img, i * iw, 0, iw, hh, L + i * cw + (i ? 3 * d : 0), T, cw - (i ? 3 * d : 0), H);
}
