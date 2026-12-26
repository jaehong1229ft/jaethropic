// 미디어 파일 하나를 읽고 푼다: 파일 정보, 원하는 시각의 화면, 48kHz 소리.
// 파일 틀(MP4, MOV, WebM…)을 푸는 일은 mediabunny가, 압축을 푸는 일은 맥의 하드웨어 해독기(WebCodecs)가 한다.

import * as MB from '../vendor/mediabunny.mjs';

export { MB };
export const RATE = 48000, BLOCK = 24000;                                  // 소리는 모두 48kHz로 맞추고 0.5초씩 간직한다
const urlOf = p => '/media?p=' + encodeURIComponent(p), EPS = 1e-4;
const can = t => t.canDecode().catch(() => false);
let pro = null; const prores = () => pro ||= import('../vendor/mediabunny-prores.mjs').then(m => m.registerProresDecoder({ preferVideoFrameBacking: true })).catch(e => console.error('ProRes 부품을 켜지 못함', e));

const files = new Map();
/** 열어 둔 파일. 같은 파일은 한 번만 연다 */
export function fileOf(m) { const key = m.proxy || m.path; let f = files.get(key); if (!f) files.set(key, f = new MediaFile(key, m)); return f; }
export const dropFile = p => { const f = files.get(p); if (f) { files.delete(p); f.close(); } };

export class MediaFile {
  constructor(path, m = {}) { this.path = path; this.m = m; this.t0 = m.t0 || 0; this.pcm = null; }
  open() {
    return this.opening ||= (async () => {
      this.input = new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.CustomSource({ prefetchProfile: 'fileSystem', maxCacheSize: 48 << 20,
        getSize: async () => { const r = await fetch(urlOf(this.path), { method: 'HEAD' }); if (!r.ok) throw Object.assign(new Error(r.status === 404 ? '파일이 없습니다.' : '파일을 열 수 없습니다.'), { gone: r.status === 404 }); return +r.headers.get('x-size'); },
        read: async (a, b) => { const r = await fetch(urlOf(this.path), { headers: { range: `bytes=${a}-${b - 1}` } }); if (!r.ok) throw new Error('파일을 읽다가 멈췄습니다.'); return new Uint8Array(await r.arrayBuffer()); } }) });
      this.v = await this.input.getPrimaryVideoTrack(); this.a = await this.input.getPrimaryAudioTrack(); if (this.v && await this.v.getCodec() === 'prores') await prores();
      if (this.a && !await can(this.a)) for (const t of await this.input.getAudioTracks()) if (await can(t)) { this.a = t; break; } // 아이폰의 공간 음향 영상에는 읽지 못하는 소리(APAC)와 보통 소리(AAC)가 함께 들어 있다
      const cs = await this.v?.getColorSpace().catch(() => null); this.hdr = ['hlg', 'pq'].includes(cs?.transfer) ? cs.transfer : null; if (this.hdr) this.way = await wayOf(); return this;
    })().catch(e => { this.opening = null; throw e; });
  }
  close() { this.input?.dispose?.(); this.pcm = null; }
  /** 가져올 때 한 번 알아 두는 정보 */
  async probe() {
    await this.open(); const { v, a, input } = this, out = { dur: 0, t0: 0 }, first = []; if (v) first.push(await v.getFirstTimestamp()); if (a) first.push(await a.getFirstTimestamp()); if (!first.length) throw new Error('영상도 소리도 없는 파일입니다.');
    out.t0 = Math.min(...first); if (out.t0 < .001 && out.t0 > -.2) out.t0 = 0; out.dur = Math.max(0, await input.computeDuration() - out.t0);
    if (v) { // 소리 꼬리가 그림보다 조금(AAC는 한 묶음이 1/47초) 길면 그림의 길이를 쓴다. 그러지 않으면 이어 붙일 때마다 멈춘 화면이 한 장씩 낀다
      const end = await v.computeDuration() - out.t0; if (a && out.dur > end && out.dur - end < .25) out.dur = end;
      const codec = await v.getCodec(), M = await v.computeFrameRateMetrics({ targetPacketCount: 200 }).catch(() => null), ok = codec ? await v.canDecode() : false;
      out.video = { w: await v.getDisplayWidth(), h: await v.getDisplayHeight(), rot: await v.getRotation(), codec: codec || await v.getInternalCodecId?.() || '알 수 없음', fps: M?.bestGuessFrameRate || 30, vfr: !!M && !M.underlyingFrameRate, hdr: !!this.hdr, alpha: await v.canBeTransparent().catch(() => false), ok, dur: end };
      if (codec === 'gif' || !codec) out.video.ok = false;
    }
    if (a) out.audio = { ch: await a.getNumberOfChannels(), rate: await a.getSampleRate(), codec: await a.getCodec(), ok: await a.canDecode() };
    const tags = await input.getMetadataTags().catch(() => null); if (tags?.date || tags?.creationTime) out.date = +(tags.creationTime || tags.date) || undefined; if (tags?.title) out.title = String(tags.title).slice(0, 200); if (tags?.artist) out.artist = String(tags.artist).slice(0, 200); return out;
  }
  frames(o) { return new Frames(this, o); }
  sound() { return this.pcm ||= new Pcm(this); }
}

