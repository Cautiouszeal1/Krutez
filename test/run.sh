#!/bin/sh
# Runs every server and rules test. Needs Node 20 or newer and a Redis server on port 6399. It uses test accounts only.
set -e
cd "$(dirname "$0")"
for f in ../*.js ../api/*.js ../api/_lib/*.js; do node --check "$f"; done
# The site refuses inline scripts, so a page that has one is broken.
if grep -nE '<script>|<[^>]+ on[a-z]+="' ../*.html; then echo "Inline code found"; exit 1; fi
node btc.js
node analyst.js
node tokens.js
node explorer.js
node world.js
node verify.js
node btctools.js
node market.js
node extra.js
node daily.js
node aimodes.js
if python3 -c "import cv2" 2>/dev/null; then python3 qr.py; fi
node btclimit.js
node cache.js
if node -e "require('playwright')" 2>/dev/null && [ -x /usr/bin/google-chrome ]; then node paylink.js; fi
node rules.js
node signatures.js
KRUTEZ_ACCOUNTS=on node limits.js
node closed.js
KRUTEZ_ACCOUNTS=on node server.js & P=$!
trap 'kill $P' EXIT
sleep 2
KRUTEZ_ACCOUNTS=on node security.js
