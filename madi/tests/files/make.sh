#!/bin/bash
# 색 시험에 쓰는 작은 영상을 만든다(ffmpeg, python3). 결과는 이 폴더에 함께 올려 두었으므로 평소에는 돌릴 일이 없다.
#   sdr10  네 가지 색 #5a78d0 #d06a5a #4aa386 #808080을 두 줄 두 칸에(10비트)
#   hlg pq 윗줄은 신호 0, .25, .5, .65, .75, .85, .95, 1의 회색, 아랫줄은 색 여덟 가지(app.test.cjs의 PATCH). hlg4k는 같은 판을 4K로
#   clear  왼쪽은 #d06a5a 불투명, 오른쪽은 같은 색 절반 투명(ProRes 4444)
#   side   sdr10의 네 가지 색을 눕혀 담고 '오른쪽으로 90도 돌려 보라'고 적은 H.264. 아이폰을 세워 찍은 영상이 이렇다
#   twin   소리 트랙이 둘인 영상. 앞의 것(440Hz)은 크롬이 읽지 못하는 AC-3이고 뒤의 것(880Hz)이 AAC다. 아이폰의 공간 음향 영상이 이런 꼴이다
# hlg.mp4는 앱에도 베껴 넣는다. HDR 화면이 GPU에 어떻게 올라가는지 재는 데 쓴다(app/engine/media.js의 wayOf)
set -e; cd "$(dirname "$0")"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; Q="ffmpeg -v error -y"
B="-color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv"; box() { echo "color=c=0x$1:s=160x90:r=30:d=0.4[$2]"; }
G="$(box 5a78d0 a);$(box d06a5a b);$(box 4aa386 c);$(box 808080 d);[a][b]hstack[x];[c][d]hstack[y];[x][y]vstack,format=gbrp,scale=out_color_matrix=bt709:out_range=tv"
$Q -filter_complex "$G,format=yuv422p10le" $B -frames:v 3 -c:v prores_ks -profile:v 2 sdr10.mov
$Q -filter_complex "$G,format=yuv420p10le" $B -c:v libvpx-vp9 -profile:v 2 -crf 10 -b:v 0 sdr10.webm
$Q -filter_complex "$G,format=yuv420p10le" $B -c:v libx265 -x265-params log-level=error:info=0 -crf 8 -tag:v hvc1 sdr10.mp4
$Q -filter_complex "$G,format=yuv420p" $B -c:v libx264 -x264-params log-level=error -bf 0 -crf 8 "$T/side.mp4"; $Q -display_rotation 270 -i "$T/side.mp4" -c copy side.mp4
$Q -i "$T/side.mp4" -f lavfi -i sine=440:r=48000:d=0.4 -f lavfi -i sine=880:r=48000:d=0.4 -map 0:v -map 1 -map 2 -c:v copy -c:a:0 ac3 -b:a:0 192k -c:a:1 aac -b:a:1 64k -disposition:a:0 default -disposition:a:1 0 twin.mov
$Q -f lavfi -i "color=c=0xd06a5a:s=320x180:r=30:d=0.4,format=gbrap,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(X,160),255,128)',scale=out_color_matrix=bt709:out_range=tv,format=yuva444p10le" $B -frames:v 3 -c:v prores_ks -profile:v 4444 clear.mov
chart() { python3 -I - "$@" <<'PY'
import struct, sys
W, H, gray = int(sys.argv[2]), int(sys.argv[3]), [0, .25, .5, .65, .75, .85, .95, 1]
def yuv(r, g, b): kr, kb = .2627, .0593; y = kr * r + (1 - kr - kb) * g + kb * b; return y, (b - y) / (2 * (1 - kb)), (r - y) / (2 * (1 - kr))
rows = [[(s, s, s) for s in gray], [(.75, .2, .2), (.2, .75, .2), (.2, .2, .75), (.7, .6, .5), (.6, .45, .38), (.3, .5, .7), (.1, .1, .1), (.75, .75, .2)]]
code = lambda c, k: struct.pack('<H', round((128 + 224 * yuv(*c)[k] if k else 16 + 219 * yuv(*c)[k]) * 4))
frame = b''.join(b''.join(code(c, k) * (w // 8) for c in r) * (h // 2) for k, w, h in ((0, W, H), (1, W // 2, H // 2), (2, W // 2, H // 2)) for r in rows)
open(sys.argv[1], 'wb').write(frame * 12)
PY
}
film() { local C="-color_primaries bt2020 -color_trc $3 -colorspace bt2020nc -color_range tv" f=$1 s=$2 trc=$3; shift 3; $Q -f rawvideo -pix_fmt yuv420p10le -s $s -r 30 $C -i "$T/$s.yuv" $C ${X//TRC/$trc} "$@" $f; }
chart "$T/320x180.yuv" 320 180; chart "$T/3840x2160.yuv" 3840 2160
for t in "hlg arib-std-b67" "pq smpte2084"; do set -- $t
  X="-c:v libvpx-vp9 -profile:v 2 -crf 10 -b:v 0"; film $1.webm 320x180 $2
  X="-c:v libx265 -tag:v hvc1 -x265-params log-level=error:info=0:colorprim=bt2020:transfer=TRC:colormatrix=bt2020nc"; film $1.mp4 320x180 $2 -crf 8; done
film hlg4k.mp4 3840x2160 arib-std-b67 -preset fast -crf 10; cp hlg.mp4 ../../app/engine/hlg.mp4; ls -l
