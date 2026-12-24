// 맥의 한글 입력기(두벌식)와 크로미움이 어긋나는 곳을 메운다. 맥에서만 켠다.
//
// 앱을 켠 뒤 처음 쓰는 글자가 갈라진다: "한글"을 치면 "하ㄴ글".
// 입력기가 첫 두 글쇠(ㅎ, ㅏ)를 조합하지 않고 그냥 넣어 보다가, 크로미움이 맞는 답을 주지 않으면
// 조합 방식으로 갈아탄다. 이때 ㄴ을 앞 글자에 붙이지 못하고 새 글자로 시작한다.
// 그래서 그냥 들어온 첫소리부터 자리를 기억해 두었다가, 갈라진 글자를 두벌식 차례로 다시 모은다.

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
export const mend = s => compose(keysOf(s));

/** 글자 칸을 지켜보다가 갈라진 첫 글자를 고친다 */
export function installHangul(doc = document) {
  let b = null; // 지켜보는 자리 { el, from, to }
  const jamo = s => /^[ㄱ-ㅎㅏ-ㅣ]$/.test(s || '');
  doc.addEventListener('input', e => {
    const el = e.target; if (e.mended || typeof el.setRangeText !== 'function') return; const at = el.selectionStart;
    if (e.inputType === 'insertCompositionText') { if (b?.el === el) b.to = at; return; }
    if (e.inputType === 'insertText' && !e.isComposing && jamo(e.data)) { b = { el, from: at - 1, to: at }; return; } // 조합하지 않고 그냥 들어온 낱자
    if (!(b?.el === el && e.inputType === 'insertText' && at === b.to)) b = null; // 그 자리를 바꿔 넣은 것(ㅎ을 하로)만 이어서 본다
  }, true);
  doc.addEventListener('compositionstart', e => { if (b && (b.el !== e.target || e.target.selectionStart !== b.to)) b = null; }, true);
  doc.addEventListener('compositionend', e => {
    if (b?.el !== e.target) return; const { el, from, to } = b, was = el.value.slice(from, to), now = mend(was); if (jamo(e.data)) b.to = from + now.length; else b = null;
    if (now === was) return; el.setRangeText(now, from, to, 'end'); el.dispatchEvent(Object.assign(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }), { mended: true }));
  }, true);
  doc.addEventListener('keydown', e => { if (b && !jamo(e.key) && e.key !== 'Process' && !e.isComposing && !['Shift', 'CapsLock'].includes(e.key)) b = null; }, true);
  for (const k of ['focusout', 'pointerdown']) doc.addEventListener(k, () => { b = null; }, true);
}
