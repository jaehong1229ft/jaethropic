#!/bin/bash
# 두 회사의 공식 SDK(npm 묶음)를 앱에 넣을 한 파일씩으로 만든다. 앱을 고칠 때는 필요 없고, SDK 판을 올릴 때만 쓴다.
# 쓰는 법: bash tools/vendor.sh <node_modules가 있는 폴더>   (그 폴더에 @anthropic-ai/sdk, openai, esbuild를 먼저 설치한다)
set -e
SRC="$1"; OUT="$(cd "$(dirname "$0")/.." && pwd)/main/vendor"; [ -d "$SRC/node_modules/esbuild" ] || { echo "esbuild가 있는 폴더를 적어 주세요."; exit 1; }
NAMES="APIError, APIConnectionError, AuthenticationError, RateLimitError, BadRequestError, APIUserAbortError, PermissionDeniedError, NotFoundError"
cd "$SRC"
for p in "anthropic @anthropic-ai/sdk Anthropic" "openai openai OpenAI"; do set -- $p
  echo "export { $3, $NAMES } from '$2';" | ./node_modules/.bin/esbuild --bundle --platform=node --format=cjs --target=node22 --minify-whitespace --legal-comments=inline --outfile="$OUT/$1.cjs" --log-level=warning --banner:js="/*! $2 $(node -p "require('./node_modules/$2/package.json').version") : 공식 SDK를 그대로 묶은 파일. 조건은 LICENSES.md */"
done
ls -la "$OUT"
