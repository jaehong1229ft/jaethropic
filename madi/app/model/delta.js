// 두 문서의 차이. 화면 쪽 문서가 바뀔 때마다 통째로 보내지 않고, 바뀐 항목만 엔진(다른 스레드)에 보낸다.
// 문서는 바뀐 곳만 새 물건이므로(doc.js의 share), 같은 물건인지만 보면 달라지지 않은 곳을 바로 알 수 있다.
//   undefined  그대로        { v }  통째로 바뀜        { o:{이름:차이}, x:[없앤 이름] }  묶음        { a:[예전 번호 | { i, d } | { v }] }  줄

const obj = x => x && typeof x === 'object';
export function delta(a, b) {
  if (a === b) return undefined; if (!obj(a) || !obj(b) || Array.isArray(a) !== Array.isArray(b)) return { v: b };
  if (Array.isArray(b)) {
    const at = new Map(a.map((x, i) => [x, i])), id = new Map(a.map((x, i) => [obj(x) ? x.id : undefined, i])); id.delete(undefined);
    return { a: b.map((x, i) => { const j = at.get(x); if (obj(x) && j !== undefined) return j; const k = obj(x) ? id.get(x.id) ?? (x.id === undefined && obj(a[i]) ? i : undefined) : undefined; if (k === undefined) return { v: x }; const d = delta(a[k], x); return d === undefined ? k : { i: k, d }; }) };
  }
  const o = {}, x = []; for (const k in b) { const d = k in a ? delta(a[k], b[k]) : { v: b[k] }; if (d !== undefined) o[k] = d; } for (const k in a) if (!(k in b)) x.push(k); return x.length ? { o, x } : { o };
}
export function patch(a, d) {
  if (d === undefined) return a; if ('v' in d) return d.v; if (d.a) return d.a.map(e => typeof e === 'number' ? a[e] : 'v' in e ? e.v : patch(a[e.i], e.d));
  const r = { ...a }; for (const k in d.o) r[k] = patch(a[k], d.o[k]); for (const k of d.x || []) delete r[k]; return r;
}
