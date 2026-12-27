import http from 'node:http'
import {readFileSync} from 'node:fs'
import QR from 'qrcode'
import {qr,login} from './bridge.mjs'
const host='127.0.0.1:18748'
const html=readFileSync(new URL('./panel.html',import.meta.url))
export function panel(onStop){
 const events=[]
 let view={title:'正在连接 Routa…'},pending,retry,closing=false
 const server=http.createServer(async(req,res)=>{
  const reply=(body,status=200,type='application/json')=>{
   res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"})
   res.end(body)
  }
  if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host)return reply('{}',403)
  if(req.method==='GET'&&req.url==='/')return reply(html,200,'text/html')
  if(req.method!=='POST'||req.headers['x-neo-panel']!=='1')return reply('{}',403)
  if(req.url==='/verify'&&pending){
   let body=''
   try{for await(const chunk of req){body+=chunk;if(body.length>12)return reply('{}',400)}}catch{return}
   if(!/^\d{1,12}$/.test(body)||!pending)return reply('{}',400)
   view={title:'正在核对配对数字…'}
   pending(body);pending=null
  }else if(req.url==='/retry'&&retry){retry();retry=null}
  else if(req.url==='/stop'&&!closing){
   closing=true;view={title:'微信入口已停止',info:'已保存的绑定仍保留在本机。',stop:true}
   res.once('finish',()=>{server.close();onStop()})
  }
  reply(JSON.stringify(view.connected?{...view,events}:view))
 })
 server.listen(18748,'127.0.0.1')
 async function pair(){
  for(;;){
   view={title:'正在获取微信登录码…'}
   try{
    const ticket=await qr()
    const until=Date.now()+300000
    view={title:'用微信扫一扫连接 Routa',info:'在手机微信中确认绑定',qr:await QR.toDataURL(ticket.qrcode_img_content,{width:490,margin:4}),until}
    const result=await login(ticket,()=>new Promise((resolve,reject)=>{
     view={title:'输入微信显示的配对数字',info:'仅在此 Mac 页面输入，不要发到聊天中。',verify:true,until}
     const timer=setTimeout(()=>{pending=null;reject(Error('expired'))},Math.max(0,until-Date.now()))
     pending=value=>{clearTimeout(timer);resolve(value)}
    }))
    view={title:'正在保存绑定…'}
    return result
   }catch(e){
    view={title:e.message==='expired'?'登录码已过期':'未能完成绑定',info:'请重新获取二维码。',retry:true}
    await new Promise(resolve=>{retry=resolve})
   }
  }
 }
 function connected(){view={connected:true,title:'微信已连接',info:'在机器人单聊发送「Routa 状态」测试。\nMac 需要保持唤醒和联网。'}}
 function error(){view={title:'微信连接中断',info:'请停止入口，检查网络或重新绑定。'}}
 let event='等待指令，请在机器人单聊发送「Routa 状态」。'
 function pulse(){
  view.info=event+'\n最近一次微信同步 '+new Date().toLocaleTimeString('zh-CN',{hour12:false})
 }
 function report(msg){
  event=new Date().toLocaleTimeString('zh-CN',{hour12:false})+' '+msg
  view.info=event
  events.unshift(event)
  events.length=Math.min(events.length,12)
 }
 return {server,pair,connected,error,report,pulse}
}
