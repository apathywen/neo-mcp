// Private protocol instance: generic execute/queue tools cannot bypass the file guard.
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'
import {protocol} from '../../connectors/protocol.mjs'
import {quoteFacts} from './customer.mjs'

const fail=status=>({ok:false,status})
const targets=['wechat','douyin','gmail']
// Fixed order, independent of the order in which the AI named the targets.
const groups=targets.reduce((sets,t)=>sets.concat(sets.map(s=>[...s,t])),[[]]).filter(s=>s.length>1)
function project(r){
 if(!r.template||!Array.isArray(r.results))return r
 const slots=r.template.split('_')
 const outcomes=slots.map((target,i)=>{
  const row=r.results.find(x=>x.step===i+1&&x.slot===target)
  if(row)return {target,status:row.status}
  // With a lost process the next write could already have happened.
  const unknown=r.status==='uncertain'&&!r.results.some(x=>x.status==='unconfirmed')
  const status=unknown?'unconfirmed':r.status==='running'?'pending':'not_attempted'
  return {target,status}
 })
 return {...r,outcomes,autoRetry:false}
}
const request={requestId:z.string().uuid()}
const tokenSchema=z.string().regex(/^[a-f0-9]{64}$/)
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
// These outcomes precede any adapter write. A lost acknowledgement or an
// in-flight revocation must never be treated as proof that nothing was saved.
const safeStops=new Set(['source_changed','source_unavailable','scope_denied','expired','not_attempted'])
function compose(target,{sku,price,days}){
 switch(target){
  case 'wechat':return `您好，${sku} 的报价为人民币 ${price} 元，交期为 ${days} 天。请问您需要多少件？`
  case 'douyin':return `今天介绍 ${sku}。报价为人民币 ${price} 元，交期为 ${days} 天。下单前请确认数量和收货时间。`
  case 'gmail':return `Subject: Quote for ${sku}\n\nHello,\n\nThe price for ${sku} is CNY ${price}. Lead time is ${days} ${days===1?'day':'days'}. Could you confirm the quantity?`
 }
}
export function fileDraftHost(directory,clock=Date.now){
 const engine=protocol({directory,clock,groups,templates:fileURLToPath(new URL('./file-recipes/',import.meta.url))})
 function bind(server,{owner,principal,grantId,client,bindings,valid,resume,writable=false}){
  if(!grantId||typeof resume!=='function')throw Error('scoped reader required')
  const api=engine.bind({owner,principal,grantId,client,bindings,valid})
  const plans=new Map(),running=new Map(),stops=new Map()
  function prune(){
   const now=clock()
   for(const [id,row] of plans)if(now>=row.expires)plans.delete(id)
   for(const [id,row] of stops)if(now<row.start||now>=row.until)stops.delete(id)
  }
  function tool(op,description,inputSchema,fn){
   server.registerTool('neo_file_draft_'+op,{description,inputSchema,annotations:{readOnlyHint:op!=='execute'}},async args=>{
    let r
    try{r=api.current()?await fn(args):fail('scope_denied')}catch{r=fail('unconfirmed')}
    if(!api.current())r=fail('scope_denied')
    return {isError:!r.ok,content:[{type:'text',text:JSON.stringify(project(r))}]}
   })
  }
  const lookup=id=>{
   const r=api.receipt(id)
   if(r.status!=='not_found')return r
   const plan=plans.get(id)
   if(!plan)return r
   return clock()>=plan.expires?fail('plan_expired'):{ok:true,status:'ready',executed:false,expires:plan.expires}
  }
  tool('receipt','按原编号逐项核对 outcomes。draft_saved 仅代表 Routa 草稿已保存，not_attempted 未执行，unconfirmed 先核对草稿箱，禁止重跑整组。',request,({requestId})=>lookup(requestId))
  tool('history','用任一已执行编号查询同一授权下关联的备稿记录。只读历史，不代表草稿仍存在、价格仍有效或已经发送。partial 时无法核实全部记录。',request,({requestId})=>{
   const chain=api.history(requestId)
   if(!chain.ok)return chain
   const saved=new Set(),review=new Set()
   const entries=chain.entries.map(({receipt,sourceChanged})=>{
    const {requestId,status,outcomes}=project(receipt)
    if(sourceChanged)for(const target of saved)review.add(target)
    for(const item of outcomes)if(item.status==='draft_saved')saved.add(item.target)
    if(outcomes.some(item=>item.status==='source_changed'))for(const target of saved)review.add(target)
    return {requestId,status,sourceChanged,outcomes}
   })
   if(chain.partial)for(const target of saved)review.add(target)
   return {ok:true,status:'historical',partial:chain.partial,entries,reviewSaved:[...review],autoRetry:false}
  })
  if(!writable)return api.release
  async function read(token){
   let r
   try{r=await resume(token)}catch{return fail('source_unavailable')}
   if(!api.current())return fail('scope_denied')
   if(r?.status==='stale_resource')return fail('source_changed')
   if(r?.ok!==true||r.resumed!==true||r.status!=='read')return fail('source_unavailable')
   const facts=quoteFacts(r.text)
   if(!facts.ok)return facts
   if(![r.device,r.folderId,r.name].every(v=>typeof v==='string'&&v.length))return fail('source_unavailable')
   const origin=digest([r.device,r.folderId,r.name,facts.sku])
   const version=digest([origin,r.modifiedMs,r.text])
   return {ok:true,facts,version,origin}
  }
  async function prepare(token,target,prior){
   prune()
   const input=Array.isArray(target)?target:[target]
   const selected=targets.filter(t=>input.includes(t))
   if(selected.length!==input.length)return fail('duplicate_target')
   const key=selected.join('_')
   const spec=api.discover().templates?.find(t=>t.key===key)
   if(!spec?.available||spec.steps.length!==selected.length||
      spec.steps.some((s,i)=>s.slot!==selected[i]||s.action!=='create'))return fail('scope_denied')
   const snapshot=await read(token)
   if(!snapshot.ok)return snapshot
   const {facts,version,origin}=snapshot
   if(prior){
    prune()
    if(stops.get(prior.id)!==prior)return fail('replan_unavailable')
    if(prior.origin!==origin)return fail('source_mismatch')
   }
   const values=Object.fromEntries(spec.steps.map(s=>[s.field,compose(s.slot,facts)]))
   const p=api.plan(key,values)
   if(!p.ok)return p
   const link=prior?{previousRequestId:prior.id,sourceChanged:prior.version!==version}:undefined
   plans.set(p.requestId,{token,version,origin,link,previous:prior?.saved??[],steps:p.steps,expires:p.expires})
   if(prior)prior.child=p.requestId
   return {...p,target,targets:selected,facts,untrusted:true,...(prior?{
    ...link,
    reviewSaved:prior.saved,autoRetry:false
   }:{})}
  }
  tool('plan','用已读报价文件的 resume.token 预检微信回复、抖音口播稿或英文邮件。target 可传单项或不重复数组，按微信、抖音、Gmail 顺序保存。需 SKU、CNY、DAYS 三项。不会写入。',{
   token:tokenSchema,target:z.union([z.enum(targets),z.array(z.enum(targets)).min(1).max(targets.length)])
  },({token,target})=>prepare(token,target))
  tool('replan','仅按原中止编号和重新读取的同源报价 token 预检未写入项。先核对 facts 及 reviewSaved 中的旧稿。不会自动保存，不得重跑原整组。',{
   ...request,token:tokenSchema
  },async({requestId:id,token})=>{
   prune()
   const prior=stops.get(id)
   const receipt=project(api.receipt(id))
   if(!prior||!['stopped','expired'].includes(receipt.status))return fail('replan_unavailable')
   if(prior.busy)return fail('checking')
   if(prior.child){
    if(plans.has(prior.child))return {ok:false,status:'already_planned',requestId:prior.child}
    delete prior.child
   }
   const remaining=receipt.outcomes.filter(o=>o.status!=='draft_saved')
   if(!remaining.length||!remaining.every(o=>safeStops.has(o.status)))return fail('replan_unavailable')
   prior.busy=true
   try{return await prepare(token,remaining.map(o=>o.target),prior)}
   finally{prior.busy=false}
  })
  async function save(id){
   const plan=plans.get(id)
   if(!plan)return lookup(id)
   if(clock()>=plan.expires)return fail('plan_expired')
   plans.delete(id)
   // Consume before dispatch to prevent sibling plans even on a lost reply.
   for(const [parent,row] of stops)if(row.child===id)stops.delete(parent)
   const result=await api.execute(id,async step=>{
    const slot=plan.steps[step-1].slot
    if(!api.discover().templates?.some(t=>t.key===slot&&t.available))return 'scope_denied'
    const snapshot=await read(plan.token)
    if(!snapshot.ok)return snapshot.status
    return snapshot.version===plan.version?true:'source_changed'
   },plan.link)
   // Retain only the source fingerprint and target labels within this live binding.
   if(['stopped','expired'].includes(result.status)&&result.results){
    prune()
    const start=clock()
    const saved=plan.previous.concat(result.results.filter(r=>r.status==='draft_saved').map(r=>r.slot))
    stops.set(id,{id,start,until:start+300000,origin:plan.origin,version:plan.version,saved})
    if(stops.size>128)stops.delete(stops.keys().next().value)
   }
   return result
  }
  tool('execute','仅按用户要求复核原文件版本并保存到 Mac 的 Routa 草稿箱。不会发送。中断后用原编号查回执。',request,({requestId:id})=>{
   if(!running.has(id))running.set(id,save(id).finally(()=>running.delete(id)))
   return running.get(id)
  })
  return api.release
 }
 return {bind,close:engine.close}
}
