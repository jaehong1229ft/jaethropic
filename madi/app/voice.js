// 내레이션 녹음. 재생하면서 말한 소리를, 말한 자리에 맞춰 타임라인에 연결한다.
//
// 귀에 들리는 소리는 재생 시계보다 늦고(출력 지연), 말한 소리는 더 늦게 들어온다(입력 지연).
// 그래서 녹음의 앞에서 두 지연을 더한 만큼을 건너뛰어야 들으면서 말한 자리에 놓인다.

import { SEC } from './model/time.js';

export const SR = 48000;
const soft = m => Object.assign(new Error(m), { soft: true }), wait = ms => new Promise(ok => setTimeout(ok, ms)), db = x => x > 1e-5 ? 20 * Math.log10(x) : -100;
const NO = { NotAllowedError: '마이크를 쓸 수 없습니다. 시스템 설정 > 개인정보 보호 및 보안 > 마이크에서 마디를 켜고 앱을 다시 여세요.', NotFoundError: '연결된 마이크가 없습니다.', OverconstrainedError: '고른 마이크를 찾을 수 없습니다. 다른 마이크를 고르세요.', NotReadableError: '다른 앱이 마이크를 쓰고 있거나 장치가 응답하지 않습니다.' };

/** 두 채널을 하나로. 한쪽이 거의 비어 있으면(오디오 장치의 1번에만 꽂은 마이크) 큰 쪽만 쓴다 */
export function mono(L, R) { let a = 0, b = 0; for (let i = 0; i < L.length; i += 7) { a += L[i] * L[i]; b += R[i] * R[i]; } if (b < a * 1e-3) return L; if (a < b * 1e-3) return R; return L.map((x, i) => (x + R[i]) / 2); }
/** 한 채널 24비트 WAV */
export function wav(x, rate = SR) { const n = x.length, v = new DataView(new ArrayBuffer(44 + n * 3)), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))), u = (o, k) => v.setUint32(o, k, true); s(0, 'RIFF'); u(4, 36 + n * 3); s(8, 'WAVEfmt '); u(16, 16); v.setUint16(20, 1, true); v.setUint16(22, 1, true); u(24, rate); u(28, rate * 3); v.setUint16(32, 3, true); v.setUint16(34, 24, true); s(36, 'data'); u(40, n * 3); for (let i = 0; i < n; i++) { const k = Math.max(-8388608, Math.min(8388607, Math.round(x[i] * 8388607))); v.setUint8(44 + i * 3, k & 255); v.setInt16(45 + i * 3, k >> 8, true); } return new Uint8Array(v.buffer); }
/** 받은 조각들에서 a번 표본부터 n개를 꺼낸다. 빠진 곳은 비워 둔다 */
export function cutOut(C, a, n) { const out = [new Float32Array(n), new Float32Array(n)]; for (const c of C) for (let k = 0; k < 2; k++) { const x = c.ch[k], at = c.f - a, i = Math.max(0, -at), m = Math.min(x.length, n - at); if (m > i) out[k].set(x.subarray(i, m), at + i); } return out; }

