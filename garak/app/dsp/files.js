// 파일 형식: WAV 읽고 쓰기, MIDI 파일 읽고 쓰기

/** 채널들(Float32Array) → WAV. bits는 16, 24, 32(소수). 16비트에는 디더를 넣는다 */
export function wav(ch, sr = 48000, bits = 24) {
  const n = ch[0].length, c = ch.length, by = bits / 8, D = n * c * by, buf = new ArrayBuffer(44 + D + (D & 1)), v = new DataView(buf), s = (o, t) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + D, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, bits === 32 ? 3 : 1, true); v.setUint16(22, c, true); v.setUint32(24, sr, true); v.setUint32(28, sr * c * by, true); v.setUint16(32, c * by, true); v.setUint16(34, bits, true); s(36, 'data'); v.setUint32(40, D, true);
  if (bits === 32) { const o = new Float32Array(buf, 44, n * c); for (let k = 0; k < c; k++) { const x = ch[k]; for (let i = 0, j = k; i < n; i++, j += c) o[j] = x[i]; } return buf; }
  if (bits === 16) { const o = new Int16Array(buf, 44, n * c); for (let k = 0; k < c; k++) { const x = ch[k]; for (let i = 0, j = k; i < n; i++, j += c) { const y = Math.round(x[i] * 32767 + Math.random() - Math.random()); o[j] = y > 32767 ? 32767 : y < -32768 ? -32768 : y; } } return buf; }
  const o = new Uint8Array(buf, 44); for (let k = 0; k < c; k++) { const x = ch[k]; for (let i = 0, j = k * 3; i < n; i++, j += c * 3) { let y = Math.round(x[i] * 8388607); y = y > 8388607 ? 8388607 : y < -8388608 ? -8388608 : y; o[j] = y & 255; o[j + 1] = y >> 8 & 255; o[j + 2] = y >> 16 & 255; } } return buf;
}
const mk = n => new Float32Array(typeof SharedArrayBuffer === 'function' ? new SharedArrayBuffer(n * 4) : n);
export { mk as shared };
/** WAV → {sr, ch}. 모르는 형식이면 null(그때는 브라우저의 해석기를 쓴다) */
export function readWav(buf) {
  const v = new DataView(buf), id = o => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3)); if (buf.byteLength < 44 || id(0) !== 'RIFF' || id(8) !== 'WAVE') return null; let o = 12, f = null;
  while (o + 8 <= buf.byteLength) { const t = id(o), n = v.getUint32(o + 4, true), a = o + 8; if (t === 'fmt ') { let k = v.getUint16(a, true); if (k === 0xFFFE) k = v.getUint16(a + 24, true); f = { k, c: v.getUint16(a + 2, true), sr: v.getUint32(a + 4, true), bits: v.getUint16(a + 14, true) }; } else if (t === 'data' && f) {
    const { k, c, bits } = f, by = bits / 8, m = Math.floor(Math.min(n, buf.byteLength - a) / by / c), ch = Array.from({ length: Math.min(2, c) }, () => mk(m)); if (!((k === 1 && [16, 24, 32].includes(bits)) || (k === 3 && bits === 32))) return null; const u = new Uint8Array(buf, a);
    ch.forEach((x, q) => { for (let i = 0; i < m; i++) { const p = (i * c + q) * by; x[i] = k === 3 ? v.getFloat32(a + p, true) : bits === 16 ? v.getInt16(a + p, true) / 32768 : bits === 24 ? (u[p] | u[p + 1] << 8 | (u[p + 2] << 24 >> 8)) / 8388608 : v.getInt32(a + p, true) / 2147483648; } }); return { sr: f.sr, ch };
  } o = a + n + (n & 1); } return null;
}

