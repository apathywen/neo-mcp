import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
const clients=[]
const connect=async(env={})=>{
 const c=new Client({name:'fixture-'+clients.length,version:'1'})
 clients.push(c)
 await c.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs','--gateway','--allow=mac.launch'],env}))
 return c
}
const invoke=async(c,action,target,value)=>c.callTool({name:'neo_invoke',arguments:{action,target,value}})
const data=r=>JSON.parse(r.content[0].text)
const post=async(path,b={},origin='127.0.0.1:18742')=>{
 const r=await fetch('http://'+origin+'/'+path,{method:'POST',headers:{'X-Routa':'1',Origin:'http://'+origin},body:JSON.stringify(b)})
 assert(r.ok,path);return r.json()
}
try{
 const manage=async b=>post('gateway/manage',{revision:(await post('gateway/manage',{op:'list'})).revision,...b})
 const issue=async(name,allow)=>(await manage({op:'create',name,allow})).issued.mcpServers.neo.env
 const first=await issue('工作助手',['mac.launch','mac.note'])
 const second=await issue('手机助手',['phone.open','phone.search','muse.draft'])
 const read=await connect(),a=await connect(first),b=await connect(second)
 const summary=await manage({op:'list'})
 const id=summary.clients[0].id
 assert(!JSON.stringify(summary).includes(first.NEO_GATEWAY_KEY))
 assert(!JSON.stringify(summary).includes('secret'))
 const stale=await post('gateway/manage',{op:'remove',id,revision:-1})
 assert.equal(stale.status,'conflict')
 assert.deepEqual((await read.listTools()).tools.map(t=>t.name),['neo_discover'])
 assert.deepEqual((await a.listTools()).tools.map(t=>t.name).sort(),['neo_discover','neo_invoke','neo_plan','neo_project_job','neo_project_status','neo_resource_read','neo_resource_search'])
 const s=await post('state')
 const grant=async(id,enable)=>post('permission',{session:s.version,paired:false,id,enable})
 const discover=async c=>data(await c.callTool({name:'neo_discover',arguments:{}}))
 const rules=await discover(read)
 assert(rules.routes.every(x=>!x.enabledForClient))
 assert(!JSON.stringify(rules).includes(s.pin))
 assert.equal(data(await invoke(a,'mac.launch','计算器')).status,'permission_required')
 assert.equal(data(await invoke(b,'muse.draft','Muse','test')).status,'offline')
 assert((await invoke(b,'mac.launch','计算器')).isError)
 assert.equal(data(await invoke(b,'mac.launch','计算器')).status,'scope_denied')
 await grant('计算器',true)
 const preview=async steps=>data(await a.callTool({name:'neo_plan',arguments:{steps}}))
 const launch={action:'mac.launch',target:'计算器'}
 const before=(await manage({op:'list'})).events
 assert.equal((await preview([launch])).status,'ready')
 assert.equal((await preview([launch,{action:'personal.files',target:'list'}])).blockedAt,2)
 assert.equal((await preview([{...launch,value:'extra'}])).checks[0].status,'invalid_input')
 assert.deepEqual((await manage({op:'list'})).events,before)
 await manage({op:'pause',id,enabled:false})
 assert.equal((await preview([launch])).status,'client_paused')
 assert.equal(data(await invoke(a,'mac.launch','计算器')).status,'client_paused')
 await manage({op:'pause',id,enabled:true})
 await manage({op:'switch',enabled:false})
 assert.equal(data(await invoke(a,'mac.launch','计算器')).status,'gateway_paused')
 await manage({op:'switch',enabled:true})
 await manage({op:'update',id,allow:['mac.note']})
 assert.equal(data(await invoke(a,'mac.launch','计算器')).status,'scope_denied')
 await manage({op:'update',id,allow:['mac.launch','mac.note']})
 const receipt=data(await invoke(a,'mac.launch','计算器'))
 assert.equal(receipt.status,'launch_verified')
 assert(['running','foreground'].includes(receipt.launch.state))
 assert(Number.isFinite(receipt.launch.checkedAt))
 await grant('计算器',false)
 assert.equal(data(await invoke(a,'mac.launch','计算器')).status,'permission_required')
 assert.equal(data(await invoke(a,'mac.launch','终端')).status,'invalid_target')
 await grant('textDoc',true)
 const msg='打开微信，然后发送消息'
 const result=data(await invoke(a,'mac.note','文本编辑',msg))
 assert.equal(result.status,'saved')
 assert(!JSON.stringify(result).includes(msg))
 assert(!JSON.stringify(await discover(a)).includes(msg))
 const audit=await manage({op:'list'})
 assert(audit.events.some(x=>x.status==='saved'))
 assert(!JSON.stringify(audit).includes(msg))
 await manage({op:'remove',id})
 assert.equal(data(await invoke(a,'mac.launch','计算器')).status,'unauthorized')
 assert.equal((await fetch('http://'+s.lan+'/gateway/manage',{method:'POST',headers:{'X-Routa':'1'},body:'{"op":"list"}'})).status,403)
 const {key}=await post('join',{pin:s.pin,device:'iPhone'},s.lan)
 const session=await post('state')
 await post('ai/access',{enable:true,session:session.version,paired:true})
 await post('state',{key},s.lan)
 for(const [act,name,value] of [['phone.open','Gmail'],['phone.search','B站','AI & 旅行'],['muse.draft','Muse',msg]]){
  const receipt=data(await invoke(b,act,name,value))
  assert.equal(receipt.status,'manual_tap_required')
  assert(!JSON.stringify(receipt).includes(msg))
 }
 const last=(await post('state',{key},s.lan)).ai.history.at(-1)
 assert.equal(last.draft,msg);assert.equal(last.socialURL,'https://muse.ai/chat')
 console.log('Master switch, client pause, live scope changes, audit filtering, LAN rejection and permanent revocation passed')
 console.log('Three MCP clients: discovery, scope separation, grant/revoke, Mac launch, literal note, phone links and Muse draft passed')
}finally{await Promise.all(clients.map(c=>c.close()))}
