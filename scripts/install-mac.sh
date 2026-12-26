#!/usr/bin/env bash
# Build DevDeck cho macOS từ mã nguồn và thay bản trong /Applications (để thử bản chưa phát hành; bản đã phát hành thì app tự cập nhật).
# Dùng: npm run install:mac   (thường chạy sau `git pull`)
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$(uname)" == "Darwin" ]] || { echo "Lệnh này chỉ dùng trên macOS"; exit 1; }

npm install --no-audit --no-fund --loglevel=error
npm run dist:mac

APP=$(ls -td release/mac*/DevDeck.app 2>/dev/null | head -1)
[[ -n "$APP" ]] || { echo "Không thấy DevDeck.app trong release/ sau khi build"; exit 1; }
DEST=/Applications/DevDeck.app

if pgrep -x DevDeck >/dev/null; then
  echo "Đang thoát DevDeck…"
  osascript -e 'tell application "DevDeck" to quit' >/dev/null 2>&1 || true
  for _ in $(seq 1 20); do pgrep -x DevDeck >/dev/null || break; sleep 0.5; done
  pgrep -x DevDeck >/dev/null && { echo "DevDeck chưa thoát. Thoát tay rồi chạy lại."; exit 1; }
fi

rm -rf "$DEST"
ditto "$APP" "$DEST"
echo "Đã cài $(defaults read "$DEST/Contents/Info.plist" CFBundleShortVersionString) vào $DEST"
open "$DEST"
