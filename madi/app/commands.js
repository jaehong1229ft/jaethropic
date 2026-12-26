// 모든 명령을 한데 모은다. 메뉴, 단축키, 화면, Claude·GPT는 이 파일만 부르면 된다.

import './cmd/library.js';
import './cmd/edit.js';
import './cmd/look.js';
import './cmd/sound.js';
export { COMMANDS, GROUPS, Ctx, err, has, parseSpec, inner, list, lim, without } from './cmd/core.js';
