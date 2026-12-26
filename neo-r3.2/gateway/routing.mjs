import {nativeCommand,phoneSites,siteCommand,researchTopic} from './catalog.mjs'
import {workflow} from './workflow.mjs'
import {operation,publicURL} from './tools.mjs'
import {labels,appName} from './permissions.mjs'
export const macApps=Object.keys(labels).filter(name=>labels[name].startsWith('启动'))
const phoneApps={'微信':'wechat','相机':'camera','照片':'photos','文件':'file'}
export function resolveRoute(text,options,paired){
 const {agent='auto',device='auto',app=''}=options||{}
 const error=error=>({error})
 if(!['auto','codex','direct'].includes(agent)||!['auto','mac','phone'].includes(device)||typeof app!=='string')return error('未知执行方式')
 if(!paired&&device==='phone')return error('请先连接手机')
 const route={agent,device,app}
 if(agent==='codex')return {route,kind:'chat'}
 // An explicit payload is data, including any punctuation or command-like text.
 const explicit=text.trim().match(/^(新建文稿|网页搜索|打开网站)[：:]([\s\S]*)$/)
 if(explicit){
  const [,label,raw]=explicit,arg=raw.trim()
  const memo=label==='新建文稿',op=memo?'text':label==='网页搜索'?'search':'goto'
  if(device==='phone'||app&&app!==(memo?'文本编辑':'Chrome'))return error('请将目标设为 Mac 并清除应用选择。')
  if(!arg||arg.length>(memo?1500:300)||(!memo&&/[\r\n]/.test(arg)))return error('请检查输入内容或长度。')
  if(op==='goto'){
   if(!/^(?:https:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?:[/?#][^\s\\]*)?$/i.test(arg))return error('请输入公开的 HTTPS 网站地址。')
   try{publicURL(arg)}catch{return error('请输入公开的 HTTPS 网站地址。')}
  }
  return {kind:'operation',route,id:memo?'textDoc':'web',op,arg}
 }
 const native=nativeCommand(text)
 if(native){
  if(device==='phone'||app&&app!==(native.action==='maps'?'地图':native.action==='clip'?'Chrome':'访达'))return error('请将目标设为 Mac 并清除其他应用选择。')
  if(native.action==='clip')return {kind:'workflow',route,steps:[{op:'read',id:'web',title:'读取当前网页摘录'},{op:'save',id:'textDoc',title:'保存并核对文稿'}]}
  return {kind:'operation',route,id:native.action,op:native.action,arg:native.value}
 }
 const task=text.trim().match(/^(AI\s*)?网页任务[：:]\s*([\s\S]+)$/i)
 if(task){
  if(device==='phone'||app&&app!=='Chrome')return error('网页任务使用 Mac 的独立 Chrome，请检查设备和应用选择。')
  return {kind:'webPlan',route,request:task[2].trim(),model:!!task[1]}
 }
 const controls=text.trim().match(/^(?:请帮我|帮我|请)?(?:打开(?:网页)?练习页|网页控制|(?:查看|列出)?网页控件|(?:点击按钮|填写输入框)[：: ]*[「“]?([^」”\n]{1,80})[」”]?)$/)
 if(controls){
  if(device==='phone'||app&&app!=='Chrome')return error('请将设备改为 Mac，应用选择 Chrome。')
  return {kind:'operation',route,id:'webControl',op:controls[0].endsWith('练习页')?'practice':'controls',arg:controls[1]?.trim()}
 }
 const muse=text.trim().match(/^(?:请帮我|帮我|请)?(?:在)?(?:手机|iPhone)?(?:上)?(?:打开|进入|启动)\s*(?:(?:手机|iPhone)(?:上|里)?的?)?\s*Muse\s*(对话|聊天|搜索|资料库|记忆|设置)?[。！!]?$/i)
 const draft=text.trim().match(/^(?:交给|转给)\s*Muse[：:]\s*([\s\S]+)$/i)
 if(muse||draft||app==='Muse'){
  if(!paired||device==='mac'||app&&app!=='Muse')return error('请先配对 iPhone，目标设备选择手机，应用选择 Muse。')
  const page=muse?.[1]||'对话'
  const path=({对话:'chat',聊天:'chat',搜索:'search',资料库:'library',记忆:'memory',设置:'settings'})[page]
  const body=draft?.[1]||(!muse&&!/^(打开|启动|Muse)$/i.test(text.trim())?text.trim():'')
  return {kind:'social',phone:true,route,name:'Muse',label:page,url:'https://muse.ai/'+path,draft:body}
 }
 const topic=researchTopic(text)
 if(topic){
  if(device==='phone'||app)return error('请将目标设为 Mac 并清除应用选择。')
  return {kind:'workflow',route,steps:[{op:'research',id:'research',arg:topic,title:'联网调研并对比竞品'},{op:'save',id:'textDoc',title:'保存并核对文稿'}]}
 }
 if(/^(?:请帮我|帮我|请)?\s*(?:调研|竞品调研)/.test(text.trim()))return error('请输入 100 字以内的产品名，例如「调研 便携咖啡机」。')
 const compactSite=text.trim().replace(/^(?:请帮我|帮我|请)\s*/,'')
 const mobileSite=compactSite.replace(/^(在|用|打开)\s*(?:手机|iphone)(?:上|里)?的?\s*/i,'$1')
 const chosenSite=Object.hasOwn(phoneSites,app)
 let url=siteCommand(mobileSite)
 if(chosenSite&&!url&&/^(?:打开|启动|首页)$/.test(compactSite))url=siteCommand('打开'+app)
 if(chosenSite&&!url&&/^(搜索|搜)/.test(compactSite))url=siteCommand('在'+app+compactSite)
 if(url&&chosenSite&&device==='mac'&&mobileSite===compactSite){
  const site=phoneSites[app]
  if(![site.home,site.search].includes(new URL(url).hostname)||url.length>300)return error('请检查选中的平台或缩短关键词。')
  return {kind:'operation',route,id:'web',op:'goto',arg:url}
 }
 if(url&&(device==='phone'||mobileSite!==compactSite||chosenSite)){
  if(!paired||device==='mac')return error('请配对手机并检查目标设备。')
  const host=new URL(url).hostname
  const name=Object.keys(phoneSites).find(k=>[phoneSites[k].home,phoneSites[k].search].includes(host))
  if(!name||app&&app!==name||url.length>300)return error('请检查手机应用和搜索词长度。')
  return {kind:'social',phone:true,route,name,url,label:new URL(url).search?'搜索页':'首页'}
 }
 if(chosenSite)return error(phoneSites[app].search?'请输入「打开」或「搜索 关键词」。':'目前只支持打开该服务首页。')
 if(url){
  if(device==='phone'||app&&app!=='Chrome'||url.length>300)return error('请使用 Mac 的独立 Chrome 并缩短关键词。')
  return {kind:'operation',route,id:'web',op:'goto',arg:url}
 }
 const social=socialRoute(text,route,paired)
 if(social)return social
 const batch=workflow(text,route)
 if(batch)return batch
 const op=operation(text,route)
 if(op)return op
 const compact=text.replace(/\s+/g,'').replace(/[。！!]+$/,'')
 const phone=/^(?:请|帮我|请帮我|麻烦)?(?:在|用)?(?:手机|iPhone)(?:上|端)?(?:打开|启动)|(?:打开|启动)(?:手机|iPhone)/i.test(compact)
 const mac=/(?:打开|启动)(?:Mac|电脑)|(?:Mac|电脑)(?:上|端)?(?:打开|启动)/i.test(compact)
 const name=appName(compact.replace(/(?:手机|iPhone)(?:上|端)?(?:的)?/ig,''))
 const photo=/^(?:帮我|请|请帮我)?(?:用手机|让手机|在手机上)?(?:拍照|拍一张照片|打开相机|打开手机相机)$/.test(compact)
 const file=/^(?:请|帮我)?(?:从手机|让手机|手机)?(?:选择|上传|传|发送)(?:一张|一个)?(图片|照片|文件)$/.exec(compact)
 const shortcut=photo?'相机':file?file[1]==='文件'?'文件':'照片':''
 let target=device
 if((mac&&target==='phone')||(phone&&target==='mac'))return error('文字和所选设备不一致，请更改设备')
 if(target==='auto')target=phone||shortcut||(!mac&&paired&&(app||name)==='微信')?'phone':'mac'
 const action=app||shortcut||name
 if(app&&!(device==='phone'?Object.hasOwn(phoneApps,app):macApps.includes(app)))return error('该设备没有这个应用入口')
 if(app&&((name&&name!==app)||(shortcut&&shortcut!==app)))return error('文字和所选应用不一致，请更改应用')
 const command=action&&[action,'打开','启动','打开'+action,'启动'+action,'选择'+action,'拍照'].includes(compact)
 if(action&&(command||name||shortcut)){
  if(target==='phone'){
   if(!paired)return error('请先连接手机')
   if(!Object.hasOwn(phoneApps,action))return error('手机暂不支持这个操作，请选择 Mac')
   return {route,kind:'phone',action:phoneApps[action],name:action}
  }
  if(!macApps.includes(action))return error('这个操作需要选择手机')
  return {route,kind:'launch',name:action}
 }
 if(agent==='direct')return error('仅设备操作无法处理这句话。请选择应用并发送，或改用自动模式。')
 if(device==='phone'&&/图库|mac相册|电脑相册/i.test(compact))return error('访问 Mac 图库请将设备改为 Mac')
 return {route,kind:'chat'}
}

function socialRoute(text,route,paired){
 const {app,device}=route
 const clean=text.trim().replace(/^(?:请帮我|请|帮我|麻烦你?)\s*/,'').replace(/[。！!]+$/,'')
 const platform=/^(?:(?:在|用|打开|启动|进入)\s*)?(?:(手机|iPhone|电脑|Mac)(?:端|上)?的?\s*)?(抖音|推特|Twitter|X)(?:网页版|网页|App)?(?:里|上|中)?\s*(.*)$/i
 const match=clean.match(platform)
 const chosen=['抖音','X'].includes(app)
 if(!chosen&&!match)return
 const name=match?(match[2]==='抖音'?'抖音':'X'):app
 const rest=(match?match[3]:clean).replace(/^[，,]\s*(?:然后)?/,'').trim()
 const search=rest.match(/^(?:搜索一下|搜索|搜一下|搜一搜|搜|查找)[：: ]*(.+)$/)
 const home=match?!rest&&/打开|启动|进入/.test(clean):/^(打开|启动|进入)$/.test(rest)
 const account=name==='X'&&rest.match(/^(?:打开|查看)?\s*@([A-Za-z0-9_]{1,15})$/)
 if(!search&&!home&&!account){
  if(chosen||match&&/^(?:搜索|搜|查找|点赞|关注|私信|发帖|发布|发送|评论|转发)$/.test(rest))return {error:'支持打开首页或搜索关键词，例如「在抖音搜索露营」。'}
  return
 }
 if(app&&app!==name)return {error:'指令和所选应用不一致，请先清除应用选择。'}
 const explicit=match?.[1]?(/手机|iphone/i.test(match[1])?'phone':'mac'):null
 if(explicit&&device!=='auto'&&device!==explicit)return {error:'指令和所选设备不一致。'}
 const phone=(explicit||device)==='phone'
 if(phone&&!paired)return {error:'请先连接手机'}
 const term=search?.[1]?.trim()
 if(search&&(!term||term.length>120||/^\.{1,2}$/.test(term)||/[，,。;；]|然后|并且|并发布|并发送/.test(term)))return {error:'请单独输入 1 到 120 字的搜索词。'}
 const base=name==='抖音'?'https://www.douyin.com/':'https://x.com/'
 const url=base+(account?account[1]:term?(name==='抖音'?'search/':'search?q=')+encodeURIComponent(term):'')
 const label=account?'@'+account[1]:term?'搜索「'+term+'」':'首页'
 return {kind:'social',route,phone,name,label,url,id:name==='抖音'?'douyinLink':'xLink'}
}
