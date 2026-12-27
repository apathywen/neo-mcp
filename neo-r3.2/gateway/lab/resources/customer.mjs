import {draftHint} from './guidance.mjs'
// Lab only. No browser access is provided by this module. The host injects a scoped
// page reader, a per-caller recipe binding and a live permission check.
import {createHash} from 'node:crypto'
import {z} from 'zod'
const fail=status=>({ok:false,status})
const hash=s=>createHash('sha256').update(s).digest('hex')
const idSchema={requestId:z.string().uuid()}
const customer=[['wechat','reply'],['gmail','email']]
function expected(steps){
 return steps?.length===2&&customer.every(([slot,field],i)=>steps[i].slot===slot&&steps[i].field===field&&steps[i].action==='create')
}
// Deliberately narrow input contract for the synthetic product catalogue.
// Neither page instructions nor free-form product claims become draft text.
export function productFacts(text){
 if(typeof text!=='string'||text.length>4096||!text.startsWith('Chrome · '))return fail('no_page')
 return quoteFacts(text.split(/\r?\n/).slice(1).join('\n'))
}
export function quoteFacts(text){
 if(typeof text!=='string'||text.length>4096)return fail('invalid_product')
 const fields=new Map()
 for(const line of text.split(/\r?\n/)){
  const match=/^(SKU|CNY|DAYS): (.*)$/.exec(line)
  if(!match)continue
  if(fields.has(match[1]))return fail('ambiguous_product')
  fields.set(match[1],match[2])
 }
 const missing=['SKU','CNY','DAYS'].filter(key=>!fields.has(key))
 if(missing.length)return {...fail('missing_fields'),missing}
 const sku=fields.get('SKU'),price=fields.get('CNY'),days=fields.get('DAYS')
 if(!/^[A-Z][A-Z0-9-]{1,20}$/.test(sku)||!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(price)||Number(price)<=0||!/^\d{1,3}$/.test(days)||+days<1||+days>365)return fail('invalid_product')
 return {ok:true,sku,price,days:+days}
}
function compose({sku,price,days}){
 return {
  reply:'您好，'+sku+' 的页面报价为人民币 '+price+' 元，交期为 '+days+' 天。请问您需要多少件？',
  email:'Subject: Quote for '+sku+'\n\nHello,\n\nThe listed price for '+sku+' is CNY '+price+'. The stated lead time is '+days+(days===1?' day.':' days.')+' Could you confirm the quantity you need?'
 }
}
export function registerCustomer(server,{api,readPage,valid,writable=false,clock=Date.now,timeoutMs=5000}){
 const plans=new Map(),executing=new Map(),blocked=new Map()
 // Retain only a fixed reason after a failed page check, never page text or a draft.
 function remember(id,status){
  if(blocked.size>=128)blocked.delete(blocked.keys().next().value)
  blocked.set(id,{status,until:clock()+120000})
  return fail(status)
 }
 const allowed=()=>{try{return valid()===true&&api.current()===true}catch{return false}}
 function tool(name,description,inputSchema,fn,readOnlyHint=true){
  server.registerTool(name,{description,inputSchema,annotations:{readOnlyHint}},async args=>{
   let result
   try{result=allowed()?await fn(args):fail('scope_denied')}
   catch{result=fail('unconfirmed')}
   if(!allowed())result=fail('scope_denied')
   return {isError:!result.ok,content:[{type:'text',text:JSON.stringify({...result,guidance:draftHint(result)})}]}
  })
 }
 const receipt=id=>{
  const r=api.receipt(id)
  if(r.template==='customer')return r
  if(r.status==='receipt_unavailable')return fail('receipt_unavailable')
  const previous=blocked.get(id)
  if(previous&&clock()<previous.until)return fail(previous.status)
  blocked.delete(id)
  if(executing.has(id))return {ok:true,status:'checking'}
  const plan=plans.get(id)
  if(plan)return plan.expires<=clock()?fail('plan_expired'):{ok:true,status:'ready',executed:false,expires:plan.expires}
  return fail('not_found')
 }
 tool('neo_customer_receipt','查询本账号与当前 AI 的双稿回执。仅核实 Routa 本地保存状态，不代表已发送。',idSchema,({requestId})=>receipt(requestId))
 if(!writable)return
 async function snapshot(){
  if(!allowed())return fail('scope_denied')
  const ctrl=new AbortController()
  let timer,page
  try{
   page=await Promise.race([readPage(ctrl.signal),new Promise(resolve=>{
    timer=setTimeout(()=>{resolve(null);ctrl.abort()},timeoutMs)
   })])
  }catch{return fail('page_unavailable')}
  finally{clearTimeout(timer)}
  if(ctrl.signal.aborted)return fail('timeout')
  if(!allowed())return fail('scope_denied')
  if(!page?.ok||page.status!=='read')return fail('page_unavailable')
  const facts=productFacts(page.untrustedPageText)
  if(!facts.ok)return facts
  return {ok:true,facts,version:hash(page.untrustedPageText)}
 }
 tool('neo_customer_plan','从获准的当前 Chrome 样例页核对 SKU、人民币价格与交期，预检微信回复和英文邮件两份草稿。不写入。缺项时不要猜测。',{},async()=>{
  for(const [id,p] of plans)if(p.expires<=clock())plans.delete(id)
  const spec=api.discover().templates?.find(t=>t.key==='customer')
  if(!spec?.available||!expected(spec.steps))return fail('template_unavailable')
  const s=await snapshot()
  if(!s.ok)return s
  const p=api.plan('customer',compose(s.facts))
  if(!p.ok||!expected(p.steps)||p.executed!==false||p.requiresPhone!==false)return fail('plan_blocked')
  plans.set(p.requestId,{version:s.version,expires:p.expires})
  return {...p,facts:s.facts,untrusted:true}
 })
 async function execute(id){
  const plan=plans.get(id)
  if(!plan)return receipt(id)
  plans.delete(id)
  if(clock()>=plan.expires)return remember(id,'plan_expired')
  const s=await snapshot()
  if(!s.ok)return remember(id,s.status)
  if(s.version!==plan.version)return remember(id,'page_changed')
  if(clock()>=plan.expires)return remember(id,'plan_expired')
  if(!allowed())return fail('scope_denied')
  return api.execute(id,async step=>{
   if(step===1)return allowed()?true:'scope_denied'
   const next=await snapshot()
   if(!next.ok)return next.status
   return next.version===plan.version?true:'page_changed'
  })
 }
 tool('neo_customer_execute','仅应用户要求，按预检编号复核页面并将两份草稿保存到 Mac 的 Routa 草稿箱。不发送。断线请查原编号。',idSchema,({requestId:id})=>{
  if(!executing.has(id))executing.set(id,execute(id).finally(()=>executing.delete(id)))
  return executing.get(id)
 },false)
}
