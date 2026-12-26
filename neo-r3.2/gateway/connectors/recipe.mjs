// Offline v1. Host binds a principal and specific instance IDs, data never grants permissions.
const shape=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))
const key=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,31}$/.test(x)
export function recipes(client,bindings){
 const slots=new Map(bindings)
 function plan(recipe,values,{defer=false}={}){
  const fail=(status,step=0)=>({ok:false,status,step})
  if(!shape(recipe,['version','name','steps'])||recipe.version!==1||typeof recipe.name!=='string'||!recipe.name.trim()||recipe.name.length>48||
     !Array.isArray(recipe.steps)||recipe.steps.length<1||recipe.steps.length>5)return fail('invalid_recipe')
  const found=client.discover(),steps=[],used=new Set()
  for(const [index,s] of recipe.steps.entries()){
   if(!shape(s,['slot','action','field'])||!key(s.slot)||!key(s.field)||s.action!=='create')return fail('invalid_recipe',index+1)
   const id=slots.get(s.slot),target=found.find(t=>t.id===id)
   if(!target?.actions.some(a=>a.key==='create'&&a.input==='text'))return fail('scope_denied',index+1)
   if(used.has(id))return fail('duplicate_target',index+1)
   used.add(id)
   if(!defer&&(!target.online||target.busy))return fail(target.online?'busy':'offline',index+1)
   const value=values&&Object.hasOwn(values,s.field)?values[s.field]:null
   if(typeof value!=='string'||!value.trim()||value.length>1500||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value))return fail('invalid_input',index+1)
   steps.push({id,action:s.action,field:s.field})
  }
  return {ok:true,status:'ready',steps}
 }
 // Only called by the trusted host after explicit execution. No retries or rollback.
 async function execute(recipe,values){
  const check=plan(recipe,values)
  if(!check.ok)return check
  const jobs=check.steps.map(s=>({...s,value:values[s.field]})),results=[]
  for(const s of jobs){
   const r=await client.invoke(s.id,s.action,s.value)
   results.push({id:s.id,status:r.status})
   if(!r.ok||r.status!=='draft_saved'||r.sent!==false)return {ok:false,status:'stopped',results}
  }
  return {ok:true,status:'drafts_saved',results}
 }
 return {plan,execute}
}
