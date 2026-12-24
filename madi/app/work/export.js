// 내보내기 작업자. 타임라인을 한 장씩 그려 압축하고, 소리를 섞어 붙여 파일로 쓴다.
// 화면에 보이는 것과 같은 그리기 코드(render.js)와 섞기 코드(mix.js)를 쓴다. 파일은 다 될 때까지 임시 이름으로 있다가 끝나면 제 이름을 얻는다.

import { MB, fileOf } from '../engine/media.js';
import { Renderer } from '../engine/render.js';
import { Mixer, PER } from '../engine/mix.js';
import { Person } from '../engine/person.js';
import { Loudness } from '../engine/dsp.js';
import { rateFor } from '../engine/scan.js';
import { seqOf } from '../model/view.js';
import { seqDur } from '../model/doc.js';
import { SEC, floorF } from '../model/time.js';

let halt = false; const post = (type, o) => self.postMessage({ type, ...o });
/** 파일에 이어 쓰는 통로. 메인 프로세스가 임시 파일에 적는다 */
const target = id => new MB.StreamTarget(new WritableStream({ async write(c) { const r = await fetch(`/out/${id}?at=${c.position}`, { method: 'POST', body: c.data }); if (!r.ok) throw new Error(await r.text() || '파일에 쓰지 못했습니다.'); } }), { chunked: true, chunkSize: 8 << 20 });
/** 맥에는 AAC 압축기가 들어 있다. 없는 곳에서만 대신할 부품을 켜고 true를 돌려준다 */
async function aac() { if (await MB.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 256000 })) return false; const m = await import('../vendor/mediabunny-aac-encoder.mjs'); m.registerAacEncoder(); return true; }
/** 압축기가 답하지 않으면 끝없이 기다리지 않고 그만둔다. 컴퓨터가 잠들었다 깨어도 한 번만 센다 */
const guard = (p, text, n = 8) => new Promise((ok, no) => { const t = setInterval(() => { if (--n <= 0) { clearInterval(t); no(new Error(text)); } }, 5000); p.then(v => { clearInterval(t); ok(v); }, e => { clearInterval(t); no(e); }); });

/** 색 표식을 방송 표준(BT.709)으로 적는다. 캔버스에서 뜬 화면은 sRGB로 적히는데, 그러면 맥의 다른 앱에서 원본 영상과 밝기가 달라 보인다.
 *  압축 머리말(SPS) 안의 같은 표식(1, 13, 1)도 함께 고친다. 세 바이트가 비트 단위로 어긋나 있어서 비트로 찾는다 */
function tag709(c) {
  if (!c) return c; let d = c.description; if (d) { const b = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)); for (let i = 0; i + 24 <= b.length * 8; i++) { let v = 0; for (let k = 0; k < 24; k++) v = v << 1 | b[(i + k) >> 3] >> (7 - (i + k & 7)) & 1; if (v === 0x010d01) { for (let k = 8; k < 16; k++) { const p = i + k, bit = 1 >> (15 - k) & 1; b[p >> 3] = b[p >> 3] & ~(128 >> (p & 7)) | (bit ? 128 >> (p & 7) : 0); } break; } } d = b; }
  return { ...c, description: d, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } };
}

