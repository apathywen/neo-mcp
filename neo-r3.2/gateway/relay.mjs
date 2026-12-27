import {projectMode,suitesFor} from './project-suite.mjs'
import {projectJobs} from './project-jobs.mjs'
import {projectGrant,projectStatus} from './project-status.mjs'
import {resolveRoute} from './routing.mjs'
import {changeFolders,resourceFolders,macResource,capabilities,chooseReadingFolder,describeFolder} from './phone-tools.mjs'
import {folders,apps,phoneSites,siteCommand,defaultDrafts,extraDrafts} from './catalog.mjs'

// Data-only adapters. A caller cannot supply a prompt, shell command, URL or selector
// as the routing instruction. The Mac rechecks its own grant on every operation.
const sites=Object.keys(phoneSites)
const searchable=sites.filter(k=>phoneSites[k].search)
const phone=[...sites,'Muse','抖音','X']
const draftText=v=>typeof v==='string'&&v.trim().length>0&&v.length<=1500&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(v)
const catalog={
 'draft.create':{targets:[...defaultDrafts,...extraDrafts],input:'text'},
 'social.search':{targets:['抖音','X'],grant:'social',input:'query'},
 'mac.folder':{targets:Object.keys(folders),grant:'folder',input:'none'},
 'mac.maps':{targets:['地图'],grant:'maps',input:'query'},
 'mac.clip':{targets:['文本编辑'],grant:'web',input:'none',also:'textDoc'},
 'mac.launch':{targets:Object.keys(apps),grant:'app',input:'none'},
 'mac.note':{targets:['文本编辑'],grant:'textDoc',input:'text'},
 'mac.open':{targets:sites,grant:'web',input:'none'},
 'mac.search':{targets:searchable,grant:'web',input:'query'},
 'mac.read':{targets:['Chrome'],grant:'web',input:'none'},
 'wechat.select':{targets:['微信'],grant:'wxChat',input:'contact'},
 'phone.open':{targets:phone,phone:true,input:'none'},
 'phone.search':{targets:[...searchable,'X','抖音'],phone:true,input:'query'},
 'muse.draft':{targets:['Muse'],phone:true,input:'text'}
}
const actions=Object.keys(catalog)
const webKeys=['返回上一页','浏览器前进','刷新网页','网页向上翻页','网页向下翻页','网页回到顶部','网页跳到底部','列出网页链接']
// Built-in connectors use the host's canonical target as their stable address.
const managedActions=['mac.launch','draft.create','social.search']
function permitted(client,phone,action,target){
 const entries=client?.directory?.[action]
 if(entries===undefined&&action==='draft.create'&&extraDrafts.includes(target))return false
 return entries===undefined||entries.some(e=>e.target===target&&(phone?e.web:e.ai))
}
function setDirectory(client,b){
 const {action,entries}=b
 if(!managedActions.includes(action)||!client.allow.includes(action))return false
 const dir=client.directory??={}
 if(entries===null){delete dir[action];return true}
 const known=catalog[action].targets
 if(!Array.isArray(entries)||entries.length>known.length||entries.some(e=>
  !known.includes(e?.target)||typeof e.web!=='boolean'||typeof e.ai!=='boolean'||(!client.remote&&e.web)
 )||new Set(entries.map(e=>e.target)).size!==entries.length)return false
 dir[action]=entries.map(({target,web,ai})=>({target,web,ai}))
 return true
}
const canBrowse=c=>c.allow.includes('mac.open')&&c.allow.includes('mac.read')
const status=(s,rule,target)=>{
 if(!s.ai.enabled)return 'disabled'
 if(rule.phone&&(!s.device||!s.online))return 'offline'
 if(rule.grant==='app'&&!s.labels[target]?.startsWith('启动'))return 'unavailable'
 const right=rule.grant==='app'?target:rule.grant==='social'?(target==='X'?'xLink':'douyinLink'):rule.grant
 if((rule.also&&!s.rights[rule.also])||right&&!s.rights[right])return 'permission_required'
 return s.ai.busy?'busy':'ready'
}
// Pure preview. Never dispatch, reserve quota, or echo a contact, query or draft.
export function previewActions(routes,steps,{remaining=Infinity,busy=false,remote=false}={}){
 if(!Array.isArray(steps)||!steps.length||steps.length>5)return fail('invalid_input')
 const checks=steps.map((step,i)=>{
  const {action,target,value}=step||{}
  const rule=routes.find(r=>r.enabledForClient&&r.action===action)
  const item=rule?.targets.find(t=>t.target===target)
  let status
  if(!rule||!actions.includes(action))status='scope_denied'
  else if(!item)status='invalid_target'
  else if(Object.keys(step).some(k=>!['action','target','value'].includes(k))||
    value!==undefined&&(typeof value!=='string'||value.length>1500)||!route(action,target,value))status='invalid_input'
  else if(item.status!=='ready')status=item.status
  else if(busy)status='busy'
  else if(i>=remaining)status='quota'
  else if(item.delivery==='native_preview'&&i!==steps.length-1)status='preview_must_be_last'
  else if(rule.delivery==='manual_tap'&&i!==steps.length-1)status='manual_step_must_be_last'
  else status='ready'
  return {step:i+1,status,delivery:item?.delivery||rule?.delivery}
 })
 const blocker=checks.find(c=>c.status!=='ready')
 if(!blocker&&remote)for(const c of checks)c.requestId=randomUUID()
 return {ok:!blocker,status:blocker?'blocked':'ready',executed:false,blockedAt:blocker?.step,checks}
}

