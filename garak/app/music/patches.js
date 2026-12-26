// 라이브러리: 바로 쓰는 소리(악기 + 효과). 이름과 조합은 모두 가락에서 만들었다.
// 실제 악기 소리는 GeneralUser GS 사운드폰트의 bank:번호로 고른다.

import { INST } from '../engine/inst.js';
import { FX, defaults } from '../engine/fx.js';

/** "comp:thr=-18,ratio=3; reverb:mix=12" → [{type, p}] */
export const parseFx = s => !s ? [] : s.split(';').map(x => { const [t, v = ''] = x.trim().split(':'), type = t.trim(), D = FX[type].params, p = {}; for (const kv of v.split(',').filter(Boolean)) { const [k, y] = kv.split('=').map(q => q.trim()), d = D.find(e => e.k === k); if (!d) throw new Error(`효과 ${type}에 ${k} 값이 없습니다`); p[k] = d.t === 'bool' ? y === '1' : d.t ? y : +y; } return { type, p }; });
const P = (type, s = '') => { const D = INST[type].params, p = {}; for (const kv of s.split(',').filter(Boolean)) { const [k, y] = kv.split('=').map(q => q.trim()), d = D.find(e => e.k === k); if (!d) throw new Error(`악기 ${type}에 ${k} 값이 없습니다`); p[k] = d.t === 'bool' ? y === '1' : d.t && d.t !== 'hidden' ? y : +y; } return p; };

const L = [], sf = (cat, icon, list) => list.trim().split('\n').forEach(l => { const [name, at, fx, prm] = l.split('|').map(x => x.trim()), [bank, prog] = at.split(':').map(Number); L.push({ name, cat, icon, inst: { type: 'sf', p: { bank, prog, ...P('sf', prm) } }, fx: parseFx(fx), drum: bank >= 120 }); });
const sy = (cat, icon, type, list) => list.trim().split('\n').forEach(l => { const [name, prm, fx] = l.split('|').map(x => x.trim()); L.push({ name, cat, icon, inst: { type, p: P(type, prm) }, fx: parseFx(fx), drum: type === 'drums' }); });

