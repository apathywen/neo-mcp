// Cross-platform Windows node. The host injects the OS adapter. No shell or
// arbitrary executable is accepted from an AI request.
import {randomUUID} from 'node:crypto'
const allowed=new Set(['windows.launch','windows.open_url','windows.file_search'])
const fail=status=>({ok:false,status})
export function windowsAgent({adapter,deviceId='windows',clock=Date.now}={}){
 if(!adapter||typeof adapter.launch!=='function'||typeof adapter.openUrl!=='function'||typeof adapter.searchFiles!=='function')throw Error('adapter_required')
 const receipts=new Map()
 const discover=()=>({ok:true,device:{id:deviceId,platform:'windows',online:true},routes:[
  {action:'windows.launch',input:'target',targets:[],status:'ready'},
  {action:'windows.open_url',input:'url',targets:[],status:'ready'},
  {action:'windows.file_search',input:'query',targets:[],status:'ready'}]})
 async function invoke({action,value,requestId=randomUUID()}={}){
  if(!allowed.has(action)||typeof value!=='string'||!value.trim()||value.length>500)return fail('invalid_input')
  if(receipts.has(requestId))return receipts.get(requestId)
  const started=clock();let result
  try{
   if(action==='windows.launch'&&!/^[\p{L}\p{N} ._-]{1,80}$/u.test(value))return fail('invalid_target')
   if(action==='windows.open_url'&&!/^https?:\/\//i.test(value))return fail('invalid_url')
   result=action==='windows.launch'?await adapter.launch(value):action==='windows.open_url'?await adapter.openUrl(value):await adapter.searchFiles(value)
  }catch{return fail('unavailable')}
  const receipt={ok:result?.ok===true,status:result?.status||'unconfirmed',device:deviceId,platform:'windows',requestId,started,ms:Math.max(0,clock()-started),...(result?.data?{data:result.data}:{})}
  receipts.set(requestId,receipt);if(receipts.size>256)receipts.delete(receipts.keys().next().value)
  return receipt
 }
 const receipt=requestId=>receipts.get(requestId)||fail('not_found')
 return {discover,invoke,receipt}
}
