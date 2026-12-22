// 맥 앱 버전 전용: 뉴럴엔진 도우미(ane.py)를 설치하고 실행해, 판을 보내고 답을 받습니다.
// 브라우저는 뉴럴엔진을 직접 쓸 수 없어서, 앱이 파이썬 프로그램을 하나 띄우고 표준입출력으로 대화합니다.
var Mac = (() => {
  const NAME = 'Library/Application Support/Clawd Othello';
  const S = { phase: 'off', text: '', info: null }; // off → busy → ready, 또는 fail / nopython / unsupported / install
  let D = null, proc = null, seq = 0, tell = () => {}, dir = '', busy = null;
  const waits = new Map(), log = [];
  const set = (phase, text = '', info = S.info) => { Object.assign(S, { phase, text, info }); tell(S); };

  // 화면이 열릴 때: 권한을 묻지 않고 알 수 있는 것만 확인합니다.
  async function look(on) {
    tell = on;
    D = await window.claude?.use?.('desktop').catch(() => null);
    if (!D?.fs) {
      const st = await D?.install?.state().catch(() => null);
      return set('install', st === 'available' || st === 'installed' ? st : '');
    }
    if (await D.os.platform() !== 'darwin' || await D.os.arch() !== 'arm64') return set('unsupported', '뉴럴엔진은 애플 실리콘(M1 이후) 맥에만 있습니다.');
    if (await D.permissions.state('full-access') === 'granted' && await D.fs.exists(`~/${NAME}/venv/ok`).catch(() => false)) return start();
    set('off');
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
    const get = async f => { const r = await fetch(f); if (!r.ok) throw Error(`${f} ${r.status}`); return r.text(); };
    await D.fs.writeFile(`${dir}/ane.py`, await get('ane.py'), 'utf8');
    await D.fs.writeFile(`${dir}/net.json`, await get('net.json'), 'utf8');
    await D.fs.writeFile(`${dir}/shogi-net.json`, await get('shogi-net.json'), 'utf8');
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

  // list: [{x: 판을 적은 글자, at: 점수가 필요한 수 번호들}] → [{p: at 순서의 점수, v: 형세}]
  async function evaluate(list) {
    if (!proc) throw Error('뉴럴엔진 도우미가 꺼져 있습니다.');
    const id = ++seq, got = new Promise((ok, no) => { waits.set(id, { ok, no }); setTimeout(() => { if (waits.delete(id)) no(Error('뉴럴엔진이 20초 동안 답하지 않았습니다.')); }, 20000); });
    proc.stdin.write(JSON.stringify({ id, boards: list.map(q => q.x), at: list.map(q => q.at) }) + '\n').catch(e => { waits.get(id)?.no(e); waits.delete(id); });
    const f = new Float32Array(Uint8Array.from(atob(await got), c => c.charCodeAt(0)).buffer);
    let k = 0; return list.map(({ at }) => { const p = f.slice(k, k += at.length); return { p, v: f[k++] }; });
  }
  async function remove() {
    const p = proc; proc = null; await p?.kill().catch(() => {});
    try { await D.shell.trashItem(dir); set('off'); } catch (e) { set('fail', `휴지통으로 옮기지 못했습니다. ${why(e)}`); }
  }
  const install = async () => { const r = await D.install[S.text === 'installed' && D.install.open ? 'open' : 'request']().catch(() => 'failed'); if (r === 'installed') set('install', 'installed'); return r; };

  // 앱 아이콘: 검은 돌과 흰 돌 사이의 Clawd
  function icon() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), R = (f, x, y, w, h) => { g.fillStyle = f; g.fillRect(x, y, w, h); };
    g.beginPath(); g.roundRect(12, 12, 232, 232, 52); g.clip(); R('#dcdcda', 0, 0, 256, 256); R('#1a1a1c', 128, 0, 128, 256);
    R('#d97757', 60, 84, 136, 92); R('#d97757', 40, 116, 176, 28); for (const x of [68, 92, 148, 172]) R('#d97757', x, 176, 16, 24); R('#141413', 86, 104, 14, 26); R('#141413', 156, 104, 14, 26);
    D.app.dock.setIcon(c.toDataURL('image/png')).catch(() => {});
  }
  return { state: S, look: on => look(on).then(() => D?.app && icon()), start, evaluate, remove, install };
})();
