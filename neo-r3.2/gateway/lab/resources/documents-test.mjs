import {resumePair} from './resume.mjs'
import {checkReconnect} from './recheck-flow.mjs'
import {checkCitations} from './citations-test.mjs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {workspaceHost} from './workspace.mjs'
const dir=await mkdtemp(join(tmpdir(),'neo-pdf-'))
try{
 const build=name=>{
  const bin=join(dir,name)
  execFileSync('/usr/bin/swiftc',[fileURLToPath(new URL(name+'.swift',import.meta.url)),'-o',bin])
  return bin
 }
 const binary=build('PDFExcerpt')
 execFileSync(build('PDFFixture'),[dir])
 execFileSync('python3',['-I',fileURLToPath(new URL('office-fixture.py',import.meta.url)),dir])
 let t=1,reads=0
 const host=workspaceHost(dir,{now:()=>t,timeout:250}),clients=[]
 async function connect(account,grant='one'){
  const client=new Client({name:'fixture',version:'1'}),server=new McpServer({name:'lab',version:'1'})
  const binding=host.bind(server,{account,agent:'fixture',grant,session:String(clients.push(client))},()=>true)
  const [a,b]=InMemoryTransport.createLinkedPair()
  await server.connect(a);await client.connect(b)
  const call=async(name,args={})=>{
   const raw=(await client.callTool({name,arguments:args})).content[0].text
   assert(!raw.includes(dir)&&!raw.includes('PRIVATE'))
   return JSON.parse(raw)
  }
  return {binding,client,call,list:async()=> (await call('neo_document_list')).items,tools:async()=> (await client.listTools()).tools.map(x=>x.name)}
 }
 const entries=await Promise.all(['quotes.pdf','book','word','book'].map(async(file,i)=>{
  const snapshot=await readFile(join(dir,file))
  return {device:i<2?'mac':'desk',alias:['报价','库存','说明','库存'][i],format:['pdf','xlsx','docx','xlsx'][i],snapshot,load:()=>{reads++;return snapshot},valid:()=>true,until:i===2?9:15}
 }))
 const a=await connect('one'),b=await connect('two')
 assert.throws(()=>a.binding.documents([entries[0],{...entries[1],alias:'/tmp/secret'}],binary))
 assert.deepEqual(await a.tools(),['neo_workspace_discover'])
 const batch=a.binding.documents(entries,binary)
 b.binding.documents([entries[1]])
 assert.deepEqual((await b.tools()).sort(),['neo_document_list','neo_excel_cell','neo_workspace_discover'])
 const [pdf,x,w,y]=await a.list()
 assert.equal(reads,0)
 assert.deepEqual(Object.keys(x).sort(),['alias','device','expiresAtMs','format','id','tool'])
 const cell=(c,id)=>c.call(x.tool,{id,sheet:'北仓',cell:'B2'})
 assert.equal((await cell(b,x.id)).status,'scope_denied')
 assert.equal((await cell(a,w.id)).status,'scope_denied')
 assert.equal(reads,0)
 assert((await a.call(pdf.tool,{id:pdf.id,page:2})).excerpt.includes('91'))
 assert.equal((await cell(a,x.id)).excerpt,'86')
 assert.equal((await cell(a,y.id)).device,'desk')
 assert((await a.call(w.tool,{id:w.id,paragraph:2})).excerpt.includes('七天'))
 await checkCitations(a,b,pdf,x,w,y,()=>reads)
 batch.revoke(pdf.id)
 t=9
 await a.call('neo_workspace_discover')
 assert(!(await a.tools()).includes(pdf.tool)&&!(await a.tools()).includes(w.tool))
 assert.equal((await a.list()).length,2)
 const c=await connect('one')
 let release,started
 const wait=new Promise(resolve=>{started=resolve})
 const d=c.binding.documents([{...entries[1],load:()=>new Promise(resolve=>{release=resolve;started()})},{...entries[3],load:()=>Buffer.from('changed')}])
 const [slow,changed]=await c.list()
 assert.equal((await cell(c,x.id)).status,'scope_denied')
 assert.equal((await cell(c,changed.id)).status,'stale_resource')
 assert.equal((await c.list()).length,1)
 const pending=cell(c,slow.id)
 await wait;d.revoke(slow.id);release(entries[1].snapshot)
 assert.equal((await pending).status,'revoked')
 assert.deepEqual((await c.call('neo_workspace_discover')).capabilities,[])
 assert(!(await c.tools()).includes('neo_document_check'))
 let finish,entered
 const gate=new Promise(resolve=>{entered=resolve})
 const pair=c.binding.documents([entries[1],{...entries[3],load:()=>new Promise(resolve=>{finish=resolve;entered()})}])
 const selected=await c.list()
 const comparing=c.call('neo_document_check',{citations:selected.map(({id})=>({id,sheet:'北仓',cell:'B2',quote:'86'}))})
 await gate
 pair.revoke(selected[0].id)
 finish(entries[3].snapshot)
 const interrupted=await comparing
 assert(interrupted.status==='revoked'&&!interrupted.citations)
 await c.call('neo_workspace_discover')
 assert(!(await c.tools()).includes('neo_document_check'))
 pair.remove()
 let aborted=false
 c.binding.documents([{...entries[1],load:(_,signal)=>new Promise(()=>signal.addEventListener('abort',()=>{aborted=true}))}])
 const delayed=await cell(c,(await c.list())[0].id)
 assert(aborted&&delayed.status==='unavailable'&&!delayed.excerpt)
 const offers=await connect('quotes')
 const samples=await Promise.all(['a','b'].map(async(suffix,i)=>{
  const snapshot=await readFile(join(dir,'offer-'+suffix))
  return {...entries[2],stableIdentity:['device-'+suffix,'file-'+suffix,'v1','allow1'],device:i?'desk':'mac',until:15,alias:'报价',snapshot,load:()=>snapshot}
 }))
 offers.binding.documents(samples)
 const citations=await Promise.all((await offers.list()).map(async({id,tool})=>({id,paragraph:1,quote:(await offers.call(tool,{id,paragraph:1})).excerpt})))
 const offer=await offers.call('neo_document_check',{comparePrices:true,citations})
 assert(offer.verified&&offer.status==='different_text')
 assert.deepEqual(offer.price,{status:'second_higher',deltaMinor:500,currency:'USD',unit:'pc'})
 const original=structuredClone(citations)
 citations[1].quote='A17 USD 10 /pc'
 const tampered=await offers.call('neo_document_check',{comparePrices:true,citations})
 assert(tampered.status==='quote_mismatch'&&!tampered.price)
 console.log('MCP price check passed: two Word sources, USD 5 difference, altered citation blocked')
 const resumed=await connect('quotes')
 const binding=resumed.binding.documents([...samples].reverse())
 const opts={requested:true,active:()=>true,now:()=>t}
 const result=await resumePair(resumed.client,offer,opts)
 assert(result.rechecked&&result.price.deltaMinor===500)
 assert.deepEqual(result.citations.map(row=>row.device),['mac','desk'])
 binding.revoke(result.citations[0].id)
 assert.equal((await resumePair(resumed.client,offer,opts)).status,'scope_denied')
 console.log('MCP resume passed: reconnected with reversed order and new IDs, stopped on revoke')
 await checkReconnect(connect,samples,original,offer,()=>{t=15})
 t=15
 assert.deepEqual((await b.call('neo_workspace_discover')).capabilities,[])
 host.close()
 await Promise.all(clients.map(c=>c.close()))
 console.log('Workspace documents passed: 3 formats, 2 devices, metadata-only listing, per-version isolation, changed bytes, reconnect, expiry and mid-read revoke')
}finally{await rm(dir,{recursive:true,force:true})}
