#!/bin/bash
# 마디를 이 맥에 설치한다.
#   1. Electron 공식 배포처(GitHub)에서 맥용 실행 파일을 받아 지문(SHA-256)을 확인한다. 처음 한 번, 약 120MB.
#   2. 이 폴더의 앱 파일과 합쳐 '마디' 앱을 이 맥에서 조립한다.
#   3. 응용 프로그램 폴더에 넣고 연다.
# 관리자 암호를 묻지 않고, 시스템 설정을 바꾸지 않는다. 다시 실행하면 새 판으로 바뀌고 보관함과 영상은 그대로 남는다.
# 쓰는 법(터미널에 붙여 넣기): bash ~/Downloads/madi/install.sh

set -euo pipefail
VER=45.8.2
SUM_arm64=4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e
SUM_x64=5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f
ID=local.madi.app

HERE="$(cd "$(dirname "$0")" && pwd)"
CACHE="${HOME}/Library/Caches/Madi"
say() { printf '%s\n' "$*"; }
die() { printf '\n설치하지 못했습니다. %s\n' "$*" >&2; exit 1; }

# ---------- 확인 ----------
[ "$(uname -s)" = Darwin ] || die "이 파일은 맥에서만 쓸 수 있습니다."
OS="$(sw_vers -productVersion)"
[ "${OS%%.*}" -ge 13 ] || die "macOS 13 이상이 필요합니다. 지금은 ${OS}입니다."
ARCH="$(uname -m)"
[ "$(sysctl -in sysctl.proc_translated 2>/dev/null || true)" = 1 ] && ARCH=arm64      # 로제타로 연 터미널이어도 애플 칩용을 받는다
ARCH="${MADI_ARCH:-${ARCH}}"                                                           # 시험할 때만 쓴다
case "${ARCH}" in arm64) SUM="${SUM_arm64}";; x86_64) ARCH=x64; SUM="${SUM_x64}";; *) die "모르는 칩입니다: ${ARCH}";; esac
for f in app/index.html main/main.js package.json LICENSES.md assets/icon.icns; do [ -f "${HERE}/${f}" ] || die "'${f}' 파일이 없습니다. 압축을 끝까지 푼 폴더에서 실행하세요."; done
# 옛 폴더를 둔 채로 새 압축을 풀면 맥은 새 폴더의 이름을 'madi 2'로 짓는다. 늘 쓰던 명령을 그대로 넣으면 옛 판이 다시 깔리므로 알려 준다
for d in "${HERE%/*}"/madi*/; do d="${d%/}"
  if [ "${d}" != "${HERE}" ] && [ -f "${d}/install.sh" ] && [ "${d}/package.json" -nt "${HERE}/package.json" ] && grep -q '"name": "madi"' "${d}/package.json"; then die "이 폴더는 옛 판이고, 더 새로운 판이 '${d##*/}' 폴더에 있습니다. 아래 줄을 붙여 넣으면 새 판을 설치합니다.
bash '${d}/install.sh'"; fi
done
FREE="$(df -m "${HOME}" | awk 'NR==2 {print $4}')"; [ "${FREE:-9999}" -ge 1500 ] || die "디스크에 1.5GB 이상 빈 곳이 필요합니다. 지금은 ${FREE}MB입니다."

DEST=/Applications; [ -w "${DEST}" ] || { DEST="${HOME}/Applications"; mkdir -p "${DEST}"; }
APP="${DEST}/Madi.app"
if [ -e "${APP}" ]; then
  [ "$(plutil -extract CFBundleIdentifier raw "${APP}/Contents/Info.plist" 2>/dev/null || true)" = "${ID}" ] || die "${APP} 자리에 다른 앱이 있습니다. 그 앱의 이름을 바꾼 뒤 다시 실행하세요."
  if pgrep -qf "${APP}/Contents/MacOS/Madi"; then die "마디가 켜져 있습니다. 마디를 끝낸(⌘Q) 뒤 다시 실행하세요."; fi
fi

