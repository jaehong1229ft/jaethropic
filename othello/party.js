// 여럿이 하는 놀이(윷놀이, 세계일주, 요트다이스)의 진행: 자리, 차례, 신경망에게 묻기, 무르기, 저장, 기록.
// 규칙은 yut.js, trip.js, yacht.js, 판 그리기와 움직임은 이름 뒤에 -ui가 붙은 파일에 있습니다.
// 상태 P = { seats: 자리마다 {who: 누구(0~3), kind: 누가 정하는가}, S: 규칙의 상태, seed: 난수, log: 기록 }
// 난수도 상태에 넣어 두므로, 무르더라도 다음에 나올 윷과 주사위는 바뀌지 않습니다. 무르기로 운을 다시 뽑을 수는 없습니다.
function PartyMode({ $, C, keep, load, store, talk, face, emo, act, acts, wait, brain, BRAINS }) {
  const KEY = { yut: 'clawd-yut-v1', trip: 'clawd-trip-v1', yacht: 'clawd-yacht-v1' }, RULE = { yut: Yut, trip: Trip, yacht: Yacht }, PLAY = { yut: YutUI, trip: TripUI, yacht: YachtUI }, TITLE = { yut: '윷놀이', trip: '세계일주', yacht: '요트다이스' };
  const WHO = ['나', 'Clawd', '부엉이', '고양이'], KINDS = { ...BRAINS, easy: '쉬움', man: '사람', off: '없음' }, top = Object.keys(BRAINS)[0];
  const uis = {}, games = {}, prevs = {}, calm = matchMedia('(prefers-reduced-motion:reduce)');
  let P = null, G = null, U = null, game = '', job = 0, beat = 0, hist = [], busy = false, tip = null, odds = null, note = '', work = ''; // work: 신경망이 방금 한 계산, beat: 판이 바뀔 때마다 하나씩 늘어남
  C.party ||= ['man', top, top, 'off']; C.pieces ??= ''; C.rounds ??= 20;
  C.party = C.party.map((k, i) => (i === 0 ? 'man' : KINDS[k] ? k : top)); // 웹 버전과 맥 버전은 고를 수 있는 두뇌가 다름

  // ---- 자리 ----
  const seat = p => { const { who, kind } = P.seats[p], men = P.seats.filter(s => s.kind === 'man' && s.who); return { who, kind, name: kind === 'man' && who ? (men.length > 1 ? `친구 ${men.findIndex(s => s.who === who) + 1}` : '친구') : WHO[who] }; };
  const mine = () => P.seats[G.turn(P.S)].kind === 'man', over = () => G.win(P.S) >= 0;
  const rnd = () => { const s = P.seed = P.seed + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, s | 1); t = t + Math.imul(t ^ t >>> 7, t | 61) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pace = ms => ms * (C.fast ? 0.45 : 1), rest = ms => wait(calm.matches ? Math.min(ms, 350) : pace(ms));

  function fresh(name = game) {
    const seats = C.party.map((kind, who) => ({ who, kind })).filter(s => s.kind !== 'off'), n = seats.length, first = Math.floor(Math.random() * n); // 누가 먼저 할지는 제비뽑기
    return { seats, S: name === 'yut' ? Yut.start(n, +C.pieces || undefined, first) : name === 'trip' ? Trip.start(n, +C.rounds || 20, first) : Yacht.start(n, first), seed: Math.random() * 2 ** 31 | 0, log: [] };
  }
  const freeze = (p, u = U) => ({ seats: p.seats.map(s => ({ ...s })), S: u.pack(p.S), seed: p.seed, log: p.log.map(x => ({ ...x })) });
  function thaw(d) {
    try {
      const S = U.unpack(d.S), seats = d.seats.map(s => ({ who: s.who, kind: KINDS[s.kind] && s.kind !== 'off' ? s.kind : top })); if (!S || seats.length !== G.sides(S) || seats[0].who || seats.some((s, i) => !WHO[s.who] || (i && s.who <= seats[i - 1].who))) return null;
      return { seats, S, seed: d.seed | 0, log: (d.log || []).slice(-400).map(x => ({ who: x.who | 0, t: String(x.t), ...(x.n ? { n: 1 } : {}) })) };
    } catch { return null; }
  }
  const save = () => { games[game] = P; store(KEY[game], freeze(P)); };

  // ---- 화면 ----
  $('pside').innerHTML = `<ol id="ppl" aria-label="참가자"></ol><p id="pstat" aria-live="polite"></p><p id="pwork"></p>
    <div class="row"><button class="b" id="pundo">무르기</button><button class="b" id="phint">힌트</button><button class="b" id="pnew">새 판</button><button class="b" id="pfast" aria-pressed="false">빠르게</button></div>
    <details id="pset"><summary>참가자와 규칙<span id="psum"></span></summary><div><div class="pseats">${WHO.map((w, i) => `<label><i class="pc c${i}"></i>${w}${i ? `<select data-seat="${i}">${Object.entries(KINDS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>` : '<span>직접</span>'}</label>`).join('')}</div>
      <div class="row"><label class="f yut">말 수<select id="ppieces"><option value="">인원에 맞게</option><option value="2">2개</option><option value="3">3개</option><option value="4">4개</option></select></label><label class="f trip">길이<select id="prounds"><option value="12">짧게(12바퀴)</option><option value="20">보통(20바퀴)</option><option value="30">길게(30바퀴)</option></select></label></div>
      <p class="note" id="pnote"></p><div id="pane"></div></div></details>`;
  const stone = who => `<i class="pc c${who}"></i>`;
  function draw() {
    const S = P.S, me = !busy && !over() && mine(), now = G.turn(S);
    U.draw(S, { human: me, busy, tip, fresh: true });
    $('ppl').replaceChildren(...P.seats.map((s, p) => {
      const li = document.createElement('li'), q = odds?.[p]; li.className = p === now && !over() ? 'turn' : over() && G.win(S) === p ? 'won' : '';
      li.innerHTML = `${stone(s.who)}<b></b><span></span><em></em>`; li.children[1].textContent = seat(p).name; li.children[2].textContent = `${U.line(S, p)}`; if (q !== undefined) { li.children[3].textContent = `${Math.round(q * 100)}%`; li.children[3].title = '신경망이 본 이길 확률'; li.style.setProperty('--q', q); }
      return li;
    }));
    $('pstat').textContent = me ? U.guide(S) : over() ? '' : note || `${seat(now).name}, ${U.status(S)}`;
    $('pwork').textContent = work; const back = hist.length; $('pundo').textContent = !back && prevs[game] ? '이전 판 복구' : '무르기'; $('pundo').disabled = !back && !prevs[game];
    $('phint').disabled = !me || G.need(S); $('pfast').ariaPressed = String(!!C.fast); $('pfast').classList.toggle('on', !!C.fast);
    $('psum').textContent = `${P.seats.length}명`; setup();
    const L = $('plog'), end = P.log.slice(-150); L.replaceChildren(...end.map(x => { const li = document.createElement('li'); li.className = x.n ? 'n' : ''; li.innerHTML = `${stone(x.who)}<span></span>`; li.lastChild.textContent = x.t; return li; })); L.scrollTop = 1e6;
  }
  // 자리 설정: 사람 수가 그대로면 바로 바꾸고, 달라지면 다음 새 판부터
  const same = () => C.party.map((k, i) => (k !== 'off' ? i : -1)).filter(i => i >= 0).join() === P.seats.map(s => s.who).join();
  const pending = () => !same() || (game === 'yut' ? (+C.pieces || Yut.start(P.seats.length).pieces) !== P.S.pieces : game === 'trip' && +C.rounds !== P.S[Trip.LIMIT]);
  function setup() {
    for (const e of $('pside').querySelectorAll('[data-seat]')) e.value = C.party[e.dataset.seat]; $('ppieces').value = C.pieces; $('prounds').value = C.rounds;
    const n = C.party.filter(k => k !== 'off').length; $('pnote').textContent = `${n < 2 ? '적어도 두 명이 있어야 합니다. ' : pending() ? '바꾼 설정은 새 판부터 적용됩니다. ' : ''}'사람'은 이 기기를 같이 보며 번갈아 두는 친구입니다. '쉬움'은 신경망 없이 간단한 규칙으로 두고, 가끔 실수합니다.`;
    $('pnew').disabled = n < 2; $('pnew').classList.toggle('hot', pending() && n > 1); brain.panel($('pane'), P.seats.some(s => s.kind === 'ane') || C.party.includes('ane'));
  }
  $('pset').addEventListener('change', e => {
    const t = e.target; if (t.dataset.seat) C.party[t.dataset.seat] = t.value; else if (t.id === 'ppieces') C.pieces = t.value; else if (t.id === 'prounds') C.rounds = +t.value; keep();
    if (t.dataset.seat && same()) { const p = P.seats.findIndex(s => s.who === +t.dataset.seat), turn = !over() && G.turn(P.S) === p && !busy; P.seats[p].kind = t.value; save(); if (turn) { job++; step(); } }
    draw();
  });
  $('pfast').onclick = () => { C.fast = !C.fast; keep(); draw(); };
  $('pnew').onclick = () => reset();
  $('pundo').onclick = undo;
  $('phint').onclick = async () => {
    if (busy || over() || !mine() || G.need(P.S)) return; const id = job, b = beat; $('phint').disabled = true; $('pstat').textContent = '신경망에게 묻는 중'; const r = await brain.think(game, P.S, { ms: 900, far: top === 'ane' }).catch(() => null);
    if (id !== job || b !== beat) return; if (r) { tip = r.first; draw(); $('pstat').textContent = `${U.advice?.(tip) || '신경망의 추천을 표시했습니다.'} 그렇게 하면 이길 확률은 ${Math.round(r.q * 100)}%쯤으로 봅니다.`; } else { draw(); $('pstat').textContent = '신경망이 답하지 못했습니다.'; }
  };

  // ---- 옆자리 친구들의 표정 ----
  const pals = Pals($('pals'));
  function moods(t) { for (const who of t.hurt || []) if (who > 1) pals.face(who, 'sad', 2200); if (t.glad > 1) pals.face(t.glad, 'happy', 1800, true); }

  // ---- 진행 ----
  async function show(list) { // 일어난 일들을 순서대로 보여 주고, 기록하고, Clawd가 한마디
    const id = job, at = P.seats[list[0].p].who; busy = true; beat++; tip = null; note = ''; $('phint').disabled = true; const lines = list.map(e => ({ e, t: U.tell(e) }));
    const log = lines.map(x => x.t.log).filter(Boolean); if (log.length) P.log.push(...log.map((t, i) => ({ who: at, t, ...(i ? { n: 1 } : {}) }))); save();
    for (const { e, t } of lines) {
      await U.play([e], rest, () => id === job); if (id !== job) return false;
      if (t.say) talk(t.say); if (t.face) face(t.face, 2200); if (t.act) act(t.act, 900); moods(t);
    }
    busy = false; return true;
  }
  async function toss() { if (busy || over()) return; const id = job, list = U.toss(P.S, rnd); if (await show(list) && id === job) step(); }
  async function choose(o) { if (busy || over()) return; const id = job, list = U.choose(P.S, o, rnd); if (!list.length) { save(); return step(); } if (await show(list) && id === job) step(); }
  const human = f => o => { if (!busy && mine()) { if (f === choose && (!U.undoable || U.undoable(o))) { hist.push(freeze(P)); /* 요트에서 다시 굴리기는 무르지 못함: 나올 눈을 미리 보는 셈이라서 */ if (hist.length > 60) hist.shift(); } acts(); f(o); } };

  let asked = 0;
  async function look() { // 편마다 이길 확률. 차례가 바뀔 때마다 새로 봅니다.
    if (over()) { odds = P.seats.map((_, p) => +(p === G.win(P.S))); return; } if (!G.node(P.S)) return;
    const id = ++asked, r = await brain.look(game, P.S).catch(() => null); if (id === asked && r) { odds = r; $('ppl').childNodes.forEach((li, p) => { if (r[p] === undefined) return; li.children[3].textContent = `${Math.round(r[p] * 100)}%`; li.style.setProperty('--q', r[p]); }); }
  }
  function step() {
    if (over()) look(); draw(); if (over()) return finish(); look();
    if (!mine()) bot();
  }
  async function bot() {
    const id = job, S = P.S, p = G.turn(S), { who, kind } = seat(p); if (who === 1) face('think'); else pals.face(who, 'think');
    if (G.need(S)) { await rest(520); if (id === job) toss(); return; }
    let o, r = null;
    if (kind === 'easy') { await rest(650); if (id !== job) return; const l = G.moves ? G.moves(S) : G.options(S); o = game !== 'yacht' && rnd() < 0.35 ? l[Math.floor(rnd() * l.length)] : G.easy(S, rnd); } // 규칙만으로도 꽤 잘 둬서 세 번에 한 번은 아무거나. 요트는 규칙이 단순해 그대로 둠
    else {
      const [a] = await Promise.all([brain.think(game, S, { ms: C.fast ? 450 : 900, far: kind === 'ane' }).catch(e => ({ error: String(e?.message || e) })), rest(500)]); if (id !== job) return;
      if (a.error) { note = `신경망 계산이 실패해 규칙만으로 뒀습니다. ${a.error.slice(0, 120)}`; o = G.easy(S, rnd); } else { r = a; o = a.first; if (r.runs) work = `${seat(p).name}: ${r.by}${r.by === 'CPU' ? '로' : '으로'} 국면 ${r.seen.toLocaleString()}개를 ${(r.ms / 1000).toFixed(r.ms < 95 ? 3 : 1)}초 동안 계산`; }
    }
    if (r && who === 1 && r.plans > 1 && Math.random() < (game === 'yacht' ? 0.1 : 0.3)) talk(r.q > 0.6 ? `이대로면 내가 이길 것 같아. ${Math.round(r.q * 100)}%쯤.` : r.q < 0.15 ? `쉽지 않네. 이길 확률이 ${Math.round(r.q * 100)}%쯤이야.` : `내가 이길 확률은 ${Math.round(r.q * 100)}%쯤으로 봐.`);
    choose(o);
  }
  function finish() {
    const w = G.win(P.S), { who, name } = seat(w), men = P.seats.filter(s => s.kind === 'man').length; save();
    talk(who === 1 ? '내가 이겼다. 한 판 더 할래?' : who === 0 ? (men > 1 ? `${name}, 이겼네. 한 판 더 하자.` : '졌다. 네가 이겼어. 한 판 더 하자.') : `${name}, 이겼네. 다음엔 우리가 이기자.`); face(who === 1 ? 'happy' : 'sad'); if (who === 1) act('cheer', 900);
    P.seats.forEach(s => s.who > 1 && pals.face(s.who, s.who === who ? 'happy' : 'sad', 0, s.who === who)); acts(['한 판 더', reset]);
  }
  function hello() {
    const { who, name } = seat(G.turn(P.S)), first = who === 0 ? '네가 먼저야' : `${who === 1 ? '내가' : name} 먼저`;
    return { yut: `윷놀이하자. 제비뽑기했더니 ${first}.${who ? '' : ' 던져.'}`, trip: `세계일주 가자. 20만 원짜리 월급 잘 챙기고. ${first}.`, yacht: `요트다이스 하자. 주사위 다섯 개로 열두 칸 채우기야. ${first}.` }[game];
  }
  function reset() {
    if (C.party.filter(k => k !== 'off').length < 2) return; if (P.log.length && !over()) prevs[game] = freeze(P); stop(); U.wipe(); P = fresh(); hist = []; odds = null; face('calm'); seatPals(); talk(hello()); save(); step();
  }
  function undo() {
    const prev = hist.pop() || prevs[game]; if (!prev) return; if (prev === prevs[game]) delete prevs[game];
    stop(); U.wipe(); P = thaw(prev) || P; odds = null; face('calm'); seatPals(); talk('조금 전으로 돌아갈게. 나온 결과는 그대로야.'); save(); step();
  }
  function stop() { job++; busy = false; tip = null; note = work = ''; asked++; acts(); }
  const seatPals = () => pals.show(P.seats.map(s => s.who).filter(w => w > 1 && P.seats.find(s => s.who === w).kind !== 'man'));

  // 놀이를 꺼냅니다. d: 다른 버전에서 넘겨준 상태
  function show_(name, d) {
    game = name; G = RULE[name]; if (!uis[name]) { const el = document.createElement('div'); el.className = name; $('pplay').append(el); uis[name] = PLAY[name]({ box: el, seat, pace, still: () => calm.matches, onThrow: human(toss), onPick: human(choose) }); }
    U = uis[name]; U.wipe(); hist = []; odds = null; P = games[name] || (d && thaw(d)) || thaw(load(KEY[name])) || fresh(); games[name] = P; seatPals();
    const old = P.log.length > 0; talk(old ? `${TITLE[name]} 꺼냈어. 하던 판 이어서 하자.` : hello()); face('calm'); step();
  }
  return { show: show_, leave() { stop(); pals.show([]); }, state: () => Object.fromEntries(Object.entries(games).map(([k, p]) => [k, freeze(p, uis[k])])), wake: () => P && setup(), idle: () => !busy && P && !over() && mine() };
}

