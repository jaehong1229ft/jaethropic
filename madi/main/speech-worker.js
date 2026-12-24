// 말을 글로 바꾸는 프로세스. 말이 있는 곳만 골라(silero VAD) 한 토막씩 받아쓴다(SenseVoice).

const path = require('node:path');
/** 글 조각들을 낱말로 묶는다. 빈칸으로 시작하면 새 낱말이고, 한자와 가나는 글자마다 나눈다. [시작, 끝, 낱말, 앞말에 붙으면 1] */
function wordsOf(tokens, times, base, end) {
  const W = [], cjk = /^[\u3040-\u30ff\u3400-\u9fff]/; tokens.forEach((t, i) => { const s = t.replace(/▁/g, ' '), x = s.trim(), at = base + (times[i] ?? 0), punct = /^[.,!?…·:;、。！？，]+$/.test(x), last = W.at(-1); if (!x) { if (last) last.shut = true; return; } if (punct && last) { last.t += x; last.shut = false; return; } if (!last || last.shut || /^\s/.test(s) || cjk.test(x)) W.push({ a: at, t: x, glue: !!last && !last.shut && !/^\s/.test(s) }); else { last.t += x; last.b = at; } });
  // 모델은 글자가 시작한 때만 알려 준다. 끝은 다음 낱말의 시작까지로 보되, 쉬는 동안까지 늘어나지 않게 글자 수로 어림해 끊는다
  return W.map((w, i) => { const n = W[i + 1], most = Math.max(w.b ?? w.a, w.a) + .18 + .14 * Math.min(4, w.t.length); return [+w.a.toFixed(2), +Math.max(w.a + .08, Math.min(n ? n.a : end, most)).toFixed(2), w.t, ...(w.glue ? [1] : [])]; });
}
module.exports = { wordsOf };

if (process.parentPort) {
  const DIR = process.argv.at(-1), P = process.parentPort; let so = null, vad = null; const recs = new Map();
  const rec = lang => { if (!recs.has(lang)) { for (const r of recs.values()) r.free?.(); recs.clear(); recs.set(lang, so.createOfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { senseVoice: { model: path.join(DIR, 'model.int8.onnx'), language: lang, useInverseTextNormalization: 1 }, tokens: path.join(DIR, 'tokens.txt'), numThreads: 1, provider: 'cpu', debug: 0 } })); } return recs.get(lang); };
  P.on('message', e => {
    const { n, pcm, lang } = e.data; try {
      so ||= require('./vendor/sherpa/index.js'); const x = new Float32Array(pcm), R = rec(['ko', 'en', 'ja', 'zh'].includes(lang) ? lang : 'auto'), out = []; vad ||= so.createVad({ sileroVad: { model: path.join(DIR, 'silero_vad.onnx'), threshold: .45, minSilenceDuration: .3, minSpeechDuration: .2, maxSpeechDuration: 14, windowSize: 512 }, sampleRate: 16000, numThreads: 1, provider: 'cpu', debug: 0, bufferSizeInSeconds: 60 }); vad.reset?.(); vad.clear();
      const take = () => { while (!vad.isEmpty()) { const s = vad.front(); vad.pop(); const a = Math.max(0, s.start - 1600), y = x.subarray(a, Math.min(x.length, s.start + s.samples.length + 1600)), st = R.createStream(); st.acceptWaveform(16000, y); R.decode(st); const r = R.getResult(st); st.free(); out.push(...wordsOf(r.tokens || [], r.timestamps || [], a / 16000, (a + y.length) / 16000)); P.postMessage({ n, at: Math.min(.99, (s.start + s.samples.length) / x.length) }); } };
      let told = 0; for (let i = 0; i + 512 <= x.length; i += 512) { vad.acceptWaveform(x.subarray(i, i + 512)); take(); if (i - told > 16000 * 20) { told = i; P.postMessage({ n, at: i / x.length }); } } vad.flush(); take(); P.postMessage({ n, words: out });
    } catch (x) { P.postMessage({ n, error: '받아쓰지 못했습니다. ' + (x?.message || x) }); }
  });
}
