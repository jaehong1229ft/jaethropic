// 임시 실험: 새 판을 설치한 뒤에도 예전에 넣은 API 키를 묻지 않고 읽는지 본다. 가짜 키를 쓴다.
const path = require('node:path'), { execFileSync, spawnSync } = require('node:child_process'), T = path.join(__dirname, '../../garak/tests'), { driver } = require(path.join(T, 'drive.cjs')), [, , what, data] = process.argv, sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  process.env.GARAK_APP = '/Applications/Garak.app/Contents/MacOS/Garak'; const D = await driver(); await D.launch(data); if (what === 'put') await D.js(() => garak.ai.ask('setKey', 'claude', 'sk-ant-test-0123456789'));
  const t = Date.now(), r = await Promise.race([D.js(() => garak.ai.ask('status', 'claude')).then(s => '키 ' + s.key), sleep(12000).then(() => '12초 동안 답이 없음')]), asks = spawnSync('/usr/bin/pgrep', ['-x', 'SecurityAgent'], { encoding: 'utf8' }).stdout.trim();
  const sig = spawnSync('/usr/bin/codesign', ['-d', '-r-', '/Applications/Garak.app'], { encoding: 'utf8' }); console.log(`::warning title=키체인 ${what}::${r}, ${Date.now() - t}ms, 암호 묻는 창 ${asks ? '있음' : '없음'}, 서명 조건 ${(sig.stdout + sig.stderr).replace(/\n/g, ' ').slice(0, 200)}`);
  if (process.env.SHOT) spawnSync('/usr/sbin/screencapture', ['-x', process.env.SHOT]); await Promise.race([D.end().catch(() => {}), sleep(4000)]); spawnSync('/usr/bin/pkill', ['-f', 'Garak.app/Contents/MacOS/Garak']); process.exit(0);
})().catch(e => { console.log(`::warning title=키체인 ${what}::멈춤 ${e.message.slice(0, 300).replace(/\n/g, ' ')}`); process.exit(0); });
