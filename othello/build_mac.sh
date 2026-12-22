#!/bin/sh
# 맥 앱 버전을 만듭니다: 웹 버전과 같은 파일에, 파일·프로그램 권한을 요청하는 태그와 앱 이름만 다릅니다.
#   sh build_mac.sh 나갈폴더
set -e
cd "$(dirname "$0")"; mkdir -p "$1"
cp engine.js net.js net.json answer.js clawd.js view.js mac.js ane.py table.jpg "$1/"
sed -e 's|<title>[^<]*</title>|<title>Clawd 오셀로</title>\n<script type="application/json" id="claude-artifacts-manifest">{"permissions":["full-access"]}</script>|' \
    -e 's|<h1>Claude와 오셀로</h1>|<h1>Clawd 오셀로</h1>|' index.html > "$1/index.html"
