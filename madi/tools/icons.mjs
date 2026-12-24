// Tabler Icons(MIT)에서 쓰는 그림만 골라 app/ui/icons.js를 만든다.
// 사용법: npm i @tabler/icons 한 폴더에서  node <이 파일> node_modules/@tabler/icons
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const root = process.argv[2], out = new URL('../app/ui/icons.js', import.meta.url);
const use = {
  // 도구와 재생
  move: 'pointer', trimtool: 'arrows-horizontal', position: 'arrows-move', range: 'marquee', blade: 'blade', zoom: 'zoom-in', zoomout: 'zoom-out', hand: 'hand-stop',
  play: 'player-play', pause: 'player-pause', prev: 'player-skip-back', next: 'player-skip-forward', back: 'player-track-prev', fwd: 'player-track-next', stop: 'player-stop', record: 'player-record', loop: 'repeat', full: 'maximize', unfull: 'minimize',
  // 미디어와 화면
  video: 'movie', camera: 'video', photo: 'photo', music: 'music', mic: 'microphone', wave: 'waveform', title: 'letter-t', caption: 'badge-cc', gen: 'artboard', comp: 'box-multiple', adj: 'adjustments', library: 'books', event: 'calendar-event', project: 'layout-board-split', keyword: 'tag', smart: 'filter', media: 'photo-video',
  sidebar: 'layout-sidebar', browser: 'layout-grid', timeline: 'layout-bottombar', inspector: 'layout-sidebar-right', list: 'list', index: 'list-details', gridview: 'layout-grid', height: 'arrow-autofit-height', width: 'arrow-autofit-width', fit: 'arrow-autofit-content',
  // 편집
  snap: 'magnet', skim: 'cursor-text', volume: 'volume', mute: 'volume-3', solo: 'headphones', key: 'keyframe', keyadd: 'keyframe', left: 'chevron-left', right: 'chevron-right', up: 'chevron-up', down: 'chevron-down', reset: 'arrow-back-up', undo: 'arrow-back-up', redo: 'arrow-forward-up', link: 'link', unlink: 'unlink', cut: 'scissors', copy: 'copy', paste: 'clipboard', trash: 'trash', plus: 'plus', minus: 'minus', x: 'x', check: 'check', dots: 'dots', search: 'search', settings: 'settings', refresh: 'refresh',
  star: 'star', reject: 'square-rounded-x', marker: 'bookmark', todo: 'square-check', chapter: 'flag', speed: 'gauge', freeze: 'snowflake', reverse: 'arrow-back', transition: 'transition-right', effect: 'layers-intersect', transform: 'box-margin', crop: 'crop', distort: 'perspective', wand: 'wand', color: 'palette', scopes: 'chart-histogram', curve: 'chart-line', eq: 'adjustments-horizontal', meter: 'antenna-bars-5', tools: 'tool', mask: 'mask', sparkles: 'sparkles', brush: 'brush', beat: 'activity', silence: 'volume-off', scene: 'slice', person: 'user-scan', still: 'camera',
  // 파일과 앱
  import: 'download', share: 'share', export: 'upload', folder: 'folder', folderopen: 'folder-open', new: 'file-plus', open: 'folder-open', save: 'device-floppy', info: 'info-circle', warn: 'alert-triangle', help: 'help', external: 'external-link', keyboard: 'keyboard', eye: 'eye', eyeoff: 'eye-off', lock: 'lock', home: 'home', clock: 'clock', calendar: 'calendar', replay: 'repeat', history: 'history',
  // 글과 값
  bold: 'bold', italic: 'italic', underline: 'underline', alignleft: 'align-left', aligncenter: 'align-center', alignright: 'align-right', text: 'typography', picker: 'color-picker', angle: 'angle', swap: 'arrows-exchange', fliph: 'flip-horizontal', flipv: 'flip-vertical', rotate: 'rotate-2', aspect: 'aspect-ratio', grid: 'grid-dots', gradient: 'gradienter', square: 'square-rounded', circle: 'circle', shadow: 'shadow', bezier: 'vector-bezier', contrast: 'contrast', sun: 'sun', blur: 'blur', sharpen: 'triangle', half: 'circle-half',
  // 대화
  chat: 'message', send: 'arrow-up', attach: 'paperclip', plug: 'plug-connected', terminal: 'terminal-2', user: 'user', cursor: 'click', screen: 'device-desktop', command: 'command', apikey: 'key', layers: 'stack-2', compare: 'layers-difference', target: 'focus-2', pencil: 'pencil', list2: 'list-check', filter: 'filter', magic: 'wand', adjust: 'adjustments-horizontal', fx: 'sparkles', palette: 'palette',
};
// 맞는 그림이 없어 직접 그린 것(24칸 격자, 선 굵기 2)
const own = {
  connect: '<path d="M3 17h18"/><path d="M3 21h18"/><path d="M8 4h11v5h-11z"/><path d="M8 9v8"/><path d="M6.8 17a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 0 0 -2.4 0" fill="currentColor"/>',
  insert: '<path d="M3 14v5h5v-5z"/><path d="M16 14v5h5v-5z"/><path d="M12 3v14"/><path d="M9 14l3 3l3 -3"/>',
  append: '<path d="M3 14v5h9v-5z"/><path d="M16 14v5h5v-5z" fill="currentColor"/><path d="M18.500 3v7"/><path d="M15.500 7l3 3l3 -3"/>',
  overwrite: '<path d="M3 14v5h18v-5z"/><path d="M8 14v5h8v-5z" fill="currentColor"/><path d="M12 3v7"/><path d="M9 7l3 3l3 -3"/>',
};
const lines = [], miss = [];
for (const [k, n] of Object.entries(use)) {
  const f = `${root}/icons/outline/${n}.svg`; if (!existsSync(f)) { miss.push(n); continue; }
  const inner = readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/, '').match(/<svg[^>]*>([\s\S]*?)<\/svg>/)[1].replace(/\s*\n\s*/g, '').replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/, '');
  lines.push(`  ${k}: '${inner}',`);
}
for (const [k, v] of Object.entries(own)) lines.push(`  ${k}: '${v}',`);
if (miss.length) console.log('없는 그림:', miss.join(', '));
writeFileSync(out, `// 아이콘: Tabler Icons (MIT, https://tabler.io/icons). tools/icons.mjs가 만든 파일이라 직접 고치지 않는다.\nexport const ICONS = {\n${lines.join('\n')}\n};\n`);
console.log(lines.length + '개');
