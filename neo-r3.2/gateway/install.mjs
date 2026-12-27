import {randomBytes} from 'node:crypto'
import QR from 'qrcode'
function page(title,detail,content=''){
 return `<!doctype html><html lang="zh-CN"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta name=referrer content=no-referrer><title>Routa 微信接收器</title>
<style>body{margin:0;padding:10vh 22px;color:#1a2824;background:#f8faf9;font:16px/1.7 -apple-system,sans-serif}main{max-width:420px;margin:auto}b{color:#08775b;font:bold 28px Arial}h1{font-size:24px}a{display:block;background:#192620;color:white;text-decoration:none;border-radius:17px;padding:14px;text-align:center}small{display:block;color:#596861;margin:20px 0}</style>
<main><b>neo</b><h1>${title}</h1><p>${detail}</p>${content}</main></html>`
}
export function installer(){
 let tickets=new Map(),phase='',receiver
 function reset(){tickets.clear();phase='';receiver=null}
 function set(t,stage){if(t.live)phase=stage}
 function prepare(t){
  if(t.job)return
  t.job=t.ios.download(t.host).then(data=>{t.file=data},()=>{t.error=true;set(t,'Mac 签名失败，请重新生成安装码')})
 }
 function state(){return {installPhase:phase}}
 async function issue(ios,host){
  if(receiver!==ios){reset();receiver=ios}
  for(const [id,t] of tickets)if(t.until<=Date.now())tickets.delete(id)
  let t=[...tickets.values()].find(x=>x.host===host&&!x.error&&x.until>Date.now()+45000)
  if(!t){
   const id=randomBytes(16).toString('base64url')
   t={id,host,ios,until:Date.now()+300000}
   tickets.set(id,t)
   if(!phase||phase.includes('失败'))phase='等待手机打开安装页'
   prepare(t)
  }
  const url='http://'+host+'/i/'+t.id
  return {url,until:t.until,qr:await QR.toDataURL(url,{width:480,margin:4})}
 }
 function serve(req,res,send,host,local){
  if(!['GET','HEAD'].includes(req.method)||!/^\/(?:i|ios)\//.test(req.url))return false
  const html=(body,status=200)=>{send(body,status,'text/html');return true}
  const match=/^\/i\/([\w-]+)(?:\/(Routa-WeChat\.shortcut))?$/.exec(req.url)
  const t=match&&tickets.get(match[1])
  if(!t||t.host!==host||Date.now()>=t.until)return html(page('安装码已过期','请在 Mac 上重新打开 Routa 的微信接收器安装页，再扫当前二维码。'),410)
  if(!local&&req.method==='GET')t.live=true
  const url='/i/'+t.id
  if(t.error)return html(page('快捷指令签名失败','请检查 Mac 的网络，再重新生成安装码。'),503)
  if(!t.file){
   set(t,'手机已访问 · 正在准备文件')
   return html(page('已连接 Mac','Mac 正在给快捷指令签名，准备好后会显示下载按钮。','<a href="'+url+'">刷新状态</a><script>setTimeout(()=>location.replace("'+url+'"),2000)</script>'))
  }
  if(!match[2]){
   if(!t.sent)set(t,'手机已访问安装页 · 等待下载')
   return html(page('已连接 Mac','签名文件已就绪。点击下方按钮，在 Safari 下载后打开文件并添加快捷指令。','<a href="'+url+'/Routa-WeChat.shortcut">下载 Routa 微信接收器</a><small>下载后可在 Safari 下载列表或「文件」里找到 Routa-WeChat.shortcut。添加后运行，允许访问本机网络。运行期间进度圈可能持续显示，请看 Mac 上的接收器状态。</small>'))
  }
  if(req.method==='GET'&&t.live&&!local){
   set(t,'手机已请求文件')
   res.once('finish',()=>{t.sent=true;set(t,'Mac 已发出文件 · 等待快捷指令运行')})
  }
  res.writeHead(200,{'Cache-Control':'no-store','Content-Length':t.file.length,'Content-Disposition':'attachment; filename="Routa-WeChat.shortcut"','Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff'})
  res.end(req.method==='HEAD'?undefined:t.file)
  return true
 }
 return {issue,serve,reset,state}
}
