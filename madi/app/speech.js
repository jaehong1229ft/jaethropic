// 받아쓰기를 부탁하고 결과를 원본 정보(media.words)에 적어 둔다. 계산은 본체의 main/speech.js가 한다.

import { sounds } from './model/eval.js';
import { toSrc } from './model/speed.js';
import { roleOf } from './model/roles.js';
import { SEC } from './model/time.js';

export const LANGS = [['auto', '저절로 알아내기'], ['ko', '한국어'], ['en', '영어'], ['ja', '일본어'], ['zh', '중국어']];
export const speechState = app => app.bridge.speech.state();
const soft = m => Object.assign(new Error(m), { soft: true });
/** 진행을 알려 주며 본체에 일을 맡긴다 */
async function ask(app, sig, on, fn) { const id = 's' + Math.random().toString(36).slice(2), off = app.bridge.onJob((j, at) => { if (j === id) on(at); }), stop = () => app.bridge.stopJob(id); sig?.addEventListener('abort', stop); try { return await fn(id); } finally { off(); sig?.removeEventListener('abort', stop); } }
/** 모델이 없으면 내려받는다. 멈추면 false */
export async function getModel(app) { if ((await speechState(app)).have) return true; return !!await app.work('받아쓰기 모델을 내려받는 중', (on, sig) => ask(app, sig, on, id => app.bridge.speech.get(id))); }

/** 아직 받아쓰지 않은 구간만 추린다. R: 이미 한 구간 [[a, b]] */
const rest = (R, a, b) => { let L = [[a, b]]; for (const [x, y] of R || []) L = L.flatMap(([p, q]) => y <= p || x >= q ? [[p, q]] : [...(x - p > 1 ? [[p, x]] : []), ...(q - y > 1 ? [[y, q]] : [])]); return L; };
const join = L => { const S = [...L].sort((x, y) => x[0] - y[0]), out = []; for (const r of S) { const p = out.at(-1); if (p && r[0] <= p[1] + .05) p[1] = Math.max(p[1], r[1]); else out.push([...r]); } return out; };
/** 원본 여럿의 구간을 받아쓴다. want: Map(미디어 번호 → [[시작 초, 끝 초]…]). again이면 이미 한 곳도 다시 */
export async function hear(app, want, { lang = 'auto', again = false, by } = {}) {
  const J = []; for (const [id, R] of want) { const m = app.lib.media[id]; if (!m?.audio || m.audio.ok === false || m.gone) continue; const D = m.dur / SEC, whole = D <= 1800 ? [[0, D]] : join(R.map(([a, b]) => [Math.max(0, a - 2), Math.min(D, b + 2)])); for (const r of whole) for (const q of again || m.wlang !== lang && m.words && lang !== 'auto' ? [r] : rest(m.heard, ...r)) for (let a = q[0]; a < q[1] - .2; a += 900) J.push([id, a, Math.min(q[1], a + 900)]); }
  if (!J.length) return true; const sum = J.reduce((s, j) => s + j[2] - j[1], 0); let done = 0;
  return app.work('말을 받아쓰는 중', async (on, sig) => {
    for (const [id, a, b] of J) {
      const part = (b - a) / sum, p = app.scan.job('pcm', { m: id, a, b, rate: 16000 }), halt = () => p.stop(); sig.addEventListener('abort', halt); const r = await p; sig.removeEventListener('abort', halt); if (sig.aborted) return false; on(done + part * .04, app.lib.media[id]?.name);
      const W = await ask(app, sig, at => on(done + part * (.04 + .96 * at)), k => app.bridge.speech.run({ id: k, pcm: r.x.buffer, lang })); done += part; if (!app.lib.media[id]) continue;
      const add = W.map(([x, y, w, g]) => [+(x + a).toFixed(2), +(y + a).toFixed(2), w, ...(g ? [1] : [])]); app.doc.amend(L => { const m = L.media[id]; if (!m) return L; const old = (m.words || []).filter(w => w[1] <= a || w[0] >= b); return { ...L, media: { ...L.media, [id]: { ...m, words: [...old, ...add].sort((x, y) => x[0] - y[0]), heard: join([...(m.heard || []), [a, b]]), wlang: lang } } }; });
    } return true;
  }, { by });
}
/** 타임라인에서 말이 들리는 원본과 구간. ids가 있으면 그 클립만. 없으면 대화 역할에서, 대화가 하나도 없으면 효과음과 음악 역할에서 찾는다(소리만 든 파일은 처음에 그렇게 나뉜다) */
export function voices(S, lib, ids) { for (const r of ['dialogue', 'effects', 'music']) { const M = said(S, lib, ids, r); if (M.size) return M; } return new Map(); }
function said(S, lib, ids, role, deep = 0) {
  const M = new Map(), add = (id, a, b) => M.set(id, [...(M.get(id) || []), [a, b]]); for (const e of sounds(S, lib)) { const it = e.it; if (ids ? !ids.includes(it.id) : it.a?.mute || (!it.comp && roleOf(it, lib, 'a') !== role)) continue; if (it.comp && deep < 6 && lib.clips[it.comp]) { for (const [id, R] of said(lib.clips[it.comp], lib, null, role, deep + 1)) for (const r of R) add(id, ...r); continue; } if (!it.media) continue; const a = toSrc(it, it.start + e.from - e.abs) / SEC, b = toSrc(it, it.start + e.to - e.abs) / SEC; add(it.media, Math.max(0, Math.min(a, b)), Math.max(a, b)); } return M;
}
/** 대화상자에서: 모델을 준비하고, 받아써서 자막을 만든다 */
export async function transcribe(app, s) { if (!await getModel(app)) return; const ids = s.what === 'sel' ? app.sel.items : null; if (!voices(app.S, app.lib, ids).size) throw soft(ids ? '고른 클립에 소리가 없습니다.' : '타임라인에 소리가 든 클립이 없습니다.'); return app.run('auto.captions', { ...(ids ? { items: ids } : {}), lang: s.lang, chars: s.chars, lines: s.lines }); }
