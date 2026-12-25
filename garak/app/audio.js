// 소리 장치와 엔진(워크릿)을 잇는다. 프로젝트가 바뀌면 바뀐 트랙만 다시 풀어 보낸다.

import { song, cells, auto, channel, zonesOf, tempoMsg } from './engine/compile.js';
import { SHARED, HEAD, SLOTS, RING } from './engine/core.js';
import { SR } from './music/time.js';
import { endOf, mapOf, trackOf, region, uid } from './model/project.js';
import { toast } from './ui/pop.js';

export class Audio {
  constructor(app) {
    this.app = app; this.shared = new SharedArrayBuffer(SHARED); this.head = new Float64Array(this.shared, 0, HEAD); this.met = new Float32Array(this.shared, HEAD * 8, SLOTS * 2); this.ring = new Float32Array(this.shared, HEAD * 8 + SLOTS * 8, RING); this.slots = new Map(); this.sent = new Map(); this.q = []; this.playing = false; this.recording = false; this.count = 0; this.playCell = {}; this.held = new Map(); this.at = 0; this.turn = 0;
    app.on('doc', () => this.reset()); app.on('state', () => this.sync()); app.on('wave', () => { this.sent.forEach(s => { s.song = null; }); this.sync(); });
  }
  async start() {
    const o = { sampleRate: SR, latencyHint: 'interactive' }, c = this.ctx = new AudioContext(o); await c.audioWorklet.addModule(new URL('./engine/worklet.js', import.meta.url)); const n = this.node = new AudioWorkletNode(c, 'garak', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { shared: this.shared } }); n.connect(c.destination); n.port.onmessage = e => this.hear(e.data); n.onprocessorerror = () => { this.app.fail(new Error('소리 엔진이 멈췄습니다. 앱을 다시 켜 주세요.')); }; this.send(...this.q.splice(0)); if (this.app.prefs.output) this.setOutput(this.app.prefs.output).catch(() => { }); c.resume?.();
  }
  send(...m) { if (!m.length) return; if (this.node) this.node.port.postMessage(m); else this.q.push(...m); }
  asset(id, ch) { this.send({ do: 'asset', id, ch }); }
  hear(m) {
    const { app } = this; if (m.turn != null && m.turn !== this.turn) return; // 멈추자마자 다시 재생하면, 앞 재생이 멈췄다는 소식이 뒤늦게 온다
    switch (m.on) {
      case 'stop': this.playing = false; this.playCell = {}; app.emit('transport'); break; case 'end': this.playing = false; app.emit('transport'); break; case 'play': break;
      case 'cell': if (m.cell) this.playCell[m.id] = m.cell; else delete this.playCell[m.id]; app.emit('cells'); break; case 'in': this.take(m); break; case 'wrap': this.wrap?.(m.pos); break; case 'fx': this.fxInfo = m; app.emit('fxinfo'); break; case 'auditioned': app.emit('auditioned'); break; case 'error': console.error('소리 엔진', m.text); if (!this.told) { this.told = true; app.fail(new Error('소리를 계산하다 오류가 났습니다: ' + m.text.split('\n')[0])); } break;
    }
  }

  /* ── 프로젝트 보내기 ── */
  reset() { for (const id of this.sent.keys()) this.send({ do: 'gone', id }); this.sent.clear(); this.slots.clear(); this.stop(); this.at = 0; this.sync(); }
  slot(id) { if (!this.slots.has(id)) { const used = new Set(this.slots.values()); let i = 0; while (used.has(i)) i++; this.slots.set(id, Math.min(SLOTS - 1, i)); } return this.slots.get(id); }
  sync() {
    const P = this.app.P; if (!P) return; const L = [], cx = this.app.assets.ctx(), glob = this.glob; if (!glob || glob.tempo !== P.tempo || glob.sig !== P.sig) L.push(tempoMsg(P)); const base = !glob || glob.tempo !== P.tempo || glob.sig !== P.sig, chs = base || glob.chords !== P.chords || glob.key !== P.key, tr = !glob || glob.tracks !== P.tracks;
    if (tr || chs) { const seen = new Set(); for (const t of P.tracks) { seen.add(t.id); let s = this.sent.get(t.id); if (!s) this.sent.set(t.id, s = {}); const m = { id: t.id }; let ch = false; const c = channel(t, P);
        for (const k of ['vol', 'pan', 'hush', 'mon', 'out', 'drum', 'kind', 'name']) if (s[k] !== c[k]) { s[k] = m[k] = c[k]; ch = true; } for (const k of ['fx', 'mfx', 'sends']) if (s[k] !== t[k]) { s[k] = t[k]; m[k] = t[k]; ch = true; } if (s.slot == null) { s.slot = m.slot = this.slot(t.id); ch = true; }
        if (s.inst !== t.inst || (t.inst?.type === 'sampler' && !s.zoned) || (t.inst?.type === 'sf' && !s.zoned)) { s.inst = t.inst; m.inst = c.inst; if (t.inst && ['sf', 'sampler'].includes(t.inst.type)) { const z = zonesOf(t, cx); s.zoned = !!z?.length; m.zones = z; } ch = true; }
        const wait = t.regions.some(r => r.kind === 'audio'); if (s.song !== t.regions || chs) { Object.assign(m, song(t, P, cx)); s.song = t.regions; ch = true; } if (s.auto !== t.auto || s.amode !== t.amode || base) { m.auto = auto(t, P); s.auto = t.auto; s.amode = t.amode; ch = true; } if (s.cells !== t.cells || chs) { m.cells = cells(t, P, cx); s.cells = t.cells; ch = true; } void wait; if (ch) L.push({ do: 'strip', s: m }); }
      for (const id of [...this.sent.keys()]) if (!seen.has(id) && !id.startsWith('~')) { this.sent.delete(id); this.slots.delete(id); L.push({ do: 'gone', id }); } }
    if (!glob || glob.cycle !== P.cycle || base) { const m = mapOf(P); L.push({ do: 'cycle', on: P.cycle.on, a: m.smp(P.cycle.a), b: m.smp(P.cycle.b) }); } if (!glob || glob.metro !== P.metro) L.push({ do: 'metro', on: P.metro.on, vol: P.metro.vol, rec: false });
    const end = mapOf(P).smp(Math.max(endOf(P), 4)) + SR; if (end !== this.end) L.push({ do: 'end', at: this.end = end }); this.glob = P; this.send(...L);
  }
  /** 악기 꾸러미가 다 읽히면 소리 없는 트랙을 다시 보낸다 */
  refont() { for (const s of this.sent.values()) s.zoned = false; this.sync(); }

  /* ── 재생 ── */
  get pos() { return this.head[1]; } get cpu() { return this.head[7]; }
  /** 지금 귀에 들리는 자리(박). 장치 지연과 효과 지연을 뺀다 */
  get beat() { const P = this.app.P; if (!P) return 0; if (!this.playing) return this.at; const lag = ((this.ctx?.outputLatency || 0) + (this.ctx?.baseLatency || 0)) * SR + this.head[4]; let p = this.head[1] - lag; const m = mapOf(P); if (P.cycle.on) { const a = m.smp(P.cycle.a), b = m.smp(P.cycle.b); if (p < a && this.head[1] >= a && this.head[1] < b && this.looped) p += b - a; } return m.beat(Math.max(0, p) / SR); }
  seek(b) { b = Math.max(0, b); this.at = b; this.looped = false; this.send({ do: 'seek', pos: mapOf(this.app.P).smp(b) }); this.app.emit('transport'); }
  /** cue: 재생과 함께 엔진에 닿아야 하는 말. 따로 보내면 그사이에 엔진이 한 번 돌 수 있다 */
  play(from, { count = 0, cue = [] } = {}) { const P = this.app.P; if (!P) return; this.ctx?.resume(); let b = from ?? this.at; if (P.cycle.on && !this.recording && (b < P.cycle.a || b >= P.cycle.b) && from == null) b = P.cycle.a; this.at = b; this.wrap = () => { this.looped = true; this.onwrap?.(); }; this.looped = false; this.playing = true; this.send({ do: 'play', pos: mapOf(P).smp(b), count, turn: ++this.turn }, ...cue); this.app.bridge.busy?.(true); this.app.emit('transport'); }
  stop() { if (this.recording) this.endRec(); const b = this.playing && this.app.P ? this.beat : this.at; this.playing = false; this.send({ do: 'stop' }); if (this.app.P) this.at = b; this.playCell = {}; this.app.bridge.busy?.(false); this.app.emit('transport'); this.app.emit('cells'); }
  toggle() { if (this.playing) this.stop(); else this.play(); }
  /** 손잡이를 끄는 동안 바로 들리게 한다(기록은 놓을 때) */
  set(id, to, v) { this.send({ do: 'set', id, to, v }); }
  watch(id, fx) { if (this.watching === id && this.wfx === fx) return; this.watching = id; this.wfx = fx; this.send({ do: 'watch', id, fx }); }
  level(id) { const i = this.slots.get(id); return i == null ? [0, 0] : [this.met[i * 2], this.met[i * 2 + 1]]; }
  get loud() { const h = this.head; return { m: h[8], s: h[9], i: h[10], peak: h[11] }; }
  /** 최근 소리 n표본(스펙트럼 그리기) */
  tail(n, out) { const w = this.head[6] | 0; for (let i = 0; i < n; i++) out[i] = this.ring[(w - n + i + RING) & (RING - 1)]; return out; }

  /* ── 건반으로 치기 ── */
  note(on, p, v = 100, id) { const t = id ? trackOf(this.app.P, id) : this.live(); if (!t?.inst) return; this.ctx?.resume(); this.send({ do: 'note', id: t.id, on: on ? 1 : 0, p, v }); const b = this.beat; if (on) { this.held.set(t.id + p, { b, v, t: t.id, w: this.passes || 0 }); this.app.emit('keys', p, true); } else { const h = this.held.get(t.id + p); this.held.delete(t.id + p); this.app.emit('keys', p, false); if (h && this.recording && !this.head[3]) this.recNotes.push({ t: t.id, p, v: h.v, b: h.b, e: b, w: h.w, w2: this.passes || 0 }); } }
  cc(k, v) { const t = this.live(); if (!t) return; this.send({ do: 'cc', id: t.id, k, v }); if (this.recording) this.recCc.push({ t: t.id, k: k === 'bend' ? 2 : k === 'wheel' ? 3 : 4, v, b: this.beat }); }
  live() { const P = this.app.P, s = this.app.track; return s?.inst ? s : P?.tracks.find(t => t.arm && t.inst); }
  /** 잠깐 들려주기: 음 하나 */
  blip(id, p, v = 96, ms = 220) { if (this.playing && this.app.prefs.quietEdit) return; this.send({ do: 'note', id, on: 1, p, v }); setTimeout(() => this.send({ do: 'note', id, on: 0, p, v: 0 }), ms); }
  /** 프로젝트에 넣지 않고 소리 듣기 */
  audition(id, vol) { this.ctx?.resume(); this.send({ do: 'audition', id, vol }); }
  /** 루프 미리 듣기: 보이지 않는 트랙 하나로 되풀이한다 */
  preview(strip) { this.ctx?.resume(); if (!strip) { this.previewing = null; this.send({ do: 'cell', id: '~try', cell: null, q: 0 }); if (this.trying) { this.trying = false; this.send({ do: 'stop' }); } this.app.emit('auditioned'); return; } this.previewing = strip.tag; this.send({ do: 'strip', s: { id: '~try', kind: 'inst', slot: 255, vol: -3, pan: 0, hush: false, out: 'master', sends: [], mfx: [], auto: [], notes: [], cc: [], clips: [], ...strip } }); if (!this.playing) { this.trying = true; this.send({ do: 'play', pos: 1e9 }); } this.send({ do: 'cell', id: '~try', cell: 'x', q: 0 }); }

  /* ── 라이브 루프 ── */
  launch(track, scene, q = 4) { this.cue([[track, scene]], q); }
  /** 여러 트랙의 칸을 한꺼번에 시작하거나(장면) 멈춘다(null). 한 묶음으로 보내야 모두 같은 박에서 바뀐다 */
  cue(list, q = 4) { const L = list.map(([id, cell]) => ({ do: 'cell', id, cell, q })); if (!L.some(c => c.cell)) return this.send(...L); this.ctx?.resume(); if (this.trying) this.preview(null); if (this.playing) this.send(...L); else this.play(this.at, { cue: L }); }
  halt(track, q = 4) { this.send({ do: 'cell', id: track, cell: null, q }); }

  /* ── 녹음 ── */
  async input() { const p = this.app.prefs, key = p.input || 'default'; if (this.src && this.srcKey === key) return; if (await this.app.bridge.mic?.() === 'denied') throw Object.assign(new Error('마이크를 쓸 수 없습니다. 시스템 설정 > 개인정보 보호 및 보안 > 마이크에서 가락을 켜 주세요.'), { soft: true }); this.src?.disconnect(); this.stream?.getTracks().forEach(t => t.stop()); this.stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(p.input ? { deviceId: { exact: p.input } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } } }); this.src = this.ctx.createMediaStreamSource(this.stream); this.src.connect(this.node); this.srcKey = key; }
  async record() {
    const { app } = this, P = app.P; if (this.recording) return this.stop(); const arm = P.tracks.filter(t => t.arm), T = arm.length ? arm : app.track && ['audio', 'inst'].includes(app.track.kind) ? [app.track] : []; if (!T.length) throw Object.assign(new Error('녹음할 트랙을 고르거나 R 단추를 켜세요.'), { soft: true }); const wav = T.filter(t => t.kind === 'audio'); if (wav.length) await this.input();
    this.recT = T.map(t => t.id); this.recNotes = []; this.recCc = []; this.chunks = []; this.passes = 0; this.recording = true; this.recAudio = wav.map(t => t.id); const m = this.app.map, b = this.playing ? this.beat : this.at, n = app.prefs.countIn; this.onwrap = () => { this.passes++; }; this.recFrom = b; this.send({ do: 'rec', on: true }); if (!this.playing) this.play(b, { count: P.metro.count === 0 ? 0 : n }); else app.emit('transport'); void m;
  }
  take(m) { if (this.recAudio?.length || this.finishing) this.chunks.push(m); this.app.emit('rec'); }
  /** 멈추면 녹음한 것을 조각으로 만든다. 되풀이 구간에서 여러 번 녹음하면 테이크로 묶는다 */
  endRec() {
    if (!this.recording) return; this.recording = false; this.onwrap = null; this.send({ do: 'rec', on: false }); for (const [k, h] of this.held) { this.recNotes.push({ t: h.t, p: +k.slice(h.t.length), v: h.v, b: h.b, e: this.beat, w: h.w, w2: this.passes }); } const notes = this.recNotes, cc = this.recCc, T = this.recT, au = this.recAudio; this.finishing = true; const end = this.beat;
    setTimeout(() => { this.finishing = false; const C = this.chunks; this.chunks = []; this.keep(notes, cc, T, au, C, end).catch(e => this.app.fail(e)); }, 160);
  }
  async keep(notes, cc, T, au, C, end) {
    const { app } = this, P0 = app.P, m = app.map, G = app.prefs, cyc = P0.cycle.on && P0.cycle.b > P0.cycle.a ? P0.cycle : null, put = [], assets = {}; for (const id of T) { const N = notes.filter(n => n.t === id); if (!N.length) continue; const a = m.barStart(Math.min(...N.map(n => n.b))), z = Math.max(...N.map(n => n.e < n.b ? cyc?.b ?? n.b + 1 : n.e)), bl = m.barLen(a), len = Math.max(bl, Math.ceil((z - a) / bl - 1e-3) * bl); put.push([id, region('midi', { b: a, len, name: '녹음', notes: N.map((n, i) => ({ i, b: n.b - a, l: Math.max(.05, (n.e < n.b ? (cyc?.b ?? n.b + 1) : n.e) - n.b), p: n.p, v: n.v })), cc: cc.filter(c => c.t === id).map(c => ({ b: c.b - a, k: c.k, v: c.v })) })]); }
    if (au.length && C.length) {
      // 자리가 이어지는 묶음끼리 모은다. 되풀이로 돌아간 곳에서 새 테이크가 시작된다
      const runs = []; for (const c of C) { const r = runs.at(-1); if (r && Math.abs(r.pos + r.n - c.pos) < 256) { r.ch.push(c.ch); r.n += c.ch[0].length; } else runs.push({ pos: c.pos, n: c.ch[0].length, ch: [c.ch] }); } const lag = Math.round(((this.ctx.outputLatency || 0) + (this.ctx.baseLatency || .003) + (this.stream?.getAudioTracks()[0]?.getSettings().latency || .006)) * SR + this.head[4] + (G.latency || 0) * SR / 1000), out = [];
      for (const r of runs) { if (r.n < SR * .15) continue; const k = r.ch[0].length, ch = Array.from({ length: k }, () => new Float32Array(new SharedArrayBuffer(r.n * 4))); let o = 0; for (const c of r.ch) { ch.forEach((x, i) => x.set(c[i] || c[0], o)); o += c[0].length; } if (k === 2) { let d = 0, s = 0; for (let i = 0; i < r.n; i += 9) { d += Math.abs(ch[0][i] - ch[1][i]); s += Math.abs(ch[0][i]); } if (d < s * .001) ch.length = 1; } const x = await app.assets.add(`테이크 ${out.length + 1}`, ch); assets[x.id] = x.meta; out.push({ a: x.id, pos: r.pos, n: r.n }); }
      for (const id of au) if (out.length) { const f = out[0], p0 = Math.min(...out.map(x => x.pos)), b = m.beat(p0 / SR), n = Math.max(...out.map(x => x.pos + x.n)) - p0, takes = out.map((x, i) => ({ a: x.a, off: (lag - (x.pos - p0)) / SR, name: '테이크 ' + (i + 1) })); const sec = Math.max(.1, (n - lag) / SR), len = m.beat((p0 / SR) + sec) - b; put.push([id, region('audio', { b, len, a: f.a, name: '녹음', ...(out.length > 1 ? { takes, comp: [{ e: 1e9, k: out.length - 1 }], off: 0 } : { off: lag / SR }) })]); }
    } if (!put.length) { if (au.length) toast('녹음된 소리가 없습니다. 입력 장치를 확인하세요.', { kind: 'warn' }); return; }
    const P = app.P; app.doc.push('녹음', { ...P, assets: { ...P.assets, ...assets }, tracks: P.tracks.map(t => { const N = put.filter(x => x[0] === t.id).map(x => x[1]); return N.length ? { ...t, regions: [...t.regions, ...N] } : t; }) }); app.pick({ regions: put.map(x => x[1].id) }); void end; void uid;
  }

  /* ── 장치 ── */
  async devices() { const L = await navigator.mediaDevices.enumerateDevices(); return { ins: L.filter(d => d.kind === 'audioinput'), outs: L.filter(d => d.kind === 'audiooutput') }; }
  async setOutput(id) { await this.ctx.setSinkId?.(id || ''); }
  async midi() { if (this.midiOn) return; this.midiOn = true; try { const a = this.ma = await navigator.requestMIDIAccess(); const hook = () => { for (const i of a.inputs.values()) i.onmidimessage = e => this.midiIn(e.data); this.app.emit('midi'); }; a.onstatechange = hook; hook(); } catch { /* 건반이 없거나 허락하지 않음 */ } }
  midiIn([s, a, b]) { const k = s >> 4; if (k === 9 && b) this.note(true, a, b); else if (k === 8 || k === 9) this.note(false, a); else if (k === 14) this.cc('bend', ((b << 7 | a) - 8192) / 4096); else if (k === 11) { if (a === 64) this.cc('pedal', b > 63 ? 1 : 0); else if (a === 1) this.cc('wheel', b / 127); this.app.emit('learn', a, b / 127); } }
  get midiNames() { return this.ma ? [...this.ma.inputs.values()].map(i => i.name) : []; }
}
