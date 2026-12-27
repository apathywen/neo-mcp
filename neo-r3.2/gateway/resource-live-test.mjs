import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
const url='http://127.0.0.1:28742'
assert.ok(process.env.NEO_TEST_DIR&&process.env.HOME===process.env.NEO_TEST_DIR)
const post=async b=>{
 const r=await fetch(url+'/gateway/manage',{method:'POST',headers:{Origin:url,'X-Routa':'1'},body:JSON.stringify(b)})
 assert.ok(r.ok)
 return r.json()
}
const manage=async b=>post({revision:(await post({op:'list'})).revision,...b})
const c=new Client({name:'resource-fixture',version:'1'})
try{
 const {clients,issued}=await manage({op:'create',name:'AI fixture',allow:[]})
 const id=clients.at(-1).id
 await c.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs','--gateway'],env:issued.mcpServers.neo.env}))
 const call=async(name,args={})=>JSON.parse((await c.callTool({name,arguments:args})).content[0].text)
 const find=()=>call('neo_resource_search',{query:'报价'})
 assert.equal((await find()).status,'scope_denied')
 assert.ok((await manage({op:'pickAIResource',id})).ok)
 const hit=await find()
 assert.equal(hit.status,'searched')
 const read=()=>call('neo_resource_read',{id:hit.items[0].id})
 assert.equal((await read()).text.trim(),'交期 7 天')
 assert.ok((await manage({op:'forgetAIResource',id})).ok)
 assert.equal((await read()).status,'scope_denied')
 console.log('stdio MCP → local HTTP gateway → fixture file → revoke passed')
}finally{await c.close()}
