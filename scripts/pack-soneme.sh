#!/bin/sh
# Build the exact private revision from a local checkout, ignoring working tree changes.
set -eu
cd "$(dirname "$0")/.."
repo=${1:?Pass the path to a Soneme checkout}
revision=5abea939080c2807cf5a21431bef3089c8aaacc5
dest="$PWD/vendor"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
git -C "$repo" archive -o "$temp/source.tar" "$revision"
mkdir -p "$dest" "$temp/source"
tar -xf "$temp/source.tar" -C "$temp/source"
cd "$temp/source"
npm ci --prefer-offline --no-audit --no-fund
npm run build -- --removeComments
# Only ship the four entry points used by the public browser adapter.
mkdir "$temp/runtime"
for module in attackPitch AttackTracker chordMatcher noteTracker fft config pitch presence semitoneBands spectral; do
  cp "dist/$module.js" "dist/$module.d.ts" "$temp/runtime/"
done
node --input-type=module - "$revision" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
const { name, version, license, dependencies } = JSON.parse(readFileSync('package.json'));
writeFileSync('../runtime/package.json', JSON.stringify({
  name, version, license, dependencies, private: true, type: 'module',
  exports: './index.js', gitHead: process.argv[2]
}, null, 2));
JS
cd "$temp/runtime"
for ext in js d.ts; do
  for module in attackPitch AttackTracker chordMatcher noteTracker; do
    echo "export * from './$module.js';"
  done > "index.$ext"
done
npm pack --ignore-scripts --loglevel=error --pack-destination "$temp"
mv "$temp"/soneme-*.tgz "$dest/soneme-runtime-$revision.tgz"