/** 프로그램으로 푼 화면(ProRes, 10비트 원본, 전용 장치가 없는 압축). 밝기(Y)와 색차(U, V) 값을 그대로 들고 있다가 GPU에서 색으로 바꾼다(gl.js planes).
 *  브라우저에 맡기면 10비트에서는 파랑이 어두워지고, 8비트에서는 맨 아랫줄이 초록으로 물든다. 전용 장치가 푼 화면은 꺼내 오는 데 시간이 걸리므로 브라우저에 맡긴다 */
class Deep {
  constructor(s, b, layout, pool) { this.b = b; this.pool = pool; this.layout = layout; this.format = s.format; this.colorSpace = s.colorSpace; this.rotation = s.rotation; this.timestamp = s.timestamp; this.duration = s.duration; this.w = s.codedWidth; this.h = s.codedHeight; }
  close() { if (this.b && this.pool.length < 8) this.pool.push(this.b); this.b = null; }
}
async function deep(s, pool) { const n = s.allocationSize(), i = pool.findIndex(b => b.length === n), b = i < 0 ? new Uint8Array(n) : pool.splice(i, 1)[0]; try { return new Deep(s, b, await s.copyTo(b), pool); } finally { s.close(); } }

/** 해독기를 만드는 부품. bare면 HDR 화면의 색을 브라우저가 바꾸다가 밝은 곳을 잘라 버리지 않게, SDR이라고 적어 신호 그대로 받는다 */
function sinkOf(v, o, bare) { const s = new MB.VideoSampleSink(v, o); if (bare) s._track = Object.create(v, { getDecoderConfig: { value: async () => { const c = await v.getDecoderConfig(); return { ...c, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: c.colorSpace?.matrix || 'bt2020-ncl', fullRange: !!c.colorSpace?.fullRange } }; } } }); return s; }

/** 전용 장치가 푼 HDR 화면이 GPU에 어떻게 올라가는지: 'f16'과 'u8'은 신호 그대로(16비트, 8비트), null은 브라우저가 이미 색을 바꾼 것.
 *  맥의 해독기는 SDR이라고 적어 준 것을 무시하고 파일 안의 표식을 쓰는데, 그 화면을 브라우저가 어떻게 다루는지는 표준에 없다. 값을 아는 색 판(신호 .65의 회색)을 한 번 풀어 재 보고 정한다 */
let way = null; const wayOf = () => way ||= Promise.race([measure().catch(() => 'u8'), new Promise(ok => setTimeout(ok, 4000, 'u8'))]);
async function measure() {
  const r = await fetch('/app/engine/hlg.mp4'), i = new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.BufferSource(await r.arrayBuffer()) }), s = await sinkOf(await i.getPrimaryVideoTrack(), {}, true).getSample(.1), f = s.toVideoFrame(), g = new OffscreenCanvas(1, 1).getContext('webgl2'), tex = g.createTexture(), want = .6495;
  try {
    g.getExtension('EXT_color_buffer_float'); g.bindTexture(g.TEXTURE_2D, tex); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.bindFramebuffer(g.FRAMEBUFFER, g.createFramebuffer());
    const off = deep => { const v = deep ? new Float32Array(4) : new Uint8Array(4); g.texImage2D(g.TEXTURE_2D, 0, deep ? g.RGBA16F : g.RGBA8, g.RGBA, deep ? g.HALF_FLOAT : g.UNSIGNED_BYTE, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0); g.readPixels(140, 45, 1, 1, g.RGBA, deep ? g.FLOAT : g.UNSIGNED_BYTE, v); return g.getError() ? 1 : Math.abs(v[1] / (deep ? 1 : 255) - want); };
    return off(true) < .001 ? 'f16' : off(false) < .02 ? 'u8' : null;
  } finally { f.close(); s.close(); i.dispose(); g.getExtension('WEBGL_lose_context')?.loseContext(); }
}

