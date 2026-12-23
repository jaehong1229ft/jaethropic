#!/bin/bash
# 저장소에 넣지 않은 큰 파일(글꼴 Pretendard, 구글 MediaPipe와 인물·물체 인식 모델)을 만든 곳에서 받는다.
# 받은 파일은 아래 적어 둔 지문(SHA-256)과 같을 때만 쓴다. 보내 드린 압축 파일에는 이미 들어 있어서 다시 받지 않는다.
# 쓰는 법: bash tools/fetch.sh
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=app/vendor; TMP="$(mktemp -d)"; trap 'rm -rf "${TMP}"' EXIT
sum() { if command -v shasum >/dev/null; then shasum -a 256 "$1"; else sha256sum "$1"; fi | cut -d' ' -f1; }
have() { [ -f "$1" ] && [ "$(sum "$1")" = "$2" ]; }
get() { # 주소, 지문, 저장할 곳
  curl -fsSL --retry 3 -o "${TMP}/get" "$1"; [ "$(sum "${TMP}/get")" = "$2" ] || { echo "받은 파일의 지문이 다릅니다: $1" >&2; exit 1; }; mkdir -p "$(dirname "$3")"; mv "${TMP}/get" "$3"
}
FONT=9599f12fd42fc0bce1cd50b47a0c022e108d7aa64dd0d1bb0ed44f3282d900b4
WASM=f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7
if ! have "${OUT}/PretendardVariable.woff2" "${FONT}"; then
  echo "글꼴을 받습니다."; get https://registry.npmjs.org/pretendard/-/pretendard-1.3.9.tgz 0ffc240cee83be02520fb4ac1b2a0a51052b9d13506ade0ba90c591dbbb3bd53 "${TMP}/font.tgz"
  tar xzf "${TMP}/font.tgz" -C "${TMP}" package/dist/web/variable/woff2/PretendardVariable.woff2; mv "${TMP}/package/dist/web/variable/woff2/PretendardVariable.woff2" "${OUT}/"
fi
if ! have "${OUT}/vision/vision_wasm_internal.wasm" "${WASM}"; then
  echo "인물과 물체를 알아보는 부품을 받습니다."; get https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.21.tgz 343736570f433c0100ffc360dbe70f09cc502a5fc573f5cd95954692edc9cfde "${TMP}/vision.tgz"
  tar xzf "${TMP}/vision.tgz" -C "${TMP}" package/vision_bundle.mjs package/wasm/vision_wasm_internal.js package/wasm/vision_wasm_internal.wasm; mkdir -p "${OUT}/vision"; mv "${TMP}/package/vision_bundle.mjs" "${TMP}"/package/wasm/vision_wasm_internal.* "${OUT}/vision/"
fi
M=https://storage.googleapis.com/mediapipe-models
D=ff36e24d40547fe9e645e2f4e8745d1876d6e38b332d39a82f0bf0f5d1d561b3; have "${OUT}/vision/deeplab_v3.tflite" "${D}" || get "${M}/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite" "${D}" "${OUT}/vision/deeplab_v3.tflite"
T=e24338a717c1b7ad8d159666677ef400babb7f33b8ad60c4d96db4ecf694cd25; have "${OUT}/vision/magic_touch.tflite" "${T}" || get "${M}/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite" "${T}" "${OUT}/vision/magic_touch.tflite"
