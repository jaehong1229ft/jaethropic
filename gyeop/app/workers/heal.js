// 지우고 메우기. 화면이 멈추지 않도록 별도 작업자(worker)에서 계산한다.
//
// 1) fill: 구멍 둘레와 가장 비슷한 부분을 사진 안에서 찾아 한 픽셀씩 옮겨 온다.
//    이웃 픽셀이 가져온 자리의 바로 옆(일관성 후보)과 무작위 자리를 비교하는, 2001년에 공개된
//    질감 합성 방식(Ashikhmin; Harrison)을 바탕으로 새로 짰다. 작은 그림에서 시작해 점점 크게 다듬는다.
// 2) membrane: 가장자리에서 생긴 색 차이를 안쪽으로 부드럽게 펴 발라 이음매를 없앤다(라플라스 방정식).

const rngOf = seed => { let s = seed >>> 0 || 1; return n => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n; }; };

/** 테두리 값(hole=0인 곳)을 안쪽(hole=1)으로 매끄럽게 잇는다. ch개 채널을 한꺼번에 푼다 */
export function membrane(v, hole, w, h, ch = 3) {
  if (w > 6 && h > 6) {                  // 절반 크기에서 먼저 풀어 출발값으로 쓴다
    const W = w + 1 >> 1, H = h + 1 >> 1, V = new Float32Array(W * H * ch), M = new Uint8Array(W * H);
    let any = false, know = false;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let n = 0; const o = (y * W + x) * ch;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const a = Math.min(w - 1, x * 2 + i), b = Math.min(h - 1, y * 2 + j), q = b * w + a; if (!hole[q]) { n++; for (let c = 0; c < ch; c++) V[o + c] += v[q * ch + c]; } }
      if (n) { for (let c = 0; c < ch; c++) V[o + c] /= n; know = true; } else { M[y * W + x] = 1; any = true; }
    }
    if (any && know) membrane(V, M, W, H, ch);
    if (know) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const q = y * w + x; if (!hole[q]) continue;
      const fx = Math.max(0, Math.min(W - 1.001, (x - .5) / 2)), fy = Math.max(0, Math.min(H - 1.001, (y - .5) / 2)), i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, o = (j * W + i) * ch, r = W > 1 ? ch : 0, d = H > 1 ? W * ch : 0;
      for (let c = 0; c < ch; c++) v[q * ch + c] = (V[o + c] * (1 - a) + V[o + r + c] * a) * (1 - b) + (V[o + d + c] * (1 - a) + V[o + d + r + c] * a) * b;
    }
  }
  const list = []; for (let i = 0; i < hole.length; i++) if (hole[i]) list.push(i);
  const n = w > 6 && h > 6 ? 14 : 60;
  for (let k = 0; k < n; k++) for (let a = 0; a < list.length; a++) {
    const i = list[k & 1 ? list.length - 1 - a : a], x = i % w, y = (i - x) / w;
    for (let c = 0; c < ch; c++) {
      let s = 0, m = 0;
      if (x > 0) { s += v[(i - 1) * ch + c]; m++; } if (x < w - 1) { s += v[(i + 1) * ch + c]; m++; }
      if (y > 0) { s += v[(i - w) * ch + c]; m++; } if (y < h - 1) { s += v[(i + w) * ch + c]; m++; }
      const t = v[i * ch + c]; v[i * ch + c] = t + (s / m - t) * 1.35;
    }
  }
  return v;
}

function near(R) {                        // 가까운 순서의 이웃 위치
  const o = [];
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x || y) o.push([x, y, x * x + y * y]);
  return o.sort((a, b) => a[2] - b[2]).filter(p => p[2] <= R * R + .5);
}