/** 화면을 차례로 푸는 창구. 앞으로 조금씩 나아갈 때 가장 빠르고, 멀리 뛰면 가까운 온전한 화면(키프레임)부터 다시 푼다.
 * plain이면 브라우저가 색을 바꾼 화면을 그대로 준다(작은 그림에 쓴다) */
export class Frames {
  constructor(file, { soft = false, plain = false } = {}) { this.file = file; this.soft = soft; this.plain = plain; this.pool = []; this.out = []; this.gen = 0; this.t = -1; this.ahead = 0; this.keep = 1; this.used = 0; this.waiting = []; this.good = 0; this.start = -Infinity; }
  async ready() {
    if (this.dec) return; if (this.opening) return this.opening;
    return this.opening = (async () => { await this.file.open(); if (!this.file.v) throw new Error('그림이 없는 파일입니다.'); this.sink = this.source(); this.packets = new MB.EncodedPacketSink(this.file.v); await this.fresh(); })().finally(() => { this.opening = null; });
  }
  source() { return sinkOf(this.file.v, this.soft ? { hardwareAcceleration: 'prefer-software' } : {}, this.file.hdr && !this.plain); }
  async fresh() { try { this.dec?.close(); } catch { /* 오류로 이미 닫힘 */ } const g = ++this.gen; this.fed = null; this.eof = false; this.start = -Infinity; this.line = Promise.resolve(); const old = () => g !== this.gen || this.skip || this.dead, d = await this.sink._createDecoder(s => { if (old()) return s.close(); if (this.plain || !/^I4/.test(s.format) || s.colorSpace.matrix === 'rgb') return this.take(s); this.line = this.line.then(() => deep(s, this.pool)).then(f => old() ? f.close() : this.take(f)).catch(e => { if (!old()) { this.err = e; this.ring(); } }); }, e => { if (g !== this.gen || this.dead) return; this.err = e; this.ring(); }); if (this.dead) return d.close(); this.dec = d; d.onDequeue = () => this.ring(); }
  ring() { const w = this.waiting; this.waiting = []; for (const f of w) f(); }
  wait(ms = 4000) { return new Promise(ok => { const t = setTimeout(ok, ms, 'late'); this.waiting.push(() => { clearTimeout(t); ok(); }); }); }
  take(s) { let i = this.out.length; while (i && this.out[i - 1].timestamp > s.timestamp) i--; this.out.splice(i, 0, s); if (++this.good > 60) this.tried = 0; this.trim(); this.ring(); }
  /** 지금 시각보다 오래된 화면을 버린다. 거꾸로 볼 때(keep > 1)는 몇 장 남긴다 */
  trim() { const o = this.out, t = this.t + EPS; let n = 0; while (n + 1 < o.length && o[n + 1].timestamp <= t) n++; n -= this.keep - 1; for (; n > 0; n--) o.shift().close(); }
  /** 파일의 맨 첫 화면. 소리가 먼저 시작하는 파일에서는 그림이 시작되기 전에도 이것을 보여 준다 */
  head(f) { return this.headTs != null && f.timestamp <= this.headTs + EPS; }
  /** 시각 t의 화면이 이미 풀려 있으면 그것을, 아니면 null */
  peek(t) { const o = this.out; if (!o.length) return null; if (t < o[0].timestamp - EPS) return this.head(o[0]) ? o[0] : null; let i = 0; while (i + 1 < o.length && o[i + 1].timestamp <= t + EPS) i++; const f = o[i]; return i + 1 < o.length || t < f.timestamp + f.duration - EPS || this.eof ? f : null; }
  /** 가장 가까운 화면이라도. 재생이 밀릴 때 쓴다 */
  best(t) { return this.peek(t) || this.out.findLast(f => f.timestamp <= t + EPS) || this.out[0] || null; }
  get full() { if (!this.peek(this.t)) return this.eof && !this.out.length; if (this.eof || !this.ahead) return true; let n = 0; for (const f of this.out) if (f.timestamp > this.t + EPS) n++; return n >= this.ahead; }
  /** 정확한 화면을 기다려 받는다. 받은 화면은 다음에 부를 때까지만 쓸 수 있다 */
  async at(sec, ahead = 0, keep = 1) {
    this.used = performance.now(); this.t = sec + this.file.t0; this.ahead = ahead; this.keep = keep; this.trim(); await this.ready();
    for (let n = 0; n < 900 && !this.dead; n++) { if (this.err) await this.heal(); const f = this.peek(this.t); if (!this.full) this.pump(); if (f || (this.eof && !this.out.length)) return f; if (await this.wait() === 'late' && !this.pumping) break; } return this.best(this.t);
  }
  /** 재생할 때. 지금 화면을 바로 돌려주고, 다음 화면들을 뒤에서 풀어 둔다 */
  advance(sec, ahead = 5) { this.used = performance.now(); this.t = sec + this.file.t0; this.ahead = ahead; this.keep = 1; this.trim(); if (!this.dec) { if (!this.opening) this.ready().then(() => this.pump()).catch(e => { this.err = e; }); return null; } if (this.err) { if (!this.healing) this.healing = this.heal().catch(() => {}).finally(() => { this.healing = null; }); return this.best(this.t); } if (!this.full) this.pump(); return this.peek(this.t); }
  /** 해독기가 멈추면 다시 켠다. 두 번째부터는 소프트웨어 해독기로 바꾸어 본다 */
  async heal() { const e = this.err; if ((this.tried || 0) > 2) throw e; this.err = null; this.good = 0; this.tried = (this.tried || 0) + 1; if (this.tried > 1 && !this.soft) { this.soft = true; this.sink = this.source(); } this.clear(); await this.fresh(); }
  clear() { for (const s of this.out) s.close(); this.out = []; }
  pump() { if (this.pumping || this.dead || !this.dec) return; this.pumping = this.feed().catch(e => { this.err ||= e; }).finally(() => { this.pumping = null; this.ring(); }); }
  async feed() {
    for (let n = 0; n < 5000 && !this.dead && !this.err && !this.full; n++) {
      const t = this.t, o = this.out[0], back = o ? t < o.timestamp - EPS && !this.head(o) : t < this.start - EPS, far = this.fed && t > this.fed.timestamp + .4 && this.aimed !== t;
      // 뒤로 갔거나 한참 앞으로 갔으면 가까운 키프레임을 찾는다. 뒤로 갔거나 그 키프레임이 지금 자리보다 앞서 있으면 거기부터 다시 푼다
      if (!this.fed || back || far) { this.aimed = t; const key = await this.keyFor(t); if (!key) { this.eof = true; break; } if (!this.fed || back || key.sequenceNumber > this.fed.sequenceNumber + 1) { await this.jump(key); continue; } }
      while (this.dec?.getDecodeQueueSize() >= 4 && !this.dead && !this.err && !this.full) await this.wait(); if (this.full || this.err || this.dead) break;
      const p = await this.packets.getNextPacket(this.fed, { verifyKeyPackets: true }); if (this.dead || this.err) break; if (!p) { await this.dec.flush(); await this.line; this.eof = true; break; } this.fed = p; this.dec.decode(p);
    }
  }
  async keyFor(t) { const o = { verifyKeyPackets: true }; let k = t >= 0 ? await this.packets.getKeyPacket(t + EPS, o) : null; if (!k) { k = await this.packets.getFirstKeyPacket(o); if (k) this.headTs = k.timestamp; } return k; }
  async jump(key) { if (this.fed && !this.eof) { this.skip = true; try { await this.dec.flush(); await this.line; } finally { this.skip = false; } } if (this.dead) return; this.clear(); this.eof = false; this.start = key.timestamp; this.fed = key; this.dec.decode(key); }
  close() { this.dead = true; this.clear(); try { this.dec?.close(); } catch { /* 이미 닫힘 */ } this.dec = null; this.ring(); }
}