sf('피아노', 'piano', `
스튜디오 그랜드 | 0:0 | eq:on1=1,f1=32; comp:thr=-20,ratio=2; reverb:type=room,decay=1.1,mix=12 | cut=16000
밝은 그랜드 | 0:1 | reverb:type=hall,decay=1.8,mix=12
부드러운 펠트 피아노 | 0:0 | eq:on7=1,g7=-9,f7=3200; drive:type=tape,drive=5; reverb:type=chamber,decay=2.4,mix=20 | cut=2600,vel=70
로파이 피아노 | 0:0 | drive:type=crush,drive=6,tone=5200,mix=35; chorus:speed=.5,depth=30,mix=40; eq:on1=1,f1=140,on8=1,f8=5200 | cut=6000
일렉트릭 그랜드 | 0:2 | chorus:speed=.6,depth=25,mix=35
선술집 피아노 | 0:3 | reverb:type=room,decay=.7,mix=14
피아노와 현 | 11:1 | reverb:type=hall,decay=2.6,mix=16
벨 피아노 | 12:0 | delay:rate=0.75,mix=14; reverb:mix=18
하프시코드 | 0:6 | reverb:type=chamber,decay=1.6,mix=16`);
sf('일렉트릭 피아노', 'keys', `
빈티지 틴 | 0:4 | drive:type=tube,drive=6; trem:pan=1,depth=35,sync=0,hz=4.6; reverb:type=room,mix=10
코러스 틴 | 8:4 | reverb:type=plate,mix=12
디지털 벨 EP | 0:5 | chorus:speed=.7,depth=30,mix=40; reverb:type=plate,mix=16
틴과 디지털 | 11:4 | reverb:type=hall,mix=14
클라비 | 0:7 | drive:type=tube,drive=8; autofilter:type=bp,depth=0,follow=45,freq=700,res=45,mix=60`);
sf('오르간과 건반', 'organ', `
교회 파이프 | 0:19 | reverb:type=hall,decay=5,mix=30
리드 오르간 | 0:20 | reverb:type=chamber,mix=14
아코디언 | 0:21 | reverb:type=room,mix=10
반도네온 | 0:23 | reverb:type=room,mix=14
하모니카 | 0:22 | delay:rate=0.5,mix=10; reverb:type=plate,mix=12`);
sf('종과 건반 타악', 'mallet', `
글로켄슈필 | 0:9 | reverb:type=hall,mix=20
첼레스타 | 0:8 | reverb:type=hall,mix=18
오르골 | 0:10 | reverb:type=chamber,decay=2.4,mix=22
비브라폰 | 0:11 | reverb:type=plate,mix=16
마림바 | 0:12 | reverb:type=room,mix=12
실로폰 | 0:13 | reverb:type=room,mix=14
칼림바 | 0:108 | delay:rate=0.75,mix=16; reverb:mix=16
스틸 드럼 | 0:114 | reverb:type=plate,mix=14
튜블러 벨 | 0:14 | reverb:type=hall,decay=4,mix=24`);
sf('기타', 'guitar', `
나일론 기타 | 0:24 | comp:thr=-22,ratio=2.5; reverb:type=room,mix=12
스틸 기타 | 0:25 | comp:thr=-22,ratio=3; eq:on7=1,g7=2.5,f7=8000; reverb:type=plate,mix=10
열두 줄 기타 | 8:25 | reverb:type=plate,mix=14
재즈 기타 | 0:26 | reverb:type=room,mix=14
클린 일렉 | 0:27 | amp:model=clean,gain=30; chorus:speed=.5,depth=25,mix=35; reverb:type=plate,mix=14
크런치 일렉 | 0:27 | amp:model=crunch,gain=55; reverb:type=room,mix=8
펑크 기타 | 8:28 | comp:thr=-24,ratio=5; phaser:speed=.3,mix=45
뮤트 기타 | 0:28 | delay:rate=0.75,mix=18
디스토션 기타 | 0:30 | eq:on1=1,f1=90; reverb:type=room,mix=8
우쿨렐레 | 8:24 | reverb:type=room,mix=12
만돌린 | 16:25 | reverb:type=room,mix=12
밴조 | 0:105 | reverb:type=room,mix=10`);
sf('베이스', 'bass', `
핑거 베이스 | 0:33 | comp:thr=-22,ratio=4,attack=18; amp:model=bass,gain=25
피크 베이스 | 0:34 | comp:thr=-22,ratio=4; drive:type=tube,drive=6
업라이트 베이스 | 0:32 | comp:thr=-20,ratio=3; reverb:type=room,mix=6
프렛리스 베이스 | 0:35 | chorus:speed=.4,depth=20,mix=25
슬랩 베이스 | 0:36 | comp:thr=-22,ratio=5,attack=8; eq:on7=1,g7=3,f7=6000`);
sf('현악', 'strings', `
현악 합주 | 0:48 | reverb:type=hall,decay=2.8,mix=18
느린 현악 | 0:49 | reverb:type=hall,decay=3.2,mix=20 | atk=.15,rel=.4
피치카토 | 0:45 | reverb:type=hall,decay=2.4,mix=18
트레몰로 현 | 0:44 | reverb:type=hall,decay=2.8,mix=18
바이올린 독주 | 0:40 | reverb:type=hall,decay=2.2,mix=18
비올라 독주 | 0:41 | reverb:type=hall,decay=2.2,mix=18
첼로 독주 | 0:42 | reverb:type=hall,decay=2.2,mix=18
하프 | 0:46 | reverb:type=hall,decay=2.8,mix=20
큰 관현악 | 12:48 | reverb:type=hall,decay=3,mix=18
관현악 히트 | 0:55 | reverb:type=hall,mix=14`);
sf('관악', 'wind', `
브라스 섹션 | 0:61 | comp:thr=-18,ratio=2.5; reverb:type=chamber,mix=12
트럼펫 | 0:56 | reverb:type=chamber,mix=14
뮤트 트럼펫 | 0:59 | reverb:type=room,mix=16
트롬본 | 0:57 | reverb:type=chamber,mix=14
프렌치 호른 | 0:60 | reverb:type=hall,mix=18
알토 색소폰 | 0:65 | delay:rate=0.75,mix=8; reverb:type=plate,mix=14
테너 색소폰 | 0:66 | reverb:type=plate,mix=14
소프라노 색소폰 | 0:64 | reverb:type=plate,mix=16
플루트 | 0:73 | reverb:type=hall,mix=16
클라리넷 | 0:71 | reverb:type=hall,mix=14
오보에 | 0:68 | reverb:type=hall,mix=16
팬플루트 | 0:75 | delay:rate=0.75,mix=14; reverb:type=hall,mix=18
휘파람 | 0:78 | reverb:type=plate,mix=18`);
sf('목소리', 'voice', `
합창 | 0:52 | reverb:type=hall,decay=3.4,mix=22
우 코러스 | 0:53 | chorus:mix=35; reverb:type=hall,mix=18
신스 보이스 | 0:54 | chorus:mix=40; reverb:type=hall,mix=18`);
sf('세계 악기', 'world', `
고토(일본 현) | 0:107 | reverb:type=room,mix=14
샤미센 | 0:106 | reverb:type=room,mix=12
시타르 | 0:104 | reverb:type=chamber,mix=16
샤쿠하치 | 0:77 | reverb:type=hall,mix=20
틴 휘슬 | 24:75 | reverb:type=hall,mix=16
백파이프 | 0:109 | reverb:type=room,mix=10
덜시머 | 0:15 | reverb:type=chamber,mix=14
태고 | 0:116 | reverb:type=hall,mix=16`);
sf('드럼 키트', 'drums', `
스튜디오 키트 | 128:0 | comp:mode=bus,thr=-16,ratio=2.5; reverb:type=room,decay=.6,mix=7
단단한 팝 키트 | 128:1 | comp:mode=fet,thr=-18,ratio=4,mix=60; eq:on2=1,g2=2.5,f2=70,on7=1,g7=2,f7=9000; reverb:type=room,decay=.5,mix=6
룸 키트 | 128:8 | comp:mode=bus,thr=-18,ratio=3; reverb:type=room,decay=.9,mix=14
파워 록 키트 | 128:16 | comp:mode=fet,thr=-20,ratio=5; drive:type=tape,drive=5; reverb:type=room,decay=.8,mix=9
재즈 키트 | 128:32 | reverb:type=room,decay=.8,mix=12
브러시 키트 | 128:40 | reverb:type=room,decay=.9,mix=14
로파이 키트 | 128:0 | drive:type=crush,drive=8,tone=4200,mix=45; eq:on1=1,f1=60,on8=1,f8=6500; comp:mode=fet,thr=-22,ratio=5 | tune=-2
관현악 타악 | 128:48 | reverb:type=hall,decay=3,mix=18`);
sf('전자 드럼', 'drums', `
808·909 샘플 | 128:25 | comp:mode=bus,thr=-14,ratio=2
일렉트로닉 키트 | 128:24 | comp:mode=bus,thr=-14,ratio=2
댄스 키트 | 128:26 | comp:mode=fet,thr=-16,ratio=3,mix=70`);
sy('전자 드럼', 'drums', 'drums', `
딥 808 | kpitch=42,kdec=1.1,kpunch=35,kclick=12,spitch=175,sdec=.25,snap=45,hdec=.05,metal=70 | comp:mode=bus,thr=-14,ratio=2
펀치 909 | kpitch=50,kdec=.4,kpunch=75,kclick=55,kdrive=30,spitch=195,sdec=.32,snap=70,hdec=.06,metal=55,hbright=55 | comp:mode=bus,thr=-14,ratio=2.5
트랩 킷 | kpitch=38,kdec=1.5,kpunch=40,kclick=25,kdrive=45,spitch=210,sdec=.2,snap=75,hdec=.035,odec=.3,metal=45,hbright=70 | limiter:gain=2
하우스 킷 | kpitch=49,kdec=.34,kpunch=60,kclick=35,kdrive=20,spitch=180,sdec=.24,snap=60,hdec=.055,odec=.35,metal=65 | reverb:type=room,decay=.5,mix=5
미니멀 킷 | kpitch=46,kdec=.24,kpunch=45,kclick=20,spitch=230,sdec=.1,snap=35,hdec=.025,odec=.18,metal=35,hbright=60,vs=-5 | reverb:type=room,decay=.4,mix=8
80년대 머신 | kpitch=54,kdec=.28,kpunch=50,kclick=45,spitch=190,sdec=.4,snap=80,hdec=.08,metal=30,tdec=.7 | reverb:type=plate,decay=1.2,mix=10; gate:thr=-34,hold=140,release=60`);
sy('신스 베이스', 'bass', 'synth', `
서브 베이스 | w1=sine,mix=0,sub=0,cut=900,fenv=0,res=0,a=.006,d=.4,s=100,r=.08,mode=mono,glide=.03,uni=1 | comp:thr=-18,ratio=3; drive:type=tape,drive=4
808 베이스 | w1=sine,mix=0,cut=2400,fenv=0,res=0,a=.002,d=2.2,s=0,r=.3,penv=9,fd=.04,fs=0,drive=35,mode=mono,glide=.06 | drive:type=over,drive=8,mix=40
톱니 베이스 | w1=saw,w2=saw,oct2=0,fine2=9,mix=45,sub=35,cut=420,res=22,fenv=45,fd=.28,fs=15,a=.003,d=.5,s=70,r=.08,mode=mono,glide=0 | comp:thr=-18,ratio=4
애시드 | w1=saw,mix=0,cut=260,res=78,fenv=62,fd=.2,fs=0,a=.002,d=.3,s=55,r=.05,mode=mono,glide=.05,drive=40 | drive:type=over,drive=10; delay:rate=0.75,mix=10
리스 베이스 | w1=saw,w2=saw,fine1=-14,fine2=14,mix=50,cut=700,res=10,fenv=0,lcut=25,lhz=.3,a=.01,s=100,r=.12,mode=mono,uni=3,det=30 | chorus:speed=.3,mix=30; comp:thr=-18,ratio=4
FM 플럭 베이스 | w1=sine,w2=sine,oct2=1,mix=0,fm=38,cut=5000,fenv=20,a=.002,d=.35,s=35,r=.08,mode=mono,sub=30 | comp:thr=-18,ratio=4
고무 베이스 | w1=square,mix=0,pw=38,sub=45,cut=300,res=35,fenv=50,fd=.14,fs=0,d=.3,s=50,r=.07,mode=mono | `);
sy('신스 리드', 'lead', 'synth', `
슈퍼 톱니 리드 | w1=saw,w2=saw,oct2=1,mix=25,uni=7,det=26,spread=90,cut=9000,res=8,fenv=10,a=.004,s=90,r=.25 | delay:rate=0.75,mix=20; reverb:type=hall,mix=16
네모 리드 | w1=square,w2=square,oct2=-1,mix=25,cut=5200,res=12,mode=mono,glide=.05,s=90,r=.15,lpitch=12,lfade=.4 | delay:rate=0.5,mix=18; reverb:type=plate,mix=12
미끄러지는 리드 | w1=saw,mix=0,cut=3800,res=25,fenv=30,mode=mono,glide=.12,s=85,r=.2,lpitch=16,lfade=.5,lhz=5.4 | drive:type=tube,drive=6; delay:rate=0.75,mix=20
플루트 신스 | w1=tri,w2=sine,oct2=1,mix=20,noise=6,cut=3000,a=.04,s=85,r=.2,lpitch=10,lfade=.6 | reverb:type=hall,mix=20
8비트 리드 | w1=square,mix=0,pw=25,cut=14000,fenv=0,a=.001,d=.2,s=70,r=.04,lpitch=8 |
휘파람 리드 | w1=sine,mix=0,noise=3,cut=6000,mode=mono,glide=.09,a=.03,s=95,r=.15,lpitch=18,lfade=.3 | delay:rate=0.75,mix=16; reverb:type=hall,mix=22
싱크 리드 | w1=saw,w2=square,oct2=1,semi2=7,mix=40,fm=22,cut=6000,fenv=30,mode=mono,glide=.03,drive=30 | delay:rate=0.5,mix=14`);
sy('신스 패드', 'pad', 'synth', `
따뜻한 패드 | w1=saw,w2=saw,fine2=11,mix=50,uni=3,det=22,spread=80,cut=1100,res=8,fenv=12,a=.7,d=1.5,s=85,r=1.6,lcut=8,lhz=.18 | chorus:speed=.3,mix=40; reverb:type=hall,decay=4,mix=28
유리 패드 | w1=glass,w2=sine,oct2=1,mix=35,uni=3,det=14,spread=90,cut=6000,fenv=0,a=.5,d=1.2,s=80,r=2 | reverb:type=space,decay=6,mix=32
넓은 톱니 패드 | w1=saw,w2=saw,oct2=1,mix=30,uni=7,det=32,spread=100,cut=2400,res=6,a=.45,s=90,r=1.4 | reverb:type=hall,decay=4.5,mix=26
어두운 바닥 | w1=tri,w2=saw,oct2=-1,mix=35,uni=3,det=20,cut=420,res=20,lcut=22,lhz=.09,a=1.6,s=90,r=2.6 | reverb:type=space,decay=8,mix=35
숨 쉬는 목소리 | w1=vox,w2=vox,fine2=8,mix=50,uni=3,det=16,spread=80,noise=5,cut=2600,a=.4,s=85,r=1.2 | chorus:mix=40; reverb:type=hall,decay=3.8,mix=28
움직이는 패드 | w1=square,w2=saw,mix=45,pw=40,lpw=60,lhz=.25,uni=2,det=16,cut=1800,res=18,a=.5,s=85,r=1.5 | phaser:speed=.12,mix=60; reverb:type=hall,decay=4,mix=25
영화 배경 | w1=saw,w2=glass,oct2=1,mix=40,uni=5,det=24,spread=100,cut=900,fenv=30,fa=2.5,fd=3,fs=60,a=1.2,s=90,r=3 | delay:rate=1.5,mix=18; reverb:type=space,decay=9,mix=38`);
sy('신스 건반과 플럭', 'keys', 'synth', `
짧은 플럭 | w1=saw,w2=square,mix=30,cut=700,res=22,fenv=58,fd=.16,fs=0,a=.002,d=.3,s=0,r=.2 | delay:rate=0.75,ping=1,mix=24; reverb:type=hall,mix=18
댄스 코드 | w1=saw,w2=saw,oct2=1,mix=35,uni=5,det=22,spread=85,cut=3200,res=10,fenv=25,fd=.3,fs=10,a=.002,d=.4,s=30,r=.2 | comp:thr=-18,ratio=4; reverb:type=plate,mix=16
폴리 신스 | w1=saw,w2=saw,fine2=10,mix=50,cut=2200,res=14,fenv=22,fd=.6,fs=35,a=.006,d=1,s=65,r=.35 | chorus:speed=.5,mix=45; reverb:type=hall,mix=14
신스 브라스 | w1=saw,w2=saw,fine2=8,mix=50,cut=800,res=8,fenv=38,fa=.05,fd=.6,fs=45,a=.03,s=85,r=.2 | chorus:mix=30; reverb:type=chamber,mix=14
부드러운 사인 건반 | w1=sine,w2=tri,oct2=1,mix=20,cut=5000,fenv=0,a=.004,d=1.4,s=20,r=.35 | trem:pan=1,depth=30,sync=0,hz=3.2; reverb:type=plate,mix=16
스텝 신스 | w1=saw,w2=square,oct2=-1,mix=40,cut=1800,res=30,fenv=20,a=.004,s=85,r=.15 | step:mode=gate,rate=0.25; delay:rate=0.75,mix=18`);
sy('FM 건반', 'keys', 'fm', `
크리스털 EP | algo=a,r1=1,l1=90,d1=3,r2=14,l2=26,d2=.5,r3=1,l3=70,d3=4,r4=1,l4=42,d4=2.4,rel=.35 | chorus:speed=.6,mix=40; reverb:type=plate,mix=16
FM 벨 | algo=a,r1=1,l1=85,d1=5,r2=3.5,l2=55,d2=3.5,r3=2,l3=45,d3=3.4,r4=7.07,l4=40,d4=1.6,rel=2.4 | reverb:type=hall,decay=4,mix=26
FM 마림바 | algo=a,r1=1,l1=95,d1=.7,r2=4,l2=45,d2=.08,r3=1,l3=30,d3=.5,r4=9.2,l4=30,d4=.04,rel=.25 | reverb:type=room,mix=16
FM 브라스 | algo=c,r1=1,l1=95,a1=.05,d1=4,s1=80,r2=1,l2=55,a2=.07,d2=1.2,s2=60,r3=1,l3=30,a3=.09,s3=50,r4=2,l4=12,s4=40,fb=40,rel=.18 | reverb:type=chamber,mix=14
금속 텍스처 | algo=b,r1=1,l1=85,d1=8,r2=1.41,l2=50,d2=6,s2=30,r3=2.76,l3=45,d3=4,r4=5.4,l4=30,d4=2,rel=2 | delay:rate=0.75,mix=20; reverb:type=space,decay=6,mix=32`);
sy('오르간과 건반', 'organ', 'organ', `
재즈 드로바 오르간 | b0=8,b1=8,b2=8,b3=0,b4=0,b5=0,b6=0,b7=0,b8=0,perc=60,click=35 | rotary:fast=0,drive=20; reverb:type=room,mix=8
가스펠 오르간 | b0=8,b1=8,b2=8,b3=6,b4=4,b5=4,b6=2,b7=2,b8=6,perc=0,click=30 | rotary:fast=1,drive=35; reverb:type=chamber,mix=12
록 오르간 | b0=8,b1=8,b2=8,b3=8,b4=0,b5=0,b6=0,b7=0,b8=0,perc=20,click=50 | drive:type=over,drive=14; rotary:fast=1,drive=40`);
sy('기타', 'guitar', 'pluck', `
모델 어쿠스틱 | decay=4,bright=62,damp=36,pick=13,body=175,bodyg=6 | comp:thr=-20,ratio=2.5; reverb:type=room,mix=12
모델 하프 | decay=6,bright=45,damp=28,pick=30,body=260,bodyg=3,rel=1.4 | reverb:type=hall,decay=3,mix=22
따뜻한 로파이 줄 | decay=1.6,bright=30,damp=65,pick=20,body=220,bodyg=7 | drive:type=tape,drive=10; reverb:type=room,mix=16`);
/** 오디오 트랙에 거는 묶음 */
const au = (name, fx) => L.push({ name, cat: '녹음한 소리', icon: 'mic', audio: true, fx: parseFx(fx) });
au('자연스러운 보컬', 'eq:on1=1,f1=85,on4=1,g4=-2,f4=320,on6=1,g6=2,f6=4200,on7=1,g7=2,f7=10000; comp:mode=opto,thr=-22,ratio=3,attack=12,release=140,makeup=3; deess:thr=-34; reverb:type=plate,decay=1.6,mix=12');
au('앞으로 나오는 보컬', 'eq:on1=1,f1=100,on6=1,g6=3,f6=3800,on7=1,g7=3,f7=11000; comp:mode=fet,thr=-24,ratio=5,attack=5,release=80,makeup=5; deess:thr=-32,max=12; delay:rate=0.5,mix=10,duck=60; reverb:type=plate,decay=1.2,mix=9');
au('음정 맞춘 보컬', 'tune:speed=20; eq:on1=1,f1=95,on7=1,g7=3,f7=10000; comp:mode=fet,thr=-22,ratio=4,makeup=4; delay:rate=0.75,mix=12,duck=50; reverb:type=plate,mix=12');
au('강한 오토튠', 'tune:speed=0; comp:mode=fet,thr=-22,ratio=5,makeup=4; delay:rate=0.5,ping=1,mix=16; reverb:type=hall,mix=12');
au('전화기 보컬', 'eq:on1=1,f1=420,on8=1,f8=3200; drive:type=over,drive=12; comp:thr=-20,ratio=6,makeup=3');
au('꿈결 보컬', 'eq:on1=1,f1=140; comp:mode=opto,thr=-24,ratio=3,makeup=3; chorus:mix=35; delay:rate=0.75,ping=1,mix=24; reverb:type=space,decay=5,mix=32');
au('말소리(팟캐스트)', 'eq:on1=1,f1=80,on3=1,g3=-2,f3=260,on6=1,g6=2,f6=3500; gate:thr=-50,range=18,release=250; comp:mode=opto,thr=-24,ratio=4,makeup=6; deess:thr=-34; limiter:ceil=-1.5');
au('통기타 녹음', 'eq:on1=1,f1=75,on3=1,g3=-3,f3=210,on7=1,g7=2.5,f7=9000; comp:thr=-20,ratio=2.5,attack=20,makeup=2; reverb:type=room,mix=10');
au('일렉 기타 클린', 'amp:model=clean,gain=35; chorus:mix=30; reverb:type=plate,mix=14');
au('일렉 기타 크런치', 'gate:thr=-55; amp:model=crunch,gain=60; reverb:type=room,mix=8');
au('일렉 기타 리드', 'gate:thr=-52; amp:model=lead,gain=72; delay:rate=0.75,mix=20; reverb:type=hall,mix=12');
au('베이스 직결', 'comp:mode=fet,thr=-22,ratio=5,makeup=4; amp:model=bass,gain=35; eq:on1=1,f1=35');
/** 마스터에 거는 묶음 */
const ms = (name, fx) => L.push({ name, cat: '마스터', icon: 'master', master: true, fx: parseFx(fx) });
ms('투명한 마스터', 'eq:on1=1,f1=25,on7=1,g7=1,f7=10000; comp:mode=bus,thr=-16,ratio=1.8,attack=30,release=200; limiter:gain=3,ceil=-1');
ms('큰 소리 마스터', 'eq:on1=1,f1=28,on2=1,g2=1.5,f2=80,on7=1,g7=2,f7=10000; multi; comp:mode=bus,thr=-18,ratio=2.5; limiter:gain=7,ceil=-1');
ms('따뜻한 테이프 마스터', 'drive:type=tape,drive=5,out=-2; eq:on2=1,g2=1.5,f2=90,on7=1,g7=-1.5,f7=9000; comp:mode=bus,thr=-16,ratio=2; limiter:gain=3,ceil=-1');
ms('로파이 마스터', 'eq:on1=1,f1=45,on8=1,f8=9000; drive:type=tape,drive=10,out=-4; chorus:speed=.3,depth=12,mix=18; comp:mode=bus,thr=-20,ratio=3; limiter:gain=3,ceil=-1.5');

