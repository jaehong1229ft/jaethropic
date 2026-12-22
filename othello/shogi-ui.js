// 쇼기 판과 말. 판·기물 그림은 따로 만든 "Clawd와 쇼기" 페이지에서 가져왔고, 규칙은 shogi.js가 맡습니다.
// 방, 표정, 상대 고르기, 무르기처럼 오셀로와 같은 일은 index.html이 하고, 여기에는 쇼기에서만 다른 것이 있습니다.
// ---- 기물 놓는 소리 ----
// 다른 앱과 똑같은 소리라 숫자와 계산식을 바꾸지 않습니다. 언제 낼지는 index.html의 put()이 정합니다.
let moveAudio = null;
function readyMoveSound() {
  try {
    moveAudio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (moveAudio.state === 'suspended') moveAudio.resume();
  } catch { /* 소리를 못 내는 환경 */ }
}
addEventListener('pointerdown', readyMoveSound);
addEventListener('keydown', readyMoveSound);

function playMoveSound() {
  try {
    readyMoveSound();
    const ctx = moveAudio, n = ctx.sampleRate * 0.06;
    const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * 9);
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    filter.type = 'bandpass'; filter.frequency.value = 1500; filter.Q.value = 1.4;
    gain.gain.value = 0.9; src.buffer = buf;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
  } catch { /* 소리를 못 내도 게임은 계속된다 */ }
}
addEventListener('click', readyMoveSound); // 휴대폰 브라우저는 손을 뗀 뒤(click)에야 소리를 허용하므로 한 번 더 준비