/** 거꾸로 재생. 한 묶음을 보여 주는 동안 그 앞 묶음을 미리 풀어 둔다 */
export class Backward {
  constructor(file, n = 10) { this.n = n; this.a = file.frames(); this.b = file.frames(); this.used = 0; this.file = file; }
  async at(sec) { this.used = performance.now(); const a = this.a, t = sec + this.file.t0; if (a.peek(t)) return a.peek(t); if (this.b.peek(t)) { this.swap(); return this.a.peek(t); } return a.at(sec, 0, this.n); }
  swap() { [this.a, this.b] = [this.b, this.a]; }
  best(t) { return this.a.best(t); }
  advance(sec) { this.used = performance.now(); const t = sec + this.file.t0; let f = this.a.peek(t); if (!f && this.b.peek(t)) { this.swap(); f = this.a.peek(t); } if (!f && !this.busyA) { this.busyA = this.a.at(sec, 0, this.n).catch(() => {}).finally(() => { this.busyA = null; }); } const lo = this.a.out[0]?.timestamp; if (f && lo !== undefined && !this.busyB && !this.b.peek(lo - .001) && lo > this.file.t0 + .001) this.busyB = this.b.at(lo - this.file.t0 - .001, 0, this.n).catch(() => {}).finally(() => { this.busyB = null; }); return f; }
  close() { this.a.close(); this.b.close(); }
}

