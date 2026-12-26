import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {officeSession} from './office.mjs'
const dir=await mkdtemp(join(tmpdir(),'neo-xls-'))
const client=new Client({name:'fixture',version:'1'})
try{
 execFileSync('python3',['-I',fileURLToPath(new URL('office-fixture.py',import.meta.url)),dir])
 const server=new McpServer({name:'office',version:'1'})
 const host=officeSession(server)
 const [a,b]=InMemoryTransport.createLinkedPair()
 await server.connect(a);await client.connect(b)
 const call=async(name,args)=>{
  const raw=(await client.callTool({name,arguments:args})).content[0].text
  assert(!raw.includes('PRIVATE'))
  return JSON.parse(raw)
 }
 const cell=(id,sheet='北仓',cell='B2')=>call('neo_excel_cell',{id,sheet,cell})
 const para=(id,paragraph)=>call('neo_word_paragraph',{id,paragraph})
 async function allow(file,format='xlsx'){
  const snapshot=await readFile(join(dir,file))
  return host.authorize({snapshot,format,load:()=>snapshot,valid:()=>true,until:Date.now()+60000})
 }
 assert.equal((await cell('0'.repeat(64))).status,'scope_denied')
 const book=await allow('book'),word=await allow('word','docx')
 const price=await cell(book.id)
 assert(price.untrusted&&price.excerpt==='86'&&price.sheet==='北仓'&&price.cell==='B2')
 assert.equal((await cell(book.id,'南仓')).excerpt,'91')
 assert.equal((await cell(book.id,'北仓','A2')).excerpt,'样品')
 for(const [sheet,ref] of [['内部','B2'],['北仓','D2'],['北仓','B3'],['未知','B2']])
  assert.equal((await cell(book.id,sheet,ref)).status,'location_unavailable')
 assert.equal((await cell(book.id,'北仓','C2')).status,'formula_not_evaluated')
 for(const file of ['external','macro'])assert.equal((await cell((await allow(file)).id)).status,'preview_failed')
 assert.equal((await cell(word.id)).status,'format_mismatch')
 assert.equal((await para(word.id,1)).excerpt,'')
 assert.equal((await para(word.id,2)).excerpt,'报价 86\n七天')
 assert((await para(word.id,3)).clipped)
 assert.equal((await para(word.id,4)).status,'location_unavailable')
 assert.equal((await para((await allow('oversize','docx')).id,1)).status,'preview_failed')
 book.revoke()
 assert.equal((await cell(book.id)).status,'scope_denied')
 for(const [file,format,expected] of [['book','xlsx','B2 86'],['word','docx','报价 86']]){
  const r=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('../../office-reader.mjs',import.meta.url)),format,'1'],{input:await readFile(join(dir,file))}))
  assert(r.ok&&r.text.includes(expected)&&!r.text.includes('PRIVATE'))
 }
 console.log('N07 passed: workbook order, cells, paragraphs, formula, hidden data, external link, macro, ZIP limit, revoke and legacy previews')
}finally{await client.close();await rm(dir,{recursive:true,force:true})}
