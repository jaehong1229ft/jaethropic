// 말 받아쓰기. 공개 모델(SenseVoice)을 처음 한 번 내려받아 이 맥 안에서만 돌린다. 소리는 밖으로 나가지 않는다.
// 계산이 무거워 화면과 다른 프로세스(speech-worker.js)에서 한다. 1분쯤 쓰지 않으면 꺼서 메모리를 돌려준다.

const { utilityProcess, net } = require('electron'), { spawn } = require('node:child_process'), { createHash, randomUUID } = require('node:crypto'), fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path');

const BASE = process.env.MADI_TEST === '1' && process.env.MADI_MODEL_URL || 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/';
// 이름, 크기, 지문(SHA-256). 지문이 다르면 쓰지 않는다
const PARTS = [{ file: 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2', size: 163002883, sha: '7d1efa2138a65b0b488df37f8b89e3d91a60676e416f515b952358d83dfd347e', tar: true }, { file: 'silero_vad.onnx', size: 643854, sha: '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6' }];
const NEED = ['model.int8.onnx', 'tokens.txt', 'silero_vad.onnx'];

function install({ ipcMain, CACHE, send }) {
  const DIR = path.join(CACHE, 'models', 'sense-voice-1'), stops = new Map(), have = () => NEED.every(f => fs.existsSync(path.join(DIR, f)));
  ipcMain.handle('speech-state', () => ({ have: have(), mb: Math.round(PARTS.reduce((a, p) => a + p.size, 0) / 1e6) }));
  /** 모델을 임시 자리에 받아 지문을 확인하고, 풀어서 제자리로 옮긴다 */
  ipcMain.handle('speech-get', async (_, id) => {
    if (have()) return true; const tmp = path.join(CACHE, 'models', '.' + randomUUID().slice(0, 8)), ac = new AbortController(), total = PARTS.reduce((a, p) => a + p.size, 0); stops.set(id, () => ac.abort()); await fsp.mkdir(tmp, { recursive: true }); let got = 0, told = 0;
    try {
      for (const p of PARTS) {
        const r = await net.fetch(BASE + p.file, { signal: ac.signal }).catch(e => { throw ac.signal.aborted ? e : new Error('모델을 내려받지 못했습니다. 인터넷 연결을 확인하세요.'); }); if (!r.ok) throw new Error(`모델을 내려받지 못했습니다(${r.status}).`); const to = path.join(tmp, p.file), f = await fsp.open(to, 'w'), sum = createHash('sha256');
        try { for await (const b of r.body) { await f.write(b); sum.update(b); got += b.length; if (Date.now() - told > 200) { told = Date.now(); send('job', id, Math.min(.97, got / total)); } } } finally { await f.close(); } if (sum.digest('hex') !== p.sha) throw new Error('받은 모델 파일이 온전하지 않습니다. 다시 받아 보세요.');
        if (p.tar) { await new Promise((ok, no) => { const c = spawn('tar', ['-xjf', to, '-C', tmp, '--strip-components=1']); let err = ''; c.stderr.on('data', d => { err += d; }); c.on('error', no); c.on('close', n => n ? no(new Error('모델 압축을 풀지 못했습니다. ' + err.trim().slice(0, 160))) : ok()); }); await fsp.rm(to); }
      }
      await fsp.rm(DIR, { recursive: true, force: true }); await fsp.mkdir(DIR, { recursive: true }); for (const n of [...NEED, 'LICENSE', 'README.md']) await fsp.rename(path.join(tmp, n), path.join(DIR, n)).catch(e => { if (NEED.includes(n)) throw e; }); return true;
    } catch (e) { if (ac.signal.aborted) throw new Error('취소했습니다.'); throw e.code === 'ENOSPC' ? new Error('디스크 공간이 부족합니다.') : e; } finally { stops.delete(id); await fsp.rm(tmp, { recursive: true, force: true }); }
  });

  let w = null, idle = null, n = 0; const wait = new Map();
  const worker = () => { if (w) return w; const c = w = utilityProcess.fork(path.join(__dirname, 'speech-worker.js'), [DIR], { serviceName: '마디 받아쓰기', stdio: 'pipe' }); let err = ''; c.stderr?.on('data', d => { err = (err + d).slice(-1500); }); c.on('message', m => { const j = wait.get(m.n); if (!j) return; if (m.at != null) return send('job', j.id, m.at); wait.delete(m.n); if (m.error) j.no(new Error(m.error)); else j.ok(m.words); }); c.on('exit', () => { if (w === c) w = null; if (err && wait.size) console.error('받아쓰기 프로세스', err); for (const [k, j] of wait) if (j.w === c) { wait.delete(k); j.no(new Error(j.halt ? '취소했습니다.' : '받아쓰기가 갑자기 멈췄습니다. 다른 앱을 닫고 다시 해 보세요.')); } }); return c; };
  /** pcm: 16kHz 한 채널. 답: [[시작 초, 끝 초, 낱말, 앞말에 붙으면 1], …] */
  ipcMain.handle('speech-run', async (_, { id, pcm, lang }) => {
    if (!have()) throw new Error('받아쓰기 모델이 없습니다.'); clearTimeout(idle); const c = worker(), k = ++n, j = { id, w: c }; stops.set(id, () => { j.halt = true; c.kill(); }); try { return await new Promise((ok, no) => { Object.assign(j, { ok, no }); wait.set(k, j); c.postMessage({ n: k, pcm, lang }); }); } finally { stops.delete(id); idle = setTimeout(() => { if (!wait.size) w?.kill(); }, 60000); }
  });
  ipcMain.on('job-stop', (_, id) => stops.get(id)?.());
}
module.exports = { install };