var ShogiMode = (ctx) => {
  const { $, put, state, busy, react } = ctx, core = ShogiCore();
  // 글꼴은 쇼기를 처음 펼 때 받습니다. 기물에 쓰는 글자만 골라 받아 가볍습니다.
  for (const f of ['IBM+Plex+Sans+KR:wght@400;600&text=' + encodeURIComponent('0123456789Clawd나△▲선후상하수손기물없음 '), 'IBM+Plex+Sans+JP:wght@600&text=' + encodeURIComponent('一二三四五六七八九'), 'Yuji+Boku&text=' + encodeURIComponent('歩香桂銀金角飛玉王と成馬龍'), 'Song+Myung&text=' + encodeURIComponent('각계금마보비성왕용은토향')]) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${f}&display=swap`; document.head.append(l);
  }
  // KAN: Claude에게 보내는 판 그림용(한 글자). KNAME: 기물과 기보에 쓰는 이름
  const KAN = ' 歩香桂銀金角飛玉と杏圭全 馬龍', KNAME = ['', '歩', '香', '桂', '銀', '金', '角', '飛', '玉', 'と', '成香', '成桂', '成銀', '', '馬', '龍'];
  const HAN = ['', '보', '향', '계', '은', '금', '각', '비', '왕', '토', '성향', '성계', '성은', '', '용마', '용왕'];
  const FULL = ['', '보병', '향차', '계마', '은장', '금장', '각행', '비차', '왕', '토금(승격한 보병)', '성향(승격한 향차)', '성계(승격한 계마)', '성은(승격한 은장)', '', '용마(승격한 각행)', '용왕(승격한 비차)'];
  const OBJ = ['', '보를', '향차를', '계마를', '은장을', '금장을', '각행을', '비차를', '왕을', '토금을', '성향을', '성계를', '성은을', '', '용마를', '용왕을'];
  const DESC = ['', '앞으로 한 칸.', '앞으로 막힐 때까지. 뒤로 못 갑니다.', '앞으로 두 칸, 옆으로 한 칸. 기물을 뛰어넘습니다.', '앞 세 방향과 뒤쪽 대각선 한 칸.', '앞 세 방향, 양옆, 바로 뒤 한 칸.', '대각선으로 막힐 때까지.', '가로세로로 막힐 때까지.', '모든 방향 한 칸. 잡히면 집니다.', '금장처럼 움직입니다.', '금장처럼 움직입니다.', '금장처럼 움직입니다.', '금장처럼 움직입니다.', '', '각행에 가로세로 한 칸이 더해집니다.', '비차에 대각선 한 칸이 더해집니다.'];
  const RANK = '一二三四五六七八九', SIZE = [0, .82, .87, .87, .92, .92, .97, .97, 1];
  const HCAP = [
    ['없음(평수)', core.START, ''],
    ['향차 1개', 'lnsgkgsn1/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1', '왼쪽 향차를'],
    ['각행', 'lnsgkgsnl/1r7/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1', '각행을'],
    ['비차', 'lnsgkgsnl/7b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1', '비차를'],
    ['비차, 각행', 'lnsgkgsnl/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1', '비차와 각행을'],
    ['비차, 각행, 향차 둘', '1nsgkgsn1/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1', '비차, 각행, 향차 둘을'],
    ['비차, 각행, 향차 둘, 계마 둘', '2sgkgs2/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1', '비차, 각행, 향차 둘, 계마 둘을']];
  const LV = { easy: 0, low: 1, mid: 2, hard: 3 };
  let hangul = false, sel = null, ask = null, tip = null, at = { hc: -1, log: [] }, labels = [], res = null;

  // ---- 기물 ----
  const SHAPE = 'M50 6L78 20L90 102H10L22 20Z';
  function koma(p, up) {
    const t = p & 15, base = t > 8 ? t - 8 : t, z = SIZE[base], pro = t > 8 ? ' pro' : '', rot = up ? ' transform="rotate(180 50 55)"' : '';
    const word = hangul ? HAN[t] : t === 8 && p > 16 ? '王' : KNAME[t], two = `h2${hangul ? '' : ' j'}${pro}`;
    const txt = word.length > 1 ? `<text class="${two}" x="50" y="${hangul ? 56 : 55}">${word[0]}</text><text class="${two}" x="50" y="${hangul ? 91 : 94}">${word[1]}</text>` : hangul ? `<text class="h${pro}" x="50" y="83">${word}</text>` : `<text class="${pro}" x="50" y="86">${word}</text>`;
    const lay = (dy, c) => `<path d="${SHAPE}" transform="translate(0 ${dy})${up ? ' rotate(180 50 55)' : ''}" fill="${c}" stroke="${c}"/>`;
    return `<svg class="k${up ? ' u' : ''}" viewBox="0 0 100 112" aria-hidden="true"><g transform="translate(${50 - 50 * z} ${57 - 57 * z}) scale(${z})" stroke-linejoin="round" stroke-width="3">${lay(8, 'rgb(40 20 0/.3)') + lay(4.5, 'var(--e)') + lay(0, 'var(--l)') + lay(1.6, 'var(--f)')}<g${rot} stroke="none">${txt}</g></g></svg>`;
  }

  // ---- 국면: 둔 수의 목록에서 다시 계산합니다 ----
  // 수는 USI 표기: 7g7f = 77에서 76으로(a~i가 1~9번 가로줄), 끝의 +는 승격, P*5e = 55에 보 놓기, win = 입옥 선언
  function label(m) {
    const i = core.info(m), t = i.piece & 15, prev = labels.at(-1), same = prev && prev.to[0] === i.to[0] && prev.to[1] === i.to[1];
    const f = 9 - i.to[1], r = i.to[0], src = i.from ? `(${9 - i.from[1]}${i.from[0] + 1})` : '', stay = i.from && !i.pro && t < 8 && t !== 5 && core.legal().includes(m | 1 << 16);
    return {
      kan: (same ? '同' : f + RANK[r]) + KNAME[t] + (i.drop ? '打' : i.pro ? '成' : stay ? '不成' : '') + src,
      han: (same ? '동' : `${f}${r + 1}`) + HAN[t] + (i.drop ? '타' : i.pro ? '승격' : stay ? '불성' : '') + src,
      talk: i.drop ? `${f}${r + 1}에 손에 있던 ${OBJ[t]} 놨어.` : `${f}${r + 1}에 ${OBJ[t]} ${i.pro ? '승격시켰어' : '뒀어'}.`,
      to: i.to, from: i.from, drop: i.drop, mark: core.turn() ? '△' : '▲',
    };
  }
  function play(u) {
    if (res) throw Error('끝난 판에 수가 더 있음');
    if (u === 'win') { if (!core.declaration().ok) throw Error('선언할 수 없음'); res = { win: core.turn(), text: '입옥 선언' }; labels.push({ kan: '入玉宣言', han: '입옥 선언', talk: '입옥 선언할게.', to: [-1, -1], mark: core.turn() ? '△' : '▲' }); return; }
    const m = core.parse(u); if (!m) throw Error('둘 수 없는 수 ' + u);
    labels.push(label(m)); core.play(m); const rep = core.repetition(), t = core.turn();
    if (rep !== null) res = rep === 'draw' ? { win: null, text: '같은 국면이 네 번 나와 비겼습니다(천일수)' } : { win: rep ^ 1, text: '장군만 되풀이한 쪽이 졌습니다(연속 장군 천일수)' };
    else if (!core.legal().length) res = { win: t ^ 1, text: core.inCheck() ? '외통' : '둘 수 있는 수 없음' };
    else if (labels.length >= 500) res = { win: null, text: '500수에 이르러 비겼습니다' };
  }
  function sync(S) {
    const log = S.log.map(x => x.m), more = at.hc === S.hc && at.log.length <= log.length && at.log.every((m, i) => m === log[i]);
    if (!more) { core.load(HCAP[S.hc][1]); labels = []; res = null; at = { hc: S.hc, log: [] }; }
    try { for (const u of log.slice(at.log.length)) { play(u); at.log.push(u); } } catch (e) { at.hc = -1; throw e; }
  }
  function replay(S) { sync(S); return { side: core.turn(), list: res ? [] : core.legal(), over: !!res, res }; }
  function valid(d) {
    if ((d?.me !== 0 && d?.me !== 1) || !Array.isArray(d.log) || !HCAP[d.hc]) return null;
    const S = { me: d.me, hc: d.hc, opp: d.opp, log: d.log.map(x => ({ m: String(x.m), by: x.by, note: String(x.note || '') })) };
    try { sync(S); return S; } catch { return null; }
  }
  const start = S => [HCAP[S.hc][1], S.log.map(x => x.m)];
  const role = (S, side) => (side ? '△' : '▲') + (S.hc ? (side ? '상수' : '하수') : side ? '후수' : '선수');

  // ---- 그리기 ----
  const rc = i => (state().me ? [8 - (i / 9 | 0), 8 - i % 9] : [i / 9 | 0, i % 9]), ix = (r, c) => (state().me ? (8 - r) * 9 + 8 - c : r * 9 + c);
  const cells = Array.from({ length: 81 }, (_, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.tabIndex = i === 76 ? 0 : -1; b.onclick = () => tap(i);
    b.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 }[e.key], j = i + d; if (!d || j < 0 || j > 80 || Math.abs(d) === 1 && (i / 9 | 0) !== (j / 9 | 0)) return; e.preventDefault(); b.tabIndex = -1; cells[j].tabIndex = 0; cells[j].focus(); };
    $('sgrid').append(b); return b;
  });
  const mine = () => !res && !busy() && core.turn() === state().me;
  const targets = () => (!sel ? [] : core.legal().filter(m => { const i = core.info(m); return sel.drop ? i.drop === sel.drop : i.from && i.from[0] === sel.r && i.from[1] === sel.c; }));

  function paint(S) {
    sync(S); const can = mine(); if (!can) sel = ask = null;
    const ts = targets().map(core.info), last = labels.at(-1), chk = core.inCheck() ? core.kingAt(core.turn()) : null, hi = tip && can ? core.info(core.parse(tip)) : null;
    cells.forEach((b, i) => {
      const [r, c] = rc(i), p = core.at(r, c), my = p && p >> 4 === S.me, is = a => a && a[0] === r && a[1] === c, tg = ts.some(t => is(t.to)), html = p ? koma(p, !my) : '';
      if (b._h !== html) { b.innerHTML = html; b._h = html; }
      b.className = [i % 9 % 3 === 2 && i % 9 < 8 && [2, 5].includes(i / 9 | 0) && 'star', my && can && 'mine', last && is(last.to) && 'last', last && is(last.from) && 'from', sel && !sel.drop && sel.r === r && sel.c === c && 'sel', tg && 'to' + (p ? ' cap' : ''), chk && chk.r === r && chk.c === c && 'check', hi && (is(hi.to) || is(hi.from)) && 'tipped'].filter(Boolean).join(' ');
      b.ariaLabel = `${9 - c}${r + 1} ${p ? (my ? '내 ' : '상대 ') + FULL[p & 15] : '빈칸'}${tg ? ', 갈 수 있음' : ''}`;
    });
    $('files').innerHTML = [...Array(9)].map((_, i) => `<span>${S.me ? i + 1 : 9 - i}</span>`).join('');
    $('ranks').innerHTML = [...Array(9)].map((_, i) => `<span>${hangul ? (S.me ? 9 - i : i + 1) : RANK[S.me ? 8 - i : i]}</span>`).join('');
    for (const my of [1, 0]) {
      const side = my ? S.me : 1 - S.me, h = core.hand(side), box = $(my ? 'dai0' : 'dai1');
      box.replaceChildren(...[7, 6, 5, 4, 3, 2, 1].filter(t => h[t]).map(t => {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.t = t; b.innerHTML = koma(t + side * 16, !my) + (h[t] > 1 ? `<i>${h[t]}</i>` : '');
        b.ariaLabel = `${my ? '내' : '상대'} 손기물 ${FULL[t]} ${h[t]}개`; b.disabled = !my || !can; b.className = [my && can && 'mine', my && sel?.drop === t && 'sel', my && hi?.drop === t && 'tipped'].filter(Boolean).join(' ');
        b.onclick = () => { if (!mine()) return; sel = sel?.drop === t ? null : { drop: t }; ask = tip = null; ctx.draw(); }; return b;
      }));
      if (!box.children.length) box.innerHTML = '<span class="none">손기물 없음</span>';
      $(my ? 'seat0' : 'seat1').innerHTML = `<b>${my ? '나' : 'Clawd'}</b><span>${role(S, side)}</span>`;
    }
    document.querySelector('.ask')?.remove(); if (ask) askBox();
  }
  function askBox() { // 승격할지 고르는 상자
    const box = document.createElement('div'), i = ix(...ask.to), col = i % 9, row = i / 9 | 0; box.className = 'ask'; box.setAttribute('role', 'group'); box.ariaLabel = '승격 선택';
    box.style.left = `clamp(84px,${(col + .5) / 9 * 100}%,calc(100% - 84px))`; row < 5 ? box.style.top = `${(row + 1) / 9 * 100}%` : box.style.bottom = `${(9 - row) / 9 * 100}%`;
    for (const [m, p, t] of [[ask.m | 1 << 16, ask.piece + 8, '승격'], [ask.m, ask.piece, '그대로']]) { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = koma(p, false) + t; b.onclick = () => { ask = null; go(m); }; box.append(b); }
    $('sgrid').append(box); box.firstChild.focus();
  }
  function status(S) {
    if (res) return res.win === null ? res.text : `${labels.length}수, ${res.text}. ${res.win === S.me ? '이겼습니다' : '졌습니다'}`;
    if (core.turn() !== S.me) return 'Clawd 차례';
    if (ask) return '승격할지 고르세요.';
    if (sel) { const t = sel.drop || core.at(sel.r, sel.c) & 15; return `${FULL[t]}: ${DESC[t]}` + (sel.drop ? ' 놓을 칸을 고르세요.' : targets().length ? '' : ' 지금은 움직일 수 없습니다.'); }
    if (tip) return tipText;
    return core.inCheck() ? '장군입니다. 왕을 피하거나, 막거나, 장군 부른 기물을 잡으세요.' : '내 차례. 움직일 기물이나 손기물을 고르세요.';
  }
  function tap(i) {
    if (!mine()) return;
    const [r, c] = rc(i), p = core.at(r, c);
    if (ask) { ask = sel = null; return ctx.draw(); }
    const ms = targets().filter(m => { const t = core.info(m).to; return t[0] === r && t[1] === c; });
    if (ms.length > 1) { ask = { m: ms[0] & 0xffff, to: [r, c], piece: core.info(ms[0]).piece }; return ctx.draw(); }
    if (ms.length) return go(ms[0]);
    sel = p && p >> 4 === state().me && !(sel && sel.r === r && sel.c === c) ? { r, c } : null; tip = null; ctx.draw();
  }
  function go(m) {
    const u = core.usi(m), cap = core.info(m).cap & 15, n = labels.length; sel = ask = tip = null; put(u, 'me');
    if (res || labels.length <= n) return; // 이 수로 판이 끝났으면 반응은 끝내기 말이 맡음
    if (core.inCheck()) react('shock', '장군?!'); else if (cap % 8 >= 4 || cap === 8) react('worry', `내 ${HAN[cap]}…!`);
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && (sel || ask)) { sel = ask = null; ctx.draw(); } });

  // Clawd가 둔 기물이 있던 자리에서 갈 자리로 미끄러집니다. 수를 확정하기 전에 화면에서만 움직입니다.
  async function glide(u) {
    if (u === 'win' || document.hidden || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const i = core.info(core.parse(u)), from = i.drop ? $('dai1').querySelector(`[data-t="${i.drop}"]`) : cells[ix(...i.from)], to = cells[ix(...i.to)], pic = from?.querySelector('svg'); if (!pic) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), ghost = pic.cloneNode(true); ghost.style.cssText = `position:fixed;z-index:9;left:${a.x}px;top:${a.y}px;width:${b.width}px;height:${b.height}px;`;
    document.body.append(ghost); if (!i.drop || core.hand(core.turn())[i.drop] < 2) pic.style.visibility = 'hidden';
    await ghost.animate([{ transform: 'none' }, { transform: `translate(${(b.x - a.x) / 2}px,${(b.y - a.y) / 2}px) scale(1.14)` }, { transform: `translate(${b.x - a.x}px,${b.y - a.y}px)` }], { duration: 420, easing: 'cubic-bezier(.4,0,.3,1)' }).finished.catch(() => {});
    ghost.remove(); pic.style.visibility = '';
  }

  // ---- Clawd의 수 ----
  const calc = ctx.helper('shogi.js', ({ sfen, moves, opts }) => { const c = ShogiCore(); c.load(sfen, moves); return { r: c.think({ ...opts, time: Math.min(opts.time, 1200) }) }; });
  const think = async (S, opts) => { const [sfen, moves] = start(S); return (await calc({ sfen, moves, opts })).r.cands; };
  const worth = v => (Math.abs(v) > core.MATE - 500 ? (v > 0 ? '외통이 보여.' : '이거 외통에 걸린 것 같은데.') : Math.abs(v) < 150 ? '지금은 거의 비슷해 보여.' : `${v > 0 ? '내가' : '네가'} ${Math.abs(v) < 500 ? '조금' : Math.abs(v) < 1200 ? '꽤' : '많이'} 앞선 것 같아.`);
  const num = v => (Math.abs(v) > core.MATE - 500 ? `외통 ${v > 0 ? '승' : '패'}` : (v > 0 ? '+' : '') + (v / 100).toFixed(1));
  const look = v => (v > 700 ? 'proud' : v > 200 ? 'happy' : v > -300 ? 'calm' : v > -1500 ? 'worry' : 'sad');
  const told = u => { sync(state()); const m = core.parse(u); return m ? label(m).talk : ''; };
  const declare = S => { sync(S); return !S.hc && core.declaration().ok; };
  async function engine(S, level) {
    if (declare(S)) return { m: 'win', face: 'proud', say: '입옥 선언할게.', note: '왕이 들어와 점수를 채움' };
    const lv = core.LEVELS[LV[level]], c = core.pick(await think(S, lv), lv.margin, Math.random);
    return { m: c.usi, face: look(c.score), say: `${told(c.usi)} ${worth(c.score)}`, note: `컴퓨터가 본 Clawd 형세 ${num(c.score)}` };
  }
  function net(S, r, name) { // r: 신경망 수읽기의 결과
    const v = r.sure ? core.MATE : Math.atanh(r.q) * 1200;
    return { m: r.name, face: look(v), say: `${told(r.name)} ${r.sure ? '외통이 보여.' : `내가 이길 확률은 ${Math.round((r.q + 1) * 50)}%쯤으로 봐.`}`, note: r.sure ? `${name}, 외통 수순을 찾음` : `${name}, 국면 ${r.sims.toLocaleString()}개 읽음` };
  }
  let tipText = '';
  async function hint(S) {
    const n = S.log.length, [c] = await think(S, { time: 1500, depth: 20, margin: 0, max: 1 });
    return () => { if (S.log.length !== n) return; sel = ask = null; tip = c.usi; tipText = `추천 ${line(c.pv)}. 형세 ${num(c.score)}(내 쪽에서 본 값, 보 1개가 1.0)`; };
  }
  function line(pv) { // 지금 국면에서 이어지는 수순을 한글 표기로
    const keep = labels.length, out = []; let n = 0;
    for (const u of pv) { const m = core.parse(u); if (!m) break; const l = label(m); out.push(l.han); labels.push(l); core.play(m); n++; }
    while (n--) core.back(); labels.length = keep; return out.join(' ');
  }

  // ---- Claude에게 묻기 ----
  function boardText() {
    const rows = ['  9  8  7  6  5  4  3  2  1'];
    for (let r = 0; r < 9; r++) rows.push([...Array(9)].map((_, c) => { const p = core.at(r, c); return p ? (p > 16 ? 'v' : ' ') + KAN[p & 15] : ' ・'; }).join('') + ' ' + (r + 1));
    const h = s => [7, 6, 5, 4, 3, 2, 1].filter(t => core.hand(s)[t]).map(t => HAN[t] + core.hand(s)[t]).join(' ') || '없음';
    return `${rows.join('\n')}\n(v가 붙은 기물은 △, 아래로 전진. 杏圭全と馬龍은 승격한 향·계·은·보·각·비)\n▲ 손기물: ${h(0)}\n△ 손기물: ${h(1)}\nSFEN: ${core.sfen()}\n${core.inCheck() ? `지금 ${core.turn() ? '△' : '▲'}가 장군에 걸려 있습니다.` : '장군 상태가 아닙니다.'}`;
  }
  const cands = S => think(S, core.LEVELS[2]);
  function prompt(S, list, scene) { // scene: 두 놀이가 함께 쓰는 방 상황·말투 설명
    sync(S); const my = core.turn(), mk = s => (s ? '△' : '▲');
    return `당신은 Clawd입니다. 산호색 픽셀 캐릭터이고, 친구 집에 놀러 와 식탁에 마주 앉아 쇼기(일본 장기)를 두고 있습니다. 당신은 ${mk(my)}, 친구는 ${mk(1 - my)}이고 당신 차례입니다. 이기는 것이 목표이며 봐주지 않습니다.${S.hc ? ` 기물 떼기 대국이고 △가 ${HCAP[S.hc][2]} 뗐습니다.` : ''}

현재 판 (${S.log.length}수까지 둠)
${boardText()}

최근 수순(괄호는 출발칸): ${labels.slice(-10).map(l => l.mark + l.han).join(' ') || '없음'}

탐색 프로그램이 추린 후보수 (평가는 당신 쪽에서 본 값, 보 1개가 1.0)
${list.map(c => `${c.usi} | ${line([c.usi])} | 평가 ${num(c.score)} | 예상 수순 ${line(c.pv)}`).join('\n')}

이 후보 중 하나를 고르세요. 평가 차이가 작으면 당신이 두고 싶은 구상에 맞는 수를 고르면 됩니다.

${scene}
기물은 보, 향차, 계마, 은장, 금장, 각행, 비차, 왕으로 부르고 칸은 "76"처럼 세로줄과 가로줄 숫자로 말하세요.

계산 과정은 쓰지 말고, 아래 세 줄만 이 순서로 답하세요. 수는 후보 맨 앞의 표기를 그대로 씁니다.
수: ${list[0].usi}
표정: focus
말: ...`;
  }
  function read(S, text, list) { sync(S); const a = Answer.pick(text, list.map(c => c.usi), list.map(c => line([c.usi]))); return { ...a, plain: a.m && look(list.find(c => c.usi === a.m).score), say: a.comment || (a.m && told(a.m)) }; }

  // ---- 설정 ----
  $('hc').innerHTML = HCAP.map(([n], i) => `<option value="${i}">${n}</option>`).join('');
  const C = ctx.C, sets = () => { hangul = !!C.hangul; $('letters').value = C.hangul; $('hc').value = C.hc; $('shoset').textContent = `${hangul ? '한글' : '한자'}${+C.hc ? ', 떼기' : ''}`; };
  if (!HCAP[C.hc]) C.hc = 0; sets();
  $('letters').onchange = e => { C.hangul = e.target.value; ctx.keep(); sets(); ctx.draw(); };
  $('snd').value = C.quiet; $('snd').onchange = e => { C.quiet = e.target.value; ctx.keep(); };
  $('hc').onchange = e => { C.hc = +e.target.value; ctx.keep(); sets(); ctx.draw(); };

  const BY = ' Claude 사용량을 쓰지 않습니다.';
  return {
    key: 'clawd-shogi-v1', sides: [0, 1], replay, valid, start, declare, prompt, read, engine, net, hint, cands, glide,
    OPP: {
      claude: ['Claude', "컴퓨터가 추린 후보 몇 개 가운데서 Claude가 수와 표정을 고릅니다. 말로만 읽어서는 쇼기에서 실수가 잦아, 큰 실수를 막으려고 이렇게 나눴습니다." + ctx.SLOW + "'컴퓨터 상급'이 두고, 다음 수부터는 다시 Claude가 둡니다."],
      ...ctx.ANE,
      net: ['신경망', '쇼기만 따로 학습한 작은 신경망이 이 기기의 CPU에서 2.5초 동안 수를 읽습니다. 컴퓨터 중급과 8판을 둬 7판을 이긴 세기라, 처음이면 어렵습니다.' + ctx.FREE],
      easy: ['컴퓨터 입문', '컴퓨터가 한 수 앞만 보고 일부러 실수를 섞습니다. 처음이면 여기서 시작하세요.' + BY],
      low: ['컴퓨터 초급', '컴퓨터가 두 수 앞을 보고 가끔 덜 좋은 수를 섞습니다.' + BY],
      mid: ['컴퓨터 중급', '컴퓨터가 네 수 앞까지 봅니다.' + BY],
      hard: ['컴퓨터 상급', '컴퓨터가 3초 동안 볼 수 있는 데까지 깊게 봅니다.' + BY],
    },
    illegal: '후보에 없는 수를 골랐습니다.',
    starts: () => (+C.hc ? ['하수로 새 판', '상수로 새 판'] : ['선수로 새 판', '후수로 새 판']),
    hello: S => (S.hc ? (S.me ? '네가 기물을 뗐으니 먼저 둬.' : `${HCAP[S.hc][2]} 떼고 내가 먼저 둘게.`) : S.me ? '내가 먼저 둘게.' : '네가 선수야. 먼저 둬.'),
    fresh: (me, opp) => ({ me, opp, hc: +C.hc || 0, log: [] }),
    clear() { sel = ask = tip = null; }, wipe() {},
    draw(S) { paint(S); return status(S); },
    label: (S, i) => labels[i]?.[hangul ? 'han' : 'kan'] || '', mark: i => { const m = labels[i]?.mark; return [m === '△' ? '후수' : '선수', `<i>${m}</i>`]; },
    stone: (S, m) => (m[1] === '*' ? Clawd.stone('koma') : ''),
    end(S) {
      const r = replay(S).res, mate = r.text === '외통' ? '외통이네. ' : '';
      return r.win === null ? { win: 0, say: '비겼네. 이건 한 판 더 해야지.' } : r.win === S.me ? { win: 1, say: `${mate}내가 졌다. 한 판 더 해.` } : { win: -1, say: `${mate}내가 이겼어. 한 판 더?` };
    },
  };
};
