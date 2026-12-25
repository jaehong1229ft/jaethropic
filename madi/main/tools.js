// macOS에 처음부터 들어 있는 도구를 부른다: sips(HEIC, RAW 사진), afconvert(AIFF, CAF, 애플 무손실 소리), avconvert(ProRes, 읽지 못하는 영상).

const { execFile, spawn } = require('node:child_process'), fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), { createHash, randomUUID } = require('node:crypto');

function install({ ipcMain, MAC, CACHE, canRead, canWrite, grant, info, send }) {
  const run = (cmd, args, ms = 90000) => new Promise((ok, no) => execFile(cmd, args, { timeout: ms }, (e, so, se) => e ? no(new Error(String(se || e.message).split('\n')[0])) : ok(String(so))));
  /** 읽을 수 있는 사본을 만든다. 같은 파일은 다시 바꾸지 않고, 원본은 그대로 둔다 */
  const copy = async (p, dir, ext, make) => {
    if (!canRead.has(p)) throw new Error('고른 적이 없는 파일입니다.'); if (!MAC) throw new Error('이 형식은 macOS에서만 열 수 있습니다.'); const i = await info(p), key = createHash('sha1').update([p, i.size, i.mtime].join('|')).digest('hex'), out = path.join(CACHE, dir, key + ext);
    if (!fs.existsSync(out)) { await fsp.mkdir(path.dirname(out), { recursive: true }); const tmp = out + '.' + randomUUID().slice(0, 6) + ext; try { await make(tmp); await fsp.rename(tmp, out); } catch (e) { await fsp.rm(tmp, { force: true }); throw e; } } return grant(out);
  };
  ipcMain.handle('to-png', (_, p) => copy(p, 'images', '.png', t => run('/usr/bin/sips', ['-s', 'format', 'png', '-Z', '8192', p, '--out', t])));
  ipcMain.handle('to-wav', (_, p) => copy(p, 'convert', '.wav', t => run('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI24', p, t], 600000).catch(e => { throw new Error('macOS의 변환 도구가 이 소리를 바꾸지 못했습니다. ' + e.message.slice(0, 120)); })));
  /** avconvert로 다시 만든다. 진행률은 'job' 알림으로 간다. ProRes로 내보낼 때와, 이 앱이 읽지 못하는 영상을 바꿀 때 쓴다 */
  const jobs = new Map(); ipcMain.handle('avconvert', async (_, { id, from, to, preset }) => {
    if (!MAC) throw new Error('macOS에서만 쓸 수 있습니다.'); if (!canRead.has(from)) throw new Error('고른 적이 없는 파일입니다.'); if (!/^Preset\w+$/.test(preset)) throw new Error('모르는 형식입니다.');
    if (to) { if (!canWrite.has(to)) throw new Error('이 위치에는 저장할 수 없습니다.'); } else { const i = await info(from); to = path.join(CACHE, 'convert', createHash('sha1').update([from, i.size, i.mtime, preset].join('|')).digest('hex') + '.mov'); if (fs.existsSync(to)) return info(grant(to)); await fsp.mkdir(path.dirname(to), { recursive: true }); }
    const tmp = path.join(path.dirname(to), '.' + randomUUID().slice(0, 8) + '.mov');
    await new Promise((ok, no) => { let err = ''; const c = spawn('/usr/bin/avconvert', ['--source', from, '--preset', preset, '--output', tmp, '--replace', '--progress']); jobs.set(id, c); const read = d => { const t = String(d); err = (err + t).slice(-2000); const m = [...t.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].at(-1); if (m) send('job', id, +m[1] / 100); }; c.stdout.on('data', read); c.stderr.on('data', read); c.on('error', no); c.on('close', n => { jobs.delete(id); if (n === 0 && fs.existsSync(tmp)) ok(); else no(new Error(c.killed ? '취소했습니다.' : 'macOS의 변환 도구가 이 영상을 바꾸지 못했습니다. ' + err.trim().split('\n').at(-1).slice(0, 160))); }); }).catch(async e => { await fsp.rm(tmp, { force: true }); throw e; });
    await fsp.rename(tmp, to); return info(grant(to));
  });
  /** 내보내기 중간에만 쓰는 임시 파일의 자리. 다 쓰면 drop-file로 지운다 */
  ipcMain.handle('scratch', async (_, name) => { const p = path.join(CACHE, 'convert', randomUUID().slice(0, 8) + '-' + path.basename(String(name || 'tmp')).replace(/[^\p{L}\p{N}._ -]/gu, '').slice(-60) + '.mov'); await fsp.mkdir(path.dirname(p), { recursive: true }); canWrite.add(p); canRead.add(p); return p; });
  ipcMain.on('job-stop', (_, id) => jobs.get(id)?.kill());
  require('./speech.js').install({ ipcMain, CACHE, send });
  ipcMain.handle('drop-file', async (_, p) => { p = path.resolve(p); if (p.startsWith(CACHE + path.sep) || canWrite.has(p)) await fsp.rm(p, { force: true }); });
  /** 다시 만들 수 있는 파일(썸네일, 파형, 프록시)의 크기와 비우기 */
  const sizeOf = async d => { let s = 0; for (const e of await fsp.readdir(d, { withFileTypes: true }).catch(() => [])) { const p = path.join(d, e.name); s += e.isDirectory() ? await sizeOf(p) : (await fsp.stat(p).catch(() => ({ size: 0 }))).size; } return s; };
  ipcMain.handle('cache-size', () => sizeOf(CACHE)); ipcMain.handle('cache-clear', async () => { for (const n of await fsp.readdir(CACHE).catch(() => [])) if (!/^electron-|^models$/.test(n)) await fsp.rm(path.join(CACHE, n), { recursive: true, force: true }); });
}
module.exports = { install };
