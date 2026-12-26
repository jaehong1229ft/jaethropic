// 맥의 한글 입력기(두벌식)와 크로미움이 어긋나는 세 곳을 메운다. 모두 입력기가 화면과 주고받는 말을 받아 적어 찾았다.
//
// 1. 받침 다음 첫소리가 사라진다: "한글"이 "한ㅡㄹ"
//    크로미움은 스크립트가 옮긴 초점과 스크립트가 바꾼 글을 입력기에 알리지 않는다. 입력기는 옛 커서 자리의 글을
//    읽고, 제가 쓴 글과 다르다며 글쇠 하나를 버린다. 글쇠 신호를 처리하는 동안 옮긴 커서는 알려 주므로, 본체에
//    부탁해 아무 일도 하지 않는 글쇠(F24)를 받고 그 안에서 커서를 다시 놓는다.
//
// 2. 맥을 켠 뒤 이 앱에서 처음 쓰는 글자가 갈라진다: "한글"이 "하ㄴ글", "ㅏㄴ글", "ㅎㅏㄴ글"
//    입력기가 처음 보는 앱에는 글자를 조합하지 않고 그냥 넣어 본다. 크로미움의 답이 한 박자 늦으면 치던 글자를 잊고 새로
//    시작하며, 곧 조합 방식으로 갈아탄다. 대개 둘째 글쇠에서 갈아타지만, 느린 맥에서는 여섯 글쇠가 하나씩 들어온 적도 있다.
//    그래서 조합 없이 들어온 첫 낱자부터 이어서 들어온 것을 친 차례대로 적어 두었다가(raw) 다시 모은다. 모으는 때는
//    조합이 끝날 때, 한글이 아닌 글쇠를 칠 때, 칸을 떠날 때다. 입력기가 아직 붙들고 있는 글자는 건드리지 않는다.
//    입력기는 제가 쓴 글자 수를 세므로, 하ㄴ(두 글자)을 한(한 글자)으로 줄이면 1번처럼 글쇠를 버린다. 그래서 하 뒤에
//    받침 자모를 붙여 두 글자로 둔다. 화면에는 한으로 보인다. 칸을 떠나거나 글쇠로 커서를 옮길 때 완성형으로 바꾼다.
//    크로미움이 글을 넣은 뒤 예전 선택을 되살리기도 한다. 골라 둔 글이 있었으면 막 들어온 첫소리가 골라진 채로 남고,
//    빈 칸이었으면 커서가 첫소리 앞에 남는다. 커서를 그 글자 뒤로 옮겨도 입력기는 모른다. 그래서 다음 글쇠가 첫소리를
//    덮는다("ㅏㄴ글"). 덮인 낱자도 적어 둔 글에는 남아 있다. ㅎ+ㅏ는 하 한 글자라서 입력기가 세는 글자 수와도 맞는다.
//    입력기가 글쇠를 아예 버리기도 한다: "닭과"가 "달과", "한글"이 "하느". 첫 낱말을 246번 쳐서 3번 보았고, 대개 여기서 글을 고쳐
//    쓴 바로 다음 글쇠였다. 버린 글쇠도 누른 신호(keydown)는 화면에 온다. 그래서 낱말을 치는 동안 누른 글쇠를 따로 적어
//    두고(keys), 글에 빠진 것이 있으면 넣어 모은다. 글자가 다음 글쇠보다 늦게 온 적은 없었으므로 늦는 것과 헷갈리지 않는다.
//    화면이 아주 바쁘면 입력기가 아는 커서 자리도 한 박자 늦다. 첫 낱자를 옛 자리에 넣은 줄 알고, 다음 글쇠에서 그 앞에 있던 글자를
//    덮는다: "2026ㄴ"이 "202녀ㄴ". 치던 자리는 적어 둔 글(b)로 알 수 있으므로, 덮인 글자를 되살리고 치던 자리에 넣는다.
//    글쇠를 버리는 일은 첫 낱말에서 끝나지 않는다. 화면을 40배 느리게 만든 macOS 27에서 겹이 둘째 낱말 "한글을"의 글쇠 셋을 버렸다("한ㅡㄹㅡㄹ").
//    그래서 낱말마다 첫 조합부터 적는다. 온전히 들어온 낱말(calm)은 빠진 글쇠가 있을 때만 고친다. 지우거나, 메뉴로 모두 골라 새로 쓰거나,
//    커서가 옮겨 가 낱말 끝에 이어지지 않으면 적던 것을 잊는다. 잊지 않으면 지운 글이 되살아난다.
//    마디에는 칸을 떠날 때 저장하는 칸(change를 듣는 이름과 메모)이 있다. change는 blur보다 먼저 오므로, 완성형으로 바꾸는 일도
//    change에서 한다. blur에서 하면 풀린 자모가 저장된다. 겹과 가락에는 이런 칸이 없어 이 처리도 없다.
//
// 3. 조합하던 글자를 두고 다른 칸으로 옮기면, 새 칸의 첫 낱말에서 글쇠 하나가 사라진다: "안녕"이 "안ㅕㅇ"
//    글쇠로 옮기면 입력기가 조합을 스스로 끝낸다. 마우스나 스크립트로 옮기면 크로미움이 끝내고 입력기에는 버리라고만
//    한다. 입력기는 앞 칸에서 세던 자리를 들고 새 칸의 글을 읽는다. 1번처럼 커서를 다시 알려도 낫지 않았다. 초점을
//    빈 화면에 잠깐 주었다가 돌려받으면 입력기가 새로 시작한다(main.js의 ime-renew). 앱의 다른 부품은 그 잠깐을 모르게 한다.
//    조합하던 칸이 통째로 사라지면 끝났다는 신호(compositionend)조차 오지 않는다. 사라지기 직전에 change와 blur는 오므로,
//    그때 조합이 끝난 것으로 친다. 그것마저 놓치면 다음 칸에 초점이 올 때 알아챈다.