/** 48kHz 두 채널로 바꾼 소리. 0.5초 묶음으로 간직한다 */
export class Pcm {
  constructor(file) { this.file = file; this.map = new Map(); this.busy = new Map(); }
  async ready() { await this.file.open(); if (!this.file.a) throw new Error('소리가 없는 파일입니다.'); this.sink ||= new MB.AudioSampleSink(this.file.a); this.rate ||= await this.file.a.getSampleRate(); this.len ??= Math.ceil(((await this.file.a.computeDuration()) - this.file.t0) * RATE); }
  has(a, b) { for (let i = Math.floor(a / BLOCK); i <= Math.floor((b - 1) / BLOCK); i++) if (!this.map.has(i) && i >= 0 && !(this.len != null && i * BLOCK >= this.len)) return false; return true; }
  /** 표본 a부터 b까지를 풀어 둔다 */
  async load(a, b) {
    await this.ready(); const lo = Math.max(0, Math.floor(a / BLOCK)), hi = Math.min(Math.floor((b - 1) / BLOCK), Math.floor((this.len - 1) / BLOCK)), jobs = []; let i = lo;
    while (i <= hi) { if (this.map.has(i)) { const v = this.map.get(i); this.map.delete(i); this.map.set(i, v); i++; continue; } if (this.busy.has(i)) { jobs.push(this.busy.get(i)); i++; continue; } let j = i; while (j < hi && !this.map.has(j + 1) && !this.busy.has(j + 1) && j - i < 15) j++; const p = this.decode(i, j).finally(() => { for (let k = p.lo; k <= p.hi; k++) this.busy.delete(k); }); p.lo = i; p.hi = j; for (let k = i; k <= j; k++) this.busy.set(k, p); jobs.push(p); i = j + 1; }
    await Promise.all(jobs); for (const k of this.map.keys()) { if (this.map.size <= 480) break; if (k < lo || k > hi) this.map.delete(k); }
  }
  async decode(i, j) {
    const r = this.rate, k = r / RATE, pad = 24, s0 = Math.floor(i * BLOCK * k) - pad, s1 = Math.ceil((j + 1) * BLOCK * k) + pad, n = s1 - s0, L = new Float32Array(n), R = new Float32Array(n), t0 = this.file.t0; let at = null;
    for await (const s of this.sink.samples(Math.max(0, s0 / r) + t0, s1 / r + t0)) { try { const want = Math.round((s.timestamp - t0) * r) - s0; if (at === null || Math.abs(want - at) > r * .012) at = want; stereo(s, L, R, at); at += s.numberOfFrames; } finally { s.close(); } }
    for (let b = i; b <= j; b++) { const l = new Float32Array(BLOCK), q = new Float32Array(BLOCK); if (r === RATE) { const o = b * BLOCK - s0; l.set(L.subarray(o, o + BLOCK)); q.set(R.subarray(o, o + BLOCK)); } else { resample(L, l, b * BLOCK * k - s0, k); resample(R, q, b * BLOCK * k - s0, k); } this.map.set(b, [l, q]); }
  }
  /** 풀어 둔 소리를 out에 옮긴다. 없는 곳은 조용하다. 모두 있었으면 true */
  read(a, n, L, R) { let ok = true; for (let i = 0; i < n;) { const p = a + i, b = Math.floor(p / BLOCK), o = p - b * BLOCK, m = Math.min(n - i, BLOCK - o), B = this.map.get(b); if (B) { L.set(B[0].subarray(o, o + m), i); R.set(B[1].subarray(o, o + m), i); } else { L.fill(0, i, i + m); R.fill(0, i, i + m); if (b >= 0 && !(this.len != null && b * BLOCK >= this.len)) ok = false; } i += m; } return ok; }
}
const plane = { b: new Float32Array(0) };
/** 어떤 채널 수든 왼쪽, 오른쪽 둘로 합친다. 5.1은 가운데와 뒤를 -3dB로 섞는다 */
function stereo(s, L, R, at) {
  const n = s.numberOfFrames, c = s.numberOfChannels, a = Math.max(0, -at), b = Math.min(n, L.length - at); if (b <= a) return; if (plane.b.length < n) plane.b = new Float32Array(n * 2);
  const G = c === 1 ? [[1, 1]] : c === 2 ? [[1, 0], [0, 1]] : c === 4 ? [[1, 0], [0, 1], [.707, 0], [0, .707]] : [[1, 0], [0, 1], [.707, .707], [0, 0], [.707, 0], [0, .707], [.5, 0], [0, .5]];
  for (let ch = 0; ch < Math.min(c, 8); ch++) { const [gl, gr] = G[ch] || [0, 0]; if (!gl && !gr) continue; const p = plane.b.subarray(0, n); s.copyTo(p, { planeIndex: ch, format: 'f32-planar' }); for (let i = a; i < b; i++) { const v = p[i]; if (gl) L[at + i] += v * gl; if (gr) R[at + i] += v * gr; } }
}
/** 소리 표본 수 바꾸기(창 씌운 싱크, 32점). in의 pos부터 step 간격으로 읽는다 */
const TAPS = 32, PH = 256, kern = new Map(); function kernel(step) {
  const c = Math.round(Math.min(1, 1 / Math.max(.01, Math.abs(step))) * 194) / 200, key = c; if (kern.has(key)) return kern.get(key); const K = new Float32Array((PH + 1) * TAPS), bes = x => { let s = 1, t = 1; for (let k = 1; k < 20; k++) { t *= (x / 2 / k) ** 2; s += t; } return s; }, B = 8.6, b0 = bes(B);
  for (let p = 0; p <= PH; p++) { let sum = 0; for (let i = 0; i < TAPS; i++) { const x = i - TAPS / 2 + 1 - p / PH, w = Math.abs(x) >= TAPS / 2 ? 0 : bes(B * Math.sqrt(1 - (2 * x / TAPS) ** 2)) / b0, v = (Math.abs(x) < 1e-9 ? c : Math.sin(Math.PI * c * x) / (Math.PI * x)) * w; K[p * TAPS + i] = v; sum += v; } for (let i = 0; i < TAPS; i++) K[p * TAPS + i] /= sum; } kern.set(key, K); return K;
}
export function resample(src, out, pos, step, n = out.length) {
  const K = kernel(step), N = src.length; for (let i = 0; i < n; i++) { const p = pos + i * step, b = Math.floor(p), f = (p - b) * PH, q = Math.floor(f), m = f - q, k0 = q * TAPS, k1 = Math.min(PH, q + 1) * TAPS; let v = 0, o = b - TAPS / 2 + 1; if (o >= 0 && o + TAPS <= N) for (let j = 0; j < TAPS; j++) v += src[o + j] * (K[k0 + j] * (1 - m) + K[k1 + j] * m); else for (let j = 0; j < TAPS; j++) { const x = o + j; if (x >= 0 && x < N) v += src[x] * (K[k0 + j] * (1 - m) + K[k1 + j] * m); } out[i] = v; }
}
