#!/usr/bin/env bash
# 客户端发版：固定单 ABI 构建，避免再打出 53MB 的三 ABI 全包。
#
# 用法：tool/release-client.sh "<更新日志>"
set -euo pipefail

CHANGELOG="${1:-体验改进与问题修复。}"
APP_ID="cmwxdwwqz0007sehk2wn61r2y"
APK="client/build/app/outputs/flutter-apk/app-release.apk"
COOKIE="${AS_COOKIE:-/tmp/as_cookie.txt}"
BASE="${AS_BASE:-https://apps.01iot.top}"

cd "$(dirname "$0")/.."

# 只打 arm64：Flutter 默认会把 arm64 / armeabi-v7a / x86_64 三套 native 库
# 全塞进一个 APK，体积从 19MB 涨到 53MB，而安卓手机只用得上 arm64。
(cd client && flutter build apk --release --target-platform android-arm64)

SIZE=$(stat -c %s "$APK" 2>/dev/null || stat -f %z "$APK")
if [ "$SIZE" -gt 30000000 ]; then
  echo "构建产物 $((SIZE / 1048576))MB 明显大于单 ABI 预期（约 19MB），检查是否漏了 --target-platform" >&2
  exit 1
fi

ENCODED=$(node -e "console.log(encodeURIComponent(process.argv[1]))" "$CHANGELOG")
curl -sS -X POST "$BASE/api/admin/apps/$APP_ID/releases?publish=1" \
  -b "$COOKIE" \
  -H "Content-Type: application/octet-stream" \
  -H "x-version-changelog: $ENCODED" \
  --data-binary @"$APK" | head -c 200
echo
