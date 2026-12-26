#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
umask 077
mkdir -p output/rollback
folder=$(mktemp -d "$PWD/output/rollback/0.28.0-XXXXXXXX")
prior="$HOME/Applications/Neo.app"
[[ "$(plutil -extract CFBundleShortVersionString raw "$prior/Contents/Info.plist")" == '0.28.0' ]]
codesign --verify --strict "$prior"
ditto -c -k --norsrc --keepParent "$prior" "$folder/Neo-Mac-0.28.0.zip"
git -C deploy/Neo-Connect-ettune archive --format=zip -o "$folder/Neo-Connect-0.27.5.zip" 77bb2bd -- start.mjs render.yaml README.md .gitignore remote.html package.json package-lock.json connect/hub.mjs connect/protocol.mjs connect/mcp.mjs
cd "$folder"
unzip -tq Neo-Connect-0.27.5.zip
stage=$(mktemp -d "${TMPDIR:-/tmp}/neo-check.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
ditto -x -k Neo-Mac-0.28.0.zip "$stage"
codesign --verify --strict "$stage/Neo.app"
shasum -a 256 *.zip > SHA256SUMS
shasum -a 256 -c SHA256SUMS
echo "$folder"
