import {phoneSites} from './catalog.mjs'
import {receiver} from './receiver.mjs'
import {installer} from './install.mjs'
const install=installer()
let ios
import {setHome,launch,pair,paired,rights,labels,setRight,hash} from './permissions.mjs'
import {assistant} from './ai.mjs'
let ai
const personal=assistant(true)
import {bridge} from './bridge.mjs'
let store
import http from 'node:http'
import {execFileSync} from 'node:child_process'
import {randomInt,randomBytes} from 'node:crypto'
import {networkInterfaces} from 'node:os'
import {readFileSync,unlinkSync,existsSync} from 'node:fs'
import QR from 'qrcode'
const addressV4=networkInterfaces().en0?.find(x=>x.family==='IPv4')?.address
const ip=addressV4 && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(addressV4)?addressV4:null
const port=18742, local='127.0.0.1:'+port, lan=ip+':'+port
const token=()=>randomBytes(24).toString('hex')
const alt=execFileSync('/usr/sbin/scutil',['--get','LocalHostName'],{encoding:'utf8'}).trim().toLowerCase()+'.local:8080'
let pin,tries,seen=0
let homeTicket
function authorized(secret){
 const h=hash(secret)
 return !!key&&!!h&&(h===key||h===paired()?.home)
}
let code,expires,key,last,task,device
function reset(restore=false){
 homeTicket=null;ios?.close();ios=null;install.reset()
 if(!restore&&paired())pair(null)
 ai?.dispose();ai=assistant()
 store=bridge(()=>rights(false).images)
 pin=String(randomInt(10000000,100000000));tries=0;seen=0;code=token();expires=Date.now()+600000;key=null;last=0;task=null;device=''
 if(restore&&paired()){
  device=paired().device;key=paired().digest;code=null;ios=receiver(alt,key)
 }
}
reset(true)
let remainingListeners=ip?3:1
function restoreOnReady(){
 if(--remainingListeners || !process.env.NEO_APP_EXEC)return
 const path=process.env.HOME+'/Library/Application Support/Routa/upgrade-091.json'
 if(existsSync(path)){
  const saved=JSON.parse(readFileSync(path,'utf8'))
  if(saved.digest===key&&Date.now()-saved.time<120000&&Array.isArray(saved.entries))(key?ai:personal).restore(saved.entries)
  unlinkSync(path)
 }
}
const permissions=()=>({phoneSites,gateway:gateway.summary(),...install.state(),receiverOnline:!!ios?.online(),rights:rights(!key),labels})
const online=()=>Date.now()-last<8000
const page=()=>readFileSync(new URL('index.html',import.meta.url),'utf8')
import {createRelay} from './relay.mjs'
const gateway=createRelay(
 ()=>({device,online:online(),version:expires,ai:(key?ai:personal).state(),rights:rights(!key),labels}),
 data=>new Promise((resolve,reject)=>{
  if(data.session!==expires||data.paired!==!!key)return reject(Error('session'))
  ;(key?ai:personal).handle('/ai/ask',data,true,(result,status=200)=>status===200?resolve(result):reject(Error(result.error)),store,ios)
 })
)
import {remoteService} from './remote.mjs'
const remote=remoteService(gateway)
function server(host,admin){
 http.createServer(async(req,res)=>{
 const send=(data,status=200,type='application/json')=>{
 res.writeHead(status,{'Content-Type':type==='image/png'?type:type+'; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'"})
 res.end(type==='application/json'?JSON.stringify(data):data)}
 const fail=()=>send({error:'连接无效，请在 Mac 上重新生成二维码'},403)
 const target=(req.headers.host||'').toLowerCase()
 if((target!==host && !(host===ip+':8080' && target===alt)) || (req.headers.origin && req.headers.origin.toLowerCase()!=='http://'+target))return fail()
 if(admin&&req.method==='GET'&&req.url==='/roadmap')return send(readFileSync(new URL('./Routa-Roadmap.html',import.meta.url),'utf8'),200,'text/html')
 if(admin&&req.method==='GET'&&req.url==='/gateway')return send(readFileSync(new URL('./gateway.html',import.meta.url),'utf8'),200,'text/html')
 if(req.method==='GET'&&['/manifest.webmanifest','/neo-180.png','/neo-192.png','/neo-512.png'].includes(req.url)){
  return send(readFileSync(new URL('./mobile'+req.url,import.meta.url)),200,req.url.endsWith('.png')?'image/png':'application/manifest+json')
 }
 if(!admin&&install.serve(req,res,send,target,req.socket.remoteAddress===ip))return
 if(!admin&&ios&&req.method==='GET'&&ios.handle(req,send))return
 if(!admin&&req.method==='GET'&&req.url==='/')seen=Date.now()
 if(req.method==='GET' && req.url==='/')return send(page().replace('__ADMIN__',String(admin)),200,'text/html')
 if(req.method!=='POST'||req.headers['x-neo']!=='1')return fail()
 try{
 if(['/grant','/image','/upload','/download','/remove','/note','/decide'].includes(req.url)){
  if(!key||(!admin&&!authorized(req.headers['x-key'])))return fail()
  const current=store
  return await current.handle(req,res,admin,send,()=>current===store)
 }
 let raw='';req.setEncoding('utf8')
 for await(const chunk of req){raw+=chunk;if(raw.length>16384)return fail()}
 const b=JSON.parse(raw)
 if(req.url==='/social')return admin&&req.headers.origin==='http://'+local?send(remote.social(b)):fail()
 if(req.url.startsWith('/gateway/')){
  if(!admin)return fail()
  const op=req.url.slice(9)
  if(op==='manage'&&req.headers.origin!=='http://'+local)return fail()
  if(op==='manage'&&['pickRemoteResource','forgetRemoteResource','pickRemoteProject','forgetRemoteProject','remoteProjectMode','remoteProjectReview'].includes(b.op))return send(await remote.manageResource(b))
  if(op==='manage'&&b.op==='allowFeedback')return send(remote.allowFeedback(b))
  if(op==='manage'&&b.op==='forgetReceiver')return send(remote.forgetReceiver(b.id,b.key))
  if(op==='manage'&&b.op==='sendMobile')return send(remote.mobile.send(b.id,b.offer,b.target))
  if(op==='manage'&&b.op==='cancelMobile')return send(remote.mobile.cancel(b.id,b.taskId))
  if(op==='manage'&&b.op==='sendProbe')return send(remote.sendProbe(b.id,b.code))
  if(op==='manage'&&b.op==='showExchange')return send(await remote.showExchange(b.id))
  if(op==='manage'&&b.op==='connect')return send(await remote.configure(b))
  if(op==='manage'&&b.op==='rememberAgent')return send(remote.rememberAgent(b.publicId))
  if(op==='manage'&&b.op==='revokeAgent')return send(remote.revokeAgent(b.publicId))
  if(op==='manage'&&b.op==='loginQR')return send(await remote.loginQR(b.id))
  if(op==='manage'&&b.op==='invite')return send(await remote.invite(b.id))
  const result=await gateway.handle(op,b)
  if(op==='manage'&&result.ok){
   if(b.op==='remove'||(b.op==='pause'&&!b.enabled))remote.invalidate(b.id)
   if(b.op==='switch'&&!b.enabled){remote.clearProbes();remote.mobile.clear()}
   if(b.op==='update'&&!b.allow.includes('phone.open'))remote.mobile.clear(b.id)
   if(b.op==='switch'||b.op==='update')remote.clearTickets()
   result.remote=remote.info()
  }
  return send(result)
 }
 if(!ip&&['/install-ios','/home/address','/home/issue','/join'].includes(req.url))return send({error:'请连接家庭 Wi-Fi 后重新打开 Routa。'},409)
 if(admin&&key&&b.session===expires&&b.paired===true){
  if(req.url==='/home/address'){
   const url='http://'+(b.useIP?lan:alt)+'/#home'
   return send({url,qr:await QR.toDataURL(url,{width:420,margin:3})})
  }
  if(req.url==='/home/issue'){
   homeTicket={pin:String(randomInt(10000000,100000000)),until:Date.now()+300000,left:5}
   return send({pin:homeTicket.pin,until:homeTicket.until})
  }
  if(req.url==='/home/revoke'){
   homeTicket=null;setHome(null);return send({ok:true})
  }
  if(req.url==='/home/cancel'){homeTicket=null;return send({ok:true})}
 }
 if(!admin&&key&&req.url==='/join'&&typeof b.pin==='string'){
  if(!homeTicket||Date.now()>=homeTicket.until||homeTicket.left<=0)return send({error:'请在 Mac 的「手机 App」中生成新的接入码。'},403)
  homeTicket.left--
  if(b.pin!==homeTicket.pin)return send({error:'接入码不正确，请核对 Mac 上的 8 位数字。'},403)
  homeTicket=null
  const secret=token()
  setHome(secret);last=Date.now()
  return send({key:secret})
 }
 if(req.url==='/install-ios'&&ios&&(admin||authorized(b.key))){
  return send(await install.issue(ios,b.useName?alt:ip+':8080'))
 }
 if(req.url==='/launch'&&admin){
  if(typeof b.name!=='string'||!Object.hasOwn(rights(!key),b.name)||!Object.hasOwn(labels,b.name)||!labels[b.name].startsWith('启动'))return send({error:'请先在 Routa 的管理长期授权中允许启动此应用'},403)
  launch(b.name)
  return send({device,online:online(),task:{text:'已请求启动 '+b.name}})
 }
 if(req.url==='/allowSteps'&&admin&&b.session===expires&&b.paired===!!key){
  const pending=(key?ai:personal).state().history.find(e=>e.time===b.time&&e.required)
  if(!pending)return fail()
  for(const id of pending.required)setRight(!key,id,true)
  return send({ok:true})
 }
 if(req.url==='/permission'&&admin&&b.session===expires&&b.paired===!!key){
  setRight(!key,b.id,b.enable)
  if(!b.enable){
   const scope=key?ai:personal
   if(['ai','web','webPlan','webControl','webAI','wxChat','textDoc'].includes(b.id))scope.dispose()
   else if(scope.state().busy)scope.stop()
  }
  if(b.id==='images'&&!b.enable)store.revoke()
  return send({ok:true})
 }
 if(req.url.startsWith('/ai/')){
  if(!admin&&!authorized(b.key))return fail()
  if(admin&&(b.session!==expires||b.paired!==!!key))return send({error:'连接状态已更新，请重试'},409)
  return (key?ai:personal).handle(req.url,b,admin,send,store,ios)
 }
 if(admin){
 if(req.url==='/reset')reset()
 else if(req.url==='/request'){
 if(!online())return send({error:'请先在手机上打开 Routa'},409)
 if(task&&!task.reply)return send({error:'上一条请求仍在等待确认'},409)
 if(typeof b.text!=='string'||!b.text.trim()||b.text.length>300)return fail()
 task={id:token(),text:b.text,time:Date.now()}
 }else if(req.url!=='/state')return fail()
 if(!key && expires<Date.now())reset()
 const address=ip?(b.alt?alt:lan):null
 const qr=address&&!key&&b.version!==expires?await QR.toDataURL('http://'+address+'/#'+code,{width:420,margin:3}):null
 return send({...store.state(),...permissions(),ai:(key?ai:personal).state(),homeLinked:!!paired()?.home,homePending:!!homeTicket&&homeTicket.left>0&&Date.now()<homeTicket.until,online:online(),device,task,qr,version:expires,lan:address,seen,pin:!ip||key||tries>=5?null:pin})
 }
 if(req.url==='/join'&&code&&Date.now()<expires&&(b.code===code||(typeof b.pin==="string"&&tries++<5&&b.pin===pin))){
 personal.dispose();code=null;const secret=token();key=hash(secret);last=Date.now();device=['iPhone','Android','iPad'].includes(b.device)?b.device:'浏览器'
 pair(device,secret);ios=receiver(alt,key);return send({key:secret})
 }
 if(!authorized(b.key))return fail()
 if(req.url==='/reply'&&task&&task.id===b.id&&!task.reply&&['确认收到','拒绝'].includes(b.reply)){
 task.reply=b.reply;task.at=Date.now()
 }else if(req.url!=='/state')return fail()
 last=Date.now();send({...store.state(),...permissions(),ai:ai.state(),task})
 }catch{fail()}
 }).listen(Number(host.split(':')[1]),host.split(':')[0],()=>{restoreOnReady();console.log('Routa http://'+host)})
}
server(local,true);if(ip){server(lan,false);server(ip+':8080',false)}

for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{ai.dispose();personal.dispose();process.exit()})
