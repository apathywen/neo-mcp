import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const {phoneControl}=await import(process.env.NEO_OFFICE_RESOURCES?pathToFileURL(process.env.NEO_OFFICE_RESOURCES+'/phone-tools.mjs'): './phone-tools.mjs')
const dir=mkdtempSync(tmpdir()+'/neo-office-'),id=randomUUID()
let grant=true
const call=(method,name,page,data)=>phoneControl({dir,id,body:{tool:'files',method,name,page,data},valid:()=>true,gateway:{summary:()=>({enabled:true}),account:()=>({enabled:true,phoneAllow:grant?['files']:[]})}})
const read=(name,page=1)=>call('preview',name,page)
try{
 for(const name of ['示例.docx','示例.xlsx','示例.pptx','缓存.xlsx','限制.docx']){
  assert((await call('upload',name,1,readFileSync('.scratch/office/'+name,'base64'))).ok)
 }
 const word=await read('示例.docx')
 assert.equal(word.pages,2,JSON.stringify(word).slice(0,120))
 assert.match(word.text,/报价单 <img src=x> & 中文/)
 assert.match((await read('示例.docx',2)).text,/最后一行/)
 const sheet=await read('示例.xlsx')
 assert.equal(sheet.pages,2)
 assert.match(sheet.text,/B2 99/)
 assert.match(sheet.text,/D2 .*未计算/)
 assert(!sheet.text.includes('隐藏行'))
 assert.match((await read('示例.xlsx',2)).text,/二月明细/)
 assert.match((await read('缓存.xlsx')).text,/商品.*缓存.*12/)
 assert.match((await read('示例.pptx')).text,/第一张/)
 assert.match((await read('示例.pptx',2)).text,/第二张/)
 assert.equal((await read('示例.pptx',3)).ok,false)
 assert.equal((await read('限制.docx')).ok,false)
 grant=false
 assert.equal((await read('示例.docx')).status,'scope_denied')
 console.log('Office round trip passed: Word pages, Excel shared/inline, cache, hidden rows and sheets, slide ordering, bounds and revoke')
}finally{rmSync(dir,{recursive:true,force:true})}
