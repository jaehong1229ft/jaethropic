#!/bin/bash
# 저장소에 넣지 않은 큰 파일(글꼴, 실제 악기 소리, 보컬 분리 모델, MP3 변환기)을 만든 곳에서 받는다. 모두 합쳐 약 90MB.
# 받은 파일은 아래 적어 둔 지문(SHA-256)과 같을 때만 쓴다. 이미 있으면 다시 받지 않는다.
# 쓰는 법: bash tools/fetch.sh
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=app/vendor; TMP="$(mktemp -d)"; trap 'rm -rf "${TMP}"' EXIT
sum() { if command -v shasum >/dev/null; then shasum -a 256 "$1"; else sha256sum "$1"; fi | cut -d' ' -f1; }
have() { [ -f "$1" ] && [ "$(sum "$1")" = "$2" ]; }
get() { # 주소, 지문, 저장할 곳
  curl -fsSL --retry 3 -o "${TMP}/get" "$1"; [ "$(sum "${TMP}/get")" = "$2" ] || { echo "받은 파일의 지문이 다릅니다: $1" >&2; exit 1; }; mkdir -p "$(dirname "$3")"; mv "${TMP}/get" "$3"
}
mkdir -p "${OUT}/ort" "${OUT}/stems"; NPM=https://registry.npmjs.org
if ! have "${OUT}/PretendardVariable.woff2" 9599f12fd42fc0bce1cd50b47a0c022e108d7aa64dd0d1bb0ed44f3282d900b4; then
  echo "글꼴을 받습니다."; get ${NPM}/pretendard/-/pretendard-1.3.9.tgz 0ffc240cee83be02520fb4ac1b2a0a51052b9d13506ade0ba90c591dbbb3bd53 "${TMP}/font.tgz"
  tar xzf "${TMP}/font.tgz" -C "${TMP}" package/dist/web/variable/woff2/PretendardVariable.woff2; mv "${TMP}/package/dist/web/variable/woff2/PretendardVariable.woff2" "${OUT}/"
fi
SF=9575028c7a1f589f5770fccc8cff2734566af40cd26ed836944e9a5152688cfe
if ! have "${OUT}/GeneralUser-GS.sf2" "${SF}"; then echo "실제 악기 소리를 받습니다(31MB)."; get https://raw.githubusercontent.com/mrbumpy409/GeneralUser-GS/main/GeneralUser-GS.sf2 "${SF}" "${OUT}/GeneralUser-GS.sf2"; fi
if ! have "${OUT}/lamejs.js" 1c5f944911ccf2f6e29ab36c2e568363210ab16f50c0d76077060f40ecf91d28; then
  echo "MP3 변환기를 받습니다."; get ${NPM}/@breezystack/lamejs/-/lamejs-1.2.7.tgz 2fbd5d15a3c89a1ca60237b3b8b0036c9bc756c100a7be34ef812cfc2598d85d "${TMP}/lame.tgz"
  tar xzf "${TMP}/lame.tgz" -C "${TMP}" package/dist/lamejs.js; mv "${TMP}/package/dist/lamejs.js" "${OUT}/lamejs.js"
fi
if ! have "${OUT}/ort/ort-wasm-simd-threaded.wasm" 4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d; then
  echo "보컬 분리 계산기를 받습니다(약 40MB)."; get ${NPM}/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz bdccdb9fbb9ab537247c0c734e9b1d2b1b338b4f2a09faa58f0dc1cfa27c312c "${TMP}/ort.tgz"
  tar xzf "${TMP}/ort.tgz" -C "${TMP}" package/dist/ort.wasm.min.mjs package/dist/ort-wasm-simd-threaded.mjs package/dist/ort-wasm-simd-threaded.wasm; mv "${TMP}"/package/dist/ort* "${OUT}/ort/"
fi
if ! have "${OUT}/stems/vocals.fp16.onnx" 24cef84aedcd1fe87c0b743ef3370ad34dc1fabf6c9014d6128a75a538c7b668; then
  echo "보컬 분리 모델을 받습니다(35MB)."; get https://github.com/k2-fsa/sherpa-onnx/releases/download/source-separation-models/sherpa-onnx-spleeter-2stems-fp16.tar.bz2 d54561979bd2e08a51e7dbd99ac36bb47564e089eefd403636dbca93e811bba2 "${TMP}/stems.tbz"
  tar xjf "${TMP}/stems.tbz" -C "${TMP}"; mv "${TMP}"/sherpa-onnx-spleeter-2stems-fp16/*.onnx "${OUT}/stems/"
fi
