// Tabler Icons(MIT)에서 쓰는 그림만 골라 app/ui/icons.js를 만든다. 악기 몇 개는 직접 그렸다.
// 사용법: npm i @tabler/icons 한 폴더에서  node <이 파일> node_modules/@tabler/icons
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const root = process.argv[2], out = new URL('../app/ui/icons.js', import.meta.url);
const use = {
  play: 'player-play', stop: 'player-stop', pause: 'player-pause', record: 'player-record', back: 'player-skip-back', rew: 'player-track-prev', fwd: 'player-track-next', cycle: 'repeat', metro: 'metronome', count: 'number-123', tuner: 'gauge',
  library: 'books', inspector: 'info-square-rounded', mixer: 'adjustments-alt', editor: 'layout-bottombar', grid: 'layout-grid', loops: 'infinity', tracks: 'layout-list', list: 'list', sidebar: 'layout-sidebar-right', typing: 'keyboard', auto: 'chart-line', flex: 'wave-sine', marker: 'flag', chord: 'hash', follow: 'arrow-bar-to-right', magnet: 'magnet',
  pointer: 'pointer', pencil: 'pencil', eraser: 'eraser', scissors: 'scissors', glue: 'link', mute: 'volume-off', marquee: 'marquee-2', zoom: 'zoom-in', zoomout: 'zoom-out', fade: 'trending-up', bend: 'vector-spline', hand: 'hand-stop',
  piano: 'piano', keys: 'keyboard-show', organ: 'building-church', mallet: 'bell', guitar: 'guitar-pick', bass: 'wave-saw-tool', voice: 'microphone-2', world: 'world', lead: 'bolt', pad: 'layout-grid-add', mic: 'microphone', master: 'device-speaker', bus: 'route-2', stack: 'stack-2', wave: 'wave-sine', synth: 'wave-square', midi: 'music', sampler: 'keyframes', player: 'user-star', audio: 'file-music', step: 'grid-dots', hp: 'headphones',
  plus: 'plus', minus: 'minus', x: 'x', check: 'check', down: 'chevron-down', right: 'chevron-right', up: 'chevron-up', left: 'chevron-left', dots: 'dots', trash: 'trash', copy: 'copy', paste: 'clipboard', cut: 'scissors', save: 'device-floppy', home: 'home', command: 'command', info: 'info-circle', warn: 'alert-triangle', help: 'help', chat: 'message', send: 'arrow-up', undo: 'arrow-back-up', redo: 'arrow-forward-up', refresh: 'refresh', replay: 'repeat', open: 'folder-open', folder: 'folder', export: 'upload', new: 'file-plus', settings: 'settings', search: 'search', lock: 'lock', eye: 'eye', power: 'power', history: 'history',
  screen: 'device-desktop', attach: 'paperclip', external: 'external-link', plug: 'plug-connected', key: 'key', terminal: 'terminal-2', photo: 'photo', target: 'focus-2', scan: 'scan', cursor: 'click', user: 'user', compare: 'layers-difference', wand: 'wand', split: 'arrows-split-2', dice: 'dice-3', ear: 'ear', drop: 'droplet', snow: 'snowflake', swap: 'arrows-exchange', tag: 'tag', fx: 'sparkles', link: 'link', drag: 'grip-vertical', side: 'arrow-ramp-right', sun: 'sun', moon: 'moon', width: 'arrows-horizontal', keyboard: 'keyboard', quant: 'layout-distribute-vertical', takes: 'stack-front', full: 'maximize', tilde: 'tilde',
};
const own = {
  smart: '<path d="M6 18.200a9 9 0 1 1 12 0" /><path d="M7.500 11.500a4.500 4.500 0 1 0 9 0a4.500 4.500 0 1 0 -9 0" /><path d="M13.500 9.500l2 -2.500" />',
  drums: '<ellipse cx="12" cy="9" rx="8" ry="3.5" /><path d="M4 9v7c0 1.9 3.6 3.5 8 3.5s8 -1.6 8 -3.5v-7" /><path d="M8 12v7" /><path d="M16 12v7" /><path d="M13 7.500l6.500 -5" />',
  strings: '<path d="M15.500 4.500l4 4" /><path d="M17.500 6.500l-6 6" /><path d="M8.500 9c1.500 -1.500 3.200 -.8 4 0s1.500 2.500 0 4s-1 2 -1.500 3.500s-3 3.500 -5.500 1s-.5 -5 1 -5.500s.5 -1.500 2 -3z" /><path d="M8 16l1.800 -1.800" />',
  wind: '<path d="M4 20l12.500 -12.500" /><path d="M14 5l5 5" /><path d="M16.500 7.500l3 -3" /><path d="M8.500 13.500l2 2" /><path d="M11.500 10.500l2 2" /><path d="M5.500 16.500l2 2" />',
};
const lines = [], miss = [];
for (const [k, n] of Object.entries(use)) {
  const f = `${root}/icons/outline/${n}.svg`; if (!existsSync(f)) { miss.push(n); continue; }
  const inner = readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/, '').match(/<svg[^>]*>([\s\S]*?)<\/svg>/)[1].replace(/\s*\n\s*/g, '').replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/, '');
  lines.push(`  ${k}: '${inner}',`);
}
for (const [k, v] of Object.entries(own)) lines.push(`  ${k}: '${v}',`);
if (miss.length) console.log('없는 그림:', miss.join(', '));
writeFileSync(out, `// 아이콘: Tabler Icons (MIT, https://tabler.io/icons)와 직접 그린 악기 그림. tools/icons.mjs가 만든 파일이라 직접 고치지 않는다.\nexport const ICONS = {\n${lines.join('\n')}\n};\n`);
console.log(lines.length + '개');
