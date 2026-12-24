// 뷰어에 무엇을 보여 줄지. 프로젝트, 컴파운드 클립, 브라우저의 클립을 모두 "스토리라인"으로 바꾸어 같은 엔진으로 보여 준다.
//   { kind:'project'|'clip', id }   clip은 브라우저 클립(미디어나 컴파운드)

import { SEC, nearestRate, floorF } from './time.js';

const made = new WeakMap();
/** 미디어 하나를 그대로 트는 스토리라인 */
export function mediaSeq(m) {
  let S = made.get(m); if (S) return S; const v = m.video, fd = v && m.kind === 'video' ? nearestRate(v.fps) : 23520000, dur = m.kind === 'image' ? 4 * SEC : Math.max(fd, floorF(m.dur, fd));
  S = { id: 'm:' + m.id, name: m.name, w: v?.w || 1920, h: v?.h || 1080, fd, source: m.id, spine: [{ id: 'm:' + m.id, type: 'clip', name: m.name, media: m.id, start: 0, dur }] }; made.set(m, S); return S;
}
export function seqOf(lib, v) {
  if (!lib || !v) return null; if (v.kind === 'project') return lib.projects[v.id] || null; const c = lib.clips[v.id]; if (!c) return null; if (c.kind === 'comp') return c; const m = lib.media[c.media]; return m ? mediaSeq(m) : null;
}
