import {randomUUID,createHmac} from 'node:crypto'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const run=promisify(execFile)
const uuid=()=>randomUUID().toUpperCase()
export function generate(base){
 const actions=[]
 function action(name,params={}){
  const id=uuid()
  actions.push({WFWorkflowActionIdentifier:'is.workflow.actions.'+name,WFWorkflowActionParameters:{UUID:id,...params}})
  return id
 }
 function ref(OutputUUID,OutputName){return {WFSerializationType:'WFTextTokenAttachment',Value:{Type:'ActionOutput',OutputUUID,OutputName}}}
 function get(path){
  const url=action('url',{WFURLActionURL:base+'/'+path})
  return action('downloadurl',{WFURL:ref(url,'URL'),WFHTTPMethod:'GET'})
 }
 const group=uuid(),branch=uuid()
 action('comment',{WFCommentActionText:'Routa 微信接收器（实验）。运行时仅向自己的 Mac 询问是否打开微信。约 5 分钟后结束，随时可以停止。不读聊天，不发送消息。'})
 action('repeat.count',{WFControlFlowMode:0,GroupingIdentifier:group,WFRepeatCount:60})
 const response=get('poll')
 const text=action('detect.text',{WFInput:ref(response,'Contents of URL')})
 action('conditional',{GroupingIdentifier:branch,WFControlFlowMode:0,WFCondition:4,WFConditionalActionString:'NEO_WECHAT',WFInput:{Type:'Variable',Variable:ref(text,'Text')}})
 action('openapp',{App:{BundleIdentifier:'com.tencent.xin',Name:'微信'},WFAppIdentifier:'com.tencent.xin',WFAppName:'微信'})
 get('done')
 action('conditional',{GroupingIdentifier:branch,WFControlFlowMode:2})
 action('repeat.count',{GroupingIdentifier:group,WFControlFlowMode:2})
 return {WFWorkflowName:'Routa 微信接收器',WFWorkflowClientVersion:'2600.0',WFWorkflowMinimumClientVersion:900,WFWorkflowTypes:[],WFWorkflowActions:actions}
}
async function sign(base){
 const dir=await mkdtemp(join(tmpdir(),'neo-ios-'))
 try{
  await writeFile(join(dir,'input.json'),JSON.stringify(generate(base)),{mode:0o600})
  await run('/usr/bin/plutil',['-convert','binary1','-o','unsigned.shortcut','input.json'],{cwd:dir})
  await run('/usr/bin/shortcuts',['sign','--mode','anyone','-i','unsigned.shortcut','-o','Routa.shortcut'],{cwd:dir,timeout:45000})
  return await readFile(join(dir,'Routa.shortcut'))
 }finally{await rm(dir,{recursive:true,force:true})}
}
export function receiver(host,digest){
 const path='/receiver/'+createHmac('sha256',digest).update('neo-ios-wechat-v1').digest('hex')
 let response,last=0,delivery,closed=false
 const signed=new Map()
 const online=()=>!closed&&Date.now()-last<12000
 function finish(value){
  if(!response)return
  clearTimeout(response.timer)
  const cb=response.cb;response=null;cb(value,200,'text/plain')
 }
 function close(){closed=true;finish('IDLE');last=0;delivery=null}
 function queue(entry){
  if(!online()){entry.answer='微信接收器未运行。请在 iPhone 上启动快捷指令后重试。本次没有发送。';return}
  if(delivery){entry.answer='上一条请求仍在等待回执。';return}
  entry.answer='等待 iPhone 接收…'
  const task=delivery={entry,taken:false}
  if(response)take()
  setTimeout(()=>{
   if(delivery!==task)return
   entry.answer=task.taken?'快捷指令已取走请求，但未收到打开动作的回执。':'iPhone 未在有效期内取走请求，已取消。'
   delivery=null
  },18000).unref()
 }
 function take(){
  delivery.taken=true
  delivery.entry.answer='iPhone 已取走请求，等待快捷指令回执。'
  finish('NEO_WECHAT')
 }
 function handle(req,send){
  if(closed||!req.url.startsWith(path+'/'))return false
  last=Date.now()
  if(req.url===path+'/done'){
   if(delivery?.taken){
    delivery.entry.answer='快捷指令已执行到打开微信之后。Routa 未读取手机屏幕，无法核实前台画面。'
    delivery=null
   }
   send('OK',200,'text/plain');return true
  }
  if(req.url!==path+'/poll')return false
  finish('IDLE')
  response={cb:send,timer:setTimeout(()=>finish('IDLE'),5000)}
  if(delivery&&!delivery.taken)take()
  return true
 }
 function download(address=host){
  if(!signed.has(address))signed.set(address,sign('http://'+address+path).catch(e=>{signed.delete(address);throw e}))
  return signed.get(address)
 }
 return {online,queue,close,handle,download}
}
