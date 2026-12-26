// 맥의 한글 입력기(두벌식)와 크로미움이 어긋나는 세 곳을 메운다. 모두 입력기가 화면과 주고받는 말을 받아 적어 찾았다.
//
// 1. 받침 다음 첫소리가 사라진다: "한글"이 "한ㅡㄹ"
//    크로미움은 스크립트가 옮긴 초점과 스크립트가 바꾼 글을 입력기에 알리지 않는다. 입력기는 옛 커서 자리의 글을
//    읽고, 제가 쓴 글과 다르다며 글쇠 하나를 버린다. 글쇠 신호를 처리하는 동안 옮긴 커서는 알려 주므로, 본체에
//    부탁해 아무 일도 하지 않는 글쇠(F24)를 받고 그 안에서 커서를 다시 놓는다.
//
// 2. 맥을 켠 뒤 이 앱에서 처음 쓰는 글자가 갈라진다: "한글"이 "하ㄴ글"
//    입력기가 처음 보는 앱에는 글자를 조합하지 않고 그냥 넣어 본다. 크로미움의 답이 한 박자 늦으면 조합 방식으로
//    갈아타는데, 이때 받침을 앞 글자에 붙이지 못한다. 그냥 들어온 첫소리의 자리를 기억해 두었다가 다시 모은다.
//    입력기는 제가 쓴 글자 수를 세므로, 하ㄴ(두 글자)을 한(한 글자)으로 줄이면 1번처럼 글쇠를 버린다. 그래서 하 뒤에
//    받침 자모를 붙여 두 글자로 둔다. 화면에는 한으로 보인다. 칸을 떠나거나 글쇠로 커서를 옮길 때 완성형으로 바꾼다.
//    이때 골라 둔 글이 있었으면 크로미움이 예전 선택을 되살려, 막 들어온 첫소리가 골라진 채로 남는다. 커서를 그 글자
//    뒤에 놓아도 입력기는 모른다. 그래서 다음 글쇠의 조합이 첫소리를 덮는다("ㅏㄴ글"). 덮인 첫소리(lost)를 기억해
//    두었다가 조합이 끝날 때 앞에 붙여 모은다. ㅎ+ㅏ는 하 한 글자라서 입력기가 세는 글자 수와도 맞는다.
//    첫 글자를 치자마자 다른 곳을 누르면 마지막 낱자가 조합 중이다("별"의 ㄹ). 누른 순간의 커서 자리(end)를 적어 두고,
//    크로미움이 조합을 끝낼 때 거기까지 모은다. 그때는 커서가 이미 누른 자리로 가 있을 수 있다.
//
// 3. 조합하던 글자를 두고 다른 칸으로 옮기면, 새 칸의 첫 낱말에서 글쇠 하나가 사라진다: "안녕"이 "안ㅕㅇ"
//    글쇠로 옮기면 입력기가 조합을 스스로 끝낸다. 마우스나 스크립트로 옮기면 크로미움이 끝내고 입력기에는 버리라고만
//    한다. 입력기는 앞 칸에서 세던 자리를 들고 새 칸의 글을 읽는다. 1번처럼 커서를 다시 알려도 낫지 않았다. 초점을
//    빈 화면에 잠깐 주었다가 돌려받으면 입력기가 새로 시작한다(main.js의 ime-renew). 앱의 다른 부품은 그 잠깐을 모르게 한다.
//    조합하던 칸이 통째로 사라지면 끝났다는 신호(compositionend)조차 오지 않는다. 다음 칸에 초점이 올 때 알아챈다.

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
  let composing = false, quiet = false, wiped = null, b = null, loose = null; // b는 조합하지 않고 그냥 들어온 첫 글자의 자리 { el, from, to }, loose는 받침 자모로 붙여 둔 글자가 있는 칸

  /* 3. 잘린 조합 뒤에 입력기를 새로 시작시키기. 초점 신호를 먼저 가려야 하므로 맨 앞에 둔다 */
  let live = false, cut = false, held = false, away = null, clock, typed = 0; // away는 초점을 빌려준 동안 글을 쓰던 칸
  const home = () => { if (!away) return; clearTimeout(clock); away = null; moved(); }, renew = () => {
    const el = document.activeElement; if (!cut || held || away || !field(el)) return; cut = false; away = el; const end = () => { clock = setTimeout(home, 150); }; (bridge.renew?.() || Promise.resolve()).then(end, end);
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
  on('focus', e => { cut ||= composing; composing = false; b = null; if (field(e.target)) { moved(); setTimeout(renew); } }); // 다른 앱에 갔다가 돌아온 때에도 온다. 조합이 끝나지 않은 채였으면 그 칸이 사라진 것이다

  /* 2. 갈라진 첫 글자 모으기 */
  on('input', e => {
    if (quiet) return e.stopImmediatePropagation(); const el = e.target; if (e.inputType === 'historyUndo' && el === wiped && el.value === ' ') { el.value = ''; moved(); } // 되돌리기로 살아난 그 한 글자
    if (!e.isTrusted || e.isComposing || e.inputType === 'insertCompositionText' || !field(el)) return;
    if (e.inputType === 'insertText' && e.data && el.selectionStart !== el.selectionEnd) { const p = el.selectionStart + e.data.length; el.setSelectionRange(p, p); } const at = el.selectionStart;
    if (e.inputType === 'insertText' && jamo(e.data)) b = { el, from: at - 1, to: at }; else if (b?.el !== el || e.inputType !== 'insertText' || at !== b.to) b = null; // 그 자리를 바꿔 넣은 것(ㅎ을 하로)만 이어서 본다
  });
  on('compositionstart', e => {
    composing = true; if (!b) return; const { el, from, to } = b, s = el.selectionStart; if (el !== e.target || el.selectionEnd !== to || (s !== to && s !== from)) b = null; else if (s === from) b.lost = el.value.slice(from, to); // 이 조합이 첫소리를 덮는다
  });
  on('compositionupdate', () => { if (b) b.end = null; });
  on('compositionend', e => {
    composing = false; if (!b || b.el !== e.target) return; const { el, from, lost = '', end } = b, at = el.selectionStart, to = end ?? at, raw = el.value.slice(from, to), now = join(lost + raw, raw.length);
    b = end == null && (!e.data || jamo(e.data)) ? { el, from, to } : null; if (now !== raw) { el.setRangeText(now, from, to, 'end'); if (end != null) el.setSelectionRange(at, at); loose = el; tell(el); }
  });
  /** 받침 자모로 붙여 둔 글자를 완성형으로 바꾼다. 글자 수가 줄어드므로 입력기가 자리를 새로 세는 때에만 한다 */
  const tidy = () => {
    const el = loose, v = el?.value, w = v && whole(v); b = loose = null; if (!v || v === w) return;
    const at = i => whole(v.slice(0, i)).length, s = at(el.selectionStart), t = at(el.selectionEnd); el.value = w; el.setSelectionRange(s, t); tell(el); moved();
  };
  on('keydown', e => { if (e.isComposing || jamo(e.key)) return; if (/^(Enter|Escape|Tab|Arrow|Home|End|Page)/.test(e.key) || (e.key.length === 1 && (e.metaKey || e.ctrlKey))) tidy(); else if (!['Process', 'Shift', 'CapsLock'].includes(e.key)) b = null; });
  on('pointerdown', () => { if (!composing) tidy(); else if (b) b.end = b.el.selectionStart; }); on('blur', tidy); // 조합하던 중에 글을 바꾸면 조합이 끝났다는 신호가 오지 않는다. 신호가 온 뒤, 칸을 떠날 때 한다
}
