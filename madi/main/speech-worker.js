// 말을 글로 바꾸는 프로세스. 말이 있는 곳만 골라(silero VAD) 한 토막씩 받아쓴다(SenseVoice).

const path = require('node:path'), { respace } = require('./spacing.js');
const STOP = /[.,!?…·:;、。！？，]/, EACH = /[\u3040-\u30ff\u3400-\u9fff]/; // EACH: 글자마다 나누는 가나와 한자
const TWICE = /[가고기나네니다대도들라로리만면서시아어여은을의이자지하해]/; // 조사나 말끝이라서 본디 거듭될 수 있는 글자: 작가가, 마을을, 이해해, 떨어지지
/** 모델은 앞 조각의 끝 글자를 한 번 더 적을 때가 있다("이름", "름"). 거듭될 수 없는 글자면 버린다 */
function once(K) {
  let old = { t: '', at: 0 }; return K.filter(k => {
    const t = k.t.trim(); if (/^[가-힣]$/.test(t) && !TWICE.test(t) && old.t.length > 1 && old.t.endsWith(t) && k.at - old.at < .25) return false;
    if (t) old = { t, at: k.at }; return true;
  });
}
/** 글 조각들을 낱말로 묶는다. 빈칸으로 시작하면 새 낱말이고, 가나와 한자는 글자마다 나눈다. 한글의 띄어쓰기는 다시 정한다. [시작, 끝, 낱말, 앞말에 붙으면 1] */
function wordsOf(tokens, times, base, end) {
  const K = once(tokens.map((t, i) => ({ t: t.replace(/▁/g, ' '), at: times[i] ?? 0 }))), L = [], W = []; let gap = true;
  // 1) 조각을 글자로 푼다. 모델은 조각이 시작한 때만 알려 주므로 글자 수로 길이를 어림하되, 다음 조각의 시작을 넘지 않는다. 그래서 쉬는 동안까지 늘어나지 않는다
  K.forEach(({ t, at: from }, i) => {
    const C = [...t], long = C.map(c => !c.trim() ? 0 : /[가-힣\u3040-\u9fff]/.test(c) ? .16 : .07), all = long.reduce((s, v) => s + v, 0), k = all ? Math.min(1, ((K[i + 1]?.at ?? Infinity) - from) / all) : 0; let at = base + from;
    C.forEach((c, j) => { if (!c.trim()) gap = true; else { L.push({ c, a: at, b: at += long[j] * k, gap }); gap = false; } });
  });
  // 2) 띄어쓰기를 다시 정한다
  respace(L.map(u => u.c), L.map(u => u.gap)).forEach((g, i) => { L[i].gap = g; });
  // 3) 낱말로 묶는다. 문장부호는 앞말에 붙인다
  for (const u of L) { const w = W.at(-1); if (w && STOP.test(u.c)) w.t += u.c; else if (!w || u.gap || EACH.test(u.c)) W.push({ a: u.a, b: u.b, t: u.c, glue: !u.gap }); else { w.t += u.c; w.b = u.b; } }
  // 4) 조사 하나만 따로 남아 앞말의 끝과 같으면 두 번 적은 것이다("영향을 을")
  for (let i = W.length - 1; i > 0; i--) if (/^[을를은는에의]/.test(W[i].t) && !/[가-힣]/.test(W[i].t.slice(1)) && W[i - 1].t.endsWith(W[i].t[0])) W[i - 1].t += W.splice(i, 1)[0].t.slice(1);
  return W.map((w, i) => [+w.a.toFixed(2), +Math.max(w.a + .08, Math.min(W[i + 1]?.a ?? end, w.b + .2)).toFixed(2), w.t, ...(w.glue ? [1] : [])]);
}
/** 토막 앞뒤에 아주 작은 잡음(-66dB쯤)을 붙인다. 이 모델은 말이 바로 시작하면 한글 띄어쓰기를 자주 틀린다("조 금만 생각 을").
 *  60문장에서 낱말 안을 띄운 곳이 그대로 넣으면 78곳, 무음을 붙이면 26곳, 잡음을 붙이면 11곳이었다. 남은 것은 spacing.js가 고친다 */
const LEAD = 8000, TAIL = 4800, hush = n => { let s = 7; return Float32Array.from({ length: n }, () => { s = Math.imul(s, 48271) % 2147483647; return s / 2147483647 * .0003; }); };
function cushion(x) { const o = hush(LEAD + x.length + TAIL); for (let i = 0; i < x.length; i++) o[LEAD + i] += x[i]; return o; }
module.exports = { wordsOf, cushion, LEAD };

if (process.parentPort) {
  const DIR = process.argv.at(-1), P = process.parentPort; let so = null, vad = null; const recs = new Map();
  const rec = lang => { if (!recs.has(lang)) { for (const r of recs.values()) r.free?.(); recs.clear(); recs.set(lang, so.createOfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { senseVoice: { model: path.join(DIR, 'model.int8.onnx'), language: lang, useInverseTextNormalization: 1 }, tokens: path.join(DIR, 'tokens.txt'), numThreads: 1, provider: 'cpu', debug: 0 } })); } return recs.get(lang); };
  P.on('message', e => {
    const { n, pcm, lang } = e.data; try {
      so ||= require('./vendor/sherpa/index.js'); const x = new Float32Array(pcm), R = rec(['ko', 'en', 'ja', 'zh'].includes(lang) ? lang : 'auto'), out = []; vad ||= so.createVad({ sileroVad: { model: path.join(DIR, 'silero_vad.onnx'), threshold: .45, minSilenceDuration: .3, minSpeechDuration: .2, maxSpeechDuration: 14, windowSize: 512 }, sampleRate: 16000, numThreads: 1, provider: 'cpu', debug: 0, bufferSizeInSeconds: 60 }); vad.reset?.(); vad.clear();
      const take = () => { while (!vad.isEmpty()) { const s = vad.front(); vad.pop(); const a = Math.max(0, s.start - 1600), y = x.subarray(a, Math.min(x.length, s.start + s.samples.length + 1600)), st = R.createStream(); st.acceptWaveform(16000, cushion(y)); R.decode(st); const r = R.getResult(st); st.free(); out.push(...wordsOf(r.tokens || [], (r.timestamps || []).map(t => Math.max(0, t - LEAD / 16000)), a / 16000, (a + y.length) / 16000)); P.postMessage({ n, at: Math.min(.99, (s.start + s.samples.length) / x.length) }); } };
      let told = 0; for (let i = 0; i + 512 <= x.length; i += 512) { vad.acceptWaveform(x.subarray(i, i + 512)); take(); if (i - told > 16000 * 20) { told = i; P.postMessage({ n, at: i / x.length }); } } vad.flush(); take(); P.postMessage({ n, words: out });
    } catch (x) { P.postMessage({ n, error: '받아쓰지 못했습니다. ' + (x?.message || x) }); }
  });
}