async function run(m) {
  const { lib, o } = m, S = seqOf(lib, m.view); if (!S) throw new Error('내보낼 프로젝트가 없습니다.'); const fd = o.fd || S.fd, a = o.a ?? 0, b = Math.min(o.b ?? Infinity, Math.max(fd, seqDur(S))), n = Math.max(1, Math.ceil((b - a) / fd - 1e-6)), W = (o.w || S.w) & ~1, H = (o.h || S.h) & ~1, vid = o.kind !== 'audio', snd = o.audio !== 'none', mx = new Mixer(), ld = new Loudness(), bad = new Map(); mx.roles(o.off || [], []); mx.onError = (x, e) => bad.set(x?.name, e.message);
  const fmt = o.kind === 'audio' ? o.ext === 'wav' ? new MB.WavOutputFormat() : o.ext === 'mp3' ? new MB.Mp3OutputFormat() : new MB.Mp4OutputFormat({ fastStart: false }) : o.ext === 'mov' ? new MB.MovOutputFormat({ fastStart: false }) : new MB.Mp4OutputFormat({ fastStart: false }), out = new MB.Output({ format: fmt, target: target(m.out) }); let cv, R, vs, as, hiss = 0;
  if (vid) { cv = new OffscreenCanvas(W, H); R = new Renderer(cv, { feeds: 12 }); R.person = new Person(R.gl); R.onError = (x, e) => bad.set(x?.name, e.message); for (const f of m.fonts || []) { const x = new FontFace(f.name, `url(${f.url})`, f.o || {}); await x.load().then(() => self.fonts.add(x), () => {}); }
    const codec = o.codec || 'avc', bitrate = o.bitrate || rateFor(W, H, SEC / fd, codec, o.q), base = { bitrate, width: W, height: H }; let hw = 'no-preference'; if (!await MB.canEncodeVideo(codec, base)) { if (codec === 'hevc') throw new Error('이 맥에서는 HEVC로 압축할 수 없습니다. H.264를 고르세요.'); hw = 'prefer-software'; if (!await MB.canEncodeVideo(codec, { ...base, hardwareAcceleration: hw })) throw new Error(`${W}×${H} 크기로는 압축할 수 없습니다. 해상도를 낮춰 보세요.`); }
    vs = new MB.CanvasSource(cv, { codec, bitrate, keyFrameInterval: o.key || 2, latencyMode: 'quality', hardwareAcceleration: hw, bitrateMode: 'variable', onEncodedPacket: (_, meta) => { if (meta?.decoderConfig) meta.decoderConfig = tag709(meta.decoderConfig); } }); out.addVideoTrack(vs, { frameRate: SEC / fd }); }
  if (snd) { const codec = o.kind === 'audio' && o.ext === 'wav' ? 'pcm-s24' : o.kind === 'audio' && o.ext === 'mp3' ? 'mp3' : o.audio || 'aac'; if (codec === 'aac' && await aac()) hiss = 1.5e-5; // 대신하는 부품은 아주 작은 소리에서 끝없이 도는 결함이 있다. 들리지 않는 잡음(-96dB)을 섞으면 생기지 않는다
    if (codec === 'mp3' && !await MB.canEncodeAudio('mp3')) (await import('../vendor/mediabunny-mp3-encoder.mjs')).registerMp3Encoder(); as = new MB.AudioSampleSource({ codec, ...(codec.startsWith('pcm') ? {} : { bitrate: o.abr || 256000 }) }); out.addAudioTrack(as); }
  if (o.title) out.setMetadataTags({ title: o.title }); await out.start(); const s0 = Math.round(a / PER), sN = Math.round((b - a) / PER), C = 4096, L = new Float32Array(C), Q = new Float32Array(C), t0 = performance.now(); let s = 0, told = 0;
  const sound = async to => { while (s < Math.min(to, sN)) { if (halt) throw new Error('halt'); const c = Math.min(C, sN - s); if (!mx.ready(S, lib, s0 + s, s0 + s + c)) await mx.load(S, lib, s0 + s, s0 + s + 96000); mx.mix(S, lib, s0 + s, c, L, Q); ld.run(L, Q, c); const d = new Float32Array(c * 2); for (let i = 0; i < c; i++) { d[i] = Math.max(-1, Math.min(1, L[i])); d[c + i] = Math.max(-1, Math.min(1, Q[i])); } if (hiss) for (let i = 0; i < d.length; i++) d[i] += (Math.random() + Math.random() - 1) * hiss; const x = new MB.AudioSample({ data: d, format: 'f32-planar', numberOfChannels: 2, sampleRate: 48000, timestamp: s / 48000 }); await guard(as.add(x), '소리를 압축하다가 멈췄습니다. 다시 내보내 보고, 또 멈추면 소리 형식을 바꿔 보세요.'); x.close(); s += c; } };
  const say = (k, force) => { const now = performance.now(); if (!force && now - told < 200) return; told = now; const p = k; post('part', { at: p, left: p > .01 ? (now - t0) / p * (1 - p) / 1000 : null }); };
  try {
    if (vid) for (let i = 0; i < n; i++) { if (halt) throw new Error('halt'); const t = floorF(a + i * fd, S.fd); if (as) await sound(Math.round((i + 1) * fd / PER) + 24000); const x = await R.exact(S, t, lib, { w: W, h: H, caps: o.caps !== false, big: true, ahead: 6 }); R.show(x); R.gl.free(x); await guard(vs.add(i * fd / SEC, fd / SEC), '영상을 압축하다가 멈췄습니다. 다시 내보내 보고, 또 멈추면 해상도나 형식을 바꿔 보세요.'); if (i % 30 === 0) R.prepare(S, t, lib, 1, 1); say((i + 1) / n); }
    if (as) { if (!vid) while (s < sN) { await sound(s + 48000); say(s / sN); } else await sound(sN); } say(1, true); post('stage', { text: '마무리하는 중' }); await out.finalize();
  } catch (e) { await guard(out.cancel(), '', 1).catch(() => {}); throw e; } return { frames: n, sec: (performance.now() - t0) / 1000, lufs: snd ? ld.whole() : null, peak: ld.peak, bad: [...bad].map(([name, why]) => ({ name, why })) };
}
self.onmessage = async e => { const m = e.data; if (m.type === 'stop') { halt = true; return; } if (m.type === 'run') try { post('done', { r: await run(m) }); } catch (x) { if (x.message !== 'halt') console.error(x); post('done', { error: x.message }); } };
void fileOf;
