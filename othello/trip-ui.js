// 세계일주 화면: 사진을 깐 판 28칸, 주사위, 가운데의 밤 지구와 도시 카드. 규칙은 trip.js, 자리와 차례 진행은 party.js, 지구는 trip-earth.js가 맡습니다.
function TripUI({ box, seat, onThrow, onPick, pace, still }) {
  const G = Trip, { CITY, BOARD, CELL, CARDS, LEVEL } = G, at = G.at, own = G.own;
  const LANG = ['mn', 'uz', 'vi', 'th', 'id', 'hi', 'fa', 'ar', 'pl', 'cs', 'hu', 'pt', 'it', 'es', 'de', 'en', 'fr', 'zh', 'ja', 'ko'];
  const won = v => `${v}만`, ro = n => n + ([0, 8].includes((n.charCodeAt(n.length - 1) - 44032) % 28) ? '로' : '으로'), // 받침이 없거나 ㄹ이면 '로'
    name = c => CITY[c].name, soft = n => (n.length > 3 && !n.includes(' ') ? `${n.slice(0, 2)}<wbr>${n.slice(2)}` : n);
  // 도시의 위도와 경도. 도시가 아닌 칸은 앞뒤 도시의 가운데로 치되, 출발은 인천공항, 무인도는 인도양에 둡니다.
  const WHERE = [[47.92, 106.92], [41.3, 69.24], [21.03, 105.85], [13.75, 100.5], [-6.2, 106.85], [28.61, 77.21], [35.69, 51.39], [30.04, 31.24], [52.23, 21.01], [50.08, 14.44], [47.5, 19.04], [38.72, -9.14], [41.9, 12.5], [40.42, -3.7], [52.52, 13.4], [51.51, -0.13], [48.86, 2.35], [39.9, 116.41], [35.68, 139.69], [37.57, 126.98]];
  const place = i => { const b = BOARD[i]; if (b.kind === 'city') return WHERE[b.city]; if (b.kind === 'start') return [37.46, 126.44]; if (b.kind === 'island') return [3.2, 73.2]; const p = place(i - 1), q = place(i + 1); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
  const SHOT = { start: 20, island: 21, fund: 22, flight: 23, card: 24 }, shotOf = i => (BOARD[i].kind === 'city' ? BOARD[i].city : SHOT[BOARD[i].kind]); // 칸의 사진 번호(trip-photo.js의 순서)
  // 28칸을 시계 방향으로: 오른쪽 아래 모서리가 출발
  const area = i => { const k = i % 7, s = i / 7 | 0; return [[8, 8 - k], [8 - k, 1], [1, 1 + k], [1 + k, 8]][s]; };

  box.innerHTML = `<div class="tboard"><div class="tmid"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="92"/><ellipse cx="100" cy="100" rx="34" ry="92"/><ellipse cx="100" cy="100" rx="70" ry="92"/><path d="M8 100h184M20 54h160M20 146h160M100 8v184"/></svg><div class="tpic" aria-hidden="true"></div>
    <div class="ttop"><p class="tround"></p><ul class="tcash" aria-hidden="true"></ul></div><div class="tdice" aria-hidden="true">${`<div class="die"><div>${[1, 2, 3, 4, 5, 6].map(n => `<i class="f${n}">${'<u></u>'.repeat(n)}</i>`).join('')}</div></div>`.repeat(2)}</div>
    <p class="tmsg" aria-live="polite"></p><div class="tcard"></div></div></div>`;
  const $ = q => box.querySelector(q), board = $('.tboard'), mid = $('.tmid'), dice = [...box.querySelectorAll('.die>div')];
  const cells = BOARD.map((b, i) => {
    const el = document.createElement('button'), [r, c] = area(i); el.type = 'button'; el.className = `tc ${b.kind}${b.kind === 'city' ? ` g${CITY[b.city].g}` : ''}${r > 1 && r < 8 ? ' side' : ''}`; el.style.gridArea = `${r}/${c}`;
    const s = shotOf(i); el.innerHTML = `<i class="pic" style="background-position:${s % 5 * 25}% ${(s / 5 | 0) * 25}%"></i><b>${soft(b.name)}</b><span></span>`; el.onclick = () => tap(i); el.onpointerenter = el.onfocus = () => { if (aim) earth?.look(place(i), pace(450), b.name, hue(now[G.TURN])); }; board.append(el); return el;
  });
  const pawns = [0, 1, 2, 3].map(() => { const e = document.createElement('i'); e.className = 'pawn'; board.append(e); return e; });
  let now = null, view = {}, info = -1, landed = -1, shot = -1, aim = false, drawn = ''; // info: 눌러서 보고 있는 칸, landed: 방금 도착한 칸, shot: 깔린 사진, aim: 날아갈 곳을 고르는 중, drawn: 방금 뽑은 여행 카드
  const hue = p => getComputedStyle(pawns[p]).getPropertyValue('--c').trim(), earth = TripEarth(mid, still);

  // ---- 가운데 바탕: 움직일 때는 지구, 도착하거나 도시를 볼 때는 그곳 사진 ----
  const pics = [], load = s => (pics[s] ||= Object.assign(new Image(), { alt: '', src: `trip-${TRIP_PHOTO[s][0]}.jpg` })); // 한 번 읽은 사진은 다시 읽지 않음
  function photo(s) {
    if (s === shot) return; shot = s; if (s < 0) return mid.classList.remove('shot'); const im = load(s), layer = $('.tpic');
    im.decode().then(() => {
      if (shot !== s) return; const old = [...layer.children].filter(x => x !== im), soft = mid.classList.contains('shot') && !still(), off = () => old.forEach(x => x.remove()); layer.append(im); mid.classList.add('shot');
      if (soft) im.animate([{ opacity: 0 }, { opacity: 1 }], pace(320)).finished.then(off, off); else off(); // 사진에서 사진으로 바뀔 때는 겹치며, 지구에서 바뀔 때는 바탕째 나타남
    }).catch(() => { pics[s] = null; if (shot === s) { shot = -1; mid.classList.remove('shot'); } }); // 사진을 못 읽으면 지구를 그대로 두고 다음에 다시 읽음
  }
  function scene(S, looked) {
    const ph = S[G.PHASE], p = ph === G.OVER ? S[G.WIN] : S[G.TURN], pos = S[at(p) + G.POS], hid = mid.classList.contains('shot'); if (!view.busy) landed = [G.BUY, G.TICKET, G.SELL, G.JAILED].includes(ph) ? pos : -1;
    aim = ph === G.FLYING && !!view.human && !view.busy; const i = looked ? info : landed; photo(i < 0 ? -1 : shotOf(i)); mid.classList.toggle('at', landed >= 0); mid.classList.toggle('sky', aim || ph === G.OVER); // sky: 주사위를 치우고 지구만
    earth?.own(CITY.map((_, c) => ({ at: WHERE[c], hue: S[own(c)] < 0 ? '' : hue(S[own(c)]), lv: S[own(c) + 1] }))); if (!view.busy) earth?.look(place(pos), hid ? 0 : pace(450), BOARD[pos].name, hue(p)); // 사진에 가려 있을 때는 바로 돌려 두어, 사진이 걷히면 이미 다음 사람 자리를 보고 있음
  }

  // ---- 그리기 ----
  const FACE = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }, turnTo = (n, k = 0) => `rotateX(${FACE[n][0] + 360 * k}deg) rotateY(${FACE[n][1] + 360 * k}deg)`;
  dice.forEach((d, i) => { d.style.transform = `rotateX(-16deg) rotateY(14deg) ${turnTo([3, 5][i])}`; });
  function stand(p, i, S) { // 말이 설 자리: 도시 이름과 통행료를 가리지 않게 칸의 오른쪽 위. 한 칸에 여럿이면 왼쪽으로 늘어섭니다.
    const c = cells[i], all = S ? [...Array(S[G.SIDES]).keys()].filter(q => !S[at(q) + G.OUT] && S[at(q) + G.POS] === i) : [p], r = pawns[p].offsetWidth / 2 || 9, w = c.offsetWidth, k = all.indexOf(p), gap = Math.min(r * 2 + 3, (w - r * 2 - 4) / Math.max(1, all.length - 1));
    return [(c.offsetLeft + w - r - 2 - k * gap) / board.clientWidth * 100, (c.offsetTop + r * 0.5) / board.clientHeight * 100];
  }
  const spot = (el, [x, y]) => { el.style.left = x + '%'; el.style.top = y + '%'; };
  function cell(S, i) {
    const b = BOARD[i], el = cells[i], tag = el.lastChild; if (b.kind !== 'city') { tag.textContent = b.kind === 'fund' ? won(Math.max(10, S[G.POT])) : b.kind === 'start' ? '월급 20만' : ''; el.ariaLabel = `${b.name}${tag.textContent ? `, ${tag.textContent}` : ''}`; return; }
    const c = b.city, o = S[own(c)], lv = S[own(c) + 1]; el.classList.toggle('alone', G.alone(S, c));
    tag.className = o < 0 ? '' : `own c${seat(o).who}`; tag.innerHTML = o < 0 ? CITY[c].price : `<i>${'<u></u>'.repeat(lv)}</i>${G.toll(S, c)}`;
    el.ariaLabel = `${b.name}, ${o < 0 ? `땅값 ${won(CITY[c].price)}, 주인 없음` : `${seat(o).name}의 ${LEVEL[lv]}, 통행료 ${won(G.toll(S, c))}`}`;
  }
  function draw(S, v = view) {
    now = S; view = v; const me = v.human ? S[G.TURN] : -1, ph = S[G.PHASE], pick = me >= 0 && !v.busy && (ph === G.FLYING ? G.options(S) : ph === G.SELL ? G.options(S).map(c => CELL[c]) : []);
    if (ph !== G.FLYING && ph !== G.SELL && v.fresh) info = -1;
    cells.forEach((el, i) => { cell(S, i); el.classList.toggle('may', !!pick && pick.includes(i)); el.classList.toggle('sel', i === info); el.classList.toggle('tip', v.tip !== null && ((ph === G.FLYING && v.tip === i) || (ph === G.SELL && CELL[v.tip] === i))); });
    pawns.forEach((e, p) => { const on = p < S[G.SIDES] && !S[at(p) + G.OUT]; e.hidden = !on; if (on) { e.className = `pawn c${seat(p).who}${p === S[G.TURN] && ph !== G.OVER ? ' turn' : ''}`; spot(e, stand(p, S[at(p) + G.POS], S)); } });
    $('.tround').textContent = `${S[G.LIMIT]}바퀴 중 ${Math.min(S[G.ROUND], S[G.LIMIT])}바퀴째`;
    $('.tcash').replaceChildren(...Array.from({ length: S[G.SIDES] }, (_, p) => { const li = document.createElement('li'); li.className = `${p === S[G.TURN] ? 'turn' : ''}${S[at(p) + G.OUT] ? ' out' : ''}`; li.innerHTML = `<i class="pc c${seat(p).who}"></i>`; li.append(S[at(p) + G.OUT] ? '파산' : won(S[at(p)])); return li; }));
    card(S, me);
  }
  const btn = (text, sub, f, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.className = `b ${cls}`; const s = document.createElement('span'); s.textContent = text; b.append(s); if (sub) { const m = document.createElement('small'); m.textContent = sub; b.append(m); } b.onclick = f; return b; };
  function head(c) { // 도시 카드의 머리: 그 나라 말로 인사
    const d = document.createElement('div'), p = document.createElement('p'), q = CITY[c]; d.className = `thead g${q.g}`; p.lang = LANG[c]; p.dir = 'auto'; p.textContent = q.hello;
    const s = document.createElement('span'); s.textContent = `${q.name}, ${q.tongue}${q.say ? ` "${q.say}"` : ''}`; s.prepend(document.createElement('i')); d.append(p, s); return d;
  }
  const text = (t, cls = '') => { const p = document.createElement('p'); p.className = cls; p.textContent = t; return p; };
  function table(S, c) { // 도시 하나의 값: 지을 때 드는 돈과 통행료
    const d = document.createElement('dl'), k = G.alone(S, c) ? 2 : 1; d.className = 'tprice';
    LEVEL.forEach((n, lv) => { const r = document.createElement('div'); r.className = S[own(c)] >= 0 && S[own(c) + 1] === lv ? 'on' : ''; r.innerHTML = `<dt>${n}</dt><dd>${G.cost(c, lv)}</dd><dd>통행료 ${G.fee(c, lv) * k}</dd>`; d.append(r); }); return d;
  }
  function card(S, me) {
    const box = $('.tcard'), ph = S[G.PHASE], q = at(S[G.TURN]), go = f => () => { info = -1; f(); }, list = [], opt = me >= 0 && !view.busy ? G.options(S) : [], tip = o => (view.tip === o ? ' tip' : '');
    const c = BOARD[S[q + G.POS]].city, looked = info >= 0 && !(me >= 0 && !view.busy && [G.BUY, G.TICKET, G.JAILED].includes(ph));
    mid.classList.toggle('open', looked || (me >= 0 && !view.busy && ph !== G.ROLL && ph !== G.OVER && ph !== G.FLYING && ph !== G.SELL)); scene(S, looked);
    if (looked) {
      const b = BOARD[info], i = info; if (b.kind === 'city') { list.push(head(b.city), table(S, b.city)); } else list.push(text(b.name, 'tname'), text(ABOUT[b.kind], 'tnote'));
      const row = document.createElement('div'); row.className = 'tbtns pair';
      if (me >= 0 && !view.busy && ph === G.FLYING && opt.includes(i)) row.append(btn('여기로 가기', '', go(() => onPick(i)), 'hot'));
      if (me >= 0 && !view.busy && ph === G.SELL && opt.includes(b.city)) row.append(btn('팔기', `+${won(G.sale(b.city, S[own(b.city) + 1]))}`, go(() => onPick(b.city)), 'hot'));
      row.append(btn('닫기', '', () => { info = -1; draw(now); })); list.push(row);
    } else if (me >= 0 && !view.busy) {
      const row = document.createElement('div'); row.className = 'tbtns';
      if (ph === G.ROLL) row.append(btn('주사위 굴리기', '', () => onThrow(), 'hot'));
      else if (ph === G.BUY) {
        const lv0 = S[own(c)] < 0 ? -1 : S[own(c) + 1], paid = lv0 < 0 ? 0 : G.cost(c, lv0), k = opt.slice(1); list.push(head(c));
        for (let o = lv0 + 2; o <= 4; o++) { const b = btn(`${LEVEL[o - 1]} ${won(G.cost(c, o - 1) - paid)}`, `통행료 ${toll(S, c, o - 1)}만`, () => onPick(o), k.includes(o) ? tip(o) : ''); b.disabled = !k.includes(o); row.append(b); }
        row.append(btn(lv0 < 0 ? '사지 않기' : '그대로 두기', `현금 ${won(S[q])}`, () => onPick(0), `no${tip(0)}`));
      } else if (ph === G.JAILED) {
        list.push(text(`무인도. ${S[q + G.JAIL]}번 안에 더블이 나오면 나갑니다.`, 'tnote'));
        if (opt.includes(1)) row.append(btn(`구조비 ${won(G.RESCUE)} 내기`, `현금 ${won(S[q])}`, () => onPick(1), tip(1))); if (opt.includes(2)) row.append(btn('신호탄 쓰고 나가기', '', () => onPick(2), tip(2)));
        row.append(btn('더블 노리기', '확률 1/6', () => onPick(0), `no${tip(0)}`));
      } else if (ph === G.TICKET) { list.push(head(c), text(`통행료 ${won(G.toll(S, c))}. 면제권이 있습니다.`, 'tnote')); row.append(btn('면제권 쓰기', '', () => onPick(1), `hot${tip(1)}`), btn('돈으로 내기', `현금 ${won(S[q])}`, () => onPick(0), tip(0))); }
      else if (ph === G.SELL) { list.push(text(`${won(S[G.OWE] - S[q])}이 모자랍니다. 팔 도시를 누르세요. 들인 돈의 절반을 받습니다.`, 'tnote')); row.append(btn('알아서 팔기', '덜 아까운 것부터', () => onPick(G.toSell(S)))); }
      else if (ph === G.FLYING) list.push(text('가고 싶은 칸을 누르세요.', 'tnote'));
      if (row.childElementCount) { if (row.childElementCount > 3) row.classList.add('many'); list.push(row); }
    }
    if (ph === G.OVER && !looked) list.push(text(`${seat(S[G.WIN]).name} 승리`, 'tname'), text(`재산 ${won(G.worth(S, S[G.WIN]))}`, 'tnote'));
    if (landed >= 0 && !mid.classList.contains('open')) { const b = BOARD[landed]; list.unshift(b.kind === 'city' ? head(b.city) : text(drawn || b.name, 'tname')); } // 막 도착한 곳: 사진 위에 그 나라 인사
    box.replaceChildren(...list);
  }
  const toll = (S, c, lv) => { const T = G.clone(S); T[own(c)] = S[G.TURN]; T[own(c) + 1] = lv; return G.toll(T, c); };
  const ABOUT = { start: '지나가면 월급 20만 원, 딱 맞게 서면 40만 원을 받습니다.', island: '서면 갇힙니다. 더블이 나오거나 구조비 20만 원을 내면 나오고, 세 번 못 나오면 풀려납니다.', fund: '카드와 구조비로 모인 돈이 쌓입니다. 여기 서는 사람이 모두 가져갑니다(적어도 10만 원).', flight: '서면 다음 차례에 주사위 대신 원하는 칸으로 날아갑니다.', card: '여행 카드 15종 가운데 하나를 뽑습니다. 뽑은 카드는 다시 섞입니다.' };
  function tap(i) { info = info === i ? -1 : i; view = { ...view, tip: null, fresh: false }; draw(now); }
  const msg = t => { $('.tmsg').textContent = t; };

  // ---- 움직임 ----
  async function rollDice(a, b) {
    await Promise.all([a, b].map((n, i) => { const end = `rotateX(-16deg) rotateY(14deg) ${turnTo(n)}`, d = dice[i], from = d.style.transform; d.style.transform = end; if (still()) return null;
      d.parentNode.animate([{ translate: '0 0' }, { translate: `${i ? 14 : -14}px -46px`, offset: 0.35, easing: 'ease-in' }, { translate: `${i ? 5 : -5}px 0`, offset: 0.75 }, { translate: `${i ? 2 : -2}px -7px`, offset: 0.87 }, { translate: '0 0' }], { duration: pace(700) + i * 60 });
      return d.animate([{ transform: from }, { transform: `rotateX(-16deg) rotateY(14deg) ${turnTo(n, 2)}` }], { duration: pace(700) + i * 60, easing: 'cubic-bezier(.3,.5,.4,1)' }).finished.catch(() => {}); }));
  }
  async function hop(p, from, n, ms) {
    const e = pawns[p], step = Math.sign(n); let a = [parseFloat(e.style.left), parseFloat(e.style.top)]; e.classList.add('go');
    const far = Math.abs(n) > 12; // 멀리 갈 때는 칸마다 멈추지 않고 날아감
    for (let k = far ? Math.abs(n) : 1; k <= Math.abs(n); k++) { const i = (from + step * k + 28 * 9) % 28, b = stand(p, i, null); spot(e, b); if (!still()) await e.animate([{ left: a[0] + '%', top: a[1] + '%', translate: '0 0' }, { translate: `0 ${far ? -40 : -9}px`, offset: 0.5 }, { left: b[0] + '%', top: b[1] + '%', translate: '0 0' }], { duration: pace(far ? ms : ms / Math.abs(n)), easing: 'ease-in-out' }).finished.catch(() => {}); a = b; }
    e.classList.remove('go');
  }

  // ---- 진행 ----
  function record(S, f) { const list = [], say = (k, d) => list.push({ k, p: S[G.TURN], ...d, S: G.clone(S) }); f(say); return list; }
  function toss(S, rnd) { const a = 1 + Math.floor(rnd() * 6), b = 1 + Math.floor(rnd() * 6), p = S[G.TURN], before = G.clone(S); return [{ k: 'roll', p, a, b, S: before }, ...record(S, say => G.roll(S, a, b, rnd, say))]; }
  const choose = (S, o, rnd) => record(S, say => G.choose(S, o, rnd, say));
  const clear = () => { info = landed = -1; aim = false; mid.classList.remove('open', 'at', 'sky'); $('.tcard').replaceChildren(); photo(-1); cells.forEach(el => el.classList.remove('may', 'sel', 'tip')); }; // 주사위나 말이 움직이는 동안은 누를 것이 없음
  async function play(list, wait, alive) {
    for (const e of list) {
      if (!alive()) return; const { name: who } = seat(e.p), t = e.k === 'card' ? CARDS[e.i][1] : tell(e).log; drawn = e.k === 'card' ? CARDS[e.i][0] : '';
      if (e.k === 'roll') { clear(); if (!still()) load(shotOf((e.S[at(e.p) + G.POS] + e.a + e.b) % 28)); // 갈 곳의 사진을 미리 읽어 둠
        msg(`${who} 주사위`); await rollDice(e.a, e.b); msg(`${who} ${e.a} + ${e.b} = ${e.a + e.b}${e.a === e.b ? ', 더블' : ''}`); await wait(260); continue; }
      if (e.k === 'walk') { // 지구가 도는 동안 말도 칸을 따라감
        const to = (e.from + e.n + 252) % 28, ms = Math.abs(e.n) > 12 ? 1000 : Math.max(600, Math.abs(e.n) * 135); clear();
        earth?.fly(place(e.from), place(to), pace(ms), BOARD[to].name, hue(e.p)); await hop(e.p, e.from, e.n, ms); landed = to; draw(e.S, { ...view, busy: true }); if (BOARD[to].kind !== 'city') await wait(300); continue; }
      if (e.k === 'city') { msg(`${who}, ${CITY[e.c].name} 도착`); await wait(850); continue; }
      if (e.k === 'over') msg(''); if (e.k === 'fly' || e.k === 'over') continue;
      landed = e.S[at(e.p) + G.POS]; draw(e.S, { ...view, busy: true }); if (t) msg(`${who}: ${t}`);
      if (e.k === 'buy' || e.k === 'storm') cells[CELL[e.c]].animate?.([{ scale: 1 }, { scale: 1.12 }, { scale: 1 }], { duration: pace(380) });
      await wait({ card: 1250, toll: 950, broke: 1300, buy: 620, again: 350, skip: 300 }[e.k] || 700);
    }
  }

  // ---- 말로 옮기기: 기록 한 줄과 Clawd의 말 ----
  function tell(e) {
    const { who, name: nm } = seat(e.p), clawd = who === 1, me = who === 0, S = e.S, to = e.to >= 0 && e.k !== 'fly' ? seat(e.to) : null;
    switch (e.k) {
      case 'roll': return { log: `주사위 ${e.a} + ${e.b}${e.a === e.b ? ', 더블' : ''}` };
      case 'salary': return { log: `월급 ${won(e.v)}${e.exact ? '(출발에 딱 맞게 섬)' : ''}` };
      case 'buy': { const c = CITY[e.c]; return { log: `${c.name}에 ${e.first && !e.lv ? '땅을 삼' : `${LEVEL[e.lv]}을 지음`}, ${won(e.v)}${e.alone ? `. ${c.region} 독점, 통행료 두 배` : ''}`, say: e.alone ? (clawd ? `${c.region}은 이제 다 내 거야. 통행료 두 배.` : me ? `${c.region}을 다 모았네. 거긴 피해 가야겠다.` : `${nm}, ${c.region}을 다 모았어. 조심해.`) : clawd ? `${c.name}, ${e.first ? '내가 살게' : `${LEVEL[e.lv]}까지 올릴게`}.` : me && e.lv === 3 ? `${c.name}에 호텔이라니. 거긴 안 걸리고 싶다.` : '', face: clawd ? 'proud' : e.alone ? 'worry' : 'calm', act: clawd && e.alone && 'cheer' }; }
      case 'skip': return { log: `${name(e.c)}에는 짓지 않음` };
      case 'toll': return { log: `${name(e.c)} 통행료 ${won(e.v)}을 ${to.name}에게`, say: clawd ? (e.v >= 60 ? `${name(e.c)} 통행료가 ${won(e.v)}이라고? 아프다.` : `${name(e.c)} 통행료 ${won(e.v)}, 여기.`) : to.who === 1 ? `${name(e.c)}에 온 걸 환영해. 통행료 ${won(e.v)}.` : e.v >= 60 ? `${won(e.v)}이나? ${me ? '괜찮아?' : `${nm} 휘청하겠다.`}` : '', face: clawd ? (e.v >= 60 ? 'sad' : 'worry') : to.who === 1 ? 'happy' : 'calm', hurt: e.v >= 40 ? [who] : [], glad: to.who };
      case 'free': return { log: `통행료 면제권을 써서 ${name(e.c)} 통행료를 내지 않음`, say: clawd ? '이럴 때 쓰려고 아껴 뒀지.' : '' , face: 'proud' };
      case 'short': return { log: `${won(e.v)}을 내야 하는데 모자라 도시를 팔아야 함`, face: clawd ? 'worry' : 'calm' };
      case 'sell': return { log: `${name(e.c)} 팔고 ${won(e.v)} 받음`, say: clawd ? `${name(e.c)}, 아까웠는데.` : '', face: clawd ? 'sad' : 'calm' };
      case 'broke': return { log: `파산. 남은 ${won(e.v)}은 ${to ? `${to.name}에게` : '장학 기금으로'}, 도시는 주인 없는 땅으로`, say: clawd ? '나 파산이야… 이제 구경할게.' : me ? '파산했네. 나머지는 우리끼리 끝까지 해 볼게.' : `${nm}, 파산이야.`, face: clawd ? 'sad' : 'shock', hurt: [who] };
      case 'card': return { log: `여행 카드 "${CARDS[e.i][0]}". ${CARDS[e.i][1]}`, face: 'focus' };
      case 'jail': return { log: '무인도에 갇힘', say: clawd ? '무인도네. 좀 쉬지 뭐.' : me ? '무인도에 갇혔네. 가끔은 그게 안전하기도 해.' : '', face: clawd ? 'worry' : 'calm' };
      case 'stuck': return { log: e.left ? `더블이 아니라 무인도에 남음(${e.left}번 남음)` : '세 번이 지나 다음 차례부터 자유' };
      case 'escape': return { log: '더블로 무인도 탈출', face: clawd ? 'happy' : 'calm', act: clawd && 'cheer' };
      case 'rescue': return { log: e.key ? '신호탄을 쏘고 무인도에서 나옴' : `구조비 ${won(G.RESCUE)}을 내고 무인도에서 나옴` };
      case 'triple': return { log: '더블이 세 번 이어져 무인도로', face: 'shock' };
      case 'fund': return { log: `장학 기금 ${won(e.v)} 받음`, say: clawd ? `장학금 ${won(e.v)}, 잘 쓸게.` : me && e.v >= 40 ? `장학금 ${won(e.v)}, 부럽다.` : '', face: clawd ? 'happy' : 'calm' };
      case 'flight': return { log: '세계여행. 다음 차례에 원하는 칸으로' };
      case 'fly': return { log: `${ro(BOARD[e.to].name)} 날아감`, say: clawd ? `${BOARD[e.to].name}, 지금 갈게.` : '' };
      case 'storm': return { log: `태풍으로 ${name(e.c)}의 건물이 한 단계 무너짐`, face: 'shock' };
      case 'over': return { log: `끝. ${seat(e.win).name} 승리`, face: 'calm' };
      default: return { log: '' };
    }
  }
  const PH = { 1: '도시를 살지 고를 차례', 2: '무인도에서 나갈지 고를 차례', 3: '날아갈 곳을 고를 차례', 4: '면제권을 쓸지 고를 차례', 5: '팔 도시를 고를 차례' };
  const status = S => (S[G.WIN] >= 0 ? `${seat(S[G.WIN]).name} 승리` : PH[S[G.PHASE]] || '주사위를 굴릴 차례');
  const guide = S => ({ 0: `내 차례입니다. 주사위를 굴리세요.${S[at(S[G.TURN]) + G.JAIL] ? ' 더블이 나와야 나갑니다.' : ''}`, 1: '어디까지 지을지 고르세요.', 2: '무인도에서 어떻게 할지 고르세요.', 3: '가고 싶은 칸을 누르세요.', 4: '면제권을 쓸지 고르세요.', 5: '팔 도시를 누르세요.' }[S[G.PHASE]] || '');
  const line = (S, p) => { const q = at(p); if (S[q + G.OUT]) return '파산'; return `현금 ${won(S[q])}, 재산 ${won(G.worth(S, p))}${S[q + G.JAIL] ? ', 무인도' : ''}${S[q + G.FREE] ? ', 면제권' : ''}${S[q + G.KEY] ? ', 신호탄' : ''}`; };
  const pack = S => [...S];
  function unpack(d) {
    if (!Array.isArray(d) || d.length !== 84 || !d.every(Number.isInteger)) return null; const S = Int16Array.from(d), n = S[G.SIDES];
    if ((S[G.PHASE] === G.OVER) !== (S[G.WIN] >= 0) || S[G.WIN] >= n) return null; if (n < 2 || n > 4 || S[G.TURN] < 0 || S[G.TURN] >= n || S[G.LIMIT] < 5 || S[G.LIMIT] > 60 || ![0, 1, 2, 3, 4, 5, 9].includes(S[G.PHASE])) return null;
    for (let p = 0; p < n; p++) if (S[at(p)] < 0 || S[at(p) + G.POS] < 0 || S[at(p) + G.POS] > 27) return null; for (let c = 0; c < 20; c++) if (S[own(c)] < -1 || S[own(c)] >= n || S[own(c) + 1] < 0 || S[own(c) + 1] > 3) return null;
    return S[G.PHASE] !== G.ROLL && S[G.PHASE] !== G.OVER && !G.options(S).length ? null : S;
  }
  new ResizeObserver(() => now && pawns.forEach((e, p) => { if (!e.hidden && !e.classList.contains('go')) spot(e, stand(p, now[at(p) + G.POS], now)); })).observe(board);
  return { draw, toss, choose, play, tell, status, guide, line, pack, unpack, wipe() { info = landed = -1; drawn = ''; msg(''); } };
}
