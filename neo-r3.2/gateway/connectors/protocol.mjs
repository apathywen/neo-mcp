// Isolated host. Only a trusted installer supplies the catalogue, bindings and identity.
import {readFileSync,readdirSync,writeFileSync,renameSync,mkdirSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {outbox} from './outbox.mjs'
import {recipes} from './recipe.mjs'

const name=/^[a-z][a-z0-9_]{0,31}$/
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const fail=status=>({ok:false,status})
const day=86400000
const queueMs=600000
const progress={
 queued:['queued','排队中，未完成'],
 running:['running','执行中，请按原编号查询'],
 drafts_saved:['completed','已存入 Mac 草稿箱，未发送或发布'],
 expired:['expired','排队期限已到，剩余步骤未执行'],
 stopped:['stopped','任务已停止，请核对已完成的步骤'],
 cancelled:['cancelled','已取消后续步骤，已写入的草稿仍保留'],
 uncertain:['uncertain','结果未确认，请先核对草稿箱，避免重复执行']
}
const defaults=fileURLToPath(new URL('./recipes/',import.meta.url))
function catalogue(directory,groups){
 const result=new Map()
 for(const entry of readdirSync(directory,{withFileTypes:true})){
  if(!entry.name.endsWith('.json'))continue
  const key=entry.name.slice(0,-5)
  if(!entry.isFile()||!name.test(key))throw Error('Invalid template file')
  const raw=readFileSync(join(directory,entry.name),'utf8')
  if(raw.length>4096)throw Error('Template too large')
  const recipe=JSON.parse(raw)
  if(!Array.isArray(recipe?.steps)||recipe.steps.length>5)throw Error('Invalid steps')
  const fields=recipe.steps.map(s=>s.field)
  const bindings=recipe.steps.map(s=>[s.slot,s.slot])
  const mock={discover:()=>bindings.map(([id])=>({id,online:true,actions:[{key:'create',input:'text'}]}))}
  const probe=Object.fromEntries(fields.map(k=>[k,'sample']))
  if(!recipes(mock,bindings).plan(recipe,probe).ok)throw Error('Invalid recipe')
  result.set(key,{recipe,probe})
 }
 // Only the installer may combine approved single-slot drafts. Each slot
 // receives a separate value. Composite recipes cannot be nested.
 for(const slots of groups){
  if(!Array.isArray(slots)||slots.length<2||slots.length>5||new Set(slots).size!==slots.length)throw Error('Invalid group')
  const key=slots.join('_')
  if(!name.test(key)||result.has(key))throw Error('Invalid group key')
  const steps=slots.map(slot=>{
   const single=result.get(slot)?.recipe.steps
   if(single?.length!==1||single[0].slot!==slot||single[0].action!=='create')throw Error('Invalid group slot')
   return {...single[0],field:slot}
  })
  result.set(key,{recipe:{version:1,name:key,steps},probe:Object.fromEntries(slots.map(slot=>[slot,'sample']))})
 }
 return result
}

// One writer per data directory. No request arguments or draft text are written to receipts.
export function protocol({directory,templates=defaults,clock=Date.now,queueKey,groups=[]}){
 mkdirSync(directory,{recursive:true,mode:0o700})
 let catalog=catalogue(templates,groups),closed=false
 const queue=queueKey?outbox(directory,queueKey,clock):null
 const cancelling=new Set()
 const launched=new Map()
 const workers=new Set()
 const contexts=new Map()
 const pending=new Map(),running=new Set()
 // A child carries its own link in the same durable write as its receipt.
 // The in-memory index is not authority. Recheck every receipt on lookup.
 const parents=new Map(),children=new Map()
 function index(id,row){
  const parent=row.previousRequestId
  if(typeof parent!=='string'||!uuid.test(parent)||typeof row.sourceChanged!=='boolean')return
  parents.set(id,{parent,changed:row.sourceChanged})
  const existing=children.get(parent)
  children.set(parent,existing===undefined||existing===id?id:null)
 }
 const path=id=>join(directory,id+'.json')
 function purge(){
  for(const [id,p] of pending)if(p.expires<=clock())pending.delete(id)
 }
 const timer=setInterval(purge,10000)
 timer.unref()
 function clean(){
  queue?.list()
  for(const file of readdirSync(directory)){
   const id=file.slice(0,-5)
   if(!file.endsWith('.json')||!uuid.test(id)||running.has(id))continue
   const row=JSON.parse(readFileSync(path(id),'utf8'))
   if(row.started+day<=clock()){
    unlinkSync(path(id))
    const link=parents.get(id)
    if(link&&children.get(link.parent)===id)children.delete(link.parent)
    parents.delete(id)
   }else index(id,row)
  }
 }
 clean()
 const cleanup=setInterval(()=>{
  try{clean()}catch{console.warn('Routa recipe receipt cleanup failed')}
 },600000)
 cleanup.unref()
 function reload(){
  const next=catalogue(templates,groups)
  catalog=next
  pending.clear()
 }
 function bind({owner,principal,client,bindings,valid,grantId}){
  if(typeof owner!=='string'||!owner||typeof principal!=='string'||!principal||typeof valid!=='function')throw Error('Host identity required')
  const engine=recipes(client,bindings)
  if(grantId!==undefined&&(typeof grantId!=='string'||!grantId.trim()))throw Error('Invalid grant')
  const scoped=grantId!==undefined
  const enabled=!!queue&&scoped
  const scope=scoped?createHash('sha256').update(JSON.stringify([owner,principal,grantId])).digest('hex'):undefined
  const context={release}
  const sameActor=row=>row.owner===owner&&row.principal===principal
  const mine=row=>sameActor(row)&&row.scope===scope
  const bindingKey=JSON.stringify([owner,principal])
  const permitted=()=>{try{return valid()===true}catch{return false}}
  let released=false
  const localWorkers=new Set()
  function discardPlans(token){
   for(const [id,row] of pending)if(row.context===token)pending.delete(id)
  }
  if(scoped&&!closed&&permitted()){
   const previous=contexts.get(bindingKey)
   previous?.release()
   contexts.set(bindingKey,context)
  }
  const current=()=>!closed&&!released&&(!scoped||contexts.get(bindingKey)===context)&&permitted()
  function release(){
   released=true
   for(const stop of localWorkers)stop()
   discardPlans(context)
   if(contexts.get(bindingKey)===context)contexts.delete(bindingKey)
  }
  function preview(key,values,defer=false){
   const spec=catalog.get(key)
   if(!spec||!current())return fail('not_found')
   if(!values||Object.getPrototypeOf(values)!==Object.prototype||
      Object.keys(values).some(k=>!Object.hasOwn(spec.probe,k)))return fail('invalid_input')
   return engine.plan(spec.recipe,values,{defer})
  }
  function discover(){
   if(!current())return fail('scope_denied')
   const items=[]
   for(const [key,{recipe,probe}] of catalog){
    const check=preview(key,probe)
    if(!check.ok&&!(enabled&&preview(key,probe,true).ok))continue
    items.push({key,available:check.ok,queueAllowed:enabled,name:recipe.name,version:recipe.version,fields:Object.keys(probe),
     steps:recipe.steps.map(({slot,action,field})=>({slot,action,field}))})
   }
   return {ok:true,device:'mac',requiresPhone:false,templates:items}
  }
  function plan(key,values,delivery="immediate"){
   purge()
   const defer=delivery==='queued'
   if(!defer&&delivery!=='immediate'||defer&&!enabled)return fail('invalid_delivery')
   const check=preview(key,values,defer)
   if(!check.ok)return check
   if(pending.size>=128)return fail('busy')
   const requestId=randomUUID(),expires=clock()+120000
   pending.set(requestId,{defer,context,owner,principal,scope,key,values:{...values},expires,steps:check.steps})
   return {ok:true,status:'ready',device:'mac',requiresPhone:false,...(defer?{queueTtlSeconds:queueMs/1000}:{}),delivery,executed:false,requestId,expires,steps:catalog.get(key).recipe.steps.map(s=>({...s}))}
  }
  function receipt(id){
   if(!current()||typeof id!=='string'||!uuid.test(id))return fail('not_found')
   let row
   try{row=JSON.parse(readFileSync(path(id),'utf8'))}
   catch(e){return fail(e.code==='ENOENT'?'not_found':'receipt_unavailable')}
   if(!mine(row)||row.started+day<=clock())return fail('not_found')
   if(queue&&row.status==='queued'&&row.expires<=clock())queue.finish(id,row,'expired')
   const status=row.status==='running'&&!running.has(id)?'uncertain':row.status
   const [phase,message]=progress[status]||progress.uncertain
   return {ok:status==='drafts_saved'||status==='queued',requestId:id,template:row.key,
    device:'mac',status,phase,message,results:row.results,completedSteps:row.results.filter(r=>r.status==='draft_saved').length,
    ...(row.expires?{expires:row.expires,remainingSeconds:phase==='queued'?Math.max(0,Math.ceil((row.expires-clock())/1000)):0}:{})}
  }
  function history(id){
   if(!scoped)return fail('not_found')
   const first=receipt(id)
   if(!first.requestId)return first
   const entries=[],seen=new Set()
   let partial=false
   function add(r,front){
    if(!r.requestId||seen.has(r.requestId)||seen.size>=32){partial=true;return false}
    seen.add(r.requestId)
    const item={receipt:r,sourceChanged:parents.get(r.requestId)?.changed===true}
    if(front)entries.unshift(item)
    else entries.push(item)
    return true
   }
   add(first,false)
   let cursor=id
   while(parents.has(cursor)){
    const {parent}=parents.get(cursor)
    if(children.get(parent)!==cursor){partial=true;break}
    if(!add(receipt(parent),true))break
    cursor=parent
   }
   cursor=id
   while(children.has(cursor)){
    const child=children.get(cursor)
    if(!child||parents.get(child)?.parent!==cursor){partial=true;break}
    if(!add(receipt(child),false))break
    cursor=child
   }
   return {ok:true,entries,partial}
  }
  async function execute(id,beforeStep,link){
   purge()
   if(!current())return fail('scope_denied')
   const p=pending.get(id)
   if(!p||!mine(p)||p.context!==context)return receipt(id)
   pending.delete(id)
   let lineage={}
   if(link!==undefined){
    if(!scoped||!beforeStep||p.defer||typeof link?.sourceChanged!=='boolean'||
       children.has(link.previousRequestId)||!['stopped','expired'].includes(receipt(link.previousRequestId).status))return fail('replan_unavailable')
    lineage={previousRequestId:link.previousRequestId,sourceChanged:link.sourceChanged}
   }
   const check=preview(p.key,p.values,p.defer)
   if(!check.ok){
    // A guarded batch can lose a later permission after planning. Record
    // the blocked slot before returning, even though no adapter ran.
    const slot=catalog.get(p.key)?.recipe.steps[check.step-1]?.slot
    if(!beforeStep||p.defer||!slot)return check
    const blocked={...lineage,owner,principal,scope,key:p.key,status:'stopped',started:clock(),
     results:[{step:check.step,slot,status:check.status}]}
    try{writeFileSync(path(id),JSON.stringify(blocked),{flag:'wx',mode:0o600,flush:true})}
    catch{return fail('receipt_unavailable')}
    index(id,blocked)
    return receipt(id)
   }
   if(JSON.stringify(check.steps)!==JSON.stringify(p.steps))return fail('binding_changed')
   const row={...lineage,owner,principal,scope,key:p.key,status:'running',started:clock(),results:[]}
   if(p.defer&&beforeStep)return fail('invalid_delivery')
   if(p.defer){
    try{
     const waiting=queue.list()
     if(waiting.length>=128||waiting.filter(x=>x.row.owner===owner).length>=16)return fail('queue_full')
     row.expires=clock()+queueMs
     queue.seal(id,row,{grantId,values:p.values,steps:p.steps,recipe:catalog.get(p.key).recipe},true)
     return receipt(id)
    }catch{return fail('receipt_unavailable')}
   }
   return dispatch(id,row,p,check.steps,beforeStep)
  }
  async function dispatch(id,row,p,steps,beforeStep){
   const save=()=>{
    writeFileSync(path(id)+'.new',JSON.stringify(row),{mode:0o600,flush:true})
    renameSync(path(id)+'.new',path(id))
   }
   if(!p.defer){
    try{writeFileSync(path(id),JSON.stringify(row),{flag:'wx',mode:0o600,flush:true})}
    catch(e){return e.code==='EEXIST'?receipt(id):fail('receipt_unavailable')}
   }
   index(id,row)
   running.add(id)
   launched.set(id,row)
   try{
    const spec=catalog.get(p.key)
    for(const [index,step] of steps.entries()){
     if(index<row.results.length)continue
     if(cancelling.has(id)){row.status='cancelled';break}
     const expired=clock()>=p.expires
     if(expired||!current()||spec!==catalog.get(p.key)){
      if(beforeStep)row.results.push({step:index+1,slot:spec.recipe.steps[index].slot,status:expired?'expired':'scope_denied'})
      row.status=expired?'expired':'stopped'
      break
     }
     if(p.defer){
      const target=client.discover().find(t=>t.id===step.id)
      if(!target?.actions.some(a=>a.key===step.action)){row.status='stopped';break}
      if(!target.online||target.busy){
       queue.seal(id,row,p)
       return receipt(id)
      }
      // Before a side effect, persist a non-replayable state. A crash here is uncertain.
      queue.finish(id,row,'running')
     }
     // Trusted host callback only. Never serialize the guard or attach it to queued work.
     if(beforeStep){
      let reason
      try{reason=await beforeStep(index+1)}catch{reason='page_unavailable'}
      if(!current()||spec!==catalog.get(p.key))reason='scope_denied'
      if(clock()>=p.expires)reason='expired'
      if(reason!==true){
       const status=['page_changed','page_unavailable','source_unavailable','source_changed','timeout','scope_denied','expired'].includes(reason)?reason:'blocked'
       row.results.push({step:index+1,slot:spec.recipe.steps[index].slot,status})
       row.status=status==='expired'?'expired':'stopped'
       break
      }
     }
     const r=await client.invoke(step.id,step.action,p.values[step.field])
     const saved=r?.ok&&r.status==='draft_saved'&&r.sent===false
     const reason=['scope_denied','revoked_during_execution','offline','draft_limit','busy','invalid_input'].includes(r?.status)?r.status:'unconfirmed'
     row.results.push({step:index+1,slot:spec.recipe.steps[index].slot,status:saved?'draft_saved':reason})
     if(!saved){row.status=reason==='unconfirmed'?'uncertain':'stopped';break}
     save()
    }
    if(row.status==='running')row.status='drafts_saved'
    delete row.payload
    save()
    return receipt(id)
   }catch{return fail('uncertain')}
   finally{running.delete(id);launched.delete(id);cancelling.delete(id)}
  }
  function cancel(id){
   if(!enabled||!current()||typeof id!=='string'||!uuid.test(id))return fail('not_found')
   const active=launched.get(id)
   if(active&&mine(active)&&active.expires){
    cancelling.add(id)
    return {ok:true,status:'stopping',requestId:id}
   }
   const state=receipt(id)
   if(state.status!=='queued')return state
   queue.finish(id,queue.read(id),'cancelled')
   return receipt(id)
  }
  // Host only. Trigger on authenticated reconnect or an explicit readiness event.
  async function drain(){
   if(!enabled||closed)return []
   const results=[]
   for(const {id} of queue.list()){
    if(closed||contexts.get(bindingKey)!==context)break
    if(running.has(id))continue
    const row=queue.read(id)
    if(row.status!=='queued'||!sameActor(row))continue
    if(!mine(row)||!permitted()){queue.finish(id,row,'stopped');continue}
    let job
    try{job=queue.open(id,row)}catch{queue.finish(id,row,'uncertain');continue}
    const check=preview(row.key,job.values,true)
    if(job.grantId!==grantId||!check.ok||JSON.stringify(check.steps)!==JSON.stringify(job.steps)||
       JSON.stringify(catalog.get(row.key)?.recipe)!==JSON.stringify(job.recipe)){
     queue.finish(id,row,'stopped')
     results.push(receipt(id))
     continue
    }
    results.push(await dispatch(id,row,{...job,key:row.key,expires:row.expires,defer:true},job.steps))
   }
   return results
  }
  // Called by the authenticated host, never by an MCP caller.
  function startWorker(interval=2000){
   if(!current()||!Number.isInteger(interval)||interval<100)throw Error('Invalid worker')
   let active=false
   const tick=async()=>{
    if(active||closed)return
    active=true
    try{await drain()}catch{console.warn('Routa draft queue unavailable')}
    finally{active=false}
   }
   const worker=setInterval(tick,interval)
   workers.add(worker)
   worker.unref()
   void tick()
   const stop=()=>{clearInterval(worker);workers.delete(worker);localWorkers.delete(stop)}
   localWorkers.add(stop)
   return stop
  }
  return {discover,plan,execute,receipt,history,current,release,...(enabled?{cancel,drain,startWorker}:{})}
 }
 return {bind,reload,close(){closed=true;for(const context of contexts.values())context.release();for(const worker of workers)clearInterval(worker);workers.clear();clearInterval(timer);clearInterval(cleanup);pending.clear()}}
}
