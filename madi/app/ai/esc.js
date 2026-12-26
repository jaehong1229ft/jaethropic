// AI가 화면을 쓰는 동안 esc는 무엇보다 먼저 "멈추기"다.
// 열린 메뉴나 창이 esc를 먼저 가져가지 못하도록 main.js가 이 파일을 맨 처음 불러온다(먼저 등록한 쪽이 먼저 받는다).

export const esc = { stop: null };
addEventListener('keydown', e => { if (e.key === 'Escape' && esc.stop?.()) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
