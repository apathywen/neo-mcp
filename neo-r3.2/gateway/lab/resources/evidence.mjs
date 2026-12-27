// Client-side recipe for an explicitly requested, bounded comparison.
// Expected devices are stable host aliases, not executable destinations.
import {z} from 'zod'
const input=z.object({query:z.string().trim().min(1).max(120),expected:z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/)).min(2).max(8)}).strict()
const resumeSchema=z.object({token:z.string().regex(/^[a-f0-9]{64}$/),expiresAtMs:z.number().finite()}).strict()
export async function compareSources(client,options){
 const {query,expected}=input.parse(options)
 if(new Set(expected).size!==expected.length)throw Error('duplicate device')
 async function call(name,args){
  try{
   const result=await client.callTool({name,arguments:args})
   if(result.isError)return null
   const body=JSON.parse(result.content[0].text)
   return body.ok===true?body:null
  }catch{return null}
 }
 const found=await call('neo_resource_search',{query})
 const devices=Array.isArray(found?.devices)?found.devices:[]
 const items=Array.isArray(found?.items)?found.items:[]
 const searchStatus=found?.status==='searched'?'searched':'unavailable'
 const rows=await Promise.all(expected.map(async device=>{
  if(searchStatus!=='searched')return {device,status:'incomplete'}
  const state=devices.find(x=>x?.device===device)
  if(!state||state.status!=='searched'||state.partial!==false)return {device,status:'incomplete'}
  const matches=items.filter(x=>x?.device===device)
  if(matches.length!==1)return {device,status:matches.length?'ambiguous':'missing'}
  const {id,name,folderId,folder,modifiedMs}=matches[0]
  const data=await call('neo_resource_read',{id})
  if(!data||data.status!=='read'||data.id!==id||data.name!==name||data.device!==device||
     data.folderId!==folderId||data.folder!==folder||data.modifiedMs!==modifiedMs)return {device,status:'unverified'}
  const resume=resumeSchema.safeParse(data.resume)
  return {device,status:'read',name,folder,folderId,modifiedMs,id,text:data.text,untrusted:true,...(resume.success?{resume:resume.data}:{})}
 }))
 const complete=searchStatus==='searched'&&found?.partial===false&&rows.every(r=>r.status==='read')
 return {rows,complete,searchStatus,untrusted:true,guidance:complete?'逐项引用来源与修改时间，核对单位和口径后再比较。':'缺少可核对的来源，不能判定最低价。重名时先确认具体文件。'}
}
