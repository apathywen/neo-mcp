import {randomUUID,randomBytes} from 'node:crypto'
import {setTimeout as sleep} from 'node:timers/promises'

const root='https://ilinkai.weixin.qq.com'
const base_info={channel_version:'2.4.10',bot_agent:'Routa/0.14.0'}
export function origin(value=root){
 const u=new URL(value)
 if(u.protocol!=='https:'||u.port||u.username||u.password||!u.hostname.endsWith('.weixin.qq.com'))throw Error('host')
 return u.origin
}
export async function api(host,method,body,token){
 const headers={'iLink-App-Id':'bot','iLink-App-ClientVersion':String((2<<16)+(4<<8)+10)}
 if(body)Object.assign(headers,{'Content-Type':'application/json',AuthorizationType:'ilink_bot_token','X-WECHAT-UIN':Buffer.from(String(randomBytes(4).readUInt32BE())).toString('base64')})
 if(token)headers.Authorization='Bearer '+token
 const response=await fetch(origin(host)+'/ilink/bot/'+method,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(38000)})
 if(!response.ok)throw Error('http '+response.status)
 const data=JSON.parse(await response.text(),(k,v,ctx)=>k==='message_id'&&typeof v==='number'?ctx.source:v)
 if(data.errcode===-14||data.ret===-14)throw Error('expired')
 if(data.ret||data.errcode)throw Error('service')
 return data
}
export async function qr(send=api){
 const data=await send(root,'get_bot_qrcode?bot_type=3',{local_token_list:[]})
 if(!data.qrcode||!data.qrcode_img_content)throw Error('qr')
 return data
}
export async function login(ticket,ask,send=api){
 let base=root,code='',attempts=0
 const stop=Date.now()+300000
 while(Date.now()<stop){
  const query=new URLSearchParams({qrcode:ticket.qrcode})
  if(code)query.set('verify_code',code)
  let d
  try{d=await send(base,'get_qrcode_status?'+query)}
  catch(e){if(e.name==='TimeoutError')continue;throw e}
  if(d.status==='confirmed'){
   if(![d.ilink_user_id,d.ilink_bot_id,d.bot_token].every(v=>typeof v==='string'&&v.length))throw Error('identity')
   return {owner:d.ilink_user_id,bot:d.ilink_bot_id,token:d.bot_token,host:origin(d.baseurl||base),cursor:'',seen:[]}
  }
  if(d.status==='scaned_but_redirect')base=origin('https://'+d.redirect_host)
  else if(d.status==='need_verifycode'){
   if(++attempts>3)throw Error('verification')
   code=(await ask()).trim()
   if(!/^\d{1,12}$/.test(code))throw Error('verification')
   continue
  }else if(d.status==='scaned')code=''
  else if(d.status!=='wait')throw Error('expired')
  await sleep(1000)
 }
 throw Error('expired')
}

import {command,run} from './commands.mjs'
export {command,run}
export async function batch(state,packet,{invoke,save,send=api,started,clock=Date.now,report=()=>{}}){
 for(const m of packet.msgs||[]){
  const item=m.item_list?.[0],id=String(m.message_id??'')
  const time=Number(m.create_time_ms),now=clock()
  const reason=
   (!state.owner||m.from_user_id!==state.owner)?'发送者与绑定账号不符':
   m.group_id?'群消息':
   m.message_type!==1?'非用户消息':
   m.message_state!==undefined&&m.message_state!==2?'消息未完成':
   m.delete_time_ms?'已删除':
   m.to_user_id&&m.to_user_id!==state.bot?'收件机器人不匹配':
   !m.context_token?'缺少回复凭据':
   m.item_list?.length!==1?'不是单条消息':
   item?.type!==1||typeof item.text_item?.text!=='string'?'非文本':
   item.ref_msg?'引用消息':
   !/^\d{1,24}$/.test(id)?'缺少有效编号':
   state.seen.includes(id)?'重复消息':
   !Number.isSafeInteger(time)?'时间无效':
   time<started||now-time>60000?'过期消息':
   time>now+10000?'时间超前':''
  if(reason){
   report('已忽略 · '+reason)
   continue
  }
  const plan=command(item.text_item.text)
  if(!plan){report('收到文本，未识别指令。请发送「Routa 状态」。');continue}
  const category=({neo_weixin_app:'应用操作',more:'更多应用',neo_research:'竞品调研',neo_weixin_task:plan[1]?.action==='note'?'保存文稿':'网页操作',neo_weixin_launch:'打开应用',neo_social_open:'平台链接',neo_connectors:'状态查询',apps:'可用应用',neo_wechat_select:'选择会话'})[plan[0]]||'帮助'
  report(category+' · 已收到指令')
  state.seen=[...state.seen.slice(-255),id]
  save(state) // persist before dispatch, never repeat an uncertain operation
  async function respond(){
   let text
   try{text=await run(plan,invoke)}catch{text='无法确认 Mac 执行结果，请检查 Routa。'}
   const msg={from_user_id:'',to_user_id:state.owner,client_id:'neo-'+randomUUID(),message_type:2,message_state:2,context_token:m.context_token,item_list:[{type:1,text_item:{text}}]}
   const outcome=text.startsWith('已在 Mac 保存')?'已核对文稿':text.startsWith('已在 Mac 的独立')?'网页已加载':text.includes('管理长期授权')?'需要授权':text.startsWith('未执行')?'未执行':text.startsWith('已请求')?'已请求 Mac 执行':text.startsWith('已选中')?'已选中会话':text.startsWith('Routa 已连接')?'查询成功':text.startsWith('未确认')||text.startsWith('无法确认')?'未能核实结果':'已生成回复'
   report(category+' · '+outcome)
   let ack
   try{ack=await send(state.host,'sendmessage',{msg,base_info},state.token)}
   catch(e){report('微信回复提交失败');throw e}
   report(ack.message_id?'微信已返回回复编号':'微信未返回回复编号，送达未知')
   if(!ack.message_id)console.warn('回执缺少消息编号，未能确认送达。')
  }
  // Continue receiving status commands while the research tool is running.
  if(plan[0]==='neo_research')void respond().catch(()=>report('调研回执未确认，请查看 Mac'))
  else await respond()
 }
 if(packet.get_updates_buf){state.cursor=packet.get_updates_buf;save(state)}
}
export async function listen(state,deps){
 const started=Date.now()
 let failures=0
 for(;;){
  try{
   const packet=await api(state.host,'getupdates',{get_updates_buf:state.cursor,base_info},state.token)
   deps.pulse?.()
   await batch(state,packet,{...deps,started})
   failures=0
   await sleep(600)
  }catch(e){
   if(e.message==='expired'||(e.code&&e.name!=='TimeoutError'))throw e
   failures=Math.min(failures+1,5)
   deps.report?.('微信连接异常，正在重试')
   console.warn('微信连接异常，稍后重试。已处理的指令不会重发。')
   await sleep(1500*2**failures)
  }
 }
}
