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
    return { sq, named: said.length > 0, ...talk(t) };
  }
  // "표정: focus" 같은 줄, 또는 {"face": "focus"} 같은 JSON에서 값을 꺼냅니다.
  function talk(t) {
    const get = (ko, en) => {
      const line = t.match(RegExp(`^\\s*${ko}\\s*[:：=][ \\t]*(.+)$`, 'm'))?.[1], js = t.match(RegExp(`"${en}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`))?.[1];
      return (line ?? js?.replace(/\\n/g, ' ').replace(/\\(.)/g, '$1') ?? '').trim().replace(/^"(.*)"$/, '$1');
    };
    return { face: get('표정', 'face').toLowerCase(), comment: get('말', 'comment') };
  }

  // 쇼기: 답에서 후보(list, 예: 7g7f, P*5e) 하나를 찾습니다. names는 같은 순서의 한글 이름(예: 76보)으로, 표기 대신 이름으로 답했을 때 씁니다.
  function pick(t, list, names = []) {
    t = String(t || '').replace(/\*\*|[`_#]/g, '');
    const USI = /(?<![a-z0-9*])(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])(?![a-z0-9])/gi, bare = u => u.replace('+', '');
    const fix = u => (u[1] === '*' ? u[0].toUpperCase() : u[0]) + u.slice(1).toLowerCase();
    // 후보에 그대로 없으면, 승격 표시만 다르고 하나뿐인 후보로 읽음
    const known = u => { u = fix(u); if (list.includes(u)) return u; const near = list.filter(x => bare(x) === bare(u)); return near.length === 1 ? near[0] : null; };
    const word = l => { const hit = names.map((n, i) => [n.replace(/\(.*\)/, ''), list[i]]).filter(([n]) => n && l.includes(n)); return hit.length === 1 ? hit[0][1] : null; };
    const lines = [...t.matchAll(/(?:수|move)["'\s]*[:：=]["'\s]*(.+)/gi)].map(m => m[1]), alone = t.split('\n').map(l => l.trim()).filter(l => /^\S{4,5}\.?$/.test(l) && l.match(USI));
    const said = [...lines, ...alone].map(l => { const u = l.match(USI)?.[0]; return { u, m: u ? known(u) : word(l.split(/[,"]/)[0]) }; }), only = [...new Set([...t.matchAll(USI)].map(m => known(m[0])).filter(Boolean))];
    const m = said.findLast(x => x.m)?.m ?? (only.length === 1 && !said.some(x => x.u) ? only[0] : null);
    return { m, named: said.some(x => x.u), ...talk(t) };
  }

  // 답에 설명이 섞이거나 JSON이 두 번 나와도, 마지막으로 온전한 {"found": ...}를 읽습니다.
  function json(t) {
    let v = null;
    for (let i = t.indexOf('{'); i >= 0; i = t.indexOf('{', i + 1)) for (let j = t.indexOf('}', i); j >= 0; j = t.indexOf('}', j + 1)) {
      try { const o = JSON.parse(t.slice(i, j + 1)); if ('found' in o) v = o; break; } catch {}
    }
    return v;
  }
  return { move, pick, json };
})();
if (typeof module !== 'undefined') module.exports = Answer;
