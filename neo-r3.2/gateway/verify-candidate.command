#!/bin/zsh
set -eu
cd "${0:A:h}"
stage=$(mktemp -d "${TMPDIR:-/tmp}/neo-candidate.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/src"
cp build.command Routa.swift MacControls.swift *.mjs *.html roadmap.json NEO-ROADMAP.md "$stage/src/"
cp -R connect mobile "$stage/src/"
ln -s "$PWD/node_modules" "$stage/src/node_modules"
export NEO_DEST="$stage/out/Routa.app"
mkdir "$stage/out"
cd "$stage/src"
/bin/zsh build.command
codesign --verify --strict "$NEO_DEST"
cd "$NEO_DEST/Contents/Resources"
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runSuite,directSuite} from './project-suite.mjs'
const result=await runSuite(readFileSync('catalog.mjs','utf8'))
assert.equal(result.status,'passed')
assert.equal(result.passed,12)
const dispatch=await runSuite(readFileSync('direct.mjs','utf8'),undefined,directSuite)
assert.equal(dispatch.passed,12)
console.log('Temporary Mac bundle: signature and embedded QuickJS catalog + dispatch suites 24/24 passed')
JS
prior="${NEO_PREVIOUS_APP:-$HOME/Applications/Routa.app}"
[[ -f "$prior/Contents/Resources/connect/grants.mjs" ]] || { echo '缺少旧版 Mac 网关，未执行回滚演练'; exit 1; }
echo "Baseline $(plutil -extract CFBundleShortVersionString raw "$prior/Contents/Info.plist"), candidate $(plutil -extract CFBundleShortVersionString raw "$NEO_DEST/Contents/Info.plist")"
ditto "$prior" "$stage/previous.app"
node "$stage/src/candidate-upgrade-test.mjs" "$stage/previous.app" "$NEO_DEST"
if [[ -n "${NEO_ARTIFACT_DIR:-}" ]]; then
 ditto -c -k --norsrc --keepParent "$NEO_DEST" "$NEO_ARTIFACT_DIR/Routa-Mac.zip"
 ditto --norsrc -x -k "$NEO_ARTIFACT_DIR/Routa-Mac.zip" "$stage/extract"
 codesign --verify --strict "$stage/extract/Routa.app"
fi
