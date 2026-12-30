#!/bin/sh
# Build the exact private revision from a local checkout, ignoring working tree changes.
set -eu
cd "$(dirname "$0")/.."
repo=${1:?Pass the path to a Soneme checkout}
revision=5abea939080c2807cf5a21431bef3089c8aaacc5
dest="$PWD/.soneme"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
git -C "$repo" archive -o "$temp/source.tar" "$revision"
mkdir -p "$dest" "$temp/source"
tar -xf "$temp/source.tar" -C "$temp/source"
cd "$temp/source"
npm ci --prefer-offline --no-audit --no-fund
npm run build
npm pack --ignore-scripts --loglevel=error --pack-destination "$temp"
mv "$temp"/soneme-*.tgz "$dest/soneme-$revision.tgz"
