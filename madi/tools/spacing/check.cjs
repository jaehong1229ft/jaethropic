// 앱이 점수표를 읽는 방식 그대로 시험 글의 띄어쓰기를 맞혀 본다. check.cjs <시험 글>
const fs = require('node:fs'), { scores } = require('../../main/spacing.js'); let all = 0, cut = 0, stick = 0;
for (const l of fs.readFileSync(process.argv[2], 'utf8').split('\n')) { const C = [], gap = []; let g = false; for (const c of l) if (c === ' ') g = true; else { C.push(c); gap.push(g); g = false; } scores(C).forEach((z, i) => { if (!i) return; all++; if (z > 0 && !gap[i]) cut++; if (z <= 0 && gap[i]) stick++; }); }
console.log(`앱에서 읽었을 때: 사이 ${all}곳 가운데 틀림 ${(100 * (cut + stick) / all).toFixed(2)}% (낱말 안을 띄움 ${(100 * cut / all).toFixed(2)}%, 띄울 곳을 붙임 ${(100 * stick / all).toFixed(2)}%)`);
