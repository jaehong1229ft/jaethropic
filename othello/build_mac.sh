#!/bin/sh
# 맥 앱 버전을 만듭니다: 웹 버전과 같은 파일에, 파일·프로그램 권한을 요청하는 태그와 이름만 다릅니다.
#   sh build_mac.sh 나갈폴더
set -e
cd "$(dirname "$0")"; mkdir -p "$1"
cp engine.js shogi.js shogi-ui.js net.js net.json shogi-net.json yut.js trip.js yacht.js yut-ui.js trip-*.js yacht-ui.js party.js party-net.js party.css yut-net.json trip-net.json yacht-net.json answer.js clawd.js view.js mac.js ane.py offline.py table.jpg trip-*.jpg "$1/"
python3 offline.py --page > "$1/offline.html"   # 맥 앱이 저장해 두는 오프라인 버전의 화면
sed -e 's|<title>[^<]*</title>|<title>Clawd 보드게임</title>|' -e 's|<h1>[^<]*</h1>|<h1>Clawd 보드게임</h1>|' \
    -e 's|an on-device neural network, or|a neural network run by the Apple Neural Engine once installed as a Mac app, or|' -e 's|the weather and daylight of the neighborhood the person enters|the daylight of the hour|' \
    -e 's|^<meta name="viewport"|<script type="application/json" id="claude-artifacts-manifest">{"permissions":["full-access"]}</script>\n&|' index.html > "$1/index.html"
