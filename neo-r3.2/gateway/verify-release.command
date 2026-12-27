#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
bundle="${1:?请指定候选包目录}"
bundle="${bundle:A}"
version="${2:-0.30.0}"
stage=$(mktemp -d "${TMPDIR:-/tmp}/neo-check.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
cd "$bundle"
shasum -a 256 Routa-Mac.zip | diff - SHA256SUMS
ditto --norsrc -x -k Routa-Mac.zip "$stage"
codesign --verify --strict "$stage/Routa.app"
cd "$stage/Routa.app/Contents"
actual=$(plutil -extract CFBundleShortVersionString raw Info.plist)
[[ "$actual" == "$version" ]] || { echo "Mac 版本不符 $actual / $version"; exit 1; }
cd Resources
node --input-type=module - "$version" <<'JS'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const [, ,version]=process.argv
const checks=[
 ['mcp.mjs',"name:'neo',version:"],
 ['relay.mjs','macVersion:'],
]
for(const [file,prefix] of checks)
 assert(readFileSync(file,'utf8').includes(prefix+"'"+version+"'"),file+' '+prefix+' 版本不符')
console.log('Mac 签名、压缩包校验与 MCP 版本核对通过',version)
JS