/** MIDI 파일 → { tempo:[{b,bpm}], sig:[{b,n,d}], tracks:[{name, ch, prog, notes, cc}] }. 형식 0은 채널마다 나눈다 */
export function readMidi(buf) {
  const v = new DataView(buf); let o = 0; const u8 = () => v.getUint8(o++), u16 = () => (o += 2, v.getUint16(o - 2)), u32 = () => (o += 4, v.getUint32(o - 4)), vl = () => { let x = 0, b; do { b = u8(); x = x << 7 | b & 127; } while (b & 128); return x; };
  if (u32() !== 0x4D546864) throw new Error('MIDI 파일이 아닙니다'); const hl = u32(); u16(); const nt = u16(), div = u16(); o = 8 + hl; if (div & 0x8000) throw new Error('SMPTE 시간을 쓰는 MIDI 파일은 읽지 못합니다'); const out = { tempo: [], sig: [], markers: [], tracks: [] };
  for (let k = 0; k < nt && o + 8 <= buf.byteLength; k++) {
    if (u32() !== 0x4D54726B) break; const end = u32() + o; let t = 0, run = 0, name = ''; const C = new Map(), get = c => { if (!C.has(c)) C.set(c, { ch: c, prog: null, notes: [], cc: [], on: new Map() }); return C.get(c); };
    while (o < end) {
      t += vl(); let s = v.getUint8(o); if (s & 128) { o++; if (s < 0xF0) run = s; } else s = run; const b = t / div;
      if (s === 0xFF) { const m = u8(), n = vl(), a = o; if (m === 0x51) out.tempo.push({ b, bpm: Math.round(60000000 / (v.getUint8(a) << 16 | v.getUint8(a + 1) << 8 | v.getUint8(a + 2)) * 1000) / 1000 }); else if (m === 0x58) out.sig.push({ b, n: v.getUint8(a), d: 1 << v.getUint8(a + 1) }); else if (m === 3 || m === 6) { const s = new TextDecoder().decode(new Uint8Array(buf, a, n)); if (m === 3) name = name || s; else out.markers.push({ b, name: s }); } o = a + n; } else if (s === 0xF0 || s === 0xF7) o += vl();
      else { const c = s & 15, k = s >> 4, d1 = u8(), T = get(c); if (k === 9 || k === 8) { const d2 = u8(), q = T.on.get(d1); if (q) { q.l = Math.max(.02, b - q.b); T.on.delete(d1); } if (k === 9 && d2) { const n = { i: T.notes.length, b, l: .25, p: d1, v: d2 }; T.notes.push(n); T.on.set(d1, n); } } else if (k === 12) { if (T.prog == null) T.prog = d1; } else if (k === 11) { const d2 = u8(); if (d1 === 64) T.cc.push({ b, k: 4, v: d2 / 127 }); else if (d1 === 1) T.cc.push({ b, k: 3, v: d2 / 127 }); else if (d1 === 7) T.vol = d2; else if (d1 === 10) T.pan = d2; } else if (k === 14) { const d2 = u8(); T.cc.push({ b, k: 2, v: ((d2 << 7 | d1) - 8192) / 4096 }); } else if (k === 10) u8(); }
    } o = end; for (const T of C.values()) if (T.notes.length) { delete T.on; out.tracks.push({ ...T, name: C.size > 1 ? `${name || '채널'} ${T.ch + 1}` : name }); }
  } if (!out.tempo.length || out.tempo[0].b > 0) out.tempo.unshift({ b: 0, bpm: 120 }); if (!out.sig.length || out.sig[0].b > 0) out.sig.unshift({ b: 0, n: 4, d: 4 }); return out;
}
/** 트랙들의 음 → MIDI 파일(형식 1) */
export function writeMidi({ tempo, sig, tracks, markers = [] }) {
  const div = 960, out = [], w32 = (a, x) => a.push(x >>> 24, x >> 16 & 255, x >> 8 & 255, x & 255), vl = x => { const b = [x & 127]; while (x >>= 7) b.unshift(x & 127 | 128); return b; }, meta = (m, d) => [0xFF, m, ...vl(d.length), ...d], txt = s => [...new TextEncoder().encode(s)];
  const chunk = E => { E.sort((a, b) => a.t - b.t || a.o - b.o); const d = []; let t = 0; for (const e of E) { d.push(...vl(Math.max(0, e.t - t)), ...e.d); t = Math.max(t, e.t); } d.push(0, 0xFF, 0x2F, 0); const a = [0x4D, 0x54, 0x72, 0x6B]; w32(a, d.length); for (const x of a) out.push(x); for (const x of d) out.push(x); }, T = b => Math.round(b * div);
  out.push(0x4D, 0x54, 0x68, 0x64); w32(out, 6); out.push(0, 1, tracks.length + 1 >> 8, tracks.length + 1 & 255, div >> 8, div & 255);
  chunk([...tempo.map(e => { const u = Math.round(60000000 / e.bpm); return { t: T(e.b), o: 0, d: meta(0x51, [u >> 16 & 255, u >> 8 & 255, u & 255]) }; }), ...sig.map(e => ({ t: T(e.b), o: 0, d: meta(0x58, [e.n, Math.log2(e.d), 24, 8]) })), ...markers.map(m => ({ t: T(m.b), o: 0, d: meta(6, txt(m.name)) }))]);
  let c = 0; for (const t of tracks) { const k = t.drum ? 9 : c = (c === 9 ? 10 : c), E = [{ t: 0, o: 0, d: meta(3, txt(t.name || '')) }]; if (!t.drum) c = (c + 1) % 16; if (t.prog != null) E.push({ t: 0, o: 1, d: [0xC0 | k, t.prog & 127] }); for (const n of t.notes) { E.push({ t: T(n.b), o: 3, d: [0x90 | k, n.p, Math.max(1, Math.min(127, n.v))] }, { t: Math.max(T(n.b) + 1, T(n.b + n.l)), o: 2, d: [0x80 | k, n.p, 0] }); } for (const e of t.cc || []) E.push({ t: T(e.b), o: 2, d: e.k === 4 ? [0xB0 | k, 64, Math.round(e.v * 127)] : e.k === 3 ? [0xB0 | k, 1, Math.round(e.v * 127)] : (x => [0xE0 | k, x & 127, x >> 7])(Math.max(0, Math.min(16383, Math.round(e.v * 4096 + 8192)))) }); chunk(E); }
  return new Uint8Array(out).buffer;
}
