#!/bin/bash
# 띄어쓰기 점수표(main/spacing.bin)를 새로 만든다. 앱을 쓰는 데는 필요 없다. 점수표를 고치고 싶을 때만 실행한다.
#   bash tools/spacing/make.sh [일할 폴더]
# 공개된 한국어 글을 받아(1.2GB쯤) 고르고, 가르치고, 앱이 읽는 방식으로 다시 잰다. 처음부터 하면 20분쯤 걸린다.
# 필요한 것: curl, python3, node, C 컴파일러(맥은 xcode-select --install)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); WORK=${1:-$HOME/Library/Caches/Madi/spacing}; mkdir -p "$WORK"; cd "$WORK"
get() { [ -s "$1" ] || { echo "받는 중: $1"; curl -fsSL --retry 3 -o "$1.part" "$2" && mv "$1.part" "$1"; }; }
RAW=https://raw.githubusercontent.com; NLU=$RAW/kakaobrain/KorNLUDatasets/master; UD=$RAW/UniversalDependencies; KIWI=0.26.0
get snli.tsv      $NLU/KorNLI/snli_1.0_train.ko.tsv
get mnli.tsv      $NLU/KorNLI/multinli.train.ko.tsv
get nli-dev.tsv   $NLU/KorNLI/xnli.dev.ko.tsv
get nli-test.tsv  $NLU/KorNLI/xnli.test.ko.tsv
get sts.tsv       $NLU/KorSTS/sts-train.tsv
get kaist.conllu  $UD/UD_Korean-Kaist/master/ko_kaist-ud-train.conllu
get gsd.conllu    $UD/UD_Korean-GSD/master/ko_gsd-ud-train.conllu
get chat.csv      $RAW/songys/Chatbot_data/master/ChatbotData.csv
get nsmc.txt      $RAW/e9t/nsmc/master/ratings.txt
get wiki.zip      https://github.com/lovit/kowikitext/releases/download/kowikitext.20200920.v2/kowikitext_20200920.train.zip
get kiwi.tgz      https://registry.npmjs.org/kiwi-nlp/-/kiwi-nlp-$KIWI.tgz
get kiwi-model.tgz https://github.com/bab2min/Kiwi/releases/download/v$KIWI/kiwi_model_v${KIWI}_base.tgz
[ -d kiwi ] || { mkdir -p kiwi.part/model && tar -xzf kiwi.tgz -C kiwi.part --strip-components=1 && tar -xzf kiwi-model.tgz -C kiwi.part/model && mv kiwi.part kiwi; }

# 영화 감상평은 말투가 생생하지만 띄어쓰기가 자주 틀려서, Kiwi로 고친 뒤에 쓴다. 넷으로 나눠 함께 돌린다
if [ ! -s nsmc-spaced.txt ]; then echo "감상평의 띄어쓰기를 고치는 중"; for p in 0 1 2 3; do node "$HERE/respace.mjs" "$WORK" $p 4 & done; wait; cat nsmc-spaced-[0-3].txt > nsmc-spaced.txt; rm nsmc-spaced-[0-3].txt; fi
python3 -I "$HERE/pick.py" "$WORK" "$HERE/sentences.txt"
cc -O3 -o train "$HERE/train.c" -lm
./train train.txt test.txt spacing.bin 600000
cp spacing.bin "$HERE/../../main/spacing.bin"
node "$HERE/check.cjs" test.txt
