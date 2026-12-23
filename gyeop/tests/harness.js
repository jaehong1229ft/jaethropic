export const tests = [];
export const test = (name, fn) => tests.push([name, fn]);
export const eq = (a, b, m = '') => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${m} 기대 ${y}, 실제 ${x}`); };
export const ok = (v, m = '조건이 거짓') => { if (!v) throw new Error(m); };
export const near = (a, b, tol, m = '') => {
  const A = [].concat(...[a]), B = [].concat(...[b]);
  for (let i = 0; i < B.length; i++) if (!(Math.abs(A[i] - B[i]) <= tol)) throw new Error(`${m} 기대 ${JSON.stringify(B)}, 실제 ${JSON.stringify(Array.from(A))} (허용 ${tol})`);
};
export async function run() {
  const only = new URLSearchParams(location.search).get('only') || '';
  let bad = 0, n = 0; const t0 = performance.now();
  for (const [name, fn] of tests) {
    if (only && !name.includes(only)) continue;
    n++;
    const t = performance.now();
    try { await fn(); console.log(`  통과 ${name} (${Math.round(performance.now() - t)}ms)`); }
    catch (e) { bad++; console.log(`✗ 실패 ${name}\n    ${e.stack || e}`); }
  }
  console.log(`${n - bad}/${n} 통과, ${Math.round(performance.now() - t0)}ms`);
  return bad;
}
