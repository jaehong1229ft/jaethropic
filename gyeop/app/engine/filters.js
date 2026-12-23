// 필터. 대부분 그래픽 카드에서 돌고, 큰 반지름의 중간값만 CPU로 계산한다.
// run(c, t, p)는 임시 화면 t를 받아 새 임시 화면을 돌려준다. c.pass, c.blur를 쓴다.

import { hexToRgb } from './adjust.js';

const R = (key, label, min, max, def, step = 1, unit = 'px') => ({ key, label, type: 'range', min, max, def, step, unit });
const P = (key, label, def = 100, max = 100, min = 0) => R(key, label, min, max, def, 1, '%');
const A = (key, label, def = 0) => ({ key, label, type: 'angle', min: -180, max: 180, def, step: 1, unit: '°' });
const B = (key, label, def = false) => ({ key, label, type: 'bool', def });
const S = (key, label, options, def) => ({ key, label, type: 'select', options, def });
const C = (key, label, def) => ({ key, label, type: 'color', def });
const XY = [R('cx', '중심 가로', 0, 100, 50, 1, '%'), R('cy', '중심 세로', 0, 100, 50, 1, '%')];
const rad = d => d * Math.PI / 180;

const NOISE = `
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){return vec2(h1(p),h1(p+71.7));}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<7;i++){v+=a*vn(p);p=p*2.03+17.;a*=.5;}return v;}`;
const HEAD = `uniform sampler2D uA,uB;uniform vec4 uP,uQ;uniform vec3 uC1,uC2;uniform vec2 uO;
#define SZ vec2(textureSize(uA,0))
#define FC gl_FragCoord.xy
float lm(vec3 c){return dot(c,vec3(.3,.59,.11));}
vec4 un(vec4 c){return c.a>0.?vec4(c.rgb/c.a,c.a):vec4(0.);}
vec4 at(vec2 p){return texture(uA,p/SZ);}
vec4 pre(vec3 c,float a){return vec4(clamp(c,0.,1.)*a,a);}
${NOISE}`;
const sh = body => HEAD + '\nvoid main(){' + body + '}';
const warp = body => sh(`vec2 c=SZ*.5+uO,p=FC-c;${body} o=any(lessThan(p,vec2(0.)))||any(greaterThan(p,SZ))?vec4(0.):at(p);`);

