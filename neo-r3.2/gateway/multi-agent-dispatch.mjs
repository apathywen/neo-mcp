import {randomUUID} from 'node:crypto'
import {aiClients,planAgentHandoff} from './multi-agent-catalog.mjs'

const known=new Set(aiClients.map(x=>x.id))
const safeId=x=>typeof x==='string'&&known.has(x)
const safeRequest=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)
const fail=(status,extra={})=>({ok:false,status,...extra})

// Host-side adapter. A handler is installed by an authenticated AI connector.
// The dispatcher passes a bounded task envelope, never credentials or cookies.
export function createDispatch({now=Date.now,maxTasks=128}={}){
  const agents=new Map()
  const grants=new Map()
  const receipts=new Map()
  const calls=new Map()
  const register=(id,{handler,connected=true}={})=>{
    if(!safeId(id)||typeof handler!=='function')return fail('invalid_agent')
    agents.set(id,{id,handler,connected:Boolean(connected)})
    return {ok:true,id,connected:Boolean(connected)}
  }
  const setOnline=(id,connected)=>{
    const agent=agents.get(id)
    if(!agent)return fail('not_found')
    agent.connected=Boolean(connected)
    return {ok:true,id,connected:agent.connected}
  }
  const grant=(agent,app,allowed=true)=>{
    if(!safeId(agent)||typeof app!=='string'||app.length>40)return fail('invalid_input')
    const set=grants.get(agent)||new Set()
    allowed?set.add(app):set.delete(app)
    grants.set(agent,set)
    return {ok:true}
  }
  const view=requestId=>receipts.get(requestId)
  async function dispatch({from,to,task,apps=[],requestId=randomUUID()}={}){
    if(!safeRequest(requestId))return fail('invalid_request_id')
    if(receipts.has(requestId))return {...receipts.get(requestId),replayed:true}
    if(receipts.size>=maxTasks)return fail('busy')
    const target=agents.get(to),source=agents.get(from)
    const plan=planAgentHandoff({from,to,task,apps,connected:[...agents.values()].filter(x=>x.connected).map(x=>x.id),grants:Object.fromEntries((grants.get(to)||[]).values().map(x=>[x,true]))})
    if(!plan.ok)return {...plan,requestId}
    if(!source?.connected||!target?.connected)return fail('offline',{requestId})
    const envelope=Object.freeze({requestId,from,to,task:task.trim(),apps:plan.apps.map(x=>x.id),issuedAt:now()})
    calls.set(requestId,(calls.get(requestId)||0)+1)
    let result
    try{result=await target.handler(envelope)}catch{result={ok:false,status:'handler_failed'}}
    const receipt={ok:result?.ok===true,status:result?.ok===true?'dispatch_verified':'dispatch_failed',requestId,from,to,task:envelope.task,apps:envelope.apps,issuedAt:envelope.issuedAt,finishedAt:now(),targetStatus:typeof result?.status==='string'?result.status:'unconfirmed'}
    receipts.set(requestId,receipt)
    return receipt
  }
  return {register,setOnline,grant,dispatch,receipt:view,calls:requestId=>calls.get(requestId)||0,clear:()=>{agents.clear();grants.clear();receipts.clear();calls.clear()}}
}