function route(action,target,value){
 const rule=catalog[action]
 const arg=value?.trim()
 if(rule.input==='none'?value!==undefined:!arg)return
 if(rule.input==='contact'&&!/^[^「」“”"，。\x00-\x1f]{1,40}$/.test(arg))return
 if(rule.input==='query'&&(arg.length>120||/[\x00-\x1f]|[。！!]$/.test(arg)))return
 const base={device:'mac',app:target,permission:rule.grant}
 if(action==='draft.create')return draftText(value)?{kind:'draft',body:arg}:undefined
 if(action==='social.search'){
  if(!arg.isWellFormed()||/^[：:]/.test(arg))return
  const text='在'+target+'搜索 '+arg
  const parsed=resolveRoute(text,{agent:'direct',device:'mac',app:target},false)
  const url=(target==='X'?'https://x.com/search?q=':'https://www.douyin.com/search/')+encodeURIComponent(arg)
  if(parsed.kind!=='social'||parsed.phone||parsed.url!==url)return
  return {...base,kind:'social',text,permission:parsed.id}
 }
 if(action==='mac.folder')return {...base,kind:'folder',app:'',text:'打开'+target+'文件夹'}
 if(action==='mac.maps')return {...base,kind:'maps',text:'在地图搜索'+arg}
 if(action==='mac.clip')return {...base,kind:'clip',app:'Chrome',text:'当前网页保存为文稿'}
 if(action==='mac.launch')return {...base,kind:'launch',permission:target,text:'打开'+target}
 if(action==='mac.note')return {...base,kind:'note',text:'新建文稿：'+arg}
 if(action==='mac.read')return {...base,kind:'read',app:'Chrome',text:'读取当前网页'}
 if(action==='wechat.select')return {...base,kind:'wechat',text:'在 Mac 微信打开与「'+arg+'」的聊天'}
 if(action==='muse.draft')return {kind:'social',device:'phone',app:'Muse',text:'交给 Muse：'+arg}
 const text=arg?'在'+target+'搜索 '+arg:'打开'+target
 if(rule.phone)return {kind:'social',device:'phone',app:target,text}
 const url=siteCommand(text)
 if(url&&url.length<=300)return {...base,kind:'web',app:'Chrome',text:'打开网站：'+url}
}

import {readFileSync,writeFileSync,existsSync,renameSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {dispatch} from './direct.mjs'

const titles={'draft.create':'写入 Mac 草稿箱（不发送）','social.search':'Mac 搜索抖音或 X（仅打开链接）','mac.folder':'访达打开文件夹','mac.maps':'地图搜索地点','mac.clip':'网页摘录转文稿','mac.launch':'启动 Mac 应用','mac.note':'新建文本编辑文稿','mac.open':'打开网站首页','mac.search':'站内搜索','mac.read':'读取当前网页摘录','wechat.select':'选中微信会话','phone.open':'手机打开链接','phone.search':'手机搜索链接','muse.draft':'准备 Muse 草稿'}
const digest=value=>createHash('sha256').update(value).digest('hex')
const fail=status=>({ok:false,status})
// Shanghai calendar days. Keep daily totals separate from message content.
const followupDay=ms=>Math.floor((ms+8*3600000)/86400000)
function followupStats(history,owner,today){
 const days=history.filter(x=>x.owner===owner&&x.count>0)
 const used=new Set(days.map(x=>x.day))
 let streak=0
 while(used.has(today-streak))streak++
 return {today:days.find(x=>x.day===today)?.count||0,activeDays:used.size,streak}
}
export function createRelay(getState,execute,chooseFolder=chooseReadingFolder){
 const dir=process.env.NEO_TEST_DIR||join(homedir(),'Library/Application Support/Routa')
 mkdirSync(dir,{mode:0o700,recursive:true})
 const jobs=projectJobs(dir)
 const path=join(dir,'gateway-v2.json')
 let db=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{enabled:true,clients:[],events:[],revision:0}
 function commit(next){
  writeFileSync(path+'.tmp',JSON.stringify(next),{mode:0o600,flush:next.drafts!==db.drafts})
  renameSync(path+'.tmp',path)
  db=next
 }
 function overview(){
  const s=getState()
  return {ok:true,enabled:db.enabled,revision:db.revision,paired:!!s.device,online:s.online,available:s.ai.enabled,
   clients:db.clients.map(({secret,...client})=>({...client,draftCount:(db.drafts||[]).filter(x=>x.owner===client.id).length})),events:db.events,
   actions:actions.map(key=>({key,managed:managedActions.includes(key),title:titles[key],ready:catalog[key].targets.filter(t=>status(s,catalog[key],t)==='ready').length,total:catalog[key].targets.length,targets:catalog[key].targets.map(target=>({target,status:status(s,catalog[key],target)}))}))}
 }
 let choosing=false
 async function manage(b){
  if(b.op==='list')return overview()
  if(b.op==='projectReview'){
   const c=db.clients.find(x=>!x.remote&&x.enabled&&x.id===b.id)
   if(!c?.project||c.project.id!==b.projectId)return fail('scope_denied')
   const rev=db.revision
   return reviewProject(c.project,()=>db.revision===rev)
  }
  if(['draftList','draftEdit','draftDelete','draftApprove','draftReport','draftUndo'].includes(b.op)){
   if(!db.clients.some(c=>c.id===b.id))return fail('invalid_client')
   const drafts=db.drafts||[]
   const now=Date.now(),today=followupDay(now)
   const history=(db.followup||[]).filter(x=>x.day>today-14&&x.day<=today).map(x=>({...x}))
   if(b.op==='draftList')return {ok:true,drafts:drafts.filter(x=>x.owner===b.id),followup:followupStats(history,b.id,today)}
   const current=drafts.find(x=>x.owner===b.id&&x.id===b.draftId)
   if(!current||current.version!==b.version)return fail('conflict')
   const next={...current,version:current.version+1}
   if(b.op==='draftEdit'){
    if(current.reportedAt)return fail('conflict')
    if(!draftText(b.text))return fail('invalid_input')
    next.text=b.text.trim()
    if(next.text!==current.text)delete next.approvedAt
   }else if(b.op!=='draftDelete'){
    if(!['微信','Gmail'].includes(current.target))return fail('invalid_target')
    if(b.op==='draftApprove'){
     if(current.approvedAt||current.reportedAt)return fail('conflict')
     next.approvedAt=now
    }else if(b.op==='draftReport'){
     if(!current.approvedAt||current.reportedAt||b.confirm!==true)return fail('conflict')
     next.reportedAt=now
     const entry=history.find(x=>x.owner===b.id&&x.day===today)
     if(entry)entry.count++
     else history.push({owner:b.id,day:today,count:1})
    }else{
     if(!current.reportedAt)return fail('conflict')
     const entry=history.find(x=>x.owner===b.id&&x.day===followupDay(current.reportedAt))
     if(entry)entry.count--
     delete next.reportedAt
    }
   }
   const updated=b.op==='draftDelete'?drafts.filter(x=>x!==current):drafts.map(x=>x===current?next:x)
   commit({...db,drafts:updated,followup:history.filter(x=>x.count>0)})
   return {ok:true,followup:followupStats(history,b.id,today),...(b.op==='draftDelete'?{}:{version:next.version,approvedAt:next.approvedAt,reportedAt:next.reportedAt})}
  }
  if(b.revision!==db.revision)return fail('conflict')
  let picked
  const project=b.op==='pickProject'
  const resource=project||b.op==='pickAIResource'
  if(resource||b.op==='pickReadingFolder'){
   const c=db.clients.find(x=>x.id===b.id)
   if(!db.enabled||!c?.enabled||(resource?c.remote:!c.remote||!c.phoneAllow?.includes('files')))return fail('scope_denied')
   if(choosing)return fail('busy')
   choosing=true
   try{
    const r=await chooseFolder(c.name,project?'project':resource)
    if(!r.ok)return fail(r.status)
    picked=project?await projectGrant(r.path):{...await describeFolder(r.path),id:randomUUID()}
    if(b.revision!==db.revision)return fail('conflict')
   }catch{return fail('folder_failed')}
   finally{choosing=false}
  }
  const next=structuredClone(db)
  const client=next.clients.find(x=>x.id===b.id)
  const valid=Array.isArray(b.allow)&&b.allow.length<=actions.length&&b.allow.every(x=>actions.includes(x))
  let issued
  if(b.op==='switch'&&typeof b.enabled==='boolean')next.enabled=b.enabled
  else if(b.op==='create'&&valid){
   if(typeof b.name!=='string'||!b.name.trim()||b.name.length>36||/[\x00-\x1f]/.test(b.name)||next.clients.some(c=>c.name===b.name.trim())||next.clients.length>=30)return fail('invalid_name')
   const key=randomBytes(32).toString('hex')
   const id=randomUUID()
   next.clients.push({id,remote:b.remote===true,name:b.name.trim(),allow:[...new Set(b.allow)],enabled:true,secret:digest(key)})
   if(!b.remote)issued={mcpServers:{neo:{command:process.execPath,args:[fileURLToPath(new URL('./mcp.mjs',import.meta.url)),'--gateway'],env:{NEO_GATEWAY_KEY:key}}}}
  }else if(!client)return fail('invalid_client')
  else if(b.op==='projectMode'&&!client.remote&&client.project&&client.project.id===b.projectId){
   const changed=projectMode(client.project,b.mode)
   if(!changed)return fail('invalid_input')
   if(changed.dispatch!==client.project.dispatch||changed.regression!==client.project.regression)jobs.forget(client.project)
   client.project=changed
  }
  else if(project&&picked)client.project=picked
  else if(b.op==='forgetProject'&&!client.remote)delete client.project
  else if((resource&&picked)||b.op==='forgetAIResource'){
   if(client.remote)return fail('scope_denied')
   const changed=changeFolders(client.resourceFolder,picked,b.folderId)
   if(!changed.ok)return changed
   client.resourceFolder=changed.value
  }
  else if(b.op==='pickReadingFolder'&&picked)client.readingFolder=picked
  else if(b.op==='forgetReadingFolder')delete client.readingFolder
  else if(b.op==='directory'){
   if(!setDirectory(client,b))return fail('invalid_input')
  }else if(b.op==='update'&&valid){
   client.allow=[...new Set(b.allow)]
   for(const k of Object.keys(client.directory||{}))if(!client.allow.includes(k))client.directory[k]=[]
  }
  else if(b.op==='pause'&&typeof b.enabled==='boolean')client.enabled=b.enabled
  else if(b.op==='remove'){next.clients=next.clients.filter(c=>c!==client);next.drafts=(next.drafts||[]).filter(x=>x.owner!==client.id);next.followup=(next.followup||[]).filter(x=>x.owner!==client.id)}
  else return fail('invalid_request')
  if(b.phoneAllow!==undefined){
   const owner=b.op==='create'?next.clients.at(-1):b.op==='update'?client:null
   if(!owner?.remote||!Array.isArray(b.phoneAllow)||b.phoneAllow.length>capabilities.length||!b.phoneAllow.every(x=>capabilities.includes(x)))return fail('invalid_request')
   owner.phoneAllow=[...new Set(b.phoneAllow)]
   if(!owner.phoneAllow.includes("files"))delete owner.readingFolder
  }
  const previous=db.clients.find(x=>x.id===b.id)?.project
  if(previous&&(!client?.project?.preview||client.project.id!==previous.id||b.op==='remove'))jobs.forget(previous)
  next.revision++
  commit(next)
  return {...overview(),issued}
 }
 async function inspectProject(c,project,authorized){
  if(!project||!c?.enabled)return fail('scope_denied')
  if(!db.enabled||!getState().ai.enabled)return fail('disabled')
  const revision=db.revision
  const valid=()=>db.enabled&&db.revision===revision&&authorized()
  const result=await projectStatus(dir,project,valid)
  if(!valid()||!getState().ai.enabled)return fail('revoked')
  const event={at:Date.now(),client:c.name,clientId:c.id,action:'project.status',target:'Mac',status:result.status}
  commit({...db,events:[event,...db.events].slice(0,40)})
  return result
 }
 function reviewProject(g,authorized){
  return jobs.review(g,()=>db.enabled&&getState().ai.enabled&&authorized())
 }
 function projectJob(g,input,authorized){
  const valid=()=>db.enabled&&getState().ai.enabled&&authorized()
  return jobs(g,input,valid)
 }
 function remoteProject(row,valid){
  return inspectProject(db.clients.find(c=>c.remote&&c.id===row.id),row.project,valid)
 }
 async function resource(c,folder,b,authorized){
  if(!db.enabled)return fail('gateway_paused')
  if(!getState().ai.enabled)return fail('disabled')
  const revision=db.revision
  const valid=()=>db.enabled&&db.revision===revision&&authorized()
  if(!valid())return fail('revoked')
  const result=await macResource(folder,b,valid)
  if(!valid()||!getState().ai.enabled)return fail('revoked')
  const event={at:Date.now(),client:c.name,clientId:c.id,action:b.query===undefined?'resource.read':'resource.search',target:'Mac',status:result.status}
  commit({...db,events:[event,...db.events].slice(0,40)})
  return result
 }
 // Not exposed through /gateway/*; remote.mjs supplies the authenticated grant.
 function remoteResource(row,b,valid){
  const c=db.clients.find(x=>x.remote&&x.enabled&&x.id===row.id)
  if(!c||!row.resource)return fail('scope_denied')
  return resource(c,row.resource,b,valid)
 }
 function draftEvidence(owner,id){
  const matches=(db.drafts||[]).filter(d=>d.owner===owner&&d.id===id)
  const item=matches[0]
  if(matches.length!==1||item.version!==1||!draftText(item.text)||!catalog['draft.create'].targets.includes(item.target))return
  return {at:item.at,target:item.target}
 }
 async function handle(op,b,remoteId,phoneUI=false,guard,reservedDraftId){
  if(op==='manage')return manage(b)
  if(!db.enabled)return fail('gateway_paused')
  const hash=typeof b.credential==='string'&&/^[a-f0-9]{64}$/.test(b.credential)?digest(b.credential):null
  const c=remoteId?db.clients.find(x=>x.remote&&x.id===remoteId):hash&&db.clients.find(x=>!x.remote&&x.secret===hash)
  if(remoteId&&!c)return fail('unauthorized')
  if(!c&&(b.credential!==undefined||op!=='discover'))return fail('unauthorized')
  if(c&&!c.enabled)return fail('client_paused')
  const s=getState()
  if(op==='projectJob'){
   if(c.remote||phoneUI)return fail('scope_denied')
   const revision=db.revision
   return projectJob(c.project,b.input,()=>db.revision===revision)
  }
  if(op==='project')return c.remote||phoneUI?fail('scope_denied'):inspectProject(c,c.project,()=>true)
  const folder=c?.resourceFolder
  if(op==='resource'){
   if(!folder||c.remote||remoteId||phoneUI)return fail('scope_denied')
   return resource(c,folder,b,()=>db.clients.some(x=>x.id===c.id&&x.enabled&&x.secret===c.secret))
  }
  if(op==='discover'||op==='plan'&&c){
   const routes=actions.filter(k=>!c||c.allow.includes(k)).map(action=>{
    const rule=catalog[action]
    return {action,enabledForClient:!!c,input:rule.input,delivery:rule.phone?'manual_tap':'mac',
     targets:rule.targets.filter(t=>permitted(c,phoneUI,action,t)).map(target=>({target,status:status(s,rule,target)})).filter(x=>x.status!=='unavailable')}
   })
   if(op==='plan')return previewActions(routes,b.steps)
   if(phoneUI&&remoteId&&canBrowse(c))routes.push({action:'mac.browser',delivery:'mac',input:'none',targets:webKeys.map(target=>({target,status:status(s,catalog['mac.read'],target)}))})
   return {ok:true,version:2,macVersion:'0.30.0',phoneOnline:!!s.online,paired:!!s.device,enabled:s.ai.enabled,busy:s.ai.busy,routes,...(c?.project&&!c.remote?{projectStatus:s.ai.enabled,projectSuites:s.ai.enabled?suitesFor(c.project):[],projectCheck:s.ai.enabled&&c.project.checks?(c.project.regression?'regression':c.project.preview?'preview':'syntax'):undefined}:{}),...(folder&&!c.remote?{resources:{source:'mac',folderCount:resourceFolders(folder).length,enabled:s.ai.enabled,types:['txt','md','csv'],maxBytes:32768,recursive:false}}:{})}
  }
  if(op!=='invoke')return fail('invalid_request')
  const {action,target,value}=b.input||{}
  const browser=phoneUI&&remoteId&&action==='mac.browser'&&webKeys.includes(target)
  if(!browser&&(!actions.includes(action)||!catalog[action].targets.includes(target)))return fail('invalid_target')
  const finish=(result,drafts=db.drafts)=>{
   const event={at:Date.now(),client:c.name,clientId:c.id,action,target,status:result.status,...(result.launch?{launch:result.launch}:{})}
   commit({...db,drafts,events:[event,...db.events].slice(0,40)})
   return {action,target,...result}
  }
  if(browser?!canBrowse(c):!c.allow.includes(action)||!permitted(c,phoneUI,action,target))return finish(fail('scope_denied'))
  if(value!==undefined&&(typeof value!=='string'||!value.trim()||value.length>1500))return finish(fail('invalid_input'))
  const plan=browser?(value===undefined?{kind:target==='列出网页链接'?'links':'web',device:'mac',app:'Chrome',permission:'web',text:target}:null):route(action,target,value)
  if(!plan)return finish(fail('invalid_input'))
  const ready=status(s,browser?catalog['mac.read']:catalog[action],target)
  if(ready!=='ready')return finish(fail(ready))
  if(plan.kind==='draft'){
   const drafts=db.drafts||[]
   if(drafts.filter(x=>x.owner===c.id).length>=30)return finish(fail('draft_limit'))
   const item={owner:c.id,id:reservedDraftId??randomUUID(),version:1,at:Date.now(),target,text:plan.body}
   return finish({ok:true,status:'draft_saved',characters:item.text.length,sent:false,
    next:'已保存到 Routa 的 Mac 草稿箱。未写入第三方应用，未发送或发布。'},[item,...drafts])
  }
  const request=async(path,data)=>{
   if(path==='state')return getState()
   const live=db.clients.find(x=>x.id===c.id)
   if(path!=='ai/ask'||getState().version!==s.version||!db.enabled||!live?.enabled||
    (browser?!canBrowse(live):!live.allow.includes(action)||!permitted(live,phoneUI,action,target)))throw Error()
   if(guard)data[Symbol.for('neo.pageGuard')]=guard
   return execute(data)
  }
  let receipt
  try{
   receipt=await dispatch(request,(result,error)=>({...result,ok:!error}),plan,s)
  }catch{receipt=fail('unconfirmed')}
  const current=db.clients.find(x=>x.id===c.id)
  if(!db.enabled||!current?.enabled||(browser?!canBrowse(current):!current.allow.includes(action)||!permitted(current,phoneUI,action,target)))return finish(fail('revoked_during_execution'))
  const output={ok:receipt.ok,status:receipt.status}
  if(receipt.status==='browser_requested')output.next='已请求默认浏览器打开搜索页。未核实加载或读取结果。'
  if(action==='mac.launch'&&receipt.launch)output.launch=receipt.launch
  if(receipt.status==='saved')output.characters=receipt.characters
  if(phoneUI&&receipt.status==='loaded'&&current.allow.includes('mac.read'))output.pageTitle=receipt.title
  if(browser&&receipt.status==='links')output.untrustedPageText=receipt.excerpt
  if(receipt.status==='read')output.untrustedPageText=receipt.excerpt
  if(receipt.status==='manual_tap_required')output.next='在 iPhone 的 Routa 中点按链接。草稿需要自行粘贴和发送。'
  return finish(output)
 }
 function recentLaunches(id){
  const c=db.clients.find(x=>x.id===id&&x.remote&&x.enabled)
  if(!db.enabled||!c?.allow.includes('mac.launch'))return []
  return db.events.filter(e=>e.clientId===id&&e.action==='mac.launch'&&permitted(c,true,e.action,e.target)&&e.launch)
   .slice(0,5).map(({target,launch})=>({target,...launch}))
 }
 return {handle,draftEvidence,reviewProject,forgetPreview:jobs.forget,projectJob,remoteProject,remoteResource,recentLaunches,account:id=>db.clients.find(x=>x.remote&&x.id===id),summary:()=>({enabled:db.enabled,active:db.clients.filter(c=>c.enabled).length,total:db.clients.length})}
}
