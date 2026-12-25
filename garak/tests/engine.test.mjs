// 소리 엔진과 분석, 파일 형식, 명령을 화면 없이 시험한다. 답을 아는 소리를 만들어 넣고 재어 본다.
//   실행   node --test tests/engine.test.mjs        (먼저 bash tools/fetch.sh로 악기 소리를 받는다)
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const D = new URL('../app/', import.meta.url), at = p => import(new URL(p, D));
const [A, F, T, { yin }, { chordName, parseChord }, { ROOTS, FX, defaults }, { INST }, { Sf2 }, { Loudness }] = await Promise.all([at('dsp/analysis.js'), at('dsp/files.js'), at('dsp/stretch.js'), at('engine/dsp.js'), at('music/theory.js'), at('engine/fx.js'), at('engine/inst.js'), at('engine/sf2.js'), at('engine/dsp.js')]);
const [{ Doc }, { blank, mapOf, trackOf, findRegion, load, dump }, { COMMANDS, Ctx }, { whole, render }, { Core }, { TempoMap }] = await Promise.all([at('model/doc.js'), at('model/project.js'), at('commands.js'), at('engine/compile.js'), at('engine/core.js'), at('music/time.js')]);
const sr = 48000, near = (a, b, d, m = '') => assert.ok(Math.abs(a - b) <= d, `${m} ${a} ≠ ${b} ±${d}`), midi = f => 69 + 12 * Math.log2(f / 440);
const bank = new URL('vendor/GeneralUser-GS.sf2', D), has = fs.existsSync(bank); let sf; const SF = () => { if (!sf) { const b = fs.readFileSync(bank); sf = new Sf2(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); } return sf; };
const saw = (n, f) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let h = 1; h < 9; h++) s += Math.sin(2 * Math.PI * f * h * i / sr) / h; x[i] = s * .2; } return x; };
const clicks = (bpm, sec) => { const x = new Float32Array(sr * sec); for (let k = 0; k * 60 / bpm < sec; k++) { const a = Math.round(k * 60 / bpm * sr) + 3000; for (let i = 0; i < 4000 && a + i < x.length; i++) x[a + i] += Math.sin(i * .02 * (k % 2 ? 3 : 1)) * Math.exp(-i / 700) * .7; } return x; };
const app = () => { const a = { doc: new Doc(blank()), sel: { tracks: [], regions: [], notes: new Set(), edit: null }, get P() { return this.doc.state; }, get map() { return mapOf(this.P); }, get track() { return trackOf(this.P, this.sel.tracks[0]); }, get region() { return this.sel.edit ? findRegion(this.P, this.sel.edit) : null; }, pick(o) { Object.assign(this.sel, o); if (o.regions && !('edit' in o)) this.sel.edit = o.regions.at(-1) || null; }, emit() {}, assets: {} }; a.run = async (id, p = {}, by = 'claude') => COMMANDS[id].run(new Ctx(a, by), p); return a; };

