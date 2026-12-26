#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
bundle="${1:?请指定候选包目录}"
bundle="${bundle:A}"
version="${2:-0.30.0}"
stage=$(mktemp -d "${TMPDIR:-/tmp}/neo-check.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
cd "$bundle"
shasum -a 256 Neo-Mac.zip Neo-Connect.zip | diff - SHA256SUMS
ditto -x -k Neo-Mac.zip "$stage"
codesign --verify --strict "$stage/Neo.app"
ditto -x -k Neo-Connect.zip "$stage/cloud"
cd "$stage/Neo.app/Contents"
actual=$(plutil -extract CFBundleShortVersionString raw Info.plist)
[[ "$actual" == "$version" ]] || { echo "Mac 版本不符 $actual / $version"; exit 1; }
cd Resources
node --input-type=module - "$version" "$stage/cloud" <<'JS'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const [, ,version,cloud]=process.argv
const checks=[
 ['mcp.mjs',"name:'neo',version:"],
 ['relay.mjs','macVersion:'],
 [cloud+'/connect/mcp.mjs',"name:'neo-gateway',version:"],
 [cloud+'/connect/hub.mjs','result.connectVersion='],
 [cloud+'/connect/hub.mjs',"'/healthz')return send(200,{ok:true,version:"]
]
for(const [file,prefix] of checks)
 assert(readFileSync(file,'utf8').includes(prefix+"'"+version+"'"),file+' '+prefix+' 版本不符')
console.log('Mac 签名、两份压缩包校验、MCP 与服务版本核对通过',version)
JS