const F = {};
F.box = sh('int r=int(uP.x);vec2 d=uP.yz;vec4 c=vec4(0.);float n=0.;for(int i=-r;i<=r;i++){c+=texture(uA,(FC+d*float(i))/SZ);n++;}o=c/n;');
F.motion = sh('int n=int(clamp(uP.x,1.,240.));vec2 d=uP.yz*uP.x/float(n);vec4 c=vec4(0.);for(int i=0;i<=n;i++)c+=at(FC+d*(float(i)-float(n)*.5));o=c/float(n+1);');
F.spin = sh('vec2 m=SZ*.5+uO,v=FC-m;float L=length(v)*uP.x;int n=int(clamp(L,1.,160.));vec4 c=vec4(0.);for(int i=0;i<=n;i++){float a=uP.x*(float(i)/float(n)-.5);c+=at(m+mat2(cos(a),sin(a),-sin(a),cos(a))*v);}o=c/float(n+1);');
F.zoom = sh('vec2 m=SZ*.5+uO,v=FC-m;int n=int(clamp(length(v)*uP.x,1.,160.));vec4 c=vec4(0.);for(int i=0;i<=n;i++)c+=at(m+v*(1.-uP.x*float(i)/float(n)));o=c/float(n+1);');
F.lens = sh('float r=uP.x;int n=int(clamp(r*r*1.1,12.,420.));vec4 c=vec4(0.);float w=0.;for(int i=0;i<n;i++){float t=(float(i)+.5)/float(n),a=float(i)*2.39996323;vec4 s=at(FC+sqrt(t)*r*vec2(cos(a),sin(a)));float k=1.+uP.y*pow(max(0.,lm(s.rgb)-uP.z)/max(.01,1.-uP.z),2.)*12.;c+=s*k;w+=k;}o=c/w;o.rgb=min(o.rgb,o.a);');
F.surface = sh('vec4 m=un(at(FC));int r=int(uP.x);float th=uP.y;vec4 c=vec4(0.);float w=0.;int st=max(1,r/12);for(int y=-r;y<=r;y+=st)for(int x=-r;x<=r;x+=st){if(x*x+y*y>r*r)continue;vec4 s=at(FC+vec2(x,y));vec3 d=abs(un(s).rgb-m.rgb);float k=max(0.,1.-max(d.r,max(d.g,d.b))/(2.5*th))*exp(-float(x*x+y*y)/float(r*r+1));c+=s*k;w+=k;}o=w>0.?c/w:at(FC);');
F.sharp = sh('vec4 a=at(FC),b=texture(uB,FC/SZ);vec3 c=un(a).rgb,d=c-un(b).rgb;float t=max(abs(d.r),max(abs(d.g),abs(d.b)));o=pre(c+d*uP.x*smoothstep(uP.y*.7,uP.y*1.3+1e-4,t),a.a);');
F.high = sh('vec4 a=at(FC),b=texture(uB,FC/SZ);o=pre(un(a).rgb-un(b).rgb+.5,a.a);');
F.clarity = sh('vec4 a=at(FC),b=texture(uB,FC/SZ);vec3 c=un(a).rgb;float l=lm(c),d=l-lm(un(b).rgb),w=1.-pow(abs(2.*l-1.),2.);o=pre(c+d*uP.x*w,a.a);');
F.dehaze = sh('vec4 a=at(FC);vec3 c=un(a).rgb;vec3 b=un(texture(uB,FC/SZ)).rgb;float h=min(b.r,min(b.g,b.b))*uP.x*.92;vec3 r=(c-h)/max(.08,1.-h);float l=lm(r);o=pre(uP.x>0.?mix(vec3(l),r,1.+uP.x*.12):mix(c,vec3(.9),-uP.x*.45*(.4+.6*b)),a.a);');
F.noise = sh('vec4 a=at(FC);vec3 c=un(a).rgb;vec2 s=floor(FC/uP.w)+uQ.x;vec3 n;if(uP.z>.5)n=vec3(h1(s));else n=vec3(h1(s),h1(s+31.),h1(s+77.));if(uP.y>.5){vec3 m=uP.z>.5?vec3(h1(s+11.)):vec3(h1(s+11.),h1(s+57.),h1(s+93.));n=sqrt(-2.*log(max(n,1e-4)))*cos(6.2831853*m)*.35+.5;}float w=uQ.y>.5?1.-pow(abs(lm(c)*2.-1.),2.)*.7:1.;o=pre(c+(n-.5)*2.*uP.x*w,a.a);');
F.denoise = sh('vec4 m=at(FC);if(m.a<=0.){o=m;return;}vec4 c=vec4(0.);float w=0.,h=uP.x*uP.x*.045+1e-5;for(int y=-4;y<=4;y++)for(int x=-4;x<=4;x++){float d=0.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec3 e=at(FC+vec2(x+i,y+j)).rgb-at(FC+vec2(i,j)).rgb;d+=dot(e,e);}float k=exp(-max(0.,d/27.-h*.12)/h);c+=k*at(FC+vec2(x,y));w+=k;}o=mix(m,c/w,uP.y);');
F.median3 = sh('vec4 v[9];int k=0;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)v[k++]=at(FC+vec2(x,y)*uP.x);for(int i=0;i<5;i++)for(int j=i+1;j<9;j++){vec4 a=min(v[i],v[j]),b=max(v[i],v[j]);v[i]=a;v[j]=b;}o=v[4];');
F.mosaic = sh('float s=uP.x;vec2 c=floor(FC/s)*s;vec4 a=vec4(0.);int n=int(min(s,8.));for(int y=0;y<n;y++)for(int x=0;x<n;x++)a+=at(min(c+(vec2(x,y)+.5)*s/float(n),SZ-.5));o=a/float(n*n);');
F.crystal = sh('float s=uP.x;vec2 g=FC/s,i=floor(g),b=vec2(0.);float m=1e9;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 q=i+vec2(x,y);vec2 r=q+h2(q+uQ.x);float d=distance(r,g);if(d<m){m=d;b=r;}}vec4 a=vec4(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)a+=at(clamp((b+vec2(x,y)*.18)*s,vec2(.5),SZ-.5));o=a/9.;');
F.halftone = sh('vec4 a=at(FC);float s=uP.x,an=uP.y;mat2 m=mat2(cos(an),sin(an),-sin(an),cos(an));vec2 q=m*FC/s,c=(floor(q)+.5);vec4 t=at(transpose(m)*c*s);float d=distance(q,c),r=sqrt(1.-lm(un(t).rgb))*.72;float k=clamp((r-d)*s*.8+.5,0.,1.);o=pre(uP.z>.5?mix(vec3(1.),un(t).rgb*.9,k):mix(uC2,uC1,k),a.a);');
F.twirl = warp('float r=length(p),R=uP.y;if(r<R){float k=1.-r/R,a=uP.x*k*k;p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;}p+=c;');
F.bulge = warp('float R=uP.y,r=length(p)/R;if(r<1.&&r>0.){float k=uP.x>0.?mix(1.,pow(r,uP.x*1.2),1.):mix(1.,pow(sin(r*1.5707963),uP.x*1.4),1.);p*=k;}p+=c;');
F.ripple = warp('p+=c;p+=vec2(sin(p.y/uP.y*6.2831853+uP.z),sin(p.x/uP.y*6.2831853+uP.z))*uP.x;');
F.polar = sh('vec2 u=FC/SZ,m=SZ*.5;vec2 p;if(uP.x<.5){vec2 v=(FC-m)/m;float r=length(v),a=atan(v.x,-v.y);p=vec2(fract(a/6.2831853+.5),r)*SZ;if(r>1.){o=vec4(0.);return;}}else{float a=(u.x-.5)*6.2831853;p=m+vec2(sin(a),-cos(a))*u.y*m;}o=at(p);');
F.barrel = warp('vec2 q=p/length(SZ*.5);float r2=dot(q,q);p=q*(1.+uP.x*r2)/(1.+max(0.,uP.x)*uP.y)*length(SZ*.5)+c;');
F.shift = sh('vec2 p=FC-uP.xy;if(uP.z>.5)p=mod(p,SZ);o=any(lessThan(p,vec2(0.)))||any(greaterThanEqual(p,SZ))?vec4(0.):at(p);');
F.emboss = sh('vec2 d=uP.yz*uP.x;vec4 a=at(FC);float v=lm(at(FC-d).rgb)-lm(at(FC+d).rgb);vec3 c=uQ.x>.5?un(a).rgb+v*uP.w:vec3(.5+v*uP.w);o=pre(c,a.a);');
F.edges = sh('vec4 a=at(FC);vec3 gx=vec3(0.),gy=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 s=at(FC+vec2(x,y)*uP.x).rgb;float w=2.-abs(float(x*y));gx+=s*float(x)*(y==0?2.:1.);gy+=s*float(y)*(x==0?2.:1.);}vec3 e=sqrt(gx*gx+gy*gy)*uP.y;if(uP.z>.5){float g=max(e.r,max(e.g,e.b));e=vec3(g);}o=pre(uP.w>.5?1.-e:e,a.a);');
F.oil = sh('int r=int(uP.x);vec4 bm=vec4(0.);float bv=1e9;int st=max(1,r/6);for(int q=0;q<4;q++){vec2 s=vec2((q&1)==0?-1.:1.,(q&2)==0?-1.:1.);vec4 m=vec4(0.);vec3 v=vec3(0.);float n=0.;for(int y=0;y<=r;y+=st)for(int x=0;x<=r;x+=st){vec4 c=at(FC+vec2(x,y)*s);m+=c;v+=c.rgb*c.rgb;n++;}m/=n;v=abs(v/n-m.rgb*m.rgb);float t=v.r+v.g+v.b;if(t<bv){bv=t;bm=m;}}vec3 c=un(bm).rgb;o=pre((c-.5)*(1.+uP.y*.3)+.5,bm.a);');
F.poster = sh('vec4 a=at(FC);vec3 c=un(texture(uB,FC/SZ)).rgb;float gx=lm(at(FC+vec2(uP.y,0)).rgb)-lm(at(FC-vec2(uP.y,0)).rgb),gy=lm(at(FC+vec2(0,uP.y)).rgb)-lm(at(FC-vec2(0,uP.y)).rgb);float e=smoothstep(.08,.35,sqrt(gx*gx+gy*gy)*uP.z*2.);c=floor(c*uP.x+.5)/uP.x;o=pre(c*(1.-e),a.a);');
F.sketch = sh('vec4 a=at(FC);float l=lm(un(a).rgb),b=lm(un(texture(uB,FC/SZ)).rgb);float s=clamp(l/max(b,.02),0.,1.);s=pow(s,uP.x);float g=(h1(floor(FC))-.5)*uP.y;vec3 c=vec3(clamp(s+g*(1.-s*.6),0.,1.));o=pre(uP.z>.5?mix(c,un(a).rgb*c+(1.-un(a).rgb)*0.,.0)+(un(a).rgb-l)*.55*(1.-c.r*.3):mix(uC1,vec3(1.),c),a.a);');
F.solar = sh('vec4 a=at(FC);vec3 c=un(a).rgb;o=pre(mix(c,1.-abs(2.*c-1.),uP.x),a.a);');
F.clouds = sh('vec4 a=at(FC);float n=fbm((FC+uO)/uP.x+uP.y*13.7);n=smoothstep(.28,.72,n);vec3 c=mix(uC2,uC1,n);if(uP.z>.5){vec3 b=un(a).rgb;c=abs(b-c);o=pre(c,a.a);}else o=pre(c,1.);');
F.vignette = sh('vec4 a=at(FC);vec2 q=(FC+uO-uQ.xy*.5)/(uQ.xy*.5);float m=min(uQ.x,uQ.y);vec2 k=mix(vec2(1.),uQ.xy/m,uP.z);float r=length(q*mix(vec2(1.),k,1.))/length(mix(vec2(1.),k,1.));float v=smoothstep(uP.y,uP.y+max(.02,uP.w),r*1.4142);vec3 c=un(a).rgb;c=uP.x<0.?c*(1.+uP.x*v):c+(1.-c)*uP.x*v;o=pre(c,a.a);');
F.chroma = sh('vec2 m=SZ*.5+uO,v=(FC-m)/length(SZ*.5);vec2 d=uP.y>.5?v*length(v)*uP.x:uP.zw*uP.x;vec4 r=at(FC+d),g=at(FC),b=at(FC-d);o=vec4(r.r,g.g,b.b,max(g.a,max(r.a,b.a)));o.rgb=min(o.rgb,o.a);');
F.bright = sh('vec4 a=at(FC);vec3 c=un(a).rgb;float l=max(c.r,max(c.g,c.b));o=vec4(c*smoothstep(uP.x,min(1.,uP.x+.25),l)*a.a,a.a);');
F.addon = sh('vec4 a=at(FC),b=texture(uB,FC/SZ);vec3 g=b.rgb*uP.x*mix(vec3(1.),uC1,uP.y);o=vec4(1.-(1.-a.rgb)*(1.-clamp(g,0.,1.)),a.a);o.rgb=min(o.rgb,o.a);');
F.morph = sh('int r=int(uP.x);vec2 d=uP.yz;vec4 m=at(FC);for(int i=1;i<=r;i++){vec4 a=at(FC+d*float(i)),b=at(FC-d*float(i));m=uP.w>.5?max(m,max(a,b)):min(m,min(a,b));}o=m;');
F.tilt = sh('vec2 n=uP.xy;float d=abs(dot(FC-SZ*.5-uO,n)),k=smoothstep(uP.z*.5,uP.z*.5+uP.w,d);vec4 a=at(FC),b=texture(uB,FC/SZ);o=mix(a,b,k);');
F.shhi = sh('vec4 a=at(FC);vec3 c=un(a).rgb;float b=lm(un(texture(uB,FC/SZ)).rgb),l=lm(c);float s=uP.x*pow(1.-b,3.)*1.3,h=uP.y*pow(b,3.)*1.1;float t=l+s*(1.-l)*l*2.2+s*.10*(1.-l)-h*l*(1.-l)*1.6-h*.12*l;vec3 r=l>1e-3?c*(t/l):c+t;float m=lm(r);o=pre(mix(vec3(m),r,1.+uP.z*(s+h)*.5),a.a);');
F.dust = sh('vec4 a=at(FC),b=texture(uB,FC/SZ);vec3 d=abs(a.rgb-b.rgb);o=max(d.r,max(d.g,d.b))>uP.x?b:a;');
F.leak = sh('vec4 a=at(FC);vec2 u=(FC+uO)/uQ.xy;float n=fbm(u*2.2+uP.y*9.)*1.4-.3;float e=pow(max(0.,1.-abs(u.x-uP.z)*1.7),2.2)*(.55+.45*sin(u.y*3.+uP.y*5.));vec3 g=mix(uC1,uC2,clamp(u.y+n*.4,0.,1.))*max(0.,e+n*e)*uP.x;vec3 c=un(a).rgb;o=pre(1.-(1.-c)*(1.-clamp(g,0.,1.)),a.a);');