const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'], JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'], JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
/** 두 번에 나눠 치는 글자: ㅗ 다음 ㅏ는 ㅘ */
const PAIR = new Map('ㅗㅏㅘ ㅗㅐㅙ ㅗㅣㅚ ㅜㅓㅝ ㅜㅔㅞ ㅜㅣㅟ ㅡㅣㅢ ㄱㅅㄳ ㄴㅈㄵ ㄴㅎㄶ ㄹㄱㄺ ㄹㅁㄻ ㄹㅂㄼ ㄹㅅㄽ ㄹㅌㄾ ㄹㅍㄿ ㄹㅎㅀ ㅂㅅㅄ'.split(' ').map(s => [s.slice(0, 2), s[2]])), SPLIT = new Map([...PAIR].map(([k, v]) => [v, k]));

/** 글을 친 글쇠 차례로 푼다: 한 → ㅎㅏㄴ, 값 → ㄱㅏㅂㅅ */
const keysOf = s => [...s].flatMap(c => {
  const n = c.charCodeAt(0) - 0xAC00, jamo = n >= 0 && n < 11172 ? [CHO[n / 588 | 0], JUNG[(n % 588) / 28 | 0], JONG[n % 28]] : [c];
  return jamo.filter(Boolean).flatMap(j => [...(SPLIT.get(j) || j)]);
});
/** 글쇠를 두벌식 차례로 모은다: ㅎㅏㄴㅏ → 하나, ㅎㅏㄴㄱ → 한ㄱ */
function compose(keys) {
  let out = '', c = '', v = '', f = '';
  const flush = () => { out += c && v ? String.fromCharCode(0xAC00 + (CHO.indexOf(c) * 21 + JUNG.indexOf(v)) * 28 + JONG.indexOf(f)) : c + v; c = v = f = ''; };
  for (const k of keys) {
    if (JUNG.includes(k)) {
      if (f) { const two = SPLIT.get(f), next = two ? two[1] : f; f = two ? two[0] : ''; flush(); c = next; v = k; } // 받침이 다음 글자의 첫소리로 넘어간다
      else if (v && !PAIR.has(v + k)) { flush(); v = k; } else v = v ? PAIR.get(v + k) : k;
    } else if (CHO.includes(k)) {
      const end = c && v ? (f ? PAIR.get(f + k) : k) : ''; if (end && JONG.includes(end)) f = end; else { flush(); c = k; }
    } else { flush(); out += k; }
  }
  flush(); return out;
}
/** 갈라진 글자를 다시 모은다: 하ㄴ글 → 한글. 제대로 모인 글은 그대로 둔다 */
export const mend = s => compose(keysOf(s.normalize('NFC')));
const FILL = '\u2060';
/** 치는 중인 글을 완성형으로. 글 칸의 글을 찾는 말로 쓰거나 저장하기 전에 거친다. 치는 동안에는 풀린 자모와 자리만 채우는 글자가 섞일 수 있다(join) */
export const whole = s => s.normalize('NFC').replaceAll(FILL, '');
/** 글자 수(size)를 그대로 두고 모은다: 하ㄴ → 하+받침 자모, ㅎㅏㄴ → 첫소리+가운뎃소리+받침 자모. 그래도 남는 자리(닭은 네 글쇠)는 보이지 않는 글자로 채운다 */
export function join(raw, size = raw.length) {
  const s = mend(raw.replaceAll(FILL, '')), n = size - s.length + 1, j = s ? s[0].normalize('NFD') : ''; if (n <= 1) return s; // n은 첫 글자가 차지할 자리
  return (n < j.length ? j.slice(0, 2).normalize('NFC') + j[2] : j.padEnd(n, FILL)) + s.slice(1);
}

