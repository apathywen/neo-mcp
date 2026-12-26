import {mkdtempSync,writeFileSync,symlinkSync,linkSync,mkdirSync,renameSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const root=mkdtempSync(join(tmpdir(),'neo-reading-')),dir=process.env.NEO_TEST_DIR=join(root,'settings')
const {createRelay}=await import('./relay.mjs')
const {phoneControl}=await import('./phone-tools.mjs')
let folder=join(root,'资料')
const open=()=>createRelay(()=>({ai:{enabled:true},rights:{},labels:{}}),null,async()=>({ok:true,path:folder}))
let gateway=open()
const admin=async(op,b={})=>gateway.handle('manage',{revision:(await gateway.handle('manage',{op:'list'})).revision,op,...b})
const add=async name=>(await admin('create',{name,remote:true,phoneAllow:['files'],allow:[]})).clients.at(-1).id
try{
 mkdirSync(folder)
 mkdirSync(join(folder,'nested'))
 writeFileSync(join(folder,'报价.txt'),'选中文件')
 writeFileSync(join(root,'other.txt'),'outside')
 linkSync(join(root,'other.txt'),join(folder,'hard.txt'))
 symlinkSync(join(root,'other.txt'),join(folder,'link.txt'))
 const id=await add('A'),other=await add('B')
 const pick=async()=>{assert((await admin('pickReadingFolder',{id,path:root})).ok);return gateway.account(id).readingFolder.id}
 let folderId=await pick()
 gateway=open()
 const call=(method,name='报价.txt',client=id)=>phoneControl({gateway,dir,id:client,valid:()=>true,body:{tool:'files',method,name,folderId}})
 assert.deepEqual((await call('list')).items.map(x=>x.name),['报价.txt'])
 assert.equal((await call('preview')).text,'选中文件')
 for(const n of ['hard.txt','link.txt','../other.txt'])assert.equal((await call('preview',n)).ok,false)
 for(const m of ['upload','rename','download','reveal'])assert.equal((await call(m)).status,'scope_denied')
 assert.equal((await call('list','',other)).status,'scope_denied')
 assert(!JSON.stringify(await gateway.handle('discover',{},id)).includes(folder))
 await admin('forgetReadingFolder',{id})
 assert.equal((await call('preview')).status,'scope_denied')
 const old=folderId
 folderId=await pick()
 assert.notEqual(old,folderId)
 renameSync(folder,folder+'old')
 mkdirSync(folder)
 writeFileSync(join(folder,'报价.txt'),'replaced')
 assert.equal((await call('preview')).ok,false)
 await admin('update',{id,allow:[],phoneAllow:[]})
 assert(!gateway.account(id).readingFolder)
 console.log('Read-only folder: persistence, account isolation, path restrictions, replacement and revocation passed')
}finally{rmSync(root,{recursive:true,force:true})}