/** 한 단계(해상도)에서 구멍을 메운다. src[i]는 i번 픽셀이 가져온 자리 */
function pass(im, state, src, w, h, order, near_, K, randoms, rnd, pool, jitter, guide) {
  // state: 0 = 원래 픽셀, 1 = 아직 빈 구멍, 2 = 메운 구멍, 3 = 참고하지 않을 곳
  const ox = new Int32Array(K), oy = new Int32Array(K), oq = new Int32Array(K), ow = new Float32Array(K), tried = new Set();
  let changed = 0, cost = 0; const G = guide?.im, gw = guide?.color || 0, lw = guide?.far || 0;
  for (const i of order) {
    const x = i % w, y = (i - x) / w; let n = 0, sum = 0;
    for (let t = 0; t < near_.length && n < K; t++) {
      const p = near_[t], a = x + p[0], b = y + p[1]; if (a < 0 || b < 0 || a >= w || b >= h) continue;
      const q = b * w + a, s = state[q]; if (s === 1 || s === 3) continue;
      ox[n] = p[0]; oy[n] = p[1]; oq[n] = q * 3; ow[n] = (s === 0 ? 1.6 : 1) / (1 + p[2] * .12); sum += ow[n]; n++;
    }
    if (!n) continue;
    let best = 1e18, bs = -1; tried.clear();
    const look = c => {
      if (c < 0 || state[c] !== 0 || tried.has(c)) return; tried.add(c);
      const cx = c % w, cy = (c - cx) / w; let e = 0;
      if (guide) {                        // 예상색과 다르거나 멀리서 가져오면 벌점
        const u = c * 3, v = i * 3, D = guide.dev, d0 = Math.max(0, Math.abs(im[u] - G[v]) - D[v]), d1 = Math.max(0, Math.abs(im[u + 1] - G[v + 1]) - D[v + 1]), d2 = Math.max(0, Math.abs(im[u + 2] - G[v + 2]) - D[v + 2]);
        e = sum * (gw * (d0 * d0 + d1 * d1 + d2 * d2) + lw * ((cx - x) ** 2 + (cy - y) ** 2)); if (e >= best) return;
      }
      for (let k = 0; k < n; k++) {
        const a = cx + ox[k], b = cy + oy[k];
        if (a < 0 || b < 0 || a >= w || b >= h) { e += ow[k] * 26000; if (e >= best) return; continue; }
        const q = b * w + a; if (state[q] === 1 || state[q] === 2) { e += ow[k] * 26000; if (e >= best) return; continue; }
        const u = q * 3, v = oq[k], d0 = im[u] - im[v], d1 = im[u + 1] - im[v + 1], d2 = im[u + 2] - im[v + 2];
        e += ow[k] * (d0 * d0 + d1 * d1 + d2 * d2); if (e >= best) return;
      }
      best = e; bs = c;
    };
    const cur = src[i]; if (cur >= 0) look(cur);
    for (let k = 0; k < n && k < 14; k++) {  // 이웃이 가져온 자리의 바로 옆
      const s = src[oq[k] / 3]; if (s < 0) continue;
      const a = s % w - ox[k], b = (s - s % w) / w - oy[k]; if (a >= 0 && b >= 0 && a < w && b < h) look(b * w + a);
    }
    if (jitter && cur >= 0) { const a = cur % w, b = (cur - a) / w; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (a + dx >= 0 && a + dx < w && b + dy >= 0 && b + dy < h) look((b + dy) * w + a + dx); }
    for (let k = 0; k < randoms; k++) look(pool[rnd(pool.length)]);
    if (bs < 0) continue;
    cost += best / sum;
    if (src[i] !== bs) changed++;
    src[i] = bs; im[i * 3] = im[bs * 3]; im[i * 3 + 1] = im[bs * 3 + 1]; im[i * 3 + 2] = im[bs * 3 + 2]; state[i] = 2;
  }
  return { changed, cost };
}

