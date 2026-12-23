// 저장 파일용 압축과 PNG 만들기. 화면이 멈추지 않도록 작업자에서 한다.

const deflate = async (parts, fmt) => new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new CompressionStream(fmt))).arrayBuffer());
const inflate = async (d, fmt) => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream(fmt))).arrayBuffer());

let crcT;
function crc(...arrs) {
  if (!crcT) { crcT = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c; } }
  let c = 0xffffffff; for (const a of arrs) for (let i = 0; i < a.length; i++) c = crcT[(c ^ a[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const u32 = v => new Uint8Array([v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255]);
const chunk = (type, d) => { const t = new TextEncoder().encode(type); return [u32(d.length), t, d, u32(crc(t, d))]; };

const jobs = {
  /** 타일들을 옆 픽셀과의 차이로 바꿔 압축한다. 사진은 이렇게 해야 더 잘 줄어든다 */
  async pack({ tiles, ch }) {
    const N = 256 * ch, parts = tiles.map(d => { const o = new Uint8Array(d.length); for (let y = 0; y < 256; y++) { const r = y * N; for (let i = 0; i < N; i++) o[r + i] = i >= ch ? d[r + i] - d[r + i - ch] : y ? d[r + i] - d[r + i - N] : d[r + i]; } return o; });
    return deflate(parts, 'deflate-raw');
  },
  async unpack({ data, ch }) {
    const d = await inflate(data, 'deflate-raw'), N = 256 * ch, S = 256 * N;
    for (let t = 0; t < d.length; t += S) for (let y = 0; y < 256; y++) { const r = t + y * N; for (let i = 0; i < N; i++) d[r + i] += i >= ch ? d[r + i - ch] : y ? d[r + i - N] : 0; }
    return d;
  },
  /** PNG를 직접 만든다. 캔버스를 거치면 반투명한 픽셀의 색이 조금씩 바뀌기 때문이다 */
  async png({ data, w, h, dpi, text }) {
    let opaque = true; for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) { opaque = false; break; }
    const ch = opaque ? 3 : 4, N = w * ch, rows = [], cur = new Uint8Array(N), prev = new Uint8Array(N), tmp = [0, 1, 2, 3, 4].map(() => new Uint8Array(N));
    for (let y = 0; y < h; y++) {
      if (opaque) for (let x = 0, i = y * w * 4, j = 0; x < w; x++, i += 4) { cur[j++] = data[i]; cur[j++] = data[i + 1]; cur[j++] = data[i + 2]; } else cur.set(data.subarray(y * N, y * N + N));
      const sum = [0, 0, 0, 0, 0];
      for (let i = 0; i < N; i++) {
        const v = cur[i], a = i >= ch ? cur[i - ch] : 0, b = prev[i], c = i >= ch ? prev[i - ch] : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        const f = [v, v - a, v - b, v - (a + b >> 1), v - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)];
        for (let k = 0; k < 5; k++) { const q = f[k] & 255; tmp[k][i] = q; sum[k] += q < 128 ? q : 256 - q; }
      }
      let k = 0; for (let i = 1; i < 5; i++) if (sum[i] < sum[k]) k = i;
      const row = new Uint8Array(N + 1); row[0] = k; row.set(tmp[k], 1); rows.push(row); prev.set(cur);
    }
    const ihdr = new Uint8Array(13); ihdr.set(u32(w)); ihdr.set(u32(h), 4); ihdr.set([8, opaque ? 2 : 6, 0, 0, 0], 8);
    const ppm = Math.round((dpi || 72) / .0254), phys = new Uint8Array(9); phys.set(u32(ppm)); phys.set(u32(ppm), 4); phys[8] = 1;
    const out = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunk('IHDR', ihdr), ...chunk('sRGB', new Uint8Array([0])), ...chunk('pHYs', phys)];
    if (text) out.push(...chunk('tEXt', new TextEncoder().encode('Software\0' + text)));
    out.push(...chunk('IDAT', await deflate(rows, 'deflate')), ...chunk('IEND', new Uint8Array(0)));
    return new Uint8Array(await new Blob(out).arrayBuffer());
  },
};
self.onmessage = async e => {
  const { id, op, args } = e.data;
  try { const out = await jobs[op](args); postMessage({ id, out }, [out.buffer]); } catch (err) { postMessage({ id, err: String(err?.message || err) }); }
};