const blurB = (c, t, s, fs, u) => { const b = c.blur(t, Math.max(.3, s)), o = c.pass(fs, t, { ...u, uB: b }); c.done(b); return o; };
const seed = { key: 'seed', label: '무늬 번호', type: 'range', min: 1, max: 999, def: 1, step: 1, unit: '' };

/** group: 메뉴 분류, spread: 레이어 밖으로 번지는 거리 */
export const FILTERS = {
  gaussian: { group: 'blur', name: '가우시안 흐림', params: [R('radius', '반지름', .1, 250, 5, .1)], spread: p => p.radius * 3, run: (c, t, p) => c.blur(t, p.radius) },
  box: { group: 'blur', name: '상자 흐림', params: [R('radius', '반지름', 1, 120, 10)], spread: p => p.radius, run: (c, t, p) => c.chain(t, [F.box, { uP: [p.radius, 1, 0, 0] }], [F.box, { uP: [p.radius, 0, 1, 0] }]) },
  motion: { group: 'blur', name: '움직임 흐림', params: [A('angle', '각도'), R('distance', '거리', 1, 400, 30)], spread: p => p.distance / 2, run: (c, t, p) => c.pass(F.motion, t, { uP: [p.distance, Math.cos(rad(p.angle)), -Math.sin(rad(p.angle)), 0] }) },
  spin: { group: 'blur', name: '회전 흐림', params: [R('amount', '양', 1, 100, 10, 1, '°'), ...XY], run: (c, t, p) => c.pass(F.spin, t, { uP: [rad(p.amount), 0, 0, 0], uO: c.center(p) }) },
  zoom: { group: 'blur', name: '확대 흐림', params: [P('amount', '양', 20), ...XY], run: (c, t, p) => c.pass(F.zoom, t, { uP: [p.amount / 100, 0, 0, 0], uO: c.center(p) }) },
  lens: { group: 'blur', name: '렌즈 흐림', params: [R('radius', '반지름', 1, 60, 12), P('highlight', '빛망울', 40), R('threshold', '빛망울 기준', 0, 255, 200, 1, '')], spread: p => p.radius, run: (c, t, p) => c.pass(F.lens, t, { uP: [p.radius, p.highlight / 100, p.threshold / 255, 0] }) },
  surface: { group: 'blur', name: '표면 흐림', hint: '윤곽은 남기고 면만 매끈하게', params: [R('radius', '반지름', 1, 60, 8), R('threshold', '한계값', 2, 255, 30, 1, '')], run: (c, t, p) => c.pass(F.surface, t, { uP: [p.radius, p.threshold / 255, 0, 0] }) },
  tilt: { group: 'blur', name: '미니어처 흐림', params: [R('blur', '흐림', 1, 60, 12), A('angle', '각도'), P('focus', '초점 폭', 25), P('fade', '번짐', 25), ...XY], run: (c, t, p) => blurB(c, t, p.blur, F.tilt, { uP: [Math.sin(rad(p.angle)), Math.cos(rad(p.angle)), c.H * p.focus / 100, Math.max(1, c.H * p.fade / 100)], uO: c.center(p) }) },

  unsharp: { group: 'sharp', name: '선명하게', params: [P('amount', '양', 80, 500, 1), R('radius', '반지름', .1, 100, 1.2, .1), R('threshold', '한계값', 0, 255, 0, 1, '')], run: (c, t, p) => blurB(c, t, p.radius, F.sharp, { uP: [p.amount / 100, p.threshold / 255, 0, 0] }) },
  clarity: { group: 'sharp', name: '명료도', params: [P('amount', '양', 40, 100, -100)], run: (c, t, p) => blurB(c, t, Math.max(8, Math.min(c.W, c.H) * .02), F.clarity, { uP: [p.amount / 60, 0, 0, 0] }) },
  dehaze: { group: 'sharp', name: '안개 제거', params: [P('amount', '양', 40, 100, -100)], run: (c, t, p) => blurB(c, t, Math.max(6, Math.min(c.W, c.H) * .02), F.dehaze, { uP: [p.amount / 100, 0, 0, 0] }) },
  highpass: { group: 'sharp', name: '하이 패스', params: [R('radius', '반지름', .1, 250, 3, .1)], run: (c, t, p) => blurB(c, t, p.radius, F.high, {}) },
  shhi: { group: 'sharp', name: '어두운 곳과 밝은 곳', params: [P('shadows', '어두운 곳 밝히기', 35), P('highlights', '밝은 곳 누르기', 0), R('radius', '범위', 1, 200, 30), P('color', '색 보정', 20, 100, -100)], run: (c, t, p) => blurB(c, t, p.radius, F.shhi, { uP: [p.shadows / 100, p.highlights / 100, p.color / 100, 0] }) },

  noise: { group: 'noise', name: '노이즈 추가', params: [P('amount', '양', 10), S('dist', '분포', [['uniform', '고르게'], ['gauss', '가우시안']], 'gauss'), B('mono', '흑백 노이즈', true), seed], run: (c, t, p) => c.pass(F.noise, t, { uP: [p.amount / 100 * c.s, p.dist === 'gauss' ? 1 : 0, p.mono ? 1 : 0, 1], uQ: [p.seed * 7.31, 0, 0, 0] }) },
  grain: { group: 'noise', name: '필름 입자', params: [P('amount', '양', 25), R('size', '입자 크기', 1, 6, 1.6, .1), seed], run: (c, t, p) => c.pass(F.noise, t, { uP: [p.amount / 160 * Math.min(1, p.size), 1, 1, Math.max(1, p.size)], uQ: [p.seed * 3.7, 1, 0, 0] }) },
  denoise: { group: 'noise', name: '노이즈 감소', params: [P('strength', '강도', 40), P('mix', '적용량', 100)], run: (c, t, p) => c.pass(F.denoise, t, { uP: [p.strength / 100, p.mix / 100, 0, 0] }) },
  median: { group: 'noise', name: '중간값', params: [R('radius', '반지름', 1, 12, 2)], run: (c, t, p) => { let s = []; for (let r = p.radius; r >= 1; r = Math.floor(r / 2)) s.push([F.median3, { uP: [r, 0, 0, 0] }]); return c.chain(t, ...s, [F.median3, { uP: [1, 0, 0, 0] }]); } },
  dust: { group: 'noise', name: '먼지와 긁힘', params: [R('radius', '반지름', 1, 12, 3), R('threshold', '한계값', 0, 255, 24, 1, '')], run: (c, t, p) => { const m = FILTERS.median.run(c, t, p), o = c.pass(F.dust, t, { uB: m, uP: [p.threshold / 255, 0, 0, 0] }); c.done(m); return o; } },

  mosaic: { group: 'pixel', name: '모자이크', params: [R('size', '칸 크기', 2, 200, 16)], run: (c, t, p) => c.pass(F.mosaic, t, { uP: [p.size, 0, 0, 0] }) },
  crystal: { group: 'pixel', name: '수정 조각', params: [R('size', '칸 크기', 3, 200, 20), seed], run: (c, t, p) => c.pass(F.crystal, t, { uP: [p.size, 0, 0, 0], uQ: [p.seed, 0, 0, 0] }) },
  halftone: { group: 'pixel', name: '망점', params: [R('size', '점 간격', 3, 60, 8), A('angle', '각도', 45), B('color', '원래 색', true), C('ink', '잉크', '#1f2226'), C('paper', '종이', '#ffffff')], run: (c, t, p) => c.pass(F.halftone, t, { uP: [p.size, rad(p.angle), p.color ? 1 : 0, 0], uC1: hexToRgb(p.ink).map(v => v / 255), uC2: hexToRgb(p.paper).map(v => v / 255) }) },

  twirl: { group: 'warp', name: '비틀기', params: [R('angle', '각도', -720, 720, 90, 1, '°'), P('size', '범위', 100), ...XY], run: (c, t, p) => c.pass(F.twirl, t, { uP: [rad(p.angle), Math.min(c.W, c.H) / 2 * p.size / 100, 0, 0], uO: c.center(p) }) },
  bulge: { group: 'warp', name: '볼록·오목', params: [P('amount', '양', 50, 100, -100), P('size', '범위', 100), ...XY], run: (c, t, p) => c.pass(F.bulge, t, { uP: [p.amount / 100, Math.min(c.W, c.H) / 2 * p.size / 100, 0, 0], uO: c.center(p) }) },
  ripple: { group: 'warp', name: '물결', params: [R('amount', '높이', 0, 100, 8), R('length', '파장', 4, 600, 60)], run: (c, t, p) => c.pass(F.ripple, t, { uP: [p.amount, p.length, 0, 0] }) },
  polar: { group: 'warp', name: '극좌표', params: [S('dir', '방향', [['to', '직교 → 극'], ['from', '극 → 직교']], 'to')], run: (c, t, p) => c.pass(F.polar, t, { uP: [p.dir === 'to' ? 0 : 1, 0, 0, 0] }) },
  barrel: { group: 'warp', name: '렌즈 왜곡 보정', params: [P('amount', '양', 0, 100, -100)], run: (c, t, p) => c.pass(F.barrel, t, { uP: [p.amount / 200, 1, 0, 0], uO: c.center() }) },
  offset: { group: 'warp', name: '밀기', params: [R('x', '가로', -4000, 4000, 100), R('y', '세로', -4000, 4000, 100), B('wrap', '반대쪽에서 이어지게', true)], run: (c, t, p) => c.pass(F.shift, t, { uP: [p.x, p.y, p.wrap ? 1 : 0, 0] }) },

  emboss: { group: 'style', name: '엠보스', params: [A('angle', '각도', 135), R('height', '높이', 1, 20, 2), P('amount', '양', 100, 500, 1), B('color', '색 유지')], run: (c, t, p) => c.pass(F.emboss, t, { uP: [p.height, Math.cos(rad(p.angle)), -Math.sin(rad(p.angle)), p.amount / 100], uQ: [p.color ? 1 : 0, 0, 0, 0] }) },
  edges: { group: 'style', name: '윤곽 찾기', params: [R('width', '두께', .5, 8, 1, .1), P('amount', '세기', 100, 400, 10), B('mono', '흑백'), B('invert', '밝은 바탕', true)], run: (c, t, p) => c.pass(F.edges, t, { uP: [p.width, p.amount / 100, p.mono ? 1 : 0, p.invert ? 1 : 0] }) },
  oil: { group: 'style', name: '유화', params: [R('radius', '붓 크기', 1, 24, 5), P('contrast', '대비', 30)], run: (c, t, p) => c.pass(F.oil, t, { uP: [p.radius, p.contrast / 100, 0, 0] }) },
  poster: { group: 'style', name: '포스터 윤곽', params: [R('levels', '색 단계', 2, 16, 6, 1, ''), R('width', '선 두께', .5, 6, 1.2, .1), P('edge', '선 세기', 45, 200)], run: (c, t, p) => blurB(c, t, 1, F.poster, { uP: [p.levels - 1, p.width, p.edge / 100, 0] }) },
  sketch: { group: 'style', name: '연필 스케치', params: [R('radius', '선 굵기', 1, 60, 8), P('dark', '진하기', 60), P('grain', '종이 결', 15), B('color', '색연필'), C('ink', '연필 색', '#26282c')], run: (c, t, p) => blurB(c, t, p.radius, F.sketch, { uP: [1 + p.dark / 14, p.grain / 100, p.color ? 1 : 0, 0], uC1: hexToRgb(p.ink).map(v => v / 255) }) },
  solarize: { group: 'style', name: '솔라리제이션', params: [P('amount', '양', 100)], run: (c, t, p) => c.pass(F.solar, t, { uP: [p.amount / 100, 0, 0, 0] }) },

  vignette: { group: 'light', name: '가장자리 어둡게', params: [P('amount', '양', -45, 100, -100), P('mid', '시작 위치', 45), P('round', '둥글기', 0), P('feather', '번짐', 60)], run: (c, t, p) => c.pass(F.vignette, t, { uP: [p.amount / 100, p.mid / 100, p.round / 100, p.feather / 100 * 1.2], uQ: [c.W, c.H, 0, 0], uO: [c.x, c.y] }) },
  bloom: { group: 'light', name: '빛 번짐', params: [P('amount', '양', 60, 200), R('radius', '반지름', 1, 200, 30), R('threshold', '밝기 기준', 0, 255, 170, 1, ''), C('tint', '빛 색', '#ffffff')], run: (c, t, p) => { const a = c.pass(F.bright, t, { uP: [p.threshold / 255, 0, 0, 0] }), b = c.blur(a, p.radius), o = c.pass(F.addon, t, { uB: b, uP: [p.amount / 100, 1, 0, 0], uC1: hexToRgb(p.tint).map(v => v / 255) }); c.done(a, b); return o; } },
  chroma: { group: 'light', name: '색수차', params: [R('amount', '양', 0, 60, 5, .5), S('kind', '방식', [['lens', '가장자리로 갈수록'], ['shift', '한 방향']], 'lens'), A('angle', '각도')], run: (c, t, p) => c.pass(F.chroma, t, { uP: [p.amount, p.kind === 'lens' ? 1 : 0, Math.cos(rad(p.angle)), -Math.sin(rad(p.angle))], uO: c.center() }) },
  leak: { group: 'light', name: '빛샘', params: [P('amount', '양', 70), P('pos', '위치', 90), C('c1', '색 1', '#ff8a5c'), C('c2', '색 2', '#ffd27a'), seed], run: (c, t, p) => c.pass(F.leak, t, { uP: [p.amount / 100, p.seed, p.pos / 100, 0], uQ: [c.W, c.H, 0, 0], uO: [c.x, c.y], uC1: hexToRgb(p.c1).map(v => v / 255), uC2: hexToRgb(p.c2).map(v => v / 255) }) },
  clouds: { group: 'light', name: '구름 만들기', fills: true, params: [R('scale', '크기', 10, 2000, 300), S('mode', '방식', [['fill', '새로 채우기'], ['diff', '원본과 차이']], 'fill'), C('c1', '밝은 색', '#ffffff'), C('c2', '어두운 색', '#5b7fae'), seed], run: (c, t, p) => c.pass(F.clouds, t, { uP: [p.scale, p.seed, p.mode === 'diff' ? 1 : 0, 0], uO: [c.x, c.y], uC1: hexToRgb(p.c1).map(v => v / 255), uC2: hexToRgb(p.c2).map(v => v / 255) }) },

  maximum: { group: 'other', name: '밝은 영역 넓히기', params: [R('radius', '반지름', 1, 100, 3)], spread: p => p.radius, run: (c, t, p) => c.chain(t, [F.morph, { uP: [p.radius, 1, 0, 1] }], [F.morph, { uP: [p.radius, 0, 1, 1] }]) },
  minimum: { group: 'other', name: '어두운 영역 넓히기', params: [R('radius', '반지름', 1, 100, 3)], run: (c, t, p) => c.chain(t, [F.morph, { uP: [p.radius, 1, 0, 0] }], [F.morph, { uP: [p.radius, 0, 1, 0] }]) },
};
export const FILTER_GROUPS = [['blur', '흐림'], ['sharp', '선명도와 디테일'], ['noise', '노이즈'], ['pixel', '픽셀 무늬'], ['warp', '왜곡'], ['style', '그림풍'], ['light', '빛'], ['other', '기타']];
export const filterDefaults = id => Object.fromEntries(FILTERS[id].params.map(p => [p.key, structuredClone(p.def)]));