# ---------- 받기 ----------
mkdir -p "${CACHE}"
# 글꼴과 영상 읽기 부품. 보내 드린 압축 파일에는 들어 있어서 확인만 하고, 저장소에서 바로 받은 폴더라면 만든 곳에서 받는다
bash "${HERE}/tools/fetch.sh" || die "앱 부품을 받지 못했습니다. 인터넷 연결을 확인하고 다시 실행하세요."
ZIP="${CACHE}/electron-v${VER}-darwin-${ARCH}.zip"
good() { [ -f "${ZIP}" ] && [ "$(shasum -a 256 "${ZIP}" | cut -d' ' -f1)" = "${SUM}" ]; }
if ! good; then
  say "1/3  Electron ${VER} 파일을 받습니다. 약 120MB이고 처음 한 번만 받습니다."
  curl -fL --retry 3 --progress-bar -o "${ZIP}.part" "https://github.com/electron/electron/releases/download/v${VER}/electron-v${VER}-darwin-${ARCH}.zip" || die "내려받지 못했습니다. 인터넷 연결을 확인하고 다시 실행하세요."
  mv "${ZIP}.part" "${ZIP}"
  good || { rm -f "${ZIP}"; die "받은 파일의 지문이 공식 값과 다릅니다. 안전을 위해 지웠습니다. 다시 실행하세요."; }
else say "1/3  받아 둔 Electron ${VER} 파일을 씁니다."; fi

# ---------- 조립 ----------
say "2/3  앱을 조립합니다."
WORK="$(mktemp -d "${CACHE}/build.XXXXXX")"; trap 'rm -rf "${WORK}"' EXIT
ditto -xk "${ZIP}" "${WORK}" || die "압축을 풀지 못했습니다. 디스크 공간을 확인하세요."
NEW="${WORK}/Madi.app"; mv "${WORK}/Electron.app" "${NEW}"
C="${NEW}/Contents"; R="${C}/Resources"; P="${C}/Info.plist"
mv "${C}/MacOS/Electron" "${C}/MacOS/Madi"
rm -f "${R}/default_app.asar" "${R}/electron.icns"
cp "${HERE}/assets/icon.icns" "${R}/madi.icns"
mkdir "${R}/app"
for f in app main assets package.json LICENSES.md; do cp -R "${HERE}/${f}" "${R}/app/"; done
rm -f "${R}/app/assets/icon.icns" "${R}/app/assets/icon.svg"; rm -rf "${R}/app/assets/logos"
# 단추 로고는 상표라서 저장소에 없다. 이 폴더에 있으면 이 맥에 따로 간직하고, 없으면 간직해 둔 것을 쓴다.
# 예전에 만든 사진 앱 '겹'이나 음악 앱 '가락'에 넣어 둔 로고가 이 맥에 있으면 그것을 가져온다. 어디에도 없으면 단추에 C와 G가 보인다
KEEP="${HOME}/Library/Application Support/Madi/logos"; mkdir -p "${KEEP}"
for n in claude.png gpt.png; do
  if [ -f "${HERE}/assets/logos/${n}" ]; then cp "${HERE}/assets/logos/${n}" "${KEEP}/"; continue; fi
  for o in Gyeop Garak; do if [ ! -f "${KEEP}/${n}" ] && [ -f "${HOME}/Library/Application Support/${o}/logos/${n}" ]; then cp "${HOME}/Library/Application Support/${o}/logos/${n}" "${KEEP}/"; fi; done
done
cp "${WORK}/LICENSE" "${R}/LICENSE.electron.txt"; cp "${WORK}/LICENSES.chromium.html" "${R}/"

