#!/bin/bash
# 저장소에 넣지 않은 큰 공개 부품을 만든 곳(npm)에서 받는다: 글꼴, 영상 파일 읽기·쓰기, 잡음 제거, 말 받아쓰기, 사람 구분.
# 받은 파일은 아래 적어 둔 지문(SHA-256)과 같을 때만 쓴다. 보내 드린 압축 파일에는 이미 들어 있어서 다시 받지 않는다.
# 쓰는 법: bash tools/fetch.sh
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=app/vendor; TMP="$(mktemp -d)"; trap 'rm -rf "${TMP}"' EXIT
sum() { if command -v shasum >/dev/null; then shasum -a 256 "$1"; else sha256sum "$1"; fi | cut -d' ' -f1; }
# 이름, 주소, 지문, 확인할 파일. 이미 있으면 받지 않는다
pack() {
  [ -f "$4" ] && [ -f "$4.from" ] && [ "$(cat "$4.from")" = "$3" ] && return 1
  echo "$1을(를) 받습니다."; curl -fsSL --retry 3 -o "${TMP}/p.tgz" "https://registry.npmjs.org/$2"; [ "$(sum "${TMP}/p.tgz")" = "$3" ] || { echo "받은 파일의 지문이 다릅니다: $2" >&2; exit 1; }
  rm -rf "${TMP}/package"; tar xzf "${TMP}/p.tgz" -C "${TMP}"; mkdir -p "$(dirname "$4")"; echo "$3" > "$4.from"; return 0
}
P="${TMP}/package"
if pack "글꼴 Pretendard" pretendard/-/pretendard-1.3.9.tgz 0ffc240cee83be02520fb4ac1b2a0a51052b9d13506ade0ba90c591dbbb3bd53 "${OUT}/PretendardVariable.woff2"; then mv "${P}/dist/web/variable/woff2/PretendardVariable.woff2" "${OUT}/"; fi
if pack "영상 파일 읽기·쓰기 부품 mediabunny" mediabunny/-/mediabunny-1.66.8.tgz 250b5175d647f969745d4eab351d39a3a0bd2039eac1c0444ebe87e4d301b2c2 "${OUT}/mediabunny.mjs"; then mv "${P}/dist/bundles/mediabunny.mjs" "${OUT}/"; fi
# 아래 셋은 'mediabunny'라는 이름으로 부품을 찾는다. 묶음 도구 없이 쓰려고 그 한 줄만 파일 경로로 바꾼다
near() { sed 's#from "mediabunny"#from "./mediabunny.mjs"#' "${P}/dist/bundles/$1" > "${OUT}/$1"; }
if pack "ProRes 읽기 부품" @mediabunny/prores/-/prores-1.66.8.tgz 90baf925930862a5cddda83ee8714b63b01c0db5f4a4105cfc0ea7a90dccfce5 "${OUT}/mediabunny-prores.mjs"; then near mediabunny-prores.mjs; fi
if pack "AAC 쓰기 부품" @mediabunny/aac-encoder/-/aac-encoder-1.66.8.tgz bdbc1a3b0a0dbfbeb3902cc1dff4d5c7ad71f5f6fc3466f4a058e5584935ed44 "${OUT}/mediabunny-aac-encoder.mjs"; then near mediabunny-aac-encoder.mjs; fi
if pack "MP3 쓰기 부품" @mediabunny/mp3-encoder/-/mp3-encoder-1.66.8.tgz 2e36b5e5ad5ef50e951ab4be05dd38ca44dce56647897c84e4d528edebb9dea5 "${OUT}/mediabunny-mp3-encoder.mjs"; then near mediabunny-mp3-encoder.mjs; fi
if pack "잡음 제거 부품 RNNoise" @shiguredo/rnnoise-wasm/-/rnnoise-wasm-2025.1.5.tgz 8e0690aee3f83fd80f45fbe69a5a243808f7a5bd42e0e28501f34dbe14700bb1 "${OUT}/rnnoise.js"; then mv "${P}/dist/rnnoise.js" "${OUT}/"; fi
if pack "말 받아쓰기 부품 sherpa-onnx" sherpa-onnx/-/sherpa-onnx-2.0.4.tgz 93ce683c7464732dc245a7a75574d4195da429b5229015364b91b34da8fcc879 main/vendor/sherpa/index.js; then rm -f main/vendor/sherpa/*.js main/vendor/sherpa/*.wasm; mv "${P}"/*.js "${P}"/*.wasm main/vendor/sherpa/; fi
if pack "사람 구분 부품 MediaPipe" @mediapipe/tasks-vision/-/tasks-vision-0.10.21.tgz 343736570f433c0100ffc360dbe70f09cc502a5fc573f5cd95954692edc9cfde "${OUT}/vision/vision_bundle.mjs"; then mv "${P}/vision_bundle.mjs" "${P}"/wasm/vision_wasm_internal.* "${OUT}/vision/"
  # 작업자(모듈) 안에서 부를 수 있게, 만든 함수를 바깥에 내놓는 한 줄만 덧붙인다
  printf '\nglobalThis.ModuleFactory = ModuleFactory;\n' >> "${OUT}/vision/vision_wasm_internal.js"
fi
S=191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b
if [ ! -f "${OUT}/vision/person.tflite" ] || [ "$(sum "${OUT}/vision/person.tflite")" != "${S}" ]; then
  curl -fsSL --retry 3 -o "${TMP}/m" https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite; [ "$(sum "${TMP}/m")" = "${S}" ] || { echo "사람 구분 모델의 지문이 다릅니다: $(sum "${TMP}/m")" >&2; exit 1; }; mv "${TMP}/m" "${OUT}/vision/person.tflite"
fi
echo "부품이 모두 있습니다."
