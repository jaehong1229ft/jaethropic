// Tabler Icons(MIT)에서 쓰는 그림만 골라 app/ui/icons.js를 만든다.
// 사용법: npm i @tabler/icons 한 폴더에서  node <이 파일> node_modules/@tabler/icons
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const root = process.argv[2], out = new URL('../app/ui/icons.js', import.meta.url);
const use = {
  move: 'pointer', select: 'square-dashed', ellipse: 'circle-dashed', lasso: 'lasso', polylasso: 'lasso-polygon', object: 'object-scan', quick: 'brush', wand: 'wand', crop: 'crop', picker: 'color-picker', ruler: 'ruler-2',
  heal: 'bandage', brush: 'brush', pencil: 'pencil', stamp: 'rubber-stamp', history: 'history', eraser: 'eraser', gradient: 'gradienter', bucket: 'bucket-droplet', blur: 'droplet', sharpen: 'triangle', smudge: 'hand-finger', dodge: 'sun', burn: 'flame', sponge: 'droplet-half-2',
  pen: 'vector-bezier-2', text: 'typography', path: 'vector', direct: 'vector-spline', rect: 'square', circle: 'circle', poly: 'polygon', line: 'line', custom: 'star', hand: 'hand-stop', rotate: 'rotate-rectangle', zoom: 'zoom-in', zoomout: 'zoom-out',
  layers: 'stack-2', eye: 'eye', eyeoff: 'eye-off', lock: 'lock', unlock: 'lock-open', link: 'link', unlink: 'unlink', folder: 'folder', folderopen: 'folder-open', plus: 'plus', minus: 'minus', x: 'x', check: 'check', down: 'chevron-down', right: 'chevron-right', up: 'chevron-up', left: 'chevron-left', dots: 'dots', trash: 'trash', copy: 'copy',
  adjust: 'adjustments-horizontal', histogram: 'chart-histogram', contrast: 'contrast', brightness: 'brightness', photo: 'photo', photoplus: 'photo-plus', export: 'upload', open: 'folder-open', settings: 'settings', send: 'arrow-up', stop: 'player-stop', undo: 'arrow-back-up', redo: 'arrow-forward-up', refresh: 'refresh', paint: 'paint', mask: 'mask', fx: 'sparkles', half: 'circle-half',
  alignleft: 'align-left', aligncenter: 'align-center', alignright: 'align-right', alignjustify: 'align-justified', bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikethrough', oleft: 'layout-align-left', ocenter: 'layout-align-center', oright: 'layout-align-right', otop: 'layout-align-top', omiddle: 'layout-align-middle', obottom: 'layout-align-bottom', dhor: 'layout-distribute-vertical', dver: 'layout-distribute-horizontal', fliph: 'flip-horizontal', flipv: 'flip-vertical',
  grid: 'grid-dots', background: 'background', filter: 'filter', cut: 'scissors', paste: 'clipboard', save: 'device-floppy', home: 'home', command: 'command', keyboard: 'keyboard', info: 'info-circle', warn: 'alert-triangle', help: 'help', chat: 'message', target: 'focus-2', clip: 'corner-left-down', cursor: 'click', screen: 'device-desktop', attach: 'paperclip', external: 'external-link', plug: 'plug-connected', key: 'key', terminal: 'terminal-2', warp: 'perspective', texture: 'texture', tag: 'tag', pin: 'pin', swap: 'arrows-exchange', search: 'search', bezier: 'vector-bezier', dirv: 'text-direction-ltr', user: 'user', scan: 'scan', subject: 'user-scan', liquify: 'ripple', spray: 'spray', patch: 'table-column', redeye: 'eye-search', full: 'maximize', sidebar: 'layout-sidebar-right', new: 'file-plus', square: 'square-rounded', magic: 'wand', curve: 'chart-line', levels: 'chart-histogram', sun: 'sun', moon: 'moon', mixer: 'color-filter', camera: 'camera', steps: 'stairs', invert: 'contrast-2', temp: 'temperature', replay: 'repeat', ascend: 'arrow-up', descend: 'arrow-down', compare: 'layers-difference', sheet: 'stack-front',
  transform: 'box-margin', aspect: 'aspect-ratio', record: 'player-record', play: 'player-play', batch: 'box-multiple', radius: 'border-corner-rounded', pause: 'player-pause', palette: 'palette', symmetry: 'box-align-left', symh: 'flip-vertical', angle: 'angle', nav: 'map', sliders: 'adjustments', shadow: 'shadow', stroke: 'border-outer', list: 'list',
};
const lines = [], miss = [];
for (const [k, n] of Object.entries(use)) {
  const f = `${root}/icons/outline/${n}.svg`; if (!existsSync(f)) { miss.push(n); continue; }
  const inner = readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/, '').match(/<svg[^>]*>([\s\S]*?)<\/svg>/)[1].replace(/\s*\n\s*/g, '').replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/, '');
  lines.push(`  ${k}: '${inner}',`);
}
if (miss.length) console.log('없는 그림:', miss.join(', '));
writeFileSync(out, `// 아이콘: Tabler Icons (MIT, https://tabler.io/icons). tools/icons.mjs가 만든 파일이라 직접 고치지 않는다.\nexport const ICONS = {\n${lines.join('\n')}\n};\n`);
console.log(lines.length + '개');