/** hole이 1인 곳을 메운 RGB를 돌려준다. ban이 1인 곳은 참고하지 않는다 */
export function synthesize(rgb, hole, ban, w, h, { seed = 7, adapt = 1 } = {}, progress) {
  // 1. 작은 그림들을 만든다
  const L = [{ w, h, im: Float32Array.from(rgb), st: Uint8Array.from(hole, (v, i) => v ? 1 : ban && ban[i] ? 3 : 0) }];
  const thick = lv => {                   // 구멍 두께: 안쪽으로 몇 번 깎아야 없어지는지
    let cur = lv.st.map(v => v === 1 ? 1 : 0), n = 0, left = cur.some(v => v);
    while (left && n < 40) { const nx = cur.slice(); left = false; for (let i = 0; i < cur.length; i++) if (cur[i]) { const x = i % lv.w; if ((x && !cur[i - 1]) || (x < lv.w - 1 && !cur[i + 1]) || (i >= lv.w && !cur[i - lv.w]) || (i < cur.length - lv.w && !cur[i + lv.w])) nx[i] = 0; else left = true; } cur = nx; n++; }
    return n;
  };
  while (L.length < 7) {
    const a = L[L.length - 1]; if (Math.min(a.w, a.h) < 40 || thick(a) <= 4) break;
    const W = a.w >> 1, H = a.h >> 1, im = new Float32Array(W * H * 3), st = new Uint8Array(W * H); let ok = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = y * W + x; let hl = 0, bn = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const q = (y * 2 + j) * a.w + x * 2 + i; if (a.st[q] === 1) hl = 1; else if (a.st[q] === 3) bn = 1; for (let c = 0; c < 3; c++) im[o * 3 + c] += a.im[q * 3 + c] / 4; }
      st[o] = hl ? 1 : bn ? 3 : 0; if (!st[o]) ok++;
    }
    if (ok < 60) break;
    L.push({ w: W, h: H, im, st });
  }
  // 2. 가장 작은 그림부터 메우고, 결과를 두 배씩 키우며 다듬는다
  const rnd = rngOf(seed * 7919 + 1); let up = null;
  for (let l = L.length - 1; l >= 0; l--) {
    const { w: W, h: H, im, st } = L[l], src = new Int32Array(W * H).fill(-1), pool = [], orig = Uint8Array.from(st);
    for (let i = 0; i < st.length; i++) { if (st[i] === 0) { src[i] = i; pool.push(i); } }
    if (!pool.length) return null;
    // 바깥쪽부터 안쪽으로 채우는 순서
    const depth = new Int32Array(W * H), order = []; let ring = [];
    for (let i = 0; i < st.length; i++) if (st[i] === 1) depth[i] = -1;
    for (let i = 0; i < st.length; i++) if (st[i] !== 1) { const x = i % W; if ((x && depth[i - 1] < 0) || (x < W - 1 && depth[i + 1] < 0) || (i >= W && depth[i - W] < 0) || (i < st.length - W && depth[i + W] < 0)) ring.push(i); }
    while (ring.length) {
      const nx = [];
      for (const i of ring) { const x = i % W; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < st.length && depth[j] < 0) { depth[j] = depth[i] + 1; nx.push(j); } }
      for (let i = nx.length - 1; i > 0; i--) { const j = rnd(i + 1); [nx[i], nx[j]] = [nx[j], nx[i]]; }
      for (const i of nx) order.push(i); ring = nx;
    }
    if (up) for (const i of order) {      // 아래 단계에서 찾은 자리를 두 배로 옮긴다
      const x = i % W, y = (i - x) / W, X = Math.min(up.w - 1, x >> 1), Y = Math.min(up.h - 1, y >> 1), s = up.src[Y * up.w + X];
      if (s < 0) continue;
      const sx = Math.min(W - 1, s % up.w * 2 + (x & 1)), sy = Math.min(H - 1, Math.floor(s / up.w) * 2 + (y & 1)), q = sy * W + sx;
      if (orig[q] === 0) { src[i] = q; im[i * 3] = im[q * 3]; im[i * 3 + 1] = im[q * 3 + 1]; im[i * 3 + 2] = im[q * 3 + 2]; st[i] = 2; }
    }
    const top = l === L.length - 1, big = l === 0 && order.length > 4e5, nb = near(top ? 5 : big ? 3 : 4), K = top ? 40 : big ? 20 : 32;
    if (top) {
      // 둘레 색을 매끄럽게 이은 그림을 길잡이로 삼고, 여러 번 시도해 가장 자연스러운 결과를 쓴다
      const G = Float32Array.from(im), m = Uint8Array.from(orig, v => v === 0 ? 0 : 1); membrane(G, m, W, H);
      // 둘레가 원래 울긋불긋하면 그 폭만큼은 예상색과 달라도 벌점을 주지 않는다
      const dev = new Float32Array(im.length);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x; if (m[i]) continue; let n = 0; const a = [0, 0, 0], b = [0, 0, 0];
        for (let v = Math.max(0, y - 4); v <= Math.min(H - 1, y + 4); v++) for (let u = Math.max(0, x - 4); u <= Math.min(W - 1, x + 4); u++) { const q = v * W + u; if (m[q]) continue; n++; for (let c = 0; c < 3; c++) { const t = im[q * 3 + c]; a[c] += t; b[c] += t * t; } }
        for (let c = 0; c < 3; c++) dev[i * 3 + c] = 6 + 1.9 * Math.sqrt(Math.max(0, b[c] / n - (a[c] / n) ** 2));
      }
      membrane(dev, m, W, H);
      let deep = 1; for (const i of order) deep = Math.max(deep, depth[i]);
      const guide = { im: G, dev, color: .5, far: 26 / (deep * deep * 4 + 16) }, tries = Math.max(2, Math.min(10, Math.round(9000 / (order.length + 200)))); let best = null;
      for (let t = 0; t < tries; t++) {
        const I = Float32Array.from(im), Z = Uint8Array.from(st), Q = Int32Array.from(src); let c = 0;
        for (let k = 0; k < 7; k++) { const r = pass(I, Z, Q, W, H, k % 2 ? [...order].reverse() : order, nb, K, k < 2 ? 240 : 50, rnd, pool, false, guide); c = r.cost; if (r.changed < order.length * .01) break; }
        if (!best || c < best.c) best = { c, I, Z, Q };
        progress?.((t + 1) / tries / L.length * .9);
      }
      im.set(best.I); st.set(best.Z); src.set(best.Q);
    } else for (let t = 0, times = order.length > 1e6 ? 1 : 3; t < times; t++) {
      const r = pass(im, st, src, W, H, t % 2 ? [...order].reverse() : order, nb, K, l > 1 ? 24 : 6, rnd, pool, true, null);
      progress?.((L.length - l - 1 + (t + 1) / times) / L.length * .9);
      if (r.changed < order.length * .01) break;
    }
    up = { w: W, h: H, src, st, order, orig };
  }
  // 3. 이웃한 조각들의 의견을 평균 내어 자국을 줄인다
  const { src, order, orig } = up, im = L[0].im, out = Float32Array.from(im);
  for (const i of order) {
    const x = i % w, y = (i - x) / w; let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const a = x + dx, c = y + dy; if (a < 0 || c < 0 || a >= w || c >= h) continue;
      const s = src[c * w + a]; if (s < 0) continue; const sx = s % w - dx, sy = (s - s % w) / w - dy; if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
      const q = sy * w + sx; if (orig[q] === 1) continue; const k = dx || dy ? .45 : 1; r += k * rgb[q * 3]; g += k * rgb[q * 3 + 1]; b += k * rgb[q * 3 + 2]; n += k;
    }
    if (n) { out[i * 3] = r / n; out[i * 3 + 1] = g / n; out[i * 3 + 2] = b / n; }
  }
  // 4. 둘레와의 밝기 차이를 안쪽으로 펴서 하늘 같은 완만한 색 변화를 잇는다
  if (adapt > 0) {
    const dif = new Float32Array(w * h * 3), un = new Uint8Array(w * h), edge = new Float32Array(w * h);
    for (let i = 0; i < un.length; i++) un[i] = hole[i] ? 1 : 0;
    const known = new Uint8Array(w * h).fill(1);
    for (const i of order) {
      const x = i % w, s = src[i]; if (s < 0) continue; const sx = s % w, sy = (s - sx) / w, y = (i - x) / w;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const a = x + dx, b = y + dy, u = sx + dx, v = sy + dy; if (a < 0 || b < 0 || a >= w || b >= h || u < 0 || v < 0 || u >= w || v >= h) continue;
        const q = b * w + a, z = v * w + u; if (hole[q] || orig[z] === 1) continue;
        for (let c = 0; c < 3; c++) dif[q * 3 + c] += Math.max(-24, Math.min(24, rgb[q * 3 + c] - rgb[z * 3 + c])); edge[q]++; known[q] = 0;
      }
    }
    let any = false; for (let i = 0; i < edge.length; i++) if (edge[i]) { any = true; for (let c = 0; c < 3; c++) dif[i * 3 + c] /= edge[i]; }
    if (any) { const m = known; for (const i of order) m[i] = 1; for (let i = 0; i < m.length; i++) if (!hole[i] && !edge[i]) m[i] = 1; membrane(dif, m, w, h); for (const i of order) for (let c = 0; c < 3; c++) out[i * 3 + c] += dif[i * 3 + c] * adapt; }
  }
  return out;
}

