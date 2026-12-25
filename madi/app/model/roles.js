// 역할. 클립이 영상인지, 대사인지, 음악인지를 뜻하는 이름표다. 색을 나누고, 한꺼번에 끄고 켜고, 역할별로 내보내는 데 쓴다.

export const ROLES = {
  video: { name: '비디오', kind: 'v', c: '#8fa6e8' }, title: { name: '타이틀', kind: 'v', c: '#b79be6' },
  dialogue: { name: '대화', kind: 'a', c: '#7fc9a8' }, music: { name: '음악', kind: 'a', c: '#79bfe0' }, effects: { name: '효과음', kind: 'a', c: '#e6b98a' },
  caption: { name: '자막', kind: 'c', c: '#e79ab4' },
};
for (const k in ROLES) ROLES[k].id = k;

/** 소리의 역할을 아무도 정해 주지 않아 길이로 짐작한 파일인가 */
export const guessed = (it, lib) => { const m = it.media && lib?.media[it.media]; return m?.kind === 'audio' && !m.role && !it.arole && ROLES[it.role]?.kind !== 'a'; };
/** 항목의 역할. which: 'v' 그림 쪽, 'a' 소리 쪽 */
export function roleOf(it, lib, which) {
  if (which === 'a') { if (it.role && ROLES[it.role]?.kind === 'a') return it.role; if (it.arole) return it.arole; const m = it.media && lib?.media[it.media]; return m?.role || (m ? m.kind === 'audio' ? m.dur > 60 * 705600000 ? 'music' : 'effects' : 'dialogue' : 'dialogue'); }
  if (it.role && ROLES[it.role]?.kind !== 'a') return it.role; return it.type === 'title' ? 'title' : it.type === 'cap' ? 'caption' : 'video';
}