/** 서로 비슷한 크기로 들리게 맞춘 값(dB). 같은 음을 넣고 LUFS로 재서 정했다 */
const TRIM = {'스튜디오 그랜드': -1, '일렉트릭 그랜드': 2, '하프시코드': 3, '아코디언': 3, '실로폰': 4, '나일론 기타': -2, '클린 일렉': 4, '디스토션 기타': -3, '핑거 베이스': -2, '트레몰로 현': 4, '하프': -4, '합창': 2, '샤미센': 4, '백파이프': -2, '단단한 팝 키트': 4, '브러시 키트': 9, '일렉트로닉 키트': 2, '트랩 킷': -7, '서브 베이스': -5, '네모 리드': -6, '휘파람 리드': -3, '영화 배경': 4, 'FM 벨': -3, '재즈 드로바 오르간': -5, '모델 하프': 2, '빈티지 틴': 2, '클라비': 6, '오르골': -4, '스틸 기타': 2, '크런치 일렉': -4, '피크 베이스': -2, '뮤트 트럼펫': 5, '시타르': -2, '덜시머': 3, '룸 키트': 2, '로파이 키트': 4, '댄스 키트': 4, '하우스 킷': -2, 'FM 플럭 베이스': -3, '미끄러지는 리드': -4, '어두운 바닥': 6, '짧은 플럭': 3, 'FM 마림바': 2, '가스펠 오르간': -10, '따뜻한 로파이 줄': -2, '부드러운 펠트 피아노': -3, '코러스 틴': 6, '교회 파이프': 3, '하모니카': 2, '열두 줄 기타': 6, '만돌린': 2, '업라이트 베이스': -2, '느린 현악': 5, '관현악 히트': -3, '신스 보이스': 3, '샤쿠하치': -3, '태고': -2, '파워 록 키트': -1, '관현악 타악': 4, '딥 808': -3, '톱니 베이스': -2, '고무 베이스': -3, '따뜻한 패드': 4, '숨 쉬는 목소리': 2, '스텝 신스': -2, 'FM 브라스': -4, '록 오르간': -12, '로파이 피아노': 2, '디지털 벨 EP': 3, '튜블러 벨': -1, '뮤트 기타': 6, '프렛리스 베이스': -3, '브라스 섹션': -3, '프렌치 호른': 4, '플루트': -2, '휘파람': -7, '스튜디오 키트': 2, '재즈 키트': 7, '808·909 샘플': 5, '펀치 909': -4, '80년대 머신': -2, '애시드': -3, '8비트 리드': -3, '유리 패드': -2, '움직이는 패드': 2, '금속 텍스처': -5};
for (const p of L) if (p.inst && TRIM[p.name]) p.inst.p.vol = (p.inst.p.vol || 0) + TRIM[p.name];
export const PATCHES = L; export const PCATS = [...new Set(L.map(p => p.cat))];
export const patch = name => L.find(p => p.name === name);
/** 악기 설정을 빠진 값까지 채운다 */
export const fullInst = i => ({ type: i.type, p: { ...defaults(INST[i.type].params), ...i.p } });
export const fullFx = f => ({ type: f.type, p: { ...defaults(FX[f.type].params), ...f.p } });
