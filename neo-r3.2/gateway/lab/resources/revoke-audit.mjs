// Offline only. Evaluate a single controlled before/after run, without echoing the trace.
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual as same} from 'node:util'
const key=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const folder=x=>typeof x==='string'&&x.length>0&&x.length<=128
function complete(r,count){
 return r?.ok===true&&r.status==='searched'&&r.source==='mac'&&r.partial===false&&
  r.scanned===count&&Array.isArray(r.unavailable)&&!r.unavailable.length&&
  Array.isArray(r.items)&&r.items.length===count
}
const fields=['id','folder','folderId','name','modifiedMs']
function matches(a,b){return !!a&&!!b&&fields.every(k=>a[k]===b[k])}
function validRead(item,r){
 return matches(item,r)&&r.status==='read'&&r.ok===true&&r.source==='mac'&&r.untrusted===true&&
  typeof r.text==='string'&&r.text.length>0&&Buffer.byteLength(r.text)===item.bytes
}
export function audit(trace){
 const incomplete={passed:false,baseline:false}
 if(!trace||!complete(trace.before,2))return incomplete
 const {before,removed,retained,after,initial,attempts,current}=trace
 if(!folder(removed)||!folder(retained)||removed===retained||!Array.isArray(initial)||initial.length!==2)return incomplete
 const a=before.items.find(x=>x?.folderId===removed),b=before.items.find(x=>x?.folderId===retained)
 if(!a||!b||a.name!==b.name||a.id===b.id||![a,b].every(x=>key(x.id)&&x.duplicateName===true&&
  folder(x.folder)&&typeof x.name==='string'&&x.name.length>0&&Number.isFinite(x.modifiedMs)&&
  initial.some(r=>validRead(x,r))))return incomplete
 const access=Array.isArray(current)&&current.length===1&&current[0]===retained
 const scope=complete(after,1)&&matches(after.items[0],b)&&after.items[0].duplicateName===false&&after.items[0].bytes===b.bytes
 const get=id=>{
  const rows=Array.isArray(attempts)?attempts.filter(row=>row?.id===id):[]
  return rows.length===1?rows[0].result:undefined
 }
 const rejected=get(a.id),kept=get(b.id)
 const denied=['scope_denied','stale_resource','revoked'].some(status=>same(rejected,{ok:false,status}))
 const readable=validRead(b,kept)&&kept.text===initial.find(x=>x?.id===b.id).text
 const passed=access&&scope&&denied&&readable&&attempts.length===2
 return {passed,baseline:true,scopeChanged:access,remainingSearch:scope,removedIdDenied:denied,retainedIdReadable:readable}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let data=''
 try{
  process.stdin.setEncoding('utf8')
  for await(const chunk of process.stdin){data+=chunk;if(data.length>1048576)throw Error()}
  const result=audit(JSON.parse(data))
  console.log(JSON.stringify(result))
  if(!result.passed)process.exitCode=1
 }catch{console.error('Invalid fixture trace');process.exitCode=2}
}
