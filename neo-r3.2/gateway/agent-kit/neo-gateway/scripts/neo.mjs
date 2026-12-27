import {pathToFileURL} from 'node:url'
export async function run(op,input,credential,transport=fetch){
 const fail=status=>({ok:false,status})
 if(!['discover','invoke'].includes(op))return fail('usage')
 if(op==='invoke'&&!credential)return fail('credential_required')
 const call=async(path,body={})=>{
  const r=await transport('http://127.0.0.1:18742/gateway/'+path,{
   method:'POST',headers:{'X-Routa':'1','Content-Type':'application/json'},
   body:JSON.stringify({credential,...body}),signal:AbortSignal.timeout(path==='invoke'?32000:5000),redirect:'error'})
  if(!r.ok)throw Error()
  return r.json()
 }
 let dispatched=false
 try{
  const d=await call('discover')
  if(!d.ok||op==='discover')return d
  if(!input||Object.keys(input).some(k=>!['action','target','value'].includes(k)))return fail('invalid_input')
  const route=d.routes.find(r=>r.action===input.action&&r.enabledForClient)
  if(!route)return fail('scope_denied')
  const t=route.targets.find(t=>t.target===input.target)
  if(!t)return fail('invalid_target')
  if(t.status!=='ready')return fail(t.status)
  if(route.input==='none'?input.value!==undefined:typeof input.value!=='string'||!input.value.trim()||input.value.length>1500)return fail('invalid_input')
  dispatched=true
  return await call('invoke',{input})
 }catch{return fail(dispatched?'unconfirmed':'gateway_unavailable')}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const op=process.argv.length===3?process.argv[2]:null
 let input,result
 try{
  if(op==='invoke'){
   let raw=''
   process.stdin.setEncoding('utf8')
   for await(const part of process.stdin){raw+=part;if(raw.length>8000)throw Error()}
   input=JSON.parse(raw)
  }
  result=await run(op,input,process.env.NEO_GATEWAY_KEY)
 }catch{result={ok:false,status:'invalid_input'}}
 console.log(JSON.stringify(result))
 if(!result.ok)process.exitCode=1
}
