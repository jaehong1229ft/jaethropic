// 맥의 뉴럴엔진에 판을 보내고 답을 받습니다. 브라우저는 뉴럴엔진을 직접 쓸 수 없어서 파이썬 프로그램(ane.py)이 대신 계산합니다.
//   맥 앱 버전: 앱이 ane.py를 설치하고 띄워 표준입출력으로 대화합니다.
//   오프라인 버전(LOCAL): 화면을 내준 서버(offline.py)가 ane.py를 품고 있어서 그 서버에 묻습니다.
var Mac = (() => {
  const NAME = 'Library/Application Support/Clawd Othello', LOCAL = !!document.querySelector('meta[name="clawd-local"]');
  const NETS = ['ane.py', 'net.json', 'shogi-net.json', 'yut-net.json', 'trip-net.json', 'yacht-net.json']; // 뉴럴엔진 계산에 필요한 파일
  const WEB = ['offline.py', 'offline.html', 'party.css', 'table.jpg', ...'engine shogi shogi-ui net answer clawd view yut trip yacht yut-ui trip-photo trip-earth trip-ui yacht-ui party-net party mac'.split(' ').map(n => n + '.js'),
    ...'earth cells ulaanbaatar tashkent hanoi bangkok jakarta newdelhi tehran cairo warsaw prague budapest lisbon rome madrid berlin london paris beijing tokyo seoul start island fund flight card'.split(' ').map(n => `trip-${n}.jpg`)]; // 오프라인 버전의 화면과 사진
  const S = { phase: 'off', text: '', info: null, off: '' }; // phase: off → busy → ready, 또는 fail / nopython / unsupported / install / gone. off: 오프라인 앱의 상태(없으면 '', 있으면 'made', 그 밖에는 진행이나 실패를 알리는 글)
  let D = null, proc = null, seq = 0, tell = () => {}, dir = '', busy = null;
  const waits = new Map(), log = [];
  const set = (phase, text = '', info = S.info) => { Object.assign(S, { phase, text, info }); tell(S); };

  // 화면이 열릴 때: 권한을 묻지 않고 알 수 있는 것만 확인합니다.
  async function look(on) {
    tell = on; if (LOCAL) return ping();
    D = await window.claude?.use?.('desktop').catch(() => null);
    if (!D?.fs) {
      const st = await D?.install?.state().catch(() => null);
      return set('install', st === 'available' || st === 'installed' ? st : '');
    }
    if (await D.os.platform() !== 'darwin' || await D.os.arch() !== 'arm64') return set('unsupported', '뉴럴엔진은 애플 실리콘(M1 이후) 맥에만 있습니다.');
    if (await D.permissions.state('full-access') === 'granted' && await D.fs.exists(`~/${NAME}/venv/ok`).catch(() => false)) return start();
    set('off');
  }

  async function ping() { // 오프라인 서버에 준비됐는지 묻기. 준비된 뒤에도 30초마다 물어, 화면이 열려 있는 동안 서버가 꺼지지 않게 합니다.
    const s = await fetch('status', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
    if (!s) set('gone'); else if (s.fatal) set('fail', s.fatal); else if (!s.ready) set('busy', s.step); else if (S.phase !== 'ready') set('ready', '', s);
    setTimeout(ping, s && !s.ready && !s.fatal ? 400 : 30000);
  }

  const run = (cmd, args, onLine) => new Promise((ok, no) => {
    const c = D.childProcess.spawn(cmd, args, { cwd: dir }); let tail = '';
    const eat = t => { tail = (tail + t).slice(-4000); const l = t.trim().split('\n').pop(); if (l) onLine?.(l.slice(0, 90)); };
    c.stdout.on('data', eat); c.stderr.on('data', eat);
    c.on('error', no); c.on('exit', code => (code ? no(Error(tail.trim().split('\n').slice(-3).join('\n') || `종료 코드 ${code}`)) : ok(tail)));
  });

  // 3.9~3.13의 arm64 파이썬을 찾습니다. /usr/bin/python3는 개발자 도구가 없으면 설치 창을 띄우므로 먼저 확인합니다.
  async function python() {
    const { stdout } = await D.childProcess.exec(`for p in /opt/homebrew/bin /usr/local/bin "$HOME/miniconda3/bin" "$HOME/anaconda3/bin" "$HOME/miniforge3/bin" /opt/anaconda3/bin /opt/miniconda3/bin; do for v in 3.12 3.13 3.11 3.10 3.9 3; do [ -x "$p/python$v" ] && echo "$p/python$v"; done; done
for v in 3.12 3.13 3.11 3.10 3.9; do q=/Library/Frameworks/Python.framework/Versions/$v/bin/python3; [ -x "$q" ] && echo "$q"; done
xcode-select -p >/dev/null 2>&1 && echo /usr/bin/python3; true`);
    for (const p of stdout.split('\n').filter(Boolean)) {
      const r = await D.childProcess.exec(`"${p}" -c "import sys, platform, venv, ensurepip; print(sys.version_info[0], sys.version_info[1], platform.machine())"`, { timeout: 15000 }).catch(() => null);
      const m = r?.stdout.match(/^3 (\d+) arm64/);
      if (m && m[1] >= 9 && m[1] <= 13) return p;
    }
    return null;
  }

  function start() { return busy ||= go().catch(e => set('fail', why(e))).finally(() => { busy = null; }); }
  const why = e => { const m = String(e?.message || e); return m.startsWith('EPERM') ? '맥에서 프로그램을 실행할 권한이 허용되지 않았습니다.' : m.slice(0, 400); };
  async function go() {
    set('busy', '권한 확인 중');
    if (await D.permissions.state('full-access') === 'denied') await D.permissions.manage(); // 예전에 거절했다면 맥의 권한 창을 다시 엽니다
    dir = `${await D.os.homedir()}/${NAME}`;
    const py = `${dir}/venv/bin/python3`;
    await D.fs.mkdir(dir, { recursive: true });
    if (!await D.fs.exists(`${dir}/venv/ok`)) {
      set('busy', '파이썬 찾는 중');
      const base = await python();
      if (!base) return set('nopython');
      set('busy', '전용 파이썬 환경 만드는 중');
      await run(base, ['-m', 'venv', '--clear', `${dir}/venv`]);
      await run(py, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-cache-dir', '--only-binary', ':all:', 'coremltools==9.0'], l => set('busy', `Core ML 도구 받는 중: ${l}`));
      await D.fs.writeFile(`${dir}/venv/ok`, 'coremltools 9.0', 'utf8');
    }
    await copy(NETS);
    if (await D.fs.exists(`~/${APP}/Contents/Info.plist`).catch(() => false)) { await copy(WEB); S.off = 'made'; } // 오프라인 앱이 있으면 화면도 이 버전으로 맞춤
    set('busy', '신경망 올리는 중');
    await new Promise((ok, no) => {
      proc?.kill().catch(() => {});
      const me = proc = D.childProcess.spawn(py, ['-u', `${dir}/ane.py`], { cwd: dir }); let buf = '';
      const end = m => { if (me !== proc) return; proc = null; for (const w of waits.values()) w.no(Error(m)); waits.clear(); no(Error(m)); if (S.phase === 'ready') set('fail', m); };
      me.stderr.on('data', t => { log.push(t); if (log.length > 60) log.shift(); });
      me.on('error', e => end(why(e)));
      me.on('exit', c => end(`뉴럴엔진 도우미가 꺼졌습니다(코드 ${c}). ${log.join('').trim().split('\n').pop().slice(0, 300)}`));
      me.stdout.on('data', t => {
        buf += t; const lines = buf.split('\n'); buf = lines.pop();
        for (const l of lines) {
          let d; try { d = JSON.parse(l); } catch { continue; }
          if (d.step) set('busy', d.step);
          else if (d.fatal) end(d.fatal);
          else if (d.ready) { set('ready', '', d); ok(); }
          else { const w = waits.get(d.id); waits.delete(d.id); d.error ? w?.no(Error(d.error)) : w?.ok(d.f32); }
        }
      });
    });
  }

  // 이 앱에 들어 있는 파일을 맥에 저장합니다.
  async function copy(files) {
    await Promise.all(files.map(async f => { const r = await fetch(f); if (!r.ok) throw Error(`${f} ${r.status}`); await D.fs.writeFile(`${dir}/${f}`, new Uint8Array(await r.arrayBuffer())); }));
  }

  // 질문 하나(ane.py의 answer를 보세요)를 보내고 숫자들을 받습니다.
  async function ask(q) {
    let got;
    if (LOCAL) {
      const r = await fetch('ane', { method: 'POST', body: JSON.stringify(q) }).then(r => r.json()).catch(() => { set('gone'); throw Error('오프라인 앱의 계산 프로그램이 꺼졌습니다.'); });
      if (r.error) throw Error(r.error); got = r.f32;
    } else {
      if (!proc) throw Error('뉴럴엔진 도우미가 꺼져 있습니다.');
      const id = ++seq, wait = new Promise((ok, no) => { waits.set(id, { ok, no }); setTimeout(() => { if (waits.delete(id)) no(Error('뉴럴엔진이 20초 동안 답하지 않았습니다.')); }, 20000); });
      proc.stdin.write(JSON.stringify({ id, ...q }) + '\n').catch(e => { waits.get(id)?.no(e); waits.delete(id); }); got = await wait;
    }
    return new Float32Array(Uint8Array.from(atob(got), c => c.charCodeAt(0)).buffer);
  }
  // 오셀로, 쇼기. list: [{x: 판을 적은 글자, at: 점수가 필요한 수 번호들}] → [{p: at 순서의 점수, v: 형세}]
  async function evaluate(list) {
    const f = await ask({ boards: list.map(q => q.x), at: list.map(q => q.at) });
    let k = 0; return list.map(({ at }) => { const p = f.slice(k, k += at.length); return { p, v: f[k++] }; });
  }
  // 윷놀이, 세계일주, 요트다이스. party-net.js의 pack()이 만든 국면들 → 국면마다 점수 네 개를 이어 붙인 것
  const b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); };
  const values = (game, { off, idx, val }) => ask({ game, off: b64(off), idx: b64(idx), val: b64(val) });

  // ---- 오프라인 앱 ----
  // 화면 파일을 맥에 저장하고, 누르면 offline.py를 띄워 브라우저로 여는 작은 앱을 사용자 응용 프로그램 폴더에 만듭니다. 만든 앱의 속은 아래 글자 그대로입니다.
  const APP = 'Applications/Clawd 보드게임 오프라인.app';
  const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Clawd 보드게임 오프라인</string>
<key>CFBundleIdentifier</key><string>local.clawd.boardgames.offline</string>
<key>CFBundleExecutable</key><string>start</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSUIElement</key><true/>
<key>LSRequiresNativeExecution</key><true/>
<key>LSArchitecturePriority</key><array><string>arm64</string></array>
</dict></plist>
`;
  const START = `#!/bin/sh
# 이 맥 안에서만 도는 서버(offline.py)를 띄우고 브라우저로 엽니다.
cd "$HOME/${NAME}" 2>/dev/null && [ -x venv/bin/python3 ] && [ -f offline.py ] || {
  osascript -e 'display alert "필요한 파일이 없습니다" message "Clawd 보드게임 맥 앱에서 오프라인 앱을 다시 만들어 주세요."'; exit 1
}
venv/bin/python3 offline.py --open > open.log 2>&1 || osascript -e 'display alert "열지 못했습니다" message "~/${NAME}/open.log에 까닭이 적혀 있습니다."'
`;
  const off = t => { S.off = t; tell(S); };
  async function offline() {
    try {
      off('오프라인 앱 만드는 중'); const app = `${await D.os.homedir()}/${APP}`, icons = `${app}/Contents/Resources`;
      await copy(WEB); await D.fs.mkdir(`${app}/Contents/MacOS`, { recursive: true }); await D.fs.mkdir(icons, { recursive: true });
      await D.fs.writeFile(`${app}/Contents/Info.plist`, PLIST, 'utf8'); await D.fs.writeFile(`${app}/Contents/MacOS/start`, START, 'utf8');
      await D.fs.writeFile(`${icons}/icon.png`, picture(1024).split(',')[1], 'base64');
      await D.childProcess.exec(`chmod +x "${app}/Contents/MacOS/start"; sips -s format icns "${icons}/icon.png" --out "${icons}/icon.icns" >/dev/null; touch "${app}"`);
      await open();
    } catch (e) { off(`오프라인 앱을 만들지 못했습니다. ${why(e)}`); }
  }
  // 앱을 열어 보고, 서버가 대답하는지 확인합니다.
  async function open() {
    off('오프라인 앱 여는 중');
    const r = await D.childProcess.exec(`open "$HOME/${APP}" 2>&1 && for i in $(seq 40); do curl -s -m 1 http://127.0.0.1:8717/status | grep -q clawd-board && echo ok && exit; sleep 0.5; done; tail -n 3 "$HOME/${NAME}/open.log" "$HOME/${NAME}/offline.log"`, { timeout: 60000 }).catch(e => ({ stdout: why(e) }));
    off(/^ok$/m.test(r.stdout) ? 'made' : `오프라인 앱을 만들었지만 열리지 않았습니다. ${r.stdout.trim().slice(0, 300)}`);
  }
  const reveal = async () => D.shell.showItemInFolder(`${await D.os.homedir()}/${APP}`);

  async function remove() {
    const p = proc; proc = null; await p?.kill().catch(() => {});
    try {
      if (await D.fs.exists(`~/${APP}`).catch(() => false)) { await D.childProcess.exec('curl -s -m 2 -X POST http://127.0.0.1:8717/quit; true').catch(() => {}); await D.shell.trashItem(`${await D.os.homedir()}/${APP}`); }
      await D.shell.trashItem(dir); S.off = ''; set('off');
    } catch (e) { set('fail', `휴지통으로 옮기지 못했습니다. ${why(e)}`); }
  }
  const install = async () => { const r = await D.install[S.text === 'installed' && D.install.open ? 'open' : 'request']().catch(() => 'failed'); if (r === 'installed') set('install', 'installed'); return r; };

  // 앱 아이콘: 검은 돌과 흰 돌 사이의 Clawd
  function picture(size = 256) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.scale(size / 256, size / 256); const R = (f, x, y, w, h) => { g.fillStyle = f; g.fillRect(x, y, w, h); };
    g.beginPath(); g.roundRect(12, 12, 232, 232, 52); g.clip(); R('#dcdcda', 0, 0, 256, 256); R('#1a1a1c', 128, 0, 128, 256);
    R('#d97757', 60, 84, 136, 92); R('#d97757', 40, 116, 176, 28); for (const x of [68, 92, 148, 172]) R('#d97757', x, 176, 16, 24); R('#141413', 86, 104, 14, 26); R('#141413', 156, 104, 14, 26);
    return c.toDataURL('image/png');
  }
  return { state: S, LOCAL, look: on => look(on).then(() => D?.app?.dock.setIcon(picture()).catch(() => {})), start, evaluate, values, remove, install, offline, open, reveal };
})();
