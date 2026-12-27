import assert from 'node:assert/strict'
import {run} from './neo-gateway/scripts/neo.mjs'
const root='http://127.0.0.1:28742'
assert(process.env.NEO_TEST_DIR?.includes('/.scratch/test-prefs-'))
const post=async(path,b)=>await(await fetch(root+path,{method:'POST',headers:{Origin:root,'X-Routa':'1'},body:JSON.stringify(b)})).json()
const manage=async b=>post('/gateway/manage',{revision:(await post('/gateway/manage',{op:'list'})).revision,...b})
const r=await manage({op:'create',name:'CLI fixture',allow:['mac.launch']})
const id=r.clients.at(-1).id,key=r.issued.mcpServers.neo.env.NEO_GATEWAY_KEY
const cli=(url,init)=>fetch(root+new URL(url).pathname,init)
const invoke=()=>run('invoke',{action:'mac.launch',target:'计算器'},key,cli)
assert.equal((await invoke()).status,'permission_required')
const s=await post('/state',{})
await post('/permission',{session:s.version,id:'计算器',enable:true,paired:false})
assert.equal((await invoke()).status,'launch_verified')
await manage({op:'pause',id,enabled:false})
assert.equal((await invoke()).status,'client_paused')
await manage({op:'remove',id})
assert.equal((await invoke()).status,'unauthorized')
console.log('CLI against isolated Routa passed: permissions, calculator, pause, revoke')
