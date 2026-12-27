#!/bin/zsh
set -eu
cd "${0:A:h}"
mkdir -p .scratch/research/weixin
cp *.mjs index.html .scratch/research/
cp weixin/commands.mjs .scratch/research/weixin/
mkdir -p .scratch/research/mobile
cp mobile/*.png mobile/manifest.webmanifest .scratch/research/mobile/
cd .scratch/research
sed -i '' 's/18742/29742/g;s/8080/29080/g' server.mjs mcp.mjs
export NEO_TEST_DIR="$PWD/prefs-$$"
node server.mjs &
pid=$!
trap 'kill $pid 2>/dev/null || true' EXIT
sleep 1
kill -0 $pid
node --input-type=module <<'JS'
import {command,run} from './weixin/commands.mjs'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import assert from 'node:assert/strict'
const post=async(path,b={})=> (await fetch('http://127.0.0.1:29742/'+path,{method:'POST',headers:{'X-Routa':'1'},body:JSON.stringify(b)})).json()
const c=new Client({name:'test',version:'1'})
await c.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs','--weixin']}))
try{
const send=q=>run(command(q),async(name,args)=>JSON.parse((await c.callTool({name,arguments:args},undefined,{timeout:150000})).content[0].text))
const topic='调研 便携咖啡机'
assert.match(await send(topic),/管理长期授权/)
assert.match(await send('更多应用'),/腾讯会议/)
const s=await post('state')
for(const id of ['textDoc','research','web'])await post('permission',{id,enable:true,session:s.version,paired:false})
console.log(await send('在GitHub搜playwright'))
const result=await send(topic)
const entry=(await post('state')).ai.history.at(-1)
console.log(result,entry.error,entry.steps,entry.document?.length)
assert.match(result,/已在 Mac 保存/)
}finally{await c.close()}
JS
