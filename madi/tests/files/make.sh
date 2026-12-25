#!/bin/bash
# 색 시험에 쓰는 작은 영상을 만든다(ffmpeg, python3). 결과는 이 폴더에 함께 올려 두었으므로 평소에는 돌릴 일이 없다.
#   sdr10  네 가지 색 #5a78d0 #d06a5a #4aa386 #808080을 두 줄 두 칸에(10비트)
#   hlg pq 윗줄은 신호 0, .25, .5, .65, .75, .85, .95, 1의 회색, 아랫줄은 색 여덟 가지(app.test.cjs의 PATCH)
#   clear  왼쪽은 #d06a5a 불투명, 오른쪽은 같은 색 절반 투명(ProRes 4444)
set -e; cd "$(dirname "$0")"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; Q="ffmpeg -v error -y"
B="-color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv"; box() { echo "color=c=0x$1:s=160x90:r=30:d=0.4[$2]"; }
G="$(box 5a78d0 a);$(box d06a5a b);$(box 4aa386 c);$(box 808080 d);[a][b]hstack[x];[c][d]hstack[y];[x][y]vstack,format=gbrp,scale=out_color_matrix=bt709:out_range=tv"
$Q -filter_complex "$G,format=yuv422p10le" $B -frames:v 3 -c:v prores_ks -profile:v 2 sdr10.mov
$Q -filter_complex "$G,format=yuv420p10le" $B -c:v libvpx-vp9 -profile:v 2 -crf 10 -b:v 0 sdr10.webm
$Q -filter_complex "$G,format=yuv420p10le" $B -c:v libx265 -x265-params log-level=error:info=0 -crf 8 -tag:v hvc1 sdr10.mp4
$Q -f lavfi -i "color=c=0xd06a5a:s=320x180:r=30:d=0.4,format=gbrap,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(X,160),255,128)',scale=out_color_matrix=bt709:out_range=tv,format=yuva444p10le" $B -frames:v 3 -c:v prores_ks -profile:v 4444 clear.mov
python3 -I - "$T/chart.yuv" <<'PY'
import struct, sys
W, H, gray = 320, 180, [0, .25, .5, .65, .75, .85, .95, 1]
def yuv(r, g, b): kr, kb = .2627, .0593; y = kr * r + (1 - kr - kb) * g + kb * b; return y, (b - y) / (2 * (1 - kb)), (r - y) / (2 * (1 - kr))
rows = [[(s, s, s) for s in gray], [(.75, .2, .2), (.2, .75, .2), (.2, .2, .75), (.7, .6, .5), (.6, .45, .38), (.3, .5, .7), (.1, .1, .1), (.75, .75, .2)]]
at = lambda x, y: yuv(*rows[y * 2 // H][x * 8 // W])
Y = [round((16 + 219 * at(x, y)[0]) * 4) for y in range(H) for x in range(W)]; C = [[round((128 + 224 * at(x * 2, y * 2)[k]) * 4) for y in range(H // 2) for x in range(W // 2)] for k in (1, 2)]
f = Y + C[0] + C[1]; open(sys.argv[1], 'wb').write(struct.pack('<%dH' % len(f), *f) * 12)
PY
for t in "hlg arib-std-b67" "pq smpte2084"; do set -- $t; C="-color_primaries bt2020 -color_trc $2 -colorspace bt2020nc -color_range tv"; R="-f rawvideo -pix_fmt yuv420p10le -s 320x180 -r 30 $C -i $T/chart.yuv $C"
  $Q $R -c:v libvpx-vp9 -profile:v 2 -crf 10 -b:v 0 $1.webm
  $Q $R -c:v libx265 -x265-params "log-level=error:info=0:colorprim=bt2020:transfer=$2:colormatrix=bt2020nc" -crf 8 -tag:v hvc1 $1.mp4; done
ls -l
