import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {pdfSession} from './pdf.mjs'
const dir=await mkdtemp(join(tmpdir(),'neo-pdf-'))
const client=new Client({name:'fixture',version:'1'})
try{
 const build=name=>{
  const bin=join(dir,name)
  execFileSync('/usr/bin/swiftc',[fileURLToPath(new URL(name+'.swift',import.meta.url)),'-o',bin])
  return bin
 }
 const binary=build('PDFExcerpt')
 execFileSync(build('PDFFixture'),[dir])
 const doc=await readFile(join(dir,'quotes.pdf')),encrypted=await readFile(join(dir,'locked.pdf'))
 const server=new McpServer({name:'pdf',version:'1'})
 let time=0
 const session=pdfSession(server,binary,{now:()=>time})
 const [a,b]=InMemoryTransport.createLinkedPair()
 await server.connect(a);await client.connect(b)
 const read=async(id,page=1)=>JSON.parse((await client.callTool({name:'neo_pdf_excerpt',arguments:{id,page}})).content[0].text)
 const authorize=(snapshot,load=()=>snapshot)=>session.authorize({snapshot,load,valid:()=>true,until:1000})
 assert.equal((await read('0'.repeat(64))).status,'scope_denied')
 const g=authorize(doc)
 const first=await read(g.id),second=await read(g.id,2)
 assert(first.untrusted&&first.pages===3&&first.page===1&&first.excerpt.includes('86'))
 assert(second.page===2&&second.excerpt.includes('91')&&!second.excerpt.includes('86'))
 assert.equal((await read(g.id,3)).status,'no_text_layer')
 assert.equal((await read(g.id,4)).status,'invalid_page')
 assert.equal((await read(authorize(encrypted).id)).status,'encrypted')
 assert.equal((await read(authorize(doc,()=>encrypted).id)).status,'stale_resource')
 assert.equal((await read(authorize(doc,()=>Buffer.alloc(2097153)).id)).status,'too_large')
 assert.equal((await read(authorize(Buffer.from('invalid')).id)).status,'invalid_pdf')
 const during=authorize(doc,()=>{during.revoke();return doc})
 assert.equal((await read(during.id)).status,'revoked')
 time=1000
 assert.equal((await read(g.id)).status,'scope_denied')
 session.close()
 assert.throws(()=>authorize(doc))
 console.log('N06 passed: denied by default, two PDF pages, image-only, encrypted, invalid, size, version, revocation, expiry')
}finally{await client.close();await rm(dir,{recursive:true,force:true})}
