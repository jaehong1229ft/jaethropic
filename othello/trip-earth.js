// 세계일주 가운데의 밤 지구. 위성이 본 도시 불빛 그림(trip-earth.jpg)을 공에 입혀 돌리고, 그 위에 도시와 비행 길을 그립니다.
// 돌 때만 그리므로 가만히 있을 때는 전기를 쓰지 않습니다. WebGL2가 없으면 null을 돌려주고, 화면에는 선으로 그린 지구가 남습니다.
function TripEarth(host, still) {
  const make = () => { const c = document.createElement('canvas'); c.className = 'globe'; c.setAttribute('aria-hidden', 'true'); return c; };
  const ball = make(), over = make(), gl = ball.getContext('webgl2', { antialias: false, powerPreference: 'low-power' }), g = over.getContext('2d'); if (!gl || !g) return null;
  const RAD = Math.PI / 180, TILT = 33 * RAD; // 보는 도시를 공 한가운데보다 위에 두어 주사위와 글에 가리지 않게 하는 각도
  const vec = ([lat, lon]) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b)))), along = (a, b, t) => { const w = angle(a, b); if (w < 1e-4 || w > 3.14) return t < 0.5 ? a : b; const p = Math.sin((1 - t) * w) / Math.sin(w), q = Math.sin(t * w) / Math.sin(w); return a.map((x, i) => x * p + b[i] * q); }; // 두 곳을 잇는 가장 짧은 길(대권) 위의 점
  function axes(c) { const lat = Math.asin(c[2]) - TILT, lon = Math.atan2(c[1], c[0]), s = Math.sin(lat), k = Math.cos(lat), S = Math.sin(lon), K = Math.cos(lon); return [[-S, K, 0], [-s * K, -s * S, k], [k * K, k * S, s]]; } // 화면의 오른쪽, 위, 앞이 지구에서 어느 쪽인가

  // ---- 공 ----
  const VERT = `#version 300 es
  void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`;
  const FRAG = `#version 300 es
  precision highp float;uniform sampler2D map;uniform vec2 mid;uniform float R;uniform mat3 turn;out vec4 o;const float PI=3.14159265;
  void main(){
    vec2 p=(gl_FragCoord.xy-mid)/R;float d=length(p),z=sqrt(max(0.,1.-d*d)),up=.5+.5*p.y/max(d,.001);
    vec3 n=turn*vec3(p,z);vec2 uv=vec2(atan(n.y,n.x)/(2.*PI)+.5,.5-asin(clamp(n.z,-1.,1.))/PI),dx=dFdx(uv),dy=dFdy(uv);dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5); // 날짜 변경선에서 금이 가지 않게
    vec3 night=vec3(.027,.031,.043),c=textureGrad(map,uv,dx,dy).rgb*mix(.34,1.22,pow(z,.55));
    c+=vec3(.20,.36,.62)*pow(1.-z,3.2)*(.10+.75*up*up);                      // 옆에서 볼수록 두꺼워 보이는 공기
    vec3 sky=night+vec3(.10,.20,.38)*exp(-max(d-1.,0.)*17.)*(.10+.80*up*up); // 지평선 바깥으로 번지는 빛
    o=vec4(mix(sky,c,clamp((1.-d)*R+.5,0.,1.)),1.);
  }`;
  let prog = null, at = {}, ready = false;
  function build() {
    const sh = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; }; prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false; gl.useProgram(prog); gl.bindVertexArray(gl.createVertexArray()); at = Object.fromEntries(['mid', 'R', 'turn'].map(k => [k, gl.getUniformLocation(prog, k)])); return true;
  }
  async function load() { // 그림을 읽어 그래픽 카드로. 실패하면 선으로 그린 지구가 남음
    const r = await fetch('trip-earth.jpg'); if (!r.ok) throw Error(r.status); const file = await r.blob(), wide = gl.getExtension('EXT_texture_filter_anisotropic');
    const w = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), host.clientWidth * Math.min(2, devicePixelRatio || 1) > 700 ? 4096 : 2048), src = await createImageBitmap(file, { resizeWidth: w, resizeHeight: w / 2, resizeQuality: 'high' }).catch(() => createImageBitmap(file)); // 휴대폰 크기에서는 절반이면 충분(그래픽 메모리 45MB → 11MB)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, src); src.close(); if (gl.getError()) throw Error('그림이 너무 큼'); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (wide) gl.texParameteri(gl.TEXTURE_2D, wide.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    ready = !gl.isContextLost(); host.classList.toggle('earth', ready); paint(); document.fonts?.ready.then(paint);
  }
  const start = () => { if (build()) load().catch(() => {}); };
  ball.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; host.classList.remove('earth'); }); ball.addEventListener('webglcontextrestored', start);

  // ---- 그 위의 도시, 비행 길, 이름 ----
  let W = 0, H = 0, R = 1, cx = 0, cy = 0, k = 1, dots = [], here = vec([37.5, 127]), trip = null, name = '', hue = '#fff', font = 'sans-serif', job = 0;
  function size() {
    W = host.clientWidth; H = host.clientHeight; if (!W || !H) return; k = Math.min(2, devicePixelRatio || 1); for (const c of [ball, over]) { c.width = Math.round(W * k); c.height = Math.round(H * k); }
    R = Math.min(W * 0.56, H * 0.56); cx = W / 2; cy = R + Math.max(20, H * 0.075); font = getComputedStyle(host).fontFamily; paint();
  }
  function paint() {
    if (!ready || !W || host.offsetParent === null) return; const [e, n, f] = axes(here);
    gl.viewport(0, 0, ball.width, ball.height); gl.uniform2f(at.mid, cx * k, (H - cy) * k); gl.uniform1f(at.R, R * k); gl.uniformMatrix3fv(at.turn, false, [...e, ...n, ...f]); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const see = (v, h = 1) => { const z = dot(v, f), x = dot(v, e) * h, y = dot(v, n) * h; return z < 0 && x * x + y * y < 1 ? null : [cx + x * R, cy - y * R, z]; };
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
    for (const d of dots) { const s = see(d.v); if (!s || s[2] < 0.06) continue; g.globalAlpha = Math.min(1, s[2] * 4); g.beginPath(); g.arc(s[0], s[1], d.hue ? 2.8 + d.lv * 0.7 : 1.6, 0, 7); g.fillStyle = d.hue || 'rgb(255 255 255/.62)'; g.fill(); if (d.hue) { g.lineWidth = 1.25; g.strokeStyle = '#fff'; g.stroke(); } }
    g.globalAlpha = 1; const s = see(here);
    if (trip) { // 떠난 곳에서 지금 자리까지의 길. 먼 길일수록 높이 뜸
      const far = angle(trip.a, trip.b), high = t => 1 + Math.min(0.3, far * 0.13) * 4 * t * (1 - t), N = 48; let pen = false; g.beginPath();
      for (let i = 0; i <= N; i++) { const t = trip.t * i / N, q = see(along(trip.a, trip.b, t), high(t)); if (q) { pen ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); pen = true; } else pen = false; }
      g.lineWidth = 2; g.lineCap = 'round'; g.strokeStyle = 'rgb(255 255 255/.92)'; g.stroke(); const q = see(here, high(trip.t)); if (q) { g.beginPath(); g.arc(q[0], q[1], 5, 0, 7); g.fillStyle = hue; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); }
    } else if (s) { g.beginPath(); g.arc(s[0], s[1], 5, 0, 7); g.fillStyle = hue; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); g.beginPath(); g.arc(s[0], s[1], 11, 0, 7); g.lineWidth = 1.25; g.strokeStyle = 'rgb(255 255 255/.55)'; g.stroke(); }
    if (s && name && (!trip || trip.t === 1)) { // 이름은 표시 위에. 유럽처럼 도시가 몰린 곳에서도 읽히게 글자 둘레를 어둡게
      g.font = `600 14px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = 'rgb(7 8 11/.75)'; g.strokeText(name, s[0], s[1] - 23); g.fillStyle = '#fff'; g.fillText(name, s[0], s[1] - 23);
    }
  }
  function run(a, b, ms, path) { // a에서 b로 ms 동안 돌림
    const id = ++job, end = () => { here = b; trip = path ? { a, b, t: 1 } : null; paint(); }; if (still() || !ready || ms < 30 || angle(a, b) < 1e-3) return end(); const t0 = performance.now();
    const step = now => { if (id !== job) return; const x = Math.min(1, Math.max(0, (now - t0) / ms)), t = x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x); if (x >= 1) return end(); here = along(a, b, t); trip = path ? { a, b, t } : null; paint(); requestAnimationFrame(step); }; requestAnimationFrame(step);
  }
  host.prepend(ball, over); new ResizeObserver(size).observe(host); start();
  return {
    look(place, ms, label, color) { name = label; hue = color; run(here, vec(place), ms, false); },                            // 그 곳이 보이게 돌림
    fly(from, to, ms, label, color) { name = label; hue = color; run(vec(from), vec(to), ms, true); },                        // 비행 길을 그리며 감
    own(list) { dots = list.map(d => ({ ...d, v: vec(d.at) })); paint(); },                                                    // 도시마다 {at, hue: 주인의 색(없으면 비움), lv}
  };
}
