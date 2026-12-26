// 문서의 모양과, 문서를 다루는 기본 도구.
//
// 보관함(library)
//   events:   [{ id, name, clips:[클립 번호], projects:[프로젝트 번호] }]
//   media:    { 번호: { id, path, name, kind:'video'|'audio'|'image', dur, video:{w,h,fd,…}, audio:{ch,rate}, … } }   파일은 있던 자리에 그대로 둔다
//   clips:    { 번호: { id, kind:'media'|'comp', name, media, …평점, 키워드, 마커 } }   브라우저에 보이는 클립
//   projects: { 번호: { id, name, w, h, fd, spine:[항목…] } }
//
// 항목(item): 타임라인에 놓인 것. spine은 기본 스토리라인이고, 다른 것은 모두 기본 스토리라인 클립의 kids에 매달린다.
//   { id, type, name, start, dur, … }
//   type   clip(미디어, 컴파운드) | gap(빈 클립) | title | gen(생성기) | adj(조정 클립) | cap(자막) | story(이차 스토리라인, items를 가진다)
//   start  클립 안의 시간으로 본 왼쪽 끝. 미디어 클립이면 원본의 시각과 같다(속도를 바꾸면 ret이 둘을 이어 준다)
//   at     매달린 항목이 붙은 자리. 부모 클립 안의 시간이다. 그래서 부모가 움직이거나 잘려도 같은 장면에 붙어 있다
//   lane   매달린 층. 위는 1, 2, …, 아래는 -1, -2, …
//   tin    왼쪽 끝의 트랜지션 { id, kind, dur, p }. 앞 클립과의 컷 가운데에 걸친다.  tout  마지막 클립의 오른쪽 끝

const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const uid = (p = '') => { const b = crypto.getRandomValues(new Uint8Array(6)); return p + [...b].map(x => ABC[x % 30]).join(''); };

/** 달라지지 않은 부분은 예전 것을 그대로 쓰는 새 문서. 되돌리기 기록이 가벼워지고, 화면은 바뀐 곳만 다시 그릴 수 있다 */
export function share(a, b) {
  if (a === b || a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return Object.is(a, b) ? a : b;
  if (Array.isArray(a) !== Array.isArray(b)) return b;
  if (Array.isArray(b)) {
    const ids = b.length && b[0]?.id ? new Map(a.map(x => [x?.id, x])) : null; let same = a.length === b.length;
    for (let i = 0; i < b.length; i++) { b[i] = share(ids ? ids.get(b[i]?.id) : a[i], b[i]); if (b[i] !== a[i]) same = false; } return same ? a : b;
  }
  let same = true, n = 0; for (const k in b) { n++; b[k] = share(a[k], b[k]); if (b[k] !== a[k]) same = false; } for (const k in a) { n--; if (!(k in b)) same = false; }
  return same && !n ? a : b;
}

export const newLibrary = name => { const e = uid('e'); return { v: 1, id: uid('l'), name, events: [{ id: e, name: new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }), clips: [], projects: [] }], media: {}, clips: {}, projects: {} }; };
export const newProject = (name, o = {}) => ({ id: uid('p'), name, w: 1920, h: 1080, fd: 23520000, spine: [], made: Date.now(), ...o });
export const gap = (dur, start = 0, o = {}) => ({ id: uid('g'), type: 'gap', name: '빈 클립', start, dur, ...o });

/** 항목을 모두 훑는다. 돌려받은 값이 false면 그 안으로 들어가지 않는다 */
export function walk(items, fn, up = null) { for (const it of items || []) { if (fn(it, up) === false) continue; if (it.kids) walk(it.kids, fn, it); if (it.items) walk(it.items, fn, it); } }
/** 번호를 새로 붙인 사본. 붙여넣기와 복제에 쓴다 */
export const fresh = it => { const c = structuredClone(it); walk([c], x => { x.id = uid(x.id?.[0] || 'c'); for (const k of ['tin', 'tout']) if (x[k]) x[k].id = uid('t'); }); return c; };

/** 이 항목이 쓰는 원본. 미디어나 컴파운드 클립 */
export const source = (it, lib) => it.type !== 'clip' ? null : it.comp ? lib.clips[it.comp] || null : lib.media[it.media] || null;
/** 원본의 길이. 그림과 만들어 내는 것은 끝이 없다 */
export const srcDur = (it, lib) => { if (it.type !== 'clip') return Infinity; const s = source(it, lib); if (!s) return Infinity; return it.comp ? seqDur(s) : s.kind === 'image' ? Infinity : s.dur; };
/** 스토리라인 길이. 매달린 것이 더 길면 그 끝까지 */
export const seqDur = seq => { let t = 0, m = 0; for (const it of seq.spine) { for (const k of it.kids || []) m = Math.max(m, t + k.at - it.start + durOf(k)); t += it.dur; } return Math.max(t, m); };
export const durOf = it => it.type === 'story' ? it.items.reduce((s, x) => s + x.dur, 0) : it.dur;
export const hasVideo = (it, lib) => it.only !== 'a' && it.type !== 'gap' && it.type !== 'cap' && (it.type !== 'clip' || !!(it.comp ? compHas(it, lib, hasVideo) : lib.media[it.media]?.kind !== 'audio'));
export const hasAudio = (it, lib) => it.only !== 'v' && it.type === 'clip' && !!(it.comp ? compHas(it, lib, hasAudio) : lib.media[it.media]?.audio);
const compHas = (it, lib, f) => { const c = lib.clips[it.comp]; let r = false; if (c) walk(c.spine, x => { if (x.comp !== it.comp && x.type !== 'story' && f(x, lib)) r = true; }); return r; };
/** 다른 컴파운드 클립 안에 자기 자신이 들어가는지 */
export const contains = (lib, comp, id, depth = 0) => { if (comp === id) return true; if (depth > 20) return true; let r = false; walk(lib.clips[comp]?.spine, x => { if (!r && x.comp && contains(lib, x.comp, id, depth + 1)) r = true; }); return r; };