let ask = null;
/** 초점이 있는 글자 칸의 글을 스크립트로 바꾼 뒤 부른다. 초점을 옮긴 때에는 저절로 불린다 */
export const moved = () => ask?.();

/** 다른 부품이 글쇠를 듣기 전에 한 번 부른다 */
export function installHangul(bridge) {
  ask = () => bridge.nudge?.(); const on = (k, f) => addEventListener(k, f, true), jamo = s => /^[ㄱ-ㅎㅏ-ㅣ]$/.test(s || ''), field = el => !!el?.matches?.('input, textarea') && el.selectionStart != null && !el.readOnly;
  const tell = el => el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
  let composing = false, quiet = false, wiped = null, b = null, loose = null, spot = null, left = false; // b는 지금 치는 낱말 { el, from, to, raw, all, calm }: 칸의 from부터 to까지다. raw는 친 차례대로 적은 글, all은 그때 칸에 있던 글 전부, calm은 아직 온전하다는 뜻이다. loose는 받침 자모로 붙여 둔 글자가 있는 칸, spot은 글이 막 들어갈 자리 [처음, 끝], left는 조합하던 중에 다른 곳을 눌렀는지
  let keys = '', sure = true, comp = '', last = 0; // keys는 낱말의 처음부터 누른 글쇠, sure는 그것을 믿어도 되는지, comp는 지금 조합하는 글, last는 글쇠를 마지막으로 누른 때

  /* 3. 잘린 조합 뒤에 입력기를 새로 시작시키기. 초점 신호를 먼저 가려야 하므로 맨 앞에 둔다 */
  let live = false, cut = false, held = false, away = null, clock, typed = 0; // away는 초점을 빌려준 동안 글을 쓰던 칸
  const home = () => { if (!away) return; clearTimeout(clock); away = null; moved(); }, renew = () => {
    const el = document.activeElement; if (!cut || held || away || !field(el)) return; cut = false; away = el; (bridge.renew?.() || Promise.resolve()).then(went => { if (went) clock = setTimeout(home, 150); else home(); }, home); // 초점이 돌아왔다는 신호가 오면 끝난다. 떠난 적이 없으면 바로 끝낸다
  };
  for (const k of ['blur', 'focus', 'focusin', 'focusout']) on(k, e => { if (!away || (e.target !== away && e.target !== window)) return; e.stopImmediatePropagation(); if (k === 'focus' && e.target === away) setTimeout(home); });
  on('keydown', () => { typed = performance.now(); }); on('compositionupdate', () => { live = true; setTimeout(() => { live = false; }); });
  on('compositionend', () => { if (!live && performance.now() - typed > 60) { cut = true; setTimeout(renew, 50); } }); // 입력기가 끝낸 조합이면 같은 차례에 compositionupdate가 먼저 온다
  on('pointerdown', e => { held = e.button === 0; }); for (const k of ['pointerup', 'pointercancel']) on(k, () => { held = false; setTimeout(renew); });

  /* 1. 커서 자리 다시 알리기 */
  on('keyup', e => {
    if (e.key !== 'F24') return; e.stopImmediatePropagation(); const el = document.activeElement; if (composing || !field(el)) return;
    const { value: v, selectionStart: s, selectionEnd: t, selectionDirection: dir } = el, far = s ? 0 : v.length; quiet = true;
    try { if (v) { el.setSelectionRange(far, far); el.setSelectionRange(s, t, dir); } else { wiped = el; el.value = ' '; el.select(); document.execCommand('delete'); } } finally { quiet = false; } // 빈 칸은 커서를 옮길 데가 없어 한 글자를 넣었다가 지운다
  });
  on('focus', e => { cut ||= composing; composing = false; comp = ''; b = null; forget(); if (field(e.target)) { moved(); setTimeout(renew); } }); // 다른 앱에 갔다가 돌아온 때에도 온다. 조합이 끝나지 않은 채였으면 그 칸이 사라진 것이다

  /* 2. 갈라진 첫 글자 모으기 */
  const forget = () => { keys = ''; sure = true; }, made = text => keysOf(whole(text)).join('');
  /** 보낸 뒤에 채팅 칸을 비우는 것처럼 앱이 그사이 글을 바꾸었으면, 적어 둔 것은 옛 글이므로 잊는다 */
  const check = () => { if (b && !composing && b.el.value !== b.all) { b = null; forget(); } };
  /** 글 text가 keys의 어디까지인지. 글쇠 수보다 길면 그 사이의 글쇠를 입력기가 버린 것이고, 차례가 맞지 않으면 0이다 */
  const reach = text => { let n = 0; if (sure) for (const k of made(text)) if (!(n = keys.indexOf(k, n) + 1)) break; return n; };
  /** 한참 쉬었다 친 글쇠 k가, 쳤는데 글에 없는 마지막 글쇠와 같은지. 빠진 것을 보고 다시 친 것이므로 한 번만 센다 */
  const again = k => { const text = (b?.raw || '') + comp, n = reach(text); return !!k && performance.now() - last > 800 && (n > 0 || !text) && keys.slice(n).endsWith(k); };
  /** 칸의 글에서 b의 끝자락만 text로 바뀌었으면 이어 적고, 다른 데가 바뀌었으면 잊는다. fresh는 입력기가 앞 글자를 잊고 새로 시작했다는 뜻, at은 입력기가 바꿔 쓴 자리다 */
  const grow = (el, text, fresh, at) => {
    if (b?.el !== el) return b = null; const { from, to, raw, all } = b, v = el.value, s = v.length - text.length - (all.length - to), put = (p, q) => all.slice(0, p) + text + all.slice(q); // s는 새 글이 들어갈 자리. b 뒤에 있는 글은 그대로이므로 길이로 안다
    const off = v !== put(s, to); if (s < from || s > to || (off && (!at || v !== put(...at))) || (b.calm && (off || s < to))) return b = null; // off는 입력기가 자리를 잘못 알고 엉뚱한 글자를 덮었다는 뜻이다. 온전한 낱말이면 입력기가 아니라 사람이 커서를 옮긴 것이다
    const old = all.slice(s, to), was = keysOf(old).join(''), now = keysOf(text).join(''); fresh ??= jamo(text) && !was.startsWith(now) && !now.startsWith(was);
    b.raw = (raw.endsWith(old) ? raw.slice(0, raw.length - old.length) : all.slice(from, s)) + (fresh ? old : '') + text; b.to = s + text.length; b.all = put(s, to); // 하를 한으로 바꾼 것이면 바꿔 적고, ㅎ을 ㅏ로 덮은 것이면 둘 다 적는다
    if (off) { el.value = b.all; el.setSelectionRange(b.to, b.to); tell(el); } return b;
  };
  /** 적어 둔 글을 글자 수 그대로 모아 고쳐 쓴다. 입력기가 버린 글쇠가 있으면 넣어 모은다. 낱말이 끝나지 않았으면(end) 뒤쪽 글쇠는 아직 글이 되지 않은 것일 수 있어 그대로 둔다 */
  const knit = end => {
    if (!b || b.el.value !== b.all) return; const { el, from, to, all } = b, n = reach(b.raw), size = end && n ? keys.length : n; if (size > made(b.raw).length) b.raw = keys.slice(0, size); else if (b.calm) return;
    const text = join(b.raw, to - from), { selectionStart: s, selectionEnd: t } = el; if (text === all.slice(from, to)) return;
    b.calm = false; el.setRangeText(text, from, to, 'end'); b.to = from + text.length; if (t !== to) el.setSelectionRange(...[s, t].map(i => i < to ? i : i + b.to - to)); b.all = el.value; loose = el; tell(el);
  }, finish = () => { knit(true); b = null; forget(); };
  on('beforeinput', e => { check(); spot = field(e.target) ? [e.target.selectionStart, e.target.selectionEnd] : null; });
  on('input', e => {
    if (quiet) return e.stopImmediatePropagation(); const el = e.target, at = spot, was = b; spot = null; if (e.inputType === 'historyUndo' && el === wiped && el.value === ' ') { el.value = ''; moved(); } // 되돌리기로 살아난 그 한 글자
    if (!e.isTrusted || e.isComposing || e.inputType === 'insertCompositionText' || !field(el)) return; const text = e.inputType === 'insertText' ? e.data : e.inputType === 'deleteContentBackward' ? '' : null;
    if (again(made(text || '').at(-1))) keys = keys.slice(0, -1); // 글이 글쇠보다 먼저 왔다. 이 글의 글쇠는 곧 따로 온다
    if (text != null && grow(el, text, undefined, at)) { if (jamo(text)) b.calm = false; if (el.selectionStart !== b.to || el.selectionEnd !== b.to) el.setSelectionRange(b.to, b.to); return; }
    b = null; if (!jamo(text)) { forget(); sure = !/[가-힣]/.test(text || ''); } else if (was) sure = false; if (!text) return; // 앞 글을 모르는 채 들어온 글자의 글쇠는 이 뒤에 따로 온다. 그것을 버려진 글쇠로 세지 않는다
    let to = el.selectionStart; if (el.selectionEnd !== to || (at?.[0] === to && el.value.startsWith(text, to))) { to += text.length; el.setSelectionRange(to, to); } // 크로미움이 예전 선택이나 예전 커서 자리를 되살렸다
    if (jamo(text)) b = { el, from: to - 1, to, raw: text, all: el.value };
  });
  on('compositionstart', e => { check(); composing = true; if (b) { b.fresh = null; b.at = [e.target.selectionStart, e.target.selectionEnd]; } });
  on('compositionupdate', e => { comp = e.data; left = false; if (b) b.fresh ??= keysOf(comp).length < 2; }); // 앞 글자를 잊고 새로 시작한 조합은 낱자 하나로 시작한다
  const ended = (el, text) => {
    const end = left || /[^ㄱ-ㅣ가-힣]$/.test(text); composing = left = false; comp = ''; if (!text) sure = false; if (!field(el)) return b = null; const calm = b?.calm; // end는 낱말이 끝났다는 뜻
    if (!grow(el, text, b?.fresh, b?.at)) { // 따로 적던 글이 없다. 누른 글쇠와 맞으면 이 조합부터 적는다. 조합 앞에 버려진 글쇠가 있으면 바로 고친다
      if (calm) sure = false; // 적던 낱말이 여기서 끊겼다. 그 글쇠를 이 글에 넣으면 안 된다
      const to = el.selectionStart, at = to - text.length, n = reach(text); if (n && el.value.slice(at, to) === text) b = { el, from: at, to, raw: text, all: el.value, calm: n === made(text).length }; else { if (end) forget(); else sure = false; return; }
    }
    if (end) finish(); else knit();
  };
  on('compositionend', e => ended(e.target, e.data));
  /** 받침 자모로 붙여 둔 글자를 완성형으로 바꾼다. 글자 수가 줄어드므로 입력기가 자리를 새로 세는 때에만 한다 */
  const tidy = () => {
    finish(); const el = loose, v = el?.value, w = v && whole(v); loose = null; if (!v || v === w) return;
    const at = i => whole(v.slice(0, i)).length, s = at(el.selectionStart), t = at(el.selectionEnd); el.value = w; el.setSelectionRange(s, t); tell(el); moved();
  };
  on('keydown', e => {
    check(); const k = e.key, char = k.length === 1, hot = e.metaKey || e.ctrlKey, twice = again(k); if (char) last = performance.now();
    if (k === 'Backspace') { sure = false; if (b?.calm) b = null; } // 지운 뒤에는 글쇠와 글이 맞지 않는다. 다음 낱말부터 다시 믿는다
    else if (e.isComposing || jamo(k)) {
      if (!char || hot || !field(e.target)) return; if (e.altKey || e.repeat) sure = false; if (!twice) keys += k;
    } else if (/^(Enter|Escape|Tab|Arrow|Home|End|Page)/.test(k) || (char && hot)) tidy(); else if (!['Process', 'Shift', 'CapsLock'].includes(k)) finish();
  });
  on('pointerdown', () => { if (!composing) tidy(); else left = true; }); // 조합하던 중에 글을 바꾸면 조합이 끝났다는 신호가 오지 않는다. 신호가 온 뒤, 칸을 떠날 때 한다
  /** 칸을 떠난다. 앱이 change에서 글을 저장하기 전에 완성형으로 바꾼다. 아직 조합하는 중이면 칸이 사라지는 것이고, 끝났다는 신호는 오지 않는다 */
  const leave = e => { if (composing && field(e.target)) { cut = left = true; ended(e.target, comp); } tidy(); };
  on('change', leave); on('blur', leave);
}
