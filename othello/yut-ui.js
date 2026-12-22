// 윷놀이 화면: 말판, 윷가락 던지기, 말 옮기기. 규칙은 yut.js, 자리와 차례 진행은 party.js가 맡습니다.
// 자리(p)마다 색이 하나씩 있고, 색은 party.css의 .c0~.c3입니다.
function YutUI({ box, seat, onThrow, onPick, pace, still }) {
  const G = Yut, SP = G.SPOTS, HOME = G.HOME;
  // ---- 자리 번호 → 말판 위의 위치(%) ----
  const XY = [], E = 8, F = 92, T = (F - E) / 5, D = (F - E) / 6;
  for (let i = 1; i <= 5; i++) { XY[i] = [F, F - T * i]; XY[5 + i] = [F - T * i, E]; XY[10 + i] = [E, E + T * i]; XY[15 + i] = [E + T * i, F]; XY[20 + i] = [F - D * i, E + D * i]; XY[25 + i] = [E + D * i, E + D * i]; }
  XY[31] = [E, F]; XY[32] = [F, F]; XY[HOME] = [F, F]; XY[0] = [F, F];
  const BIG = [5, 10, 15, 20, 23];
  // 아직 안 나간 말을 두는 곳: 지름길로 나뉜 네 세모. 차례는 시계 방향으로 돕니다.
  const CAMP = { 2: ['s', 'n'], 3: ['s', 'w', 'n'], 4: ['s', 'w', 'n', 'e'] };

  const dot = (n, r) => `<circle cx="${XY[n][0]}" cy="${XY[n][1]}" r="${r}"/>`;
  const spots = Array.from({ length: 30 }, (_, i) => i + 1).filter(n => n !== 28);
  box.innerHTML = `<div class="ytable">
    <div class="yplate"><svg viewBox="0 0 100 100" aria-hidden="true">
      <path d="M92 92V8H8V92ZM92 8 8 92M8 8 92 92"/>
      <g>${spots.map(n => dot(n, BIG.includes(n) ? 5.4 : 2.9)).join('')}</g><g class="in">${BIG.map(n => dot(n, 3.7)).join('')}</g>
      <path class="way" d="M97 85v-6m-1.2 1.4L97 79l1.2 1.4M85 3h-6m1.4-1.2L79 3l1.4 1.2M3 15v6m-1.2-1.4L3 21l1.2-1.4M15 97h6m-1.4-1.2L21 97l-1.4 1.2"/></svg>
      <span class="ystart">출발</span><div class="ycamps"></div><div class="yms"></div></div>
    <div class="ytray"><div class="ysticks" aria-hidden="true">${'<i class="stick"><b class="flat"></b><b class="back"><s></s><s></s><s></s></b></i>'.repeat(4)}</div>
      <div class="ydo"><p class="yres" aria-live="polite"></p><p class="yhand"></p><button class="b hot ythrow" type="button">던지기</button></div></div>
  </div>`;
  const $ = q => box.querySelector(q), sticks = [...box.querySelectorAll('.stick')], plate = $('.yplate'), layer = $('.yms');
  sticks[3].firstChild.textContent = '빽'; // 표시한 가락 하나
  $('.ythrow').onclick = () => onThrow();
  const rand = (a, b) => a + Math.random() * (b - a);
  let now = null, view = {}, open = 0; // open: 누른 말의 자리(갈 곳을 고르는 중)

  // ---- 그리기 ----
  const disc = (p, extra = '') => `<i class="pc c${seat(p).who}${extra}"></i>`;
  const stack = (p, c) => disc(p) + Array.from({ length: c - 1 }, (_, i) => disc(p, ' up').replace('<i', `<i style="--up:${i + 1}"`)).join('') + (c > 1 ? `<em>${c}</em>` : '');
  const spot = (el, [x, y]) => { el.style.left = x + '%'; el.style.top = y + '%'; return el; };
  const types = (S, s) => S.hand.reduce((a, c, t) => (c && (t || s) ? [...a, t] : a), []);

  function draw(S, v = view) {
    now = S; view = v; const me = v.human ? S.turn : -1, options = v.human && !S.toss ? G.moves(S) : [];
    if (!options.some(m => m % SP === open)) open = -1;
    const from = [...new Set(options.map(m => m % SP))]; if (from.length === 1 && types(S, from[0]).length > 1) open = from[0]; // 움직일 말이 하나뿐이면 갈 곳부터 보여 줌
    layer.replaceChildren();
    for (let p = 0; p < S.sides; p++) for (let s = 1; s < HOME; s++) { const c = S.n[p * SP + s]; if (c) piece(p, s, c, p === me && from.includes(s)); }
    camps(S, me, from.includes(0));
    if (open >= 0) for (const t of types(S, open)) goal(open, t); else if (v.tip !== undefined && v.tip !== null && options.includes(v.tip)) goal(v.tip % SP, Math.floor(v.tip / SP), true);
    hand(S); $('.ythrow').disabled = !(v.human && S.toss && !v.busy); $('.ythrow').hidden = !v.human || !S.toss;
    if (S.win >= 0) $('.yres').textContent = `${seat(S.win).name} 승리`;
  }
  function piece(p, s, c, can) {
    const el = document.createElement(can ? 'button' : 'span'); el.className = `ym${can ? ' may' : ''}${s === open ? ' on' : ''}${view.tip !== null && view.tip % SP === s && can ? ' tip' : ''}`; el.dataset.at = `${p}-${s}`;
    el.innerHTML = stack(p, c); if (can) { el.type = 'button'; el.onclick = () => tap(s); el.onpointerenter = e => e.pointerType === 'mouse' && preview(s); el.onpointerleave = () => open < 0 && layer.querySelectorAll('.yg.look').forEach(x => x.remove()); }
    el.ariaLabel = `${seat(p).name} 말 ${c}개, ${G.NAME[s]}${can ? '. 누르면 옮깁니다' : ''}`; if (!can) el.setAttribute('role', 'img');
    layer.append(spot(el, XY[s])); return el;
  }
  function camps(S, me, canNew) {
    $('.ycamps').replaceChildren(...Array.from({ length: S.sides }, (_, p) => {
      const d = document.createElement('div'), wait = S.n[p * SP], done = S.n[p * SP + HOME], way = canNew && p === me;
      d.className = `ycamp ${CAMP[S.sides][p]}${p === S.turn && S.win < 0 ? ' turn' : ''}`; d.dataset.camp = p;
      d.innerHTML = `<b></b><span>${disc(p).repeat(wait)}${'<i class="gone"></i>'.repeat(S.pieces - wait - done)}${'<i class="done"></i>'.repeat(done)}</span>`;
      d.firstChild.textContent = seat(p).name; d.ariaLabel = `${seat(p).name}: 대기 ${wait}개, 판 위 ${S.pieces - wait - done}개, 난 말 ${done}개`; d.setAttribute('role', 'group');
      if (way) { const b = document.createElement('button'), first = d.querySelector('.pc'); b.type = 'button'; b.className = `newm may${open === 0 ? ' on' : ''}${view.tip !== null && view.tip % SP === 0 ? ' tip' : ''}`; b.ariaLabel = '새 말 내보내기'; b.innerHTML = first.outerHTML; b.onclick = () => tap(0); b.onpointerenter = e => e.pointerType === 'mouse' && preview(0); b.onpointerleave = () => open < 0 && layer.querySelectorAll('.yg.look').forEach(x => x.remove()); first.replaceWith(b); }
      return d;
    }));
  }
  function goal(s, t, look = false) { // 갈 곳: 누르면 그 결과로 옮김
    const to = G.TO[s][t], b = document.createElement('button'), twin = [...layer.querySelectorAll('.yg')].filter(x => x.dataset.to === String(to)).length;
    b.type = 'button'; b.className = `yg c${seat(now.turn).who}${look ? ' look' : ''}`; b.dataset.to = to; b.textContent = to === HOME ? '나기' : G.TYPE[t]; b.ariaLabel = `${G.TYPE[t]}: ${G.NAME[to]}까지`;
    b.onclick = () => onPick(t * SP + s); if (look) b.tabIndex = -1;
    const [x, y] = XY[to]; layer.append(spot(b, to === HOME ? [x + (twin ? -13 : 0), y + 0] : [x, y]));
  }
  function preview(s) { if (open >= 0 || !view.human) return; const t = types(now, s); if (t.length === 1) goal(s, t[0], true); }
  function tap(s) { const t = types(now, s); if (t.length === 1) return onPick(t[0] * SP + s); open = open === s ? -1 : s; view = { ...view, tip: null }; draw(now); layer.querySelector('.yg')?.focus({ preventScroll: true }); }
  function hand(S) { const l = []; S.hand.forEach((c, t) => { for (; c; c--) l.push(t); }); $('.yhand').replaceChildren(...l.map(t => { const e = document.createElement('span'); e.textContent = G.TYPE[t]; return e; })); $('.yhand').ariaLabel = l.length ? `쓸 결과: ${l.map(t => G.TYPE[t]).join(', ')}` : ''; }

  // ---- 던지기 ----
  // 결과에 맞게 가락의 앞뒤를 정합니다. 배(납작한 쪽)가 1개면 도, 2개면 개, 3개면 걸, 4개면 윷, 없으면 모. 표시한 가락 하나만 배면 빽도
  function faces(t) { if (!t) return [0, 0, 0, 1]; const n = [0, 1, 2, 3, 4, 0][t]; for (;;) { const f = [0, 0, 0, 0]; let k = n; while (k) { const i = Math.floor(Math.random() * 4); if (!f[i]) { f[i] = 1; k--; } } if (!(n === 1 && f[3])) return f; } }
  const rest = sticks.map(() => ({ y: 0, z: 0, x: 0 }));
  const pose = (r, up = 0, flip = 0) => `translate3d(${r.x}px,${(r.dy || 0) - up}px,0) rotateX(${flip}deg) rotateY(${r.y}deg) rotateZ(${r.z}deg)`;
  sticks.forEach((el, i) => { rest[i] = { x: 0, dy: 0, y: i % 2 ? 180 : 0, z: [-3, 2, -2, 4][i] }; el.style.transform = pose(rest[i]); });
  async function roll(t) {
    const f = faces(t), ms = pace(620); $('.yres').textContent = '';
    await Promise.all(sticks.map((el, i) => {
      const a = rest[i], b = rest[i] = { x: rand(-3, 3), dy: rand(-7, 7), y: f[i] ? 0 : 180, z: rand(-11, 11) }; el.style.transform = pose(b);
      if (still()) return null;
      const spin = 360 * (2 + i % 2), high = rand(70, 120);
      return el.animate([{ transform: pose(a) }, { transform: pose({ ...b, x: b.x * 3, y: b.y + spin * 0.6, z: b.z * 3 }, high, 200), offset: 0.45, easing: 'ease-in' }, { transform: pose({ ...b, y: b.y + spin }, 0, 360), offset: 0.86 }, { transform: pose({ ...b, y: b.y + spin }, 5, 360), offset: 0.93 }, { transform: pose({ ...b, y: b.y + spin }, 0, 360) }], { duration: ms + i * 45, easing: 'ease-out' }).finished.catch(() => {});
    }));
    $('.yres').textContent = G.TYPE[t];
  }

  // ---- 말 옮기기 ----
  const at = (p, s) => layer.querySelector(`[data-at="${p}-${s}"]`) || (G.TWIN[s] && layer.querySelector(`[data-at="${p}-${G.TWIN[s]}"]`));
  const campAt = p => { const r = plate.getBoundingClientRect(), c = $(`[data-camp="${p}"]`).getBoundingClientRect(); return [(c.x + c.width / 2 - r.x) / r.width * 100, (c.y + c.height / 2 - r.y) / r.height * 100]; };
  async function glide(el, a, b, ms, hop = 0) {
    spot(el, b); if (still()) return;
    await el.animate([{ left: a[0] + '%', top: a[1] + '%', translate: '0 0' }, { translate: `0 ${-hop}px`, offset: 0.5 }, { left: b[0] + '%', top: b[1] + '%', translate: '0 0' }], { duration: ms, easing: 'ease-in-out' }).finished.catch(() => {});
  }
  async function walk({ p, s, t, to, count, from }) {
    open = -1; layer.querySelectorAll('.yg').forEach(x => x.remove());
    let el = s ? at(p, s) : null, here = s ? XY[s] : campAt(p); const way = G.path(s, G.STEP[t]);
    if (!el) { el = document.createElement('span'); el.className = 'ym'; el.innerHTML = stack(p, count); layer.append(spot(el, here)); $(`[data-camp="${p}"] .pc`)?.classList.add('left'); if (!s) { await glide(el, here, XY[20], pace(200)); here = XY[20]; } }
    el.classList.add('go');
    for (const n of way) { if (n === HOME && here[0] === F && here[1] === F) break; await glide(el, here, XY[n], pace(170), 7); here = XY[n]; }
    if (to === HOME) { if (!still()) await el.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 1.7 }], { duration: pace(320), easing: 'ease-out' }).finished.catch(() => {}); el.remove(); }
    await Promise.all(from.map(q => { const x = at(q, to); return x && glide(x, XY[to], campAt(q), pace(420), 26); }));
  }

  // ---- 진행 ----
  // toss/choose: 규칙을 적용하고 무슨 일이 있었는지 돌려줍니다. play: 그 일을 화면에 보여 줍니다.
  const toss = (S, rnd) => { const p = S.turn, t = G.random(rnd), ok = G.toss(S, t); return [{ k: 'toss', p, t, more: ok && S.toss, skip: !ok }]; };
  function choose(S, m) { const p = S.turn, s = m % SP, t = Math.floor(m / SP), own = s2 => S.n[p * SP + s2] + (G.TWIN[s2] ? S.n[p * SP + G.TWIN[s2]] : 0), to = G.TO[s][t], before = to === HOME ? 0 : own(to), r = G.move(S, m); return [{ k: 'move', p, s, t, ...r, met: before && s !== to ? before : 0, left: S.pieces - S.n[p * SP + HOME], win: S.win >= 0 }]; }
  async function play(list) { $('.ythrow').disabled = true; for (const e of list) if (e.k === 'toss') await roll(e.t); else await walk(e); }

  // ---- 말로 옮기기: 기록 한 줄과 Clawd의 말 ----
  function tell(e) {
    const { who, name } = seat(e.p), clawd = who === 1, T = G.TYPE[e.t];
    if (e.k === 'toss') {
      if (e.skip) return { log: '빽도. 물러날 말이 없어 넘어감', say: clawd ? '빽도인데 물러날 말도 없네.' : '빽도. 물러날 말이 없으니 그냥 넘어가.', face: clawd ? 'sad' : 'calm' };
      if (e.t >= 4) return { log: `${T}. 한 번 더`, say: clawd ? `${T} 나왔다. 한 번 더 던질게.` : who === 0 ? `${T}네. 한 번 더 던져.` : `${name}, ${T} 나왔네. 한 번 더 던진대.`, face: clawd ? 'happy' : 'shock', act: clawd && 'cheer' };
      return { log: '' };
    }
    const to = G.NAME[e.to], many = e.count > 1 ? ` ${e.count}개 함께` : '', victims = e.from.map(q => seat(q)), hit = victims.some(v => v.who === 1);
    const log = `${T}, ${e.s ? G.NAME[e.s] : '새 말'}에서 ${e.to === HOME ? `났음${many}` : `${to}까지${many}`}${e.caught ? `. ${victims.map(v => v.name).join(', ')} 말 ${e.caught}개 잡음` : ''}${e.met ? '. 업음' : ''}`;
    if (e.caught) return { log, say: hit ? (who === 0 ? '내 말 잡았어? 두고 봐.' : `야, ${name}! 내 말이잖아.`) : clawd ? `${victims[0].who ? victims[0].name : '네'} 말 잡았다. 한 번 더 던질게.` : victims[0].who === 0 ? `${name}한테 잡혔네. 금방 따라잡을 수 있어.` : `${name}, ${victims[0].name} 말을 잡았어.`, face: hit ? 'shock' : clawd ? 'proud' : 'focus', act: clawd && 'cheer', hurt: victims.map(v => v.who), glad: who };
    if (e.to === HOME) return { log, say: e.win ? '' : clawd ? `났다. ${e.left}개 남았어.` : who === 0 ? `났네. 이제 ${e.left}개 남았지?` : '', face: clawd ? 'happy' : 'calm', glad: who };
    if (e.met) return { log, say: clawd ? '업고 같이 갈게. 잡히면 큰일이지만.' : who === 0 ? '업었네. 한 번에 가면 빠르긴 하지.' : '', face: 'focus' };
    return { log, say: clawd && ['23', '28', '5', '10'].includes(String(e.to)) ? `${to}까지. 지름길로 갈 거야.` : '', face: 'calm' };
  }
  const status = S => (S.win >= 0 ? `${seat(S.win).name} 승리` : S.toss ? '윷을 던질 차례' : '옮길 말을 고를 차례');
  const guide = S => (S.toss ? '내 차례입니다. 윷을 던지세요.' : open >= 0 ? '갈 곳을 고르세요.' : S.hand.reduce((a, b) => a + b) > 1 ? '옮길 말을 누르고 갈 곳을 고르세요.' : '옮길 말을 누르세요.');
  // 참가자 줄에 적을 것
  const line = (S, p) => { const a = p * SP, w = S.n[a], d = S.n[a + HOME]; return `판 위 ${S.pieces - w - d}, 난 말 ${d}/${S.pieces}`; };
  const pack = S => ({ ...S, n: [...S.n], hand: [...S.hand] });
  function unpack(d) {
    if (!d || ![2, 3, 4].includes(d.sides) || ![2, 3, 4].includes(d.pieces) || d.n?.length !== d.sides * SP || d.hand?.length !== 6 || !(d.turn >= 0 && d.turn < d.sides)) return null;
    const S = { sides: d.sides, pieces: d.pieces, n: Uint8Array.from(d.n), hand: Uint8Array.from(d.hand), turn: d.turn, toss: !!d.toss, turns: d.turns | 0, win: d.win | 0 };
    for (let p = 0; p < S.sides; p++) if (S.n.subarray(p * SP, p * SP + SP).reduce((a, b) => a + b) !== S.pieces) return null;
    return S.win < 0 && !S.toss && !G.moves(S).length ? null : S;
  }
  return { draw, toss, choose, play, tell, status, guide, line, pack, unpack, wipe() { open = -1; $('.yres').textContent = ''; } };
}