export class Voice {
  constructor(app, on) { this.app = app; this.on = on; this.state = ''; this.C = []; this.peak = -100; this.rms = -100; this.hold = -100; this.off = []; }
  get ctx() { return this.app.player?.ctx; }
  /** 마이크를 연다. id가 없으면 맥에서 고른 입력 */
  async open(id) {
    this.shutMic(); const n = this.turn = (this.turn || 0) + 1; await this.app.player.sound(); if (!this.ctx) throw soft('소리 장치를 켜지 못했습니다.'); if (await this.app.bridge.mic?.() === false) throw soft(NO.NotAllowedError);
    let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: { ...(id ? { deviceId: { exact: id } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } } }); } catch (e) { throw soft(NO[e.name] || e.message); }
    if (n !== this.turn) return s.getTracks().forEach(t => t.stop()); this.stream = s; s.getAudioTracks()[0].onended = () => { if (this.stream === s) this.fault('마이크 연결이 끊겼습니다.'); };
    if (this.loaded !== this.ctx) { await this.ctx.audioWorklet.addModule('/app/work/ear.js'); this.loaded = this.ctx; } if (this.stream !== s) return;
    this.src = this.ctx.createMediaStreamSource(s); this.ear = new AudioWorkletNode(this.ctx, 'madi-ear', { numberOfInputs: 1, outputChannelCount: [1], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers', processorOptions: { ctl: this.app.player.ctl } }); this.ear.port.onmessage = e => this.hear(e.data); const mute = this.ctx.createGain(); mute.gain.value = 0; this.src.connect(this.ear).connect(mute).connect(this.ctx.destination);
  }
  fault(m) { if (this.state) this.stop(); this.shutMic(); this.on('error', m); }
  shutMic() { this.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); this.src?.disconnect(); this.ear?.port.postMessage(0); this.ear?.disconnect(); this.stream = this.src = this.ear = null; }
  close() { this.turn = (this.turn || 0) + 1; if (this.state === 'count') this.state = ''; this.shutMic(); }
  get mics() { return navigator.mediaDevices.enumerateDevices().then(L => L.filter(d => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications').map(d => [d.deviceId, d.label || '마이크'])); }
  hear(m) {
    let p = 0, e = 0; for (const x of m.ch) for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; e += a * a; } this.peak = db(p); this.rms = db(Math.sqrt(e / (m.ch[0].length * 2))); this.hold = Math.max(this.peak, this.hold - .5);
    if (this.state) { this.C.push(m); if (this.state === 'count') while (this.C.length > 24) this.C.shift(); if (this.state === 'rec') { if (this.zero == null && !this.still && m.zero != null) this.zero = m.zero; this.top = Math.max(this.top, this.peak); } } this.on('level');
  }
  /** 지금까지 녹음한 길이(초) */
  get sec() { const l = this.C.at(-1); return this.state === 'rec' && this.zero != null && l ? Math.max(0, (l.f + l.ch[0].length - this.zero) / SR) : 0; }
  beep(hz) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .005); g.gain.exponentialRampToValueAtTime(1e-4, t + .11); o.connect(g).connect(c.destination); o.start(t); o.stop(t + .12); }
  /** 재생 헤드부터 녹음한다. count: 먼저 세는 수, mute: 영상 소리를 끈다 */
  async start({ count = 3, mute = false } = {}) {
    const { app } = this; if (this.state) return; if (!app.S) throw soft('녹음을 넣을 프로젝트를 먼저 여세요.'); if (!this.stream) await this.open(this.id);
    app.showTl(); app.halt(); app.skimTl(null); this.at = app.head; this.S = app.S.id; this.C = []; this.zero = null; this.top = -100; this.muted = mute; this.state = 'count'; const run = this.run = {};
    for (this.left = count; this.left > 0; this.left--) { this.beep(880); this.on('state'); await wait(1000); if (this.run !== run || this.state !== 'count') return; }
    this.state = 'rec'; this.still = this.at >= app.end - (app.S.fd || 0); if (mute) app.player.volume(0);
    if (this.still) this.zero = Math.round(this.ctx.currentTime * SR); else { let over = false; this.off = [app.player.listen('ended', () => { over = true; }), app.player.listen('state', m => { if (!m.on) setTimeout(() => { if (!over && this.run === run && this.state === 'rec') this.stop(); }, 40); })]; app.start(this.at); }
    this.on('state');
  }
  /** 멈추고 타임라인에 넣는다. 셋을 세는 중이면 그만둔다 */
  async stop() {
    const { app } = this; if (this.state === 'count') { this.state = ''; this.run = null; return this.on('state'); } if (this.state !== 'rec') return; const run = this.run; await wait(90); if (this.run !== run || this.state !== 'rec') return; this.state = 'save'; this.off.forEach(f => f()); this.off = []; app.halt(); if (this.muted) app.player.volume(app.prefs.vol); this.on('state');
    try {
      const C = this.C, l = C.at(-1), z = this.zero, end = l ? l.f + l.ch[0].length : 0; if (z == null || end - z < SR * .2) throw soft('너무 짧아서 넣지 않았습니다.'); if (this.top < -75) throw soft('소리가 들어오지 않았습니다. 마이크를 바꾸거나 연결을 확인하세요.');
      const c = this.ctx, lag = this.still ? 0 : (c.outputLatency || 0) + (c.baseLatency || 0) + (this.stream?.getAudioTracks()[0]?.getSettings().latency || .01), a = Math.max(C[0].f, z - SR), x = mono(...cutOut(C, a, end - a)), skip = (z - a) / SR + lag;
      const { look } = await import('./files.js'), f = await app.bridge.lib.file('내레이션.wav', wav(x)), info = { ...await look(app, f), role: 'dialogue' }, here = app.S?.id === this.S, r = await app.run(here ? 'lib.voice' : 'lib.add', here ? { info, at: this.at / SEC, skip } : { infos: [info] }, { merge: 'voice' + z }); if (r?.items) { this.take = { item: r.items[0], clip: r.clip, at: this.at, sec: (end - z) / SR - lag, top: this.top }; app.goto(this.at); }
    } finally { this.state = ''; this.C = []; this.on('state'); }
  }
  /** 방금 녹음한 것을 타임라인에서 빼고 같은 자리에서 다시 녹음한다. 파일은 보관함에 남는다 */
  async again(o) { const t = this.take; if (!t || this.state) return; if (this.app.S?.id === this.S && this.app.L.by.has(t.item)) await this.app.run('edit.delete', { items: [t.item] }); this.take = null; this.app.goto(t.at); return this.start(o); }
}
