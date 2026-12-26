// The isolated host provides a stable, private 32-byte key. Never accept keys from MCP.
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'
import {readFileSync,readdirSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const aad=(id,row)=>Buffer.from(JSON.stringify([id,row.owner,row.principal,row.key,row.started,row.expires,row.results]))
export function outbox(directory,key,clock){
 if(!Buffer.isBuffer(key)||key.length!==32)throw Error('Expected host queue key')
 const path=id=>join(directory,id+'.json')
 const read=id=>JSON.parse(readFileSync(path(id),'utf8'))
 function save(id,row,create=false){
  const file=path(id)
  writeFileSync(create?file:file+'.new',JSON.stringify(row),{flag:create?'wx':'w',mode:0o600,flush:true})
  if(!create)renameSync(file+'.new',file)
 }
 function seal(id,row,job,create=false){
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(aad(id,row))
  const data=Buffer.concat([iv,cipher.update(JSON.stringify(job),'utf8'),cipher.final(),cipher.getAuthTag()])
  row.payload=data.toString('base64')
  row.status='queued'
  save(id,row,create)
 }
 function open(id,row){
  const data=Buffer.from(row.payload,'base64')
  const d=createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
  d.setAAD(aad(id,row))
  d.setAuthTag(data.subarray(-16))
  return JSON.parse(Buffer.concat([d.update(data.subarray(12,-16)),d.final()]).toString('utf8'))
 }
 function finish(id,row,status){
  delete row.payload
  row.status=status
  save(id,row)
 }
 function list(){
  const jobs=[]
  for(const file of readdirSync(directory)){
   if(!file.endsWith('.json')||!uuid.test(file.slice(0,-5)))continue
   const id=file.slice(0,-5),row=read(id)
   if(row.status!=='queued')continue
   if(row.expires<=clock())finish(id,row,'expired')
   else jobs.push({id,row})
  }
  return jobs.sort((a,b)=>a.row.started-b.row.started)
 }
 return {list,open,read,seal,finish}
}