str() { plutil -replace "$1" -string "$2" "${P}"; }
NUM="$(plutil -extract version raw "${HERE}/package.json")"
str CFBundleIdentifier "${ID}"; str CFBundleExecutable Madi; str CFBundleName Madi; str CFBundleDisplayName Madi; str CFBundleIconFile madi.icns
str CFBundleShortVersionString "${NUM}"; str CFBundleVersion "${NUM}"; str LSApplicationCategoryType public.app-category.video
str CFBundleDevelopmentRegion ko
plutil -replace LSHasLocalizedDisplayName -bool true "${P}"
for k in ElectronAsarIntegrity NSAudioCaptureUsageDescription NSBluetoothAlwaysUsageDescription NSBluetoothPeripheralUsageDescription NSCameraUsageDescription; do plutil -remove "${k}" "${P}" 2>/dev/null || true; done
str NSMicrophoneUsageDescription "내레이션을 녹음하는 데 마이크를 씁니다. 녹음한 소리는 이 맥의 보관함에만 저장합니다."
for k in Desktop Documents Downloads; do str "NS${k}FolderUsageDescription" "보관함에 넣은 원본 영상이 이 폴더에 있어서 읽습니다. 원본은 옮기거나 고치지 않습니다."; done
for k in Removable Network; do str "NS${k}VolumesUsageDescription" "보관함에 넣은 원본 영상이 이 디스크에 있어서 읽습니다. 원본은 옮기거나 고치지 않습니다."; done
plutil -replace UTExportedTypeDeclarations -json '[{"UTTypeIdentifier":"local.madi.library","UTTypeDescription":"마디 보관함","UTTypeConformsTo":["com.apple.package","public.composite-content"],"UTTypeTagSpecification":{"public.filename-extension":["madi"]}}]' "${P}"
plutil -replace CFBundleDocumentTypes -json '[{"CFBundleTypeName":"마디 보관함","CFBundleTypeRole":"Editor","LSHandlerRank":"Owner","LSTypeIsPackage":true,"CFBundleTypeIconFile":"madi.icns","LSItemContentTypes":["local.madi.library"]},{"CFBundleTypeName":"영상, 소리, 사진","CFBundleTypeRole":"Editor","LSHandlerRank":"Alternate","LSItemContentTypes":["public.movie","public.audio","public.image"]}]' "${P}"
for l in ko:마디 en:Madi; do mkdir -p "${R}/${l%%:*}.lproj"; printf 'CFBundleDisplayName = "%s";\nCFBundleName = "%s";\n' "${l#*:}" "${l#*:}" > "${R}/${l%%:*}.lproj/InfoPlist.strings"; done

# 이 맥에서만 쓰는 서명(ad-hoc). 애플 칩은 서명이 없는 앱을 실행하지 않는다. 안쪽 부품부터 바깥 순서로 한다
xattr -cr "${NEW}"
sign() { codesign --force --sign - "$1" 2>/dev/null || die "서명하지 못했습니다: ${1##*/}"; }
F="${C}/Frameworks"; E="${F}/Electron Framework.framework/Versions/A"
for x in "${E}/Libraries/"*.dylib "${E}/Helpers/"* "${F}/Squirrel.framework/Versions/A/Resources/ShipIt" "${F}/"*.framework "${F}/"*.app "${NEW}"; do if [ -e "${x}" ]; then sign "${x}"; fi; done
codesign --verify --deep --strict "${NEW}" || die "서명 확인에 실패했습니다."

# ---------- 넣기 ----------
say "3/3  ${DEST} 폴더에 넣습니다."
if [ -e "${APP}" ]; then mv "${APP}" "${WORK}/old.app" 2>/dev/null || die "macOS가 예전 마디를 바꾸지 못하게 막았습니다. 응용 프로그램 폴더의 마디를 휴지통에 넣고 다시 실행하세요. 보관함은 다른 곳에 있어 지워지지 않습니다."; fi
mv "${NEW}" "${APP}" || { if [ -e "${WORK}/old.app" ]; then mv "${WORK}/old.app" "${APP}"; fi; die "${DEST} 폴더에 넣지 못했습니다."; }
say ""; say "마디 ${NUM} 설치를 마쳤습니다. 위치: ${APP}"
# 서명이 판마다 달라서, 맥은 새 판을 처음 보는 앱으로 여긴다
if [ -f "${HOME}/Library/Application Support/Madi/ai/keys.json" ]; then say "저장해 둔 API 키를 처음 쓸 때 맥이 '마디 Safe Storage' 암호를 묻습니다. 맥 로그인 암호를 넣고 '항상 허용'을 누르세요."; fi
[ "${MADI_NO_OPEN:-}" = 1 ] || open "${APP}"
