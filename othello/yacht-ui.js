// 요트다이스 화면: 점수표와 주사위 다섯 개. 규칙은 yacht.js, 자리와 차례 진행은 party.js가 맡습니다.
function YachtUI({ box, seat, onThrow, onPick, pace, still }) {
  const G = Yacht, { TURN, LEFT, WIN, DIE, MARK } = G, FIVE = [0, 1, 2, 3, 4];
  const PIP = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }; // 3×3 자리에서 점이 찍히는 곳
  const icon = n => `<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="1" y="1" width="18" height="18" rx="4.5"/>${PIP[n].map(i => `<circle cx="${5.2 + (i % 3) * 4.8}" cy="${5.2 + (i / 3 | 0) * 4.8}" r="1.75"/>`).join('')}</svg>`;
  const HOW = ['다섯 눈의 합', '네 개가 같으면 합', '세 개와 두 개면 합', '네 눈이 이어지면 15', '다섯 눈이 이어지면 30', '다섯 개가 같으면 50'];
  const title = c => (c < 6 ? `${c + 1}의 합` : G.NAME[c]);

  box.innerHTML = `<div class="dwrap"><div class="dsheet"><div class="dhalf"></div><div class="dhalf"></div></div>
    <div class="dtray"><div class="ddice">${FIVE.map(i => `<button class="dd" type="button" data-i="${i}"><span class="die"><span>${[1, 2, 3, 4, 5, 6].map(n => `<i class="f${n}">${'<u></u>'.repeat(n)}</i>`).join('')}</span></span><small>남김</small></button>`).join('')}</div>
      <div class="dgo"><button class="b hot droll" type="button">굴리기</button><p></p></div></div></div>`;
  const $ = q => box.querySelector(q), halves = box.querySelectorAll('.dhalf'), dice = [...box.querySelectorAll('.dd')], cubes = dice.map(d => d.querySelector('.die>span')), go = $('.droll');
  let now = null, view = {}, held = 0, last = null, face = [1, 3, 6, 4, 2]; // held: 남길 주사위(이진수), last: 방금 적은 칸, face: 지금 보이는 눈

  // ---- 주사위 ----
  const SIDE = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }, pose = (n, k = 0) => `translateZ(-27px) rotateX(${SIDE[n][0] + 360 * k}deg) rotateY(${SIDE[n][1] + 360 * k}deg)`;
  const lie = FIVE.map(i => [-7, 5, -3, 8, -5][i]); // 굴러간 뒤 살짝 틀어진 각도
  function table() { // 남긴 주사위는 한 줄로 반듯하게 올려 두고, 다시 굴릴 것은 아래에 흩어 둠
    const S = now, can = view.human && !view.busy && S[LEFT] > 0 && S[LEFT] < 3 && S[WIN] < 0, tip = view.tip !== null && view.tip < MARK ? view.tip : -1, idle = S[LEFT] === 3;
    dice.forEach((d, i) => {
      const on = !!(held >> i & 1); d.classList.toggle('held', on); d.classList.toggle('tip', tip >= 0 && !!(tip >> i & 1)); d.classList.toggle('idle', idle && !view.busy); d.disabled = !can; d.ariaPressed = String(on); d.ariaLabel = `주사위 ${face[i]}${on ? ', 남김' : ''}`;
      d.dataset.f = face[i]; d.style.setProperty('--lie', on || idle ? '0deg' : `${lie[i]}deg`); cubes[i].style.transform = pose(face[i]);
    });
    const free = FIVE.filter(i => !(held >> i & 1)).length, mine = view.human && S[WIN] < 0;
    go.textContent = S[LEFT] === 3 ? '굴리기' : `${free}개 다시 굴리기`; go.disabled = !mine || view.busy || !S[LEFT] || !free; go.classList.toggle('gone', !mine || !S[LEFT]);
    $('.dgo p').textContent = S[WIN] >= 0 ? `${seat(S[WIN]).name} 승리` : mine && !S[LEFT] ? '적을 칸을 고르세요' : `굴릴 기회 ${S[LEFT]}번`;
  }
  dice.forEach((d, i) => { d.onclick = () => { held ^= 1 << i; view = { ...view, tip: null }; table(); }; });
  go.onclick = () => (now[LEFT] === 3 ? onThrow() : onPick(held));
  async function roll(d, keep) {
    await Promise.all(FIVE.filter(i => !(keep >> i & 1)).map((i, k) => {
      const from = pose(face[i]); dice[i].dataset.f = face[i] = d[i]; lie[i] = Math.round(Math.random() * 20 - 10); dice[i].style.setProperty('--lie', `${lie[i]}deg`); cubes[i].style.transform = pose(d[i]); if (still()) return null;
      const ms = pace(620) + k * 55, side = (i - 2) * 9, die = dice[i].firstChild; die.classList.add('spin'); setTimeout(() => die.classList.remove('spin'), ms * 0.97); die.animate([{ translate: '0 0' }, { translate: `${side}px -58px`, offset: 0.36, easing: 'ease-in' }, { translate: `${side / 3}px 0`, offset: 0.76 }, { translate: `${side / 6}px -8px`, offset: 0.88 }, { translate: '0 0' }], { duration: ms });
      return cubes[i].animate([{ transform: from }, { transform: pose(d[i], 2 + (k & 1)) }], { duration: ms, easing: 'cubic-bezier(.3,.5,.4,1)' }).finished.catch(() => {});
    }));
  }

  // ---- 점수표 ----
  const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
  function sheet() {
    const S = now, n = S[G.SIDES], t = S[WIN] < 0 ? S[TURN] : -1, open = view.human && !view.busy && S[LEFT] < 3 && S[WIN] < 0, all = [...Array(n).keys()], own = p => `c${seat(p).who}${p === t ? ' turn' : ''}`;
    $('.dsheet').style.setProperty('--n', n); $('.dsheet').dataset.n = n;
    const row = c => {
      const may = open && S[G.at(t, c)] < 0, r = el(may ? 'button' : 'div', `drow${may ? ' may' : ''}${view.tip === MARK + c ? ' tip' : ''}`), v = may ? G.worth(S, c) : 0; r.dataset.c = c;
      r.append(el('span', 'dname', c < 6 ? `${icon(c + 1)}<b>의 합</b>` : `<b>${G.NAME[c].replace(' ', ' <wbr>')}</b><small>${HOW[c - 6]}</small>`));
      for (const p of all) { const s = S[G.at(p, c)], x = el('span', `dc ${own(p)}${last && last.p === p && last.c === c ? ' last' : ''}`); if (s >= 0) x.textContent = s; else if (may && p === t) { const i = el('i', v ? '' : 'zero'); i.textContent = v; x.append(i); } r.append(x); }
      if (may) { r.type = 'button'; r.ariaLabel = `${title(c)}에 ${v}점 적기`; r.onclick = () => onPick(MARK + c); } else { r.setAttribute('role', 'img'); r.ariaLabel = `${title(c)}: ${all.map(p => `${seat(p).name} ${S[G.at(p, c)] < 0 ? '빈칸' : `${S[G.at(p, c)]}점`}`).join(', ')}`; }
      return r;
    };
    const line = (cls, label, f, aria) => { const r = el('div', `drow ${cls}`); r.append(el('span', 'dname', label), ...all.map(p => { const x = el('span', `dc ${own(p)}`); x.innerHTML = f(p); return x; })); if (aria) { r.setAttribute('role', 'img'); r.ariaLabel = aria; } return r; };
    const head = () => { const r = line('dhead', '', p => '<i class="pc"></i>'); r.setAttribute('aria-hidden', 'true'); return r; };
    halves[0].replaceChildren(head(), ...[0, 1, 2, 3, 4, 5].map(row), line('dsum', '<b>합계</b><small>63부터 +35</small>', p => { const u = G.upper(S, p); return u >= G.GOAL ? `${u}<em>+35</em>` : u; }, all.map(p => `${seat(p).name} 위쪽 합계 ${G.upper(S, p)}점`).join(', ')));
    halves[1].replaceChildren(head(), ...[6, 7, 8, 9, 10, 11].map(row), line('dtotal', '<b>총점</b>', p => G.total(S, p), all.map(p => `${seat(p).name} 총점 ${G.total(S, p)}점`).join(', ')));
  }
  function draw(S, v = view) {
    if (now && now !== S) { held = 0; } now = S; view = v; if (S[LEFT] === 3) held = 0; else FIVE.forEach(i => { face[i] = S[DIE + i]; }); sheet(); table();
  }

  // ---- 진행 ----
  const dots = S => [...S.subarray(DIE, DIE + 5)];
  const toss = (S, rnd) => { const p = S[TURN]; held = 0; G.chance(S, rnd); return [{ k: 'roll', p, d: dots(S), keep: 0 }]; };
  function choose(S, o, rnd) {
    const p = S[TURN], d = dots(S); if (o < MARK) { G.choose(S, o, rnd); return [{ k: 'roll', p, d: dots(S), keep: o }]; }
    const u = G.upper(S, p), v = G.worth(S, o - MARK); G.choose(S, o, rnd); return [{ k: 'mark', p, c: o - MARK, v, d: d.sort(), bonus: u < G.GOAL && G.upper(S, p) >= G.GOAL, win: S[WIN] >= 0 }];
  }
  async function play(list, wait, alive) {
    for (const e of list) {
      if (!alive()) return; view = { ...view, busy: true, tip: null };
      if (e.k === 'roll') { const shown = held; held = e.keep; sheet(); table(); if (e.keep && shown !== e.keep) await wait(480); if (!alive()) return; await roll(e.d, e.keep); await wait(160); continue; }
      last = { p: e.p, c: e.c }; view.human = false; sheet(); const x = halves[e.c < 6 ? 0 : 1].querySelector(`[data-c="${e.c}"]`).children[1 + e.p]; if (!still()) x.animate([{ scale: 1.5 }, { scale: 1 }], { duration: pace(420), easing: 'ease-out' }); await wait(seat(e.p).kind === 'man' ? 420 : 900);
    }
  }

  // ---- 말로 옮기기: 기록 한 줄과 Clawd의 말 ----
  function tell(e) {
    const { who, name } = seat(e.p), clawd = who === 1, me = who === 0, five = e.d.every(x => x === e.d[0]);
    if (e.k === 'roll') return five ? { log: '', say: clawd ? '다섯 개가 다 같아. 요트다.' : me ? '다섯 개가 다 같잖아. 요트야.' : `${name}, 다섯 개가 다 같아.`, face: clawd ? 'happy' : 'shock', act: clawd && 'cheer' } : { log: '' };
    const log = `${title(e.c)} ${e.v}점 (${e.d.join(' ')})${e.bonus ? '. 보너스 35점' : ''}`; if (e.win) return { log, face: 'calm' };
    if (e.c === 11 && e.v) return { log, say: clawd ? '요트 50점. 이건 자랑해도 되지?' : me ? '요트 50점이라니. 부럽다.' : `${name}, 요트 50점이래.`, face: clawd ? 'proud' : 'shock', act: clawd && 'cheer', glad: who };
    if (e.bonus) return { log, say: clawd ? '위쪽 63점 넘겼다. 보너스 35점.' : me ? '보너스 35점 챙겼네. 잘하는데?' : `${name}, 보너스까지 챙겼어.`, face: clawd ? 'happy' : 'focus', glad: who };
    if (!e.v) return { log, say: clawd ? `${title(e.c)}에 0점. 어쩔 수 없지.` : me ? '버릴 칸을 고르는 것도 실력이야.' : '', face: clawd ? 'sad' : 'calm', hurt: [who] };
    if (e.c === 10) return { log, say: clawd ? '라지 스트레이트, 30점.' : me ? '라지 스트레이트네. 30점 크다.' : '', face: clawd ? 'happy' : 'focus', glad: who };
    return { log, face: 'calm' };
  }
  const status = S => (S[WIN] >= 0 ? `${seat(S[WIN]).name} 승리` : S[LEFT] === 3 ? '주사위를 굴릴 차례' : S[LEFT] ? '남길 주사위를 고를 차례' : '적을 칸을 고를 차례');
  const guide = S => (S[LEFT] === 3 ? '내 차례입니다. 주사위를 굴리세요.' : S[LEFT] ? '남길 주사위를 누르고 다시 굴리세요. 지금 점수를 적어도 됩니다.' : '점수를 적을 칸을 고르세요.');
  const advice = o => (o < MARK ? (o ? '표시한 주사위를 남기고 다시 굴리기를 추천합니다.' : '다섯 개를 모두 다시 굴리기를 추천합니다.') : `${title(o - MARK)}에 적기를 추천합니다.`);
  const line = (S, p) => { let k = 0; for (let c = 0; c < 12; c++) k += S[G.at(p, c)] >= 0; return `총점 ${G.total(S, p)}, 채운 칸 ${k}/12`; };
  const pack = S => [...S];
  function unpack(d) {
    if (!Array.isArray(d) || d.length !== G.BOX + 48 || !d.every(Number.isInteger)) return null; const S = Int16Array.from(d), n = S[G.SIDES], up = p => { let k = 0; for (let c = 0; c < 12; c++) k += S[G.at(p, c)] < 0; return k; };
    if (n < 2 || n > 4 || S[TURN] < 0 || S[TURN] >= n || S[LEFT] < 0 || S[LEFT] > 3 || S[WIN] < -1 || S[WIN] >= n || S[G.FIRST] < 0 || S[G.FIRST] >= n || S.subarray(G.BOX).some(v => v < -1 || v > 50)) return null;
    if (S.subarray(DIE, DIE + 5).some(v => v < (S[LEFT] === 3 ? 0 : 1) || v > 6) || (S[WIN] < 0 && !up(S[TURN]))) return null; return S;
  }
  return { draw, toss, choose, play, tell, status, guide, advice, line, pack, unpack, undoable: o => o >= MARK, wipe() { held = 0; last = null; } };
}
