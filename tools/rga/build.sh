#!/bin/sh
# Rebuilds the vendored libraries in rga/vendor/. Only needed to upgrade them.
#   sh tools/rga/build.sh
set -e
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WORK=$(mktemp -d)
cd "$WORK"
npm init -y >/dev/null
npm i --silent firebase@13.5.0 esbuild jsqr@1.4.0 qrcode-generator@2.0.4
cp "$ROOT/tools/rga/firebase-entry.js" .
mkdir -p "$ROOT/rga/vendor"
npx esbuild firebase-entry.js --bundle --format=esm --minify \
  --legal-comments=eof --outfile="$ROOT/rga/vendor/firebase.js"
npx esbuild node_modules/jsqr/dist/jsQR.js --minify --outfile="$ROOT/rga/vendor/jsqr.js"
npx esbuild node_modules/qrcode-generator/dist/qrcode.js --minify --outfile="$ROOT/rga/vendor/qrcode.js"
rm -rf "$WORK"
ls -la "$ROOT/rga/vendor"
