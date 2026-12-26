const typeKey=/^[a-z][a-z0-9_]{1,31}$/
const actionKey=/^[a-z][a-z0-9_]{0,31}(\.[a-z][a-z0-9_]{0,31})?$/
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\x00-\x1f]/.test(value)
const operations=new Set(['read_status','create_draft'])
const inputs=new Set(['none','text'])
const fail=status=>({ok:false,status})
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>keys.includes(key))&&keys.every(key=>Object.hasOwn(value,key))

// Config is data only. It cannot provide code, a URL, a shell command, headers,
// or a credential. The host owns the operation handlers and the app session.
export function validateAppConfigs(configs){
 if(!Array.isArray(configs)||configs.length===0||configs.length>64)return fail('invalid_input')
 const types=new Set()
 const normalized=[]
 for(const config of configs){
  if(!exact(config,['type','name','actions'])||!typeKey.test(config.type)||!text(config.name,96)||types.has(config.type))return fail('invalid_input')
  if(!Array.isArray(config.actions)||config.actions.length===0||config.actions.length>16)return fail('invalid_input')
  const keys=new Set(),actions=[]
  for(const action of config.actions){
   if(!exact(action,['key','label','input','operation'])||!actionKey.test(action.key)||keys.has(action.key)||!text(action.label,128)||!inputs.has(action.input)||!operations.has(action.operation))return fail('invalid_input')
   keys.add(action.key)
   actions.push({key:action.key,label:action.label,input:action.input,operation:action.operation})
  }
  types.add(config.type)
  normalized.push({type:config.type,name:config.name,actions})
 }
 return {ok:true,configs:normalized}
}

export function configuredAdapters(configs,host){
 const check=validateAppConfigs(configs)
 if(!check.ok||!host||typeof host.online!=='function'||typeof host.invoke!=='function')throw Error('Invalid app adapter configuration')
 return new Map(check.configs.map(config=>[config.type,{
  create(){
   const actions=new Map(config.actions.map(action=>[action.key,{
    label:action.label,input:action.input,
    valid:value=>action.input==='none'?value===undefined:typeof value==='string'&&value.trim().length>0&&value.length<=1500
   }]))
   return {
    online:()=>host.online(config.type)===true,
    actions,
    async run(key,value){
     const action=config.actions.find(item=>item.key===key)
     if(!action)return fail('invalid_target')
     const result=await host.invoke({type:config.type,operation:action.operation,value})
     return result&&typeof result.ok==='boolean'&&typeof result.status==='string'?result:fail('unconfirmed')
    }
   }
  }
 }]))
}
