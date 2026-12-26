import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readFile,writeFile,symlink,link,rename,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {registerGateway} from './gateway.mjs'
import {createRelay} from './relay.mjs'

const root=await mkdtemp(join(tmpdir(),'neo-resources-'))
process.env.NEO_TEST_DIR=join(root,'settings')
const folder=join(root,'docs')
let selected=folder
let enabled=true
const start=()=>createRelay(()=>({ai:{enabled},rights:{},labels:{},online:false}),null,async(name,ai)=>{
 assert.equal(ai,true)
 return {ok:true,path:selected}
})
let relay=start()
const manage=async(op,b={})=>relay.handle('manage',{op,revision:(await relay.handle('manage',{op:'list'})).revision,...b})
const server=new McpServer({name:'neo',version:'1'})
const client=new Client({name:'sample',version:'1'})
try{
 await mkdir(folder)
 const name='产品 报价.md',file=join(folder,name)
 await writeFile(file,'虚构样品 20 元')
 await writeFile(join(root,'outside'),'private')
 await symlink(join(root,'outside'),join(folder,'报价链接.md'))
 await link(join(root,'outside'),join(folder,'报价硬链.txt'))
 await writeFile(join(folder,'.报价.md'),'hidden')
 await writeFile(join(folder,'报价.csv'),'a'.repeat(32769))
 await mkdir(join(folder,'sub'))
 await writeFile(join(folder,'sub','报价.txt'),'nested')
 const a=await manage('create',{name:'A',allow:[]})
 const id=a.clients[0].id
 process.env.NEO_GATEWAY_KEY=a.issued.mcpServers.neo.env.NEO_GATEWAY_KEY
 const b=await manage('create',{name:'B',allow:[]})
 const other=b.issued.mcpServers.neo.env.NEO_GATEWAY_KEY
 const remote=(await manage('create',{name:'phone',remote:true,allow:[],phoneAllow:['files']})).clients.at(-1)
 assert.equal((await manage('pickAIResource',{id:remote.id})).status,'scope_denied')
 registerGateway(server,{request:(path,args)=>relay.handle(path.slice(8),args),guarded:f=>f,reply:(v,isError)=>({content:[{type:'text',text:JSON.stringify(v)}],isError})})
 const [t,u]=InMemoryTransport.createLinkedPair()
 await server.connect(t);await client.connect(u)
 const call=async(name,args={})=>JSON.parse((await client.callTool({name,arguments:args})).content[0].text)
 const search=()=>call('neo_resource_search',{query:'报价'})
 const read=id=>call('neo_resource_read',{id})
 assert.equal((await search()).status,'scope_denied')
 assert.ok((await manage('pickAIResource',{id})).ok)
 relay=start()
 assert.equal((await call('neo_discover')).resources.source,'mac')
 const result=await search()
 assert.deepEqual(result.items.map(x=>x.name),[name])
 assert.ok(!JSON.stringify(result).includes(folder))
 const token=result.items[0].id
 assert.equal((await read(token)).text,'虚构样品 20 元')
 assert.equal((await relay.handle('resource',{id:token,credential:other})).status,'scope_denied')
 assert.equal((await relay.handle('resource',{id:token},remote.id)).status,'scope_denied')
 // Restore the previous on-disk shape before adding a second directory.
 const prefs=join(process.env.NEO_TEST_DIR,'gateway-v2.json')
 const legacy=JSON.parse(await readFile(prefs,'utf8'))
 const owner=legacy.clients.find(c=>c.id===id)
 owner.resourceFolder=owner.resourceFolder[0]
 await writeFile(prefs,JSON.stringify(legacy))
 relay=start()
 assert.equal((await read(token)).text,'虚构样品 20 元')
 assert.equal((await call('neo_discover')).resources.folderCount,1)
 assert.equal((await manage('pickAIResource',{id})).status,'duplicate_folder')
 selected=join(root,'other','docs')
 await mkdir(selected,{recursive:true})
 await writeFile(join(selected,name),'second')
 assert.ok((await manage('pickAIResource',{id})).ok)
 relay=start()
 const both=await search()
 assert.equal(both.scanned,2)
 assert.equal(both.items.length,2)
 assert(both.items.every(x=>x.folder==='docs'&&x.duplicateName))
 assert.equal(new Set(both.items.map(x=>x.folderId)).size,2)
 const second=both.items.find(x=>x.id!==token)
 assert.equal((await read(second.id)).text,'second')
 await rename(selected,selected+'-old')
 const partial=await search()
 assert(partial.partial&&partial.unavailable[0].folderId===second.folderId)
 assert.equal((await read(token)).text,'虚构样品 20 元')
 await rename(selected+'-old',selected)
 assert.ok((await manage('forgetAIResource',{id,folderId:second.folderId})).ok)
 assert.equal((await read(second.id)).status,'stale_resource')
 assert.equal((await read(token)).text,'虚构样品 20 元')
 console.log('Same folder and file names, partial results and independent revocation passed')
 await writeFile(file,'new')
 assert.equal((await read(token)).status,'stale_resource')
 const fresh=(await search()).items[0].id
 enabled=false
 assert.equal((await read(fresh)).status,'disabled')
 enabled=true
 await manage('pause',{id,enabled:false})
 assert.equal((await read(fresh)).status,'client_paused')
 await manage('pause',{id,enabled:true})
 await rename(folder,folder+'-old');await mkdir(folder)
 assert.equal((await search()).status,'resource_unavailable')
 await manage('forgetAIResource',{id})
 relay=start()
 assert.equal((await read(fresh)).status,'scope_denied')
 const events=(await manage('list')).events
 assert.ok(events.some(x=>x.status==='read'))
 assert.doesNotMatch(JSON.stringify(events),/报价|虚构样品/)
 console.log('Local MCP search/read, persistence, version checks, isolation, link filtering, pause and revocation passed')
}finally{
 await client.close();await server.close()
 await rm(root,{force:true,recursive:true})
}
