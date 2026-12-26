// Only the Mac selects test cases. No user JS is imported by Node.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
export const suite='neo_catalog_v1'
export const directSuite='neo_dispatch_v1'
export function suitesFor(g){
 return [...(g.regression?['catalog.mjs']:[]),...(g.dispatch?['direct.mjs']:[])]
}
export function projectMode(g,mode){
 if(!g)return
 if(mode==='dispatchOn'||mode==='dispatchOff'){
  if(!g.checks||!g.preview)return
  return {...g,dispatch:mode==='dispatchOn'}
 }
 if(!['off','syntax','preview','regression'].includes(mode))return
 const preview=['preview','regression'].includes(mode)
 return {...g,checks:mode!=='off',preview,regression:mode==='regression',dispatch:preview&&!!g.dispatch}
}
// Arguments and replies stay inside QuickJS. No request reaches a real device.
const dispatchCases=[
 [{enabled:false},'disabled:0'],[{busy:true},'busy:0'],[{device:'phone'},'offline:0'],
 [{permission:'web'},'permission_required:0'],[{kind:'research'},'permission_required:0'],
 [{error:'请开启辅助功能'},'accessibility_required:1'],[{answer:'已向 Mac 发送打开操作'},'launch_requested:1'],
 [{launch:{state:'foreground'}},'launch_verified:1'],[{launch:{state:'running'}},'launch_verified:1'],
 [{launch:{state:'unknown'}},'unconfirmed:1'],[{kind:'note',answer:'已写入并核对 3 个字符'},'saved:1'],
 [{answer:'无法核对'},'unconfirmed:1']
]
const dispatchProbe=`(async (dispatch,input)=>{
 const c=JSON.parse(input)
 let calls=0
 const request=async()=>{calls++;return {history:[{text:'fixture',from:'Mac',answer:c.answer||'ok',error:c.error,launch:c.launch}]}}
 const state={ai:{enabled:c.enabled!==false,busy:c.busy},rights:{},labels:{}}
 const result=await dispatch(request,r=>r,{text:'fixture',device:c.device||'mac',kind:c.kind||'launch',permission:c.permission},state)
 return result.status+':'+calls
})`
const cases=[
 ['微信','微信'],['WeChat','微信'],['  we CHAT ','微信'],['谷歌浏览器','Chrome'],
 ['VS Code','Visual Studio Code'],['PPT','PowerPoint'],['zoom 会议','Zoom'],
 ['电报','Telegram'],['剪映','剪映专业版'],['闹钟','时钟'],['',''],['不存在的客户端','']
]
async function evaluate(text,id){
 const direct=id===directSuite
 const {getQuickJS}=await import('quickjs-emscripten')
 const vm=(await getQuickJS()).newContext()
 const deadline=Date.now()+600
 let timedOut=false
 vm.runtime.setMemoryLimit(12*1024*1024)
 vm.runtime.setMaxStackSize(256*1024)
 vm.runtime.setInterruptHandler(()=>timedOut=Date.now()>deadline)
 const held=[]
 function take(result){
  if(result.error){result.error.dispose();throw Error()}
  held.push(result.value)
  return result.value
 }
 try{
  const probe=direct?take(vm.evalCode(dispatchProbe)):null
  const mod=take(vm.evalCode(text,direct?'direct.mjs':'catalog.mjs',{type:'module'}))
  const fn=vm.getProp(mod,direct?'dispatch':'canonical')
  held.push(fn)
  if(vm.typeof(fn)!=='function')return {status:'missing_export'}
  const failures=[],checks=direct?dispatchCases:cases
  for(const [i,[input,expected]] of checks.entries()){
   const arg=vm.newString(direct?JSON.stringify(input):input)
   held.push(arg)
   let value=take(direct?vm.callFunction(probe,vm.undefined,fn,arg):vm.callFunction(fn,vm.undefined,arg))
   if(direct){
    const jobs=vm.runtime.executePendingJobs(32)
    if(jobs.error){jobs.error.dispose();return {status:'evaluation_error'}}
    const state=vm.getPromiseState(value)
    if(state.type!=='fulfilled'){
     state.error?.dispose()
     return {status:'evaluation_error'}
    }
    value=state.value
    held.push(value)
   }
   const ok=expected?vm.typeof(value)==='string'&&vm.getString(value)===expected:vm.typeof(value)==='undefined'
   if(!ok)failures.push(i+1)
  }
  return {status:failures.length?'failed':'passed',total:checks.length,passed:checks.length-failures.length,failures}
 }catch{return {status:timedOut?'timeout':'evaluation_error'}}
 finally{for(const h of held.reverse())h.dispose();vm.dispose()}
}
if(!isMainThread&&[suite,directSuite].includes(workerData?.suite)){
 try{parentPort.postMessage(await evaluate(workerData.text,workerData.suite))}
 catch{parentPort.postMessage({status:'runner_unavailable'})}
}
export function runSuite(text,signal,id=suite){
 if(![suite,directSuite].includes(id))return Promise.resolve({status:'unknown_suite'})
 if(signal?.aborted)return Promise.resolve({status:'cancelled'})
 return new Promise(resolve=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:{suite:id,text},env:{},execArgv:[],stdout:true,stderr:true,resourceLimits:{maxOldGenerationSizeMb:64}})
  let done=false
  function finish(result){
   if(done)return
   done=true
   clearTimeout(timer)
   signal?.removeEventListener('abort',abort)
   worker.terminate().finally(()=>resolve(result))
  }
  const abort=()=>finish({status:'cancelled'})
  const timer=setTimeout(()=>finish({status:'timeout'}),4000)
  worker.once('message',finish)
  worker.once('error',()=>finish({status:'runner_unavailable'}))
  worker.once('exit',()=>finish({status:'runner_unavailable'}))
  signal?.addEventListener('abort',abort,{once:true})
 })
}
