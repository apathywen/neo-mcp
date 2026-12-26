import {orderHint} from './guidance.mjs'
import {z} from 'zod'
import {registry} from '../../connectors/registry.mjs'

// Configuration selects fields on an already installed read-only driver.
// Never accept an adapter, session, endpoint or caller identity from MCP.
const manifest=z.object({
 type:z.string().regex(/^[a-z][a-z0-9_]{1,31}$/),
 name:z.string().regex(/^[\p{L}\p{N} _-]{1,40}$/u).refine(x=>x===x.trim()),
 action:z.literal('order.status'),input:z.literal('orderId'),
 permission:z.literal('orders.read'),receipt:z.literal('order_state'),
 lookupField:z.enum(['orderId','reference']),stateField:z.enum(['state','fulfillment'])
}).strict()
const orderId=z.string().regex(/^[A-Z][A-Z0-9-]{1,31}$/)
const state=z.enum(['pending','processing','shipped','delivered','cancelled'])
const fail=status=>({ok:false,status})
const reply=r=>({isError:!r.ok,content:[{type:'text',text:JSON.stringify(r)}]})

export function orderHost(config,{now=Date.now,timeout=3000}={}){
 const definitions=z.array(manifest).min(1).max(16).parse(config)
 const adapters=new Map(),apps=new Map()
 for(const def of definitions){
  if(adapters.has(def.type)||apps.has(def.name))throw Error('duplicate application')
  const app={def}
  apps.set(def.name,app)
  function live(session){
   if(!session||session!==app.session)return false
   try{if(now()<session.until&&session.valid()===true)return true}catch{}
   if(app.session===session)app.session=undefined
   return false
  }
  adapters.set(def.type,{create:()=>({
   online:()=>live(app.session),
   actions:new Map([[def.action,{label:'只读订单状态',input:def.input,valid:v=>orderId.safeParse(v).success}]]),
   async run(_,value,allowed){
    const current=app.session
    if(!live(current))return fail('login_required')
    const abort=new AbortController()
    let timer
    try{
     const row=await Promise.race([
      current.lookup({[def.lookupField]:value},abort.signal),
      new Promise(resolve=>{timer=setTimeout(()=>{resolve(undefined);abort.abort()},timeout)})
     ])
     if(!allowed())return fail('revoked_during_execution')
     if(!live(current))return fail('login_required')
     if(abort.signal.aborted)return fail('timeout')
     if(row===null)return fail('not_found')
     if(!row||row[def.lookupField]!==value)return fail('unconfirmed')
     const verified=state.safeParse(row[def.stateField])
     if(!verified.success)return fail('unconfirmed')
     return {ok:true,status:def.receipt,state:verified.data}
    }finally{clearTimeout(timer)}
   }
  })})
 }
 const book=registry(adapters)
 for(const app of apps.values()){
  const added=book.add(app.def)
  if(!added.ok)throw Error('invalid application')
  app.id=added.id
 }
 // One host per Ettune account. Each authenticated AI gets its own opaque principal.
 function login(name,{subject,until,valid,lookup}){
  const app=apps.get(name)
  if(!app||typeof subject!=='string'||!subject.trim()||!Number.isFinite(until)||until<=now()||typeof valid!=='function'||typeof lookup!=='function')throw Error('invalid session')
  if(app.subject!==undefined&&app.subject!==subject){
   app.session=undefined
   throw Error('different application account')
  }
  app.subject=subject
  const session={until,valid,lookup}
  app.session=session
  return ()=>{if(app.session===session)app.session=undefined}
 }
 function bind(server){
  const principal=Symbol(),api=book.bind(principal)
  let closed=false
  const enabled=new Set()
  function set(name,permission){
   const app=apps.get(name)
   if(!app||closed||!(permission===false||permission===app.def.permission))throw Error('invalid permission')
   if(!book.configure(app.id,principal,permission?[app.def.action]:[]).ok)throw Error('grant failed')
   if(permission)enabled.add(name)
   else enabled.delete(name)
  }
  server.registerTool('neo_order_apps',{description:'查看已获准查询订单状态的样例应用。登录失效须由本人处理。',annotations:{readOnlyHint:true}},async()=>reply({
   ok:true,apps:api.discover().map(({id,name,online})=>({id,name,ready:online,guidance:orderHint(online?'ready':'login_required'),action:apps.get(name).def.action}))
  }))
  server.registerTool('neo_order_status',{description:'仅在已批准的应用中核对一个订单的状态。login_required 时请用户在应用自行登录，勿索取凭据。',inputSchema:{appId:z.string().uuid(),orderId},annotations:{readOnlyHint:true}},async({appId,orderId})=>{
   const r=await api.invoke(appId,'order.status',orderId)
   const result=r.status==='offline'?fail('login_required'):r
   return reply(result.ok?result:{...result,guidance:orderHint(result.status)})
  })
  return {set,close(){for(const name of enabled)set(name,false);closed=true}}
 }
 return {login,bind}
}
