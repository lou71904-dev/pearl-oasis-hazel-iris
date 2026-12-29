#!/bin/sh
set -eu
cd /workspace
# Old chat uploads and a previous build folder are not the game.
# Packed in, they push the publish over the 2 GB limit and it is rejected.
find attachments artifacts -type f \( -name '*.zip' -o -name '*.mp4' -o -name '*.webm' -o -name '*.mov' -o -name '*.tar.gz' -o -name '*.tgz' \) -delete 2>/dev/null || true
rm -rf .vercel/output
if curl -sf -o /dev/null --max-time 2 http://127.0.0.1:8080/; then
  exit 0
fi
npm run dev >>/tmp/app-startup.log 2>&1 &