const split = d => { const n = d.length / 4, o = new Float32Array(n * 3); for (let i = 0; i < n; i++) { o[i * 3] = d[i * 4]; o[i * 3 + 1] = d[i * 4 + 1]; o[i * 3 + 2] = d[i * 4 + 2]; } return o; };

const jobs = {
  /** img: RGBA, mask: 0~255(메울 곳), 투명한 곳은 참고하지 않는다 */
  fill({ img, mask, w, h, seed, adapt, ban }, report) {
    const rgb = split(img), hole = new Uint8Array(w * h), no = ban || new Uint8Array(w * h);
    for (let i = 0; i < hole.length; i++) { if (mask[i] > 0) hole[i] = 1; else if (img[i * 4 + 3] < 128) no[i] = 1; }
    const out = synthesize(rgb, hole, no, w, h, { seed, adapt }, report); if (!out) return null;
    const res = new Uint8ClampedArray(img);
    for (let i = 0; i < hole.length; i++) if (hole[i]) {
      const a = mask[i] / 255, b = img[i * 4 + 3] / 255, oa = a + b * (1 - a);
      for (let c = 0; c < 3; c++) res[i * 4 + c] = (out[i * 3 + c] * a + img[i * 4 + c] * b * (1 - a)) / oa;
      res[i * 4 + 3] = oa * 255;
    }
    return res;
  },
  /** src의 질감을 dst에 옮기되 색은 dst의 둘레에 맞춘다 */
  heal({ dst, src, mask, w, h, keep = 0 }) {
    const hole = new Uint8Array(w * h), d = new Float32Array(w * h * 3), res = new Uint8ClampedArray(dst);
    for (let i = 0; i < hole.length; i++) { hole[i] = mask[i] > 8 && dst[i * 4 + 3] ? 1 : 0; if (!hole[i]) for (let c = 0; c < 3; c++) d[i * 3 + c] = dst[i * 4 + c] - src[i * 4 + c]; }
    for (let i = 0; i < hole.length; i++) if (!hole[i] && (!src[i * 4 + 3] || !dst[i * 4 + 3])) hole[i] = 2;
    membrane(d, hole, w, h);
    for (let i = 0; i < hole.length; i++) if (mask[i] && src[i * 4 + 3]) {
      const a = Math.min(1, mask[i] / 255) * (1 - keep), sa = src[i * 4 + 3] / 255 * a;
      for (let c = 0; c < 3; c++) { const v = Math.max(0, Math.min(255, src[i * 4 + c] + d[i * 3 + c])); res[i * 4 + c] = dst[i * 4 + 3] ? dst[i * 4 + c] + (v - dst[i * 4 + c]) * sa : v; }
      res[i * 4 + 3] = Math.max(dst[i * 4 + 3], sa * 255);
    }
    return res;
  },
};
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = e => {
  const { id, op, args } = e.data;
  try {
    const out = jobs[op](args, p => postMessage({ id, p }));
    postMessage({ id, out }, out ? [out.buffer] : []);
  } catch (err) { postMessage({ id, err: String(err?.message || err) }); }
};
