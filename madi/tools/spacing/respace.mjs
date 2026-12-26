// 영화 감상평의 띄어쓰기를 형태소 분석기 Kiwi로 고쳐 적는다. respace.mjs <일할 폴더> <몇 번째> <모두 몇>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [dir, part, parts] = process.argv.slice(2), at = f => path.join(dir, f), { KiwiBuilder } = await import(pathToFileURL(at('kiwi/dist/index.js')).href);
const find = d => fs.readdirSync(d, { recursive: true }).map(f => path.join(d, f)).filter(f => fs.statSync(f).isFile()), base = path.dirname(find(at('kiwi/model')).find(f => f.endsWith('sj.morph')));
const kiwi = await (await KiwiBuilder.create(at('kiwi/dist/kiwi-wasm.wasm'))).build({ modelFiles: Object.fromEntries(fs.readdirSync(base).map(f => [f, new Uint8Array(fs.readFileSync(path.join(base, f)))])) });
const lines = fs.readFileSync(at('nsmc.txt'), 'utf8').split('\n').slice(1), out = [];
for (let i = +part; i < lines.length; i += +parts) { const s = lines[i].split('\t')[1]; if (!s || !/[가-힣]{3}/.test(s) || /(.)\1\1\1/.test(s)) continue; try { out.push(kiwi.space(s.replace(/\s+/g, ' ').trim(), true)); } catch { /* 읽지 못한 줄은 넘긴다 */ } }
fs.writeFileSync(at(`nsmc-spaced-${part}.txt`), out.join('\n') + '\n');
