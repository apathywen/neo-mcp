#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
prior="${NEO_PREVIOUS_APP:-$HOME/Applications/Neo.app}/Contents"
[[ "$(plutil -extract CFBundleShortVersionString raw "$prior/Info.plist")" == '0.22.1' ]] || { echo '需要 0.22.1 作为回滚测试基线'; exit 1; }
mkdir -p .scratch
work=$(mktemp -d "$PWD/.scratch/rollback.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/mac/connect" "$work/hub"
cp "$prior"/Resources/*.mjs "$prior"/Resources/*.html "$work/mac/"
cp "$prior"/Resources/connect/*.mjs "$work/mac/connect/"
sed -i '' 's/18742/28742/g;s/8080/28080/g;s/^const addressV4=.*/const addressV4=undefined/' "$work/mac/server.mjs"
git -C deploy/Neo-Connect-ettune archive 9d1b3d7 connect remote.html | tar -x -C "$work/hub"
NEO_ROLLBACK_TEST="$work" NEO_TEST=mcp-remote-test.mjs ./verify.command
