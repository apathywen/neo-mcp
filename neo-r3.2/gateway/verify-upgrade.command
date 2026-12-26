#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
mkdir -p .scratch
work=$(mktemp -d "$PWD/.scratch/upgrade.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
prior="${NEO_PREVIOUS_APP:-$HOME/Applications/Neo.app}/Contents"
echo "Mac baseline $(plutil -extract CFBundleShortVersionString raw "$prior/Info.plist")"
mkdir -p "$work/mac/connect" "$work/hub" "$work/current/deploy" "$work/current/connect"
cp "$prior"/Resources/*.mjs "$prior"/Resources/*.html "$work/mac/"
cp "$prior"/Resources/connect/*.mjs "$work/mac/connect/"
cp -R "$prior/Resources/mobile" "$work/mac/"
sed -i '' 's/18742/28742/g;s/8080/28080/g;s/^const addressV4=.*/const addressV4=undefined/' "$work/mac/server.mjs"
git -C deploy/Neo-Connect-ettune archive 77bb2bd connect remote.html | tar -x -C "$work/hub"
cp deploy/{render-package.command,test-render.mjs} "$work/current/deploy/"
cp -R deploy/render "$work/current/deploy/"
cp remote.html "$work/current/"
cp connect/{mcp,protocol,hub}.mjs "$work/current/connect/"
/bin/zsh "$work/current/deploy/render-package.command"
unzip -tq "$work/current/deploy/Neo-Connect-ettune.zip"
node "$work/current/deploy/test-render.mjs"
if [[ -n "${NEO_ARTIFACT_DIR:-}" ]]; then
 cp "$work/current/deploy/Neo-Connect-ettune.zip" "$NEO_ARTIFACT_DIR/Neo-Connect.zip"
fi
NEO_UPGRADE_PAIR="$work" NEO_TEST_RESOURCE=1 NEO_REMEMBER_TEST=1 NEO_TEST_PROVIDER=muse NEO_TEST=mcp-remote-test.mjs ./verify.command
