// Claude의 답을 읽는 부분. 답은 사람이 쓴 글과 같아서 형식이 조금씩 어긋날 수 있다고 보고 느슨하게 읽습니다.
var Answer = (() => {
  const Othello = globalThis.Othello || require('./engine.js');
  // 답에서 수, 표정, 말을 읽습니다. 형식이 조금 어긋나거나 뒤가 잘려도 "어디에 둘지"만 분명하면 판은 이어집니다.
  function move(t, list) {
    t = String(t || '').replace(/[*`_#]/g, '');
    const at = s => Othello.parse(s.toLowerCase()), any = [...t.matchAll(/(?<![a-z0-9])[a-h][1-8](?![0-9])/gi)].map(m => at(m[0]));
    const named = [...t.matchAll(/(?:수|자리|move)["'\s]*[:：=]["'\s]*([a-h][1-8])(?![0-9])/gi)].map(m => at(m[1])), alone = [...t.matchAll(/^\s*([a-h][1-8])[.\s]*$/gim)].map(m => at(m[1]));
    const only = [...new Set(any.filter(q => list.includes(q)))]; // 이름표가 없으면, 둘 수 있는 자리가 딱 하나 나올 때만 믿음
    const said = [...named, ...alone], sq = said.findLast(q => list.includes(q)) ?? (only.length === 1 && !said.length ? only[0] : -1);
    // "표정: focus" 같은 줄, 또는 {"face": "focus"} 같은 JSON에서 값을 꺼냅니다.
    const get = (ko, en) => {
      const line = t.match(RegExp(`^\\s*${ko}\\s*[:：=][ \\t]*(.+)$`, 'm'))?.[1], js = t.match(RegExp(`"${en}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`))?.[1];
      return (line ?? js?.replace(/\\n/g, ' ').replace(/\\(.)/g, '$1') ?? '').trim().replace(/^"(.*)"$/, '$1');
    };
    return { sq, named: said.length > 0, face: get('표정', 'face').toLowerCase(), comment: get('말', 'comment') };
  }

  // 답에 설명이 섞이거나 JSON이 두 번 나와도, 마지막으로 온전한 {"found": ...}를 읽습니다.
  function json(t) {
    let v = null;
    for (let i = t.indexOf('{'); i >= 0; i = t.indexOf('{', i + 1)) for (let j = t.indexOf('}', i); j >= 0; j = t.indexOf('}', j + 1)) {
      try { const o = JSON.parse(t.slice(i, j + 1)); if ('found' in o) v = o; break; } catch {}
    }
    return v;
  }
  return { move, json };
})();
if (typeof module !== 'undefined') module.exports = Answer;