// 옆자리 친구들: 부엉이(2)와 고양이(3). Clawd처럼 픽셀이고, 식탁 너머에 앉아 있습니다.
function Pals(box) {
  const COLOR = { a: '#2f7f86', A: '#246268', w: '#f3f2ee', k: '#141416', y: '#e3a93c', n: '#c98a2c', m: '#d7a23a', M: '#b98526', p: '#e79aa0', b: '#66b6e8' };
  const px = s => s.split('|').filter(Boolean).map(p => { const [c, x, y, w, h] = p.trim().split(' '); return `<rect fill="${COLOR[c]}" x="${x}" y="${y}" width="${w}" height="${h}"/>`; }).join('');
  const BODY = {
    2: 'a 5 6 22 22|a 3 14 2 11|a 27 14 2 11|a 5 2 4 4|a 7 4 5 2|a 23 2 4 4|a 20 4 5 2|A 3 16 2 9|A 27 16 2 9|w 7 9 8 8|w 17 9 8 8|w 10 20 12 8|A 12 21 2 1|A 18 21 2 1|A 15 23 2 1|A 11 25 2 1|A 19 25 2 1',
    3: 'm 5 8 22 20|m 5 3 5 5|m 6 2 2 1|m 22 3 5 5|m 24 2 2 1|p 7 5 2 3|p 23 5 2 3|M 13 8 2 4|M 17 8 2 4|M 5 18 3 1|M 5 21 3 1|M 24 18 3 1|M 24 21 3 1|w 11 17 10 5|w 11 24 10 4',
  };
  const EYES = { 2: { calm: 'k 10 11 3 4|k 19 11 3 4', think: 'k 12 10 3 4|k 21 10 3 4', happy: 'k 8 13 2 1|k 10 12 3 1|k 13 13 1 1|k 18 13 1 1|k 19 12 3 1|k 22 13 2 1', sad: 'k 10 13 3 3|k 19 13 3 3|a 7 9 8 2|a 17 9 8 2|b 9 17 1 3' }, 3: { calm: 'k 9 13 2 4|k 21 13 2 4', think: 'k 11 12 2 4|k 23 12 2 4', happy: 'k 8 15 1 1|k 9 14 3 1|k 12 15 1 1|k 19 15 1 1|k 20 14 3 1|k 23 15 1 1', sad: 'k 9 15 2 2|k 21 15 2 2|k 8 13 2 1|k 10 12 2 1|k 20 12 2 1|k 22 13 2 1|b 9 18 1 3' } };
  const MOUTH = { 2: 'y 14 15 4 2|n 15 17 2 2', 3: 'p 15 17 2 1|k 13 19 2 1|k 15 18 2 1|k 17 19 2 1' }, els = {}, timers = {}, base = {};
  for (const w of [2, 3]) { const d = document.createElement('div'); d.className = `pal pal${w}`; d.hidden = true; d.innerHTML = `<svg viewBox="0 0 32 30" shape-rendering="crispEdges">${px(BODY[w])}<g>${px(MOUTH[w])}</g><g class="pe"></g></svg>`; box.append(d); els[w] = d; }
  const paint = (w, f) => { els[w].querySelector('.pe').innerHTML = px(EYES[w][f] || EYES[w].calm); };
  function face(w, f, ms = 0, hop = false) { if (!els[w]) return; clearTimeout(timers[w]); paint(w, f); if (hop) els[w].animate?.([{ translate: '0 0' }, { translate: '0 -14%' }, { translate: '0 0' }], { duration: 380, iterations: 2 }); if (ms) timers[w] = setTimeout(() => paint(w, 'calm'), ms); else if (f === 'think') timers[w] = setTimeout(() => paint(w, 'calm'), 2500); }
  return { face, show(list) { for (const w of [2, 3]) { els[w].hidden = !list.includes(w); paint(w, 'calm'); } } };
}