test('효과마다 큰 소리, 작은 소리, 무음에서 숫자가 깨지지 않는다', () => {
  for (const [id, X] of Object.entries(FX)) { if (!X.make) continue; const f = new X.make(sr); f.set({ ...defaults(X.params) }); const c = { bpm: 120, beat: 0, playing: true, side: null }; let pk = 0; for (let b = 0; b < 380; b++) { const L = new Float32Array(128), R = new Float32Array(128), g = b < 120 ? 1.4 : b < 240 ? .01 : 0; for (let i = 0; i < 128; i++) { L[i] = g * Math.sin((b * 128 + i) * .06); R[i] = g * Math.sin((b * 128 + i) * .061); } f.run(L, R, 128, c); for (let i = 0; i < 128; i++) { assert.ok(Number.isFinite(L[i]) && Number.isFinite(R[i]), id); pk = Math.max(pk, Math.abs(L[i])); } } assert.ok(pk < 16, `${id} ${pk}`); }
});
test('소리 크기: 0dBFS 1kHz 스테레오는 0 LUFS 근처, 23dB 낮추면 −23', () => { for (const [g, want] of [[1, 0], [10 ** (-23 / 20), -23]]) { const x = new Float32Array(sr * 4).map((_, i) => g * Math.sin(2 * Math.PI * 997 * i / sr)), l = new Loudness(sr); l.run(x, x, x.length); near(l.whole(), want, .15, 'LUFS'); } });
test('악기: 누른 음과 같은 높이가 난다', { skip: !has && '악기 소리 파일이 없다' }, () => {
  const play = (k, p, zones) => { const I = new INST[k].make(sr); I.set({ ...defaults(INST[k].params) }); if (zones) I.zones(zones); const N = sr, L = new Float32Array(N), R = new Float32Array(N); I.on(p, 100); for (let i = 0; i + 128 <= N; i += 128) I.run(L.subarray(i, i + 128), R.subarray(i, i + 128), 128, { bpm: 120, beat: 0, playing: true }); return midi(yin(L, 9000, 8192, sr, 30, 1500).f); };
  for (const p of [45, 57, 69]) near(play('pluck', p), p, .15, 'pluck'); for (const prog of [0, 24, 48, 56, 73]) for (const p of [57, 69]) near(play('sf', p, SF().zones(0, prog, sr)), p, .25, '악기 ' + prog);
});
test('빠르기와 첫 박', () => { for (const b of [70, 92, 128]) { const t = A.tempo(clicks(b, 12), sr); near(t.bpm, b, .3, '빠르기'); } });
test('조와 화음', () => {
  const seq = ['Am', 'F', 'C', 'G'], x = new Float32Array(sr * 16); seq.concat(seq).forEach((n, k) => { const c = parseChord(n), iv = { maj: [0, 4, 7], min: [0, 3, 7] }[c.type]; for (const v of [...iv, -12]) { const f = 440 * 2 ** ((57 + ((c.root - 9 + 12) % 12) + v - 69) / 12); for (let i = 0; i < sr * 2; i++) { let s = 0; for (let h = 1; h < 5; h++) s += Math.sin(2 * Math.PI * f * h * i / sr) / h; x[k * sr * 2 + i] += s * .06 * Math.min(1, i / 400) * Math.exp(-i / 60000); } } });
  const k = A.key(x, sr); assert.ok(['Aminor', 'Cmajor'].includes(ROOTS[k.root] + k.scale), ROOTS[k.root] + k.scale); const got = A.chords(x, sr, .5).map(chordName); for (const n of seq) assert.ok(got.some(g => g.startsWith(n)), n + ' / ' + got.join(' '));
});
test('늘이기: 길이는 바뀌고 높이는 그대로, 옮기기: 길이는 그대로 높이만', () => {
  const n = sr * 3, x = saw(n, 220), pit = y => midi(yin(y, 40000, 4096, sr, 50, 1500).f);
  for (const [r, p] of [[1.5, 0], [.66, 0], [1, 5], [1, -7]]) { const y = T.stretch([x], sr, T.warpMap(null, r, 3), p ? () => p : null)[0]; near(y.length / sr, 3 * r, .02, '길이'); near(pit(y), 57 + p, .1, '높이'); }
  const c = new Float32Array(sr * 2); let s = 7; for (let j = 0; j < 4; j++) for (let i = 0; i < 3000; i++) { s = s * 16807 % 2147483647; c[j * 24000 + 2400 + i] = (s / 1073741824 - 1) * Math.exp(-i / 500) * .8; } const y = T.stretch([c], sr, T.warpMap([[.55, .55], [1.05, 1.25], [1.55, 1.55]], 1, 2))[0], o = A.onsets(y, sr); [.05, .55, 1.25, 1.55].forEach((t, i) => near(o[i], t, .012, '타격 ' + i));
});
test('노래를 음으로 나눈다', () => { const n = sr * 3, x = new Float32Array(n); let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr, p = [57, 60, 59][Math.min(2, t | 0)] + .3 * Math.sin(t * 35); ph += 440 * 2 ** ((p - 69) / 12) / sr; let s = 0; for (let h = 1; h < 7; h++) s += Math.sin(2 * Math.PI * ph * h) / h; x[i] = s * .2 * Math.min(1, (t % 1) * 20) * Math.min(1, (1 - t % 1) * 20); } const N = A.notes(A.pitch(x, sr)); assert.equal(N.length, 3); [57, 60, 59].forEach((p, i) => near(N[i].p, p, .15, '음')); });
test('WAV와 MIDI를 쓰고 다시 읽는다', () => {
  const x = saw(sr, 220); for (const b of [16, 24, 32]) { const r = F.readWav(F.wav([x, x], sr, b)); assert.equal(r.sr, sr); let e = 0; for (let i = 0; i < x.length; i++) e = Math.max(e, Math.abs(r.ch[1][i] - x[i])); assert.ok(e < 2 ** (2 - b) + 1e-6, `${b}비트 ${e}`); }
  const m = F.readMidi(F.writeMidi({ tempo: [{ b: 0, bpm: 92 }, { b: 8, bpm: 120 }], sig: [{ b: 0, n: 3, d: 4 }], tracks: [{ name: '피아노', prog: 3, notes: [{ b: 0, l: 1, p: 60, v: 100 }, { b: 1.5, l: .5, p: 64, v: 80 }] }, { name: '드럼', drum: true, notes: [{ b: 0, l: .25, p: 36, v: 127 }] }] })); assert.equal(m.tracks.length, 2); assert.equal(m.tracks[0].name, '피아노'); near(m.tempo[1].bpm, 120, .01); assert.deepEqual(m.tracks[0].notes.map(n => [n.b, n.p, n.v]), [[0, 60, 100], [1.5, 64, 80]]);
});
test('빠르기가 바뀌는 곡에서 박과 초가 맞는다', () => { const m = new TempoMap([{ b: 0, bpm: 60 }, { b: 4, bpm: 120 }], [{ b: 0, n: 4, d: 4 }]); near(m.sec(4), 4, 1e-9); near(m.sec(8), 6, 1e-9); for (const b of [0, 1.3, 4, 7.7, 100]) near(m.beat(m.sec(b)), b, 1e-9); });
test('음은 제 표본에서 시작하고, 곡 전체를 그려도 소리가 깨지지 않는다', { skip: !has && '악기 소리 파일이 없다' }, async () => {
  const a = app(); await a.run('song.tempo', { bpm: 92 }); await a.run('song.chords', { text: 'Am7 | F | C G | %' }); for (const [role, style] of [['drums', 'boombap'], ['bass', 'pop'], ['keys', 'jazz']]) await a.run('player.new', { role, style, bars: 4 });
  const S = whole(a.P, { sf: (b, p) => SF().zones(b, p, sr), raw: () => null, wave: k => ({ key: k, map: s => s }) }); let pk = 0, bad = 0, first = -1, n = 0; for await (const c of render(Core, a.P, S, new Map(), { from: 0, to: 16 })) for (const v of c.L) { if (!Number.isFinite(v)) bad++; if (first < 0 && Math.abs(v) > 1e-3) first = n; pk = Math.max(pk, Math.abs(v)); n++; } assert.equal(bad, 0); assert.ok(pk > .05 && pk < 1.0001, 'peak ' + pk); assert.ok(first >= 0 && first < 2400, '첫 소리 ' + first);
});
test('곡이 끝나기 직전에 누른 칸도 다음 마디에 시작한다', () => {
  const C = new Core(sr), L = new Float32Array(128), R = new Float32Array(128), said = [], go = n => { for (let i = 0; i < n; i += 128) { C.process(null, [L, R], 128); said.push(...C.out.splice(0).map(x => x[0])); } };
  C.msg({ do: 'strip', s: { id: 't', kind: 'inst', slot: 0, vol: 0, pan: 0, out: 'master', cells: { s1: { n: sr, notes: [], cc: [], clips: [] } } } }); C.msg({ do: 'end', at: sr }); C.msg({ do: 'play', pos: 0, turn: 7 }); go(sr / 2); C.msg({ do: 'cell', id: 't', cell: 's1', q: 4 }); go(sr * 2);
  assert.deepEqual(said.filter(m => m.on !== 'play'), [{ on: 'cell', id: 't', cell: 's1', turn: 7 }]); assert.equal(C.playing, true); C.msg({ do: 'stop' }); go(128); assert.deepEqual(said.at(-1), { on: 'stop', turn: 7 });
  said.length = 0; C.msg({ do: 'play', pos: 0, turn: 8 }); go(sr * 2); assert.deepEqual(said.slice(1).map(m => m.on + m.turn), ['stop8', 'end8'], '칸이 없으면 곡의 끝에서 멈춘다');
});
test('명령: 쓰고, 나누고, 효과를 걸고, 되돌리고, 저장한 것을 다시 읽는다', async () => {
  const a = app(), t = await a.run('track.new', { patch: '플루트', name: '리드' }), before = dump(a.P), m = await a.run('midi.melody', { track: t.track, text: '0 2 4 - 7 4 . 2' }); await a.run('region.split', { regions: [m.region], at: 2.25 }); const R = trackOf(a.P, t.track).regions; assert.equal(R.length, 2); assert.equal(R[0].len, 2.25); near(R[1].b, 2.25, 1e-9);
  await a.run('fx.add', { track: t.track, type: 'delay', params: { mix: 20 } }); await a.run('auto.set', { track: t.track, to: 'vol', points: [[0, -20], ['5:1', 0]] }); const Q = load(JSON.parse(dump(a.P))); assert.deepEqual(JSON.parse(dump(Q)), JSON.parse(dump(a.P)));
  await assert.rejects(a.run('fx.add', { track: t.track, type: '없는 효과' })); await assert.rejects(a.run('track.new', { patch: '피아노 연주자' }), /비슷한 것/); assert.ok(a.doc.history.slice(1).every(h => h.by === 'claude')); for (let i = 0; i < 20 && dump(a.P) !== before; i++) a.doc.go(a.doc.hi - 1); assert.equal(dump(a.P), before);
});
