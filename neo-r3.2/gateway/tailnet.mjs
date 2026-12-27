import {execFileSync,spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {readFileSync,writeFileSync,renameSync,rmSync,mkdirSync,existsSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'

const target='http://127.0.0.1:18749'
export function serviceState(conf,domain){
 const port=domain+':8443'
 const web=Object.keys(conf?.Web||{}).filter(x=>x.endsWith(':8443'))
 const tcp=conf?.TCP?.['8443']
 if(Object.entries(conf?.AllowFunnel||{}).some(([k,v])=>v&&k.endsWith(':8443')))return 'conflict'
 if(!tcp&&!web.length)return 'free'
 const handlers=conf?.Web?.[port]?.Handlers
 return tcp?.HTTPS===true&&!tcp.TCPForward&&web.length===1&&handlers&&Object.keys(handlers).length===1&&
  [target,target+'/'].includes(handlers['/']?.Proxy)?'neo':'conflict'
}
export function domainOf(status){
 const domain=status.Self?.DNSName?.replace(/\.$/,'')
 if(!/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/i.test(domain))throw Error('请先检查 Tailscale 的 MagicDNS。')
 return domain
}
async function enable(bin,args){
 const child=spawn(bin,[...args,'serve','--bg','--https=8443',target],{timeout:300000})
 let opened=false
 for(const input of [child.stdout,child.stderr])createInterface({input}).on('line',line=>{
  const match=line.match(/https:\/\/login\.tailscale\.com\/[a-zA-Z0-9_/?&=.-]+/)
  if(!opened&&match){
   opened=true
   console.log('请在浏览器确认 Serve 和 HTTPS。证书日志会公开节点域名。无需开启 Funnel。')
   spawn('/usr/bin/open',[match[0]],{stdio:'ignore'})
  }
 })
 await new Promise((resolve,reject)=>{
  child.on('error',reject)
  child.on('close',code=>code===0?resolve():reject(Error('Serve 未启用，请检查私网 HTTPS 权限后重试。')))
 })
}
async function main([bin,socket,mode='',...extra]){
 if(extra.length||!['','--wait','--off','--status'].includes(mode))throw Error('参数可用 --status、--wait 或 --off。')
 const args=socket?['--socket='+socket]:[]
 const run=(...cmd)=>execFileSync(bin,[...args,...cmd],{stdio:['ignore','pipe','pipe'],timeout:8000,encoding:'utf8'})
 const status=()=>JSON.parse(run('status','--json'))
 const dir=join(homedir(),'Library/Application Support/Routa')
 const file=join(dir,'tailnet-host')
 let s=status()
 if(mode==='--wait'){
  console.log('正在等待 Tailscale 登录…')
  const until=Date.now()+600000
  while(s.BackendState!=='Running'&&Date.now()<until){await delay(3000);s=status()}
 }else if(!mode&&socket&&['NeedsLogin','Stopped'].includes(s.BackendState)){
  execFileSync(process.execPath,['tailnet-login.mjs'],{stdio:'inherit'})
  s=status()
 }
 if(s.BackendState!=='Running')throw Error('Tailscale 尚未连接（'+s.BackendState+'）。请完成登录并检查设备审批。')
 const domain=domainOf(s)
 const state=()=>serviceState(JSON.parse(run('serve','status','--json')),domain)
 const current=state()
 const saved=existsSync(file)?readFileSync(file,'utf8').trim():''
 if(mode==='--status'){
  console.log('私网已连接，Serve 状态',current,'地址已同步',saved===domain,'在线 iOS 节点数',Object.values(s.Peer||{}).filter(p=>p.OS==='iOS'&&p.Online).length)
  return
 }
 if(current==='conflict'||(saved&&saved!==domain))throw Error('已有其他地址、服务或公网配置，未修改。请检查 8443 端口。')
 if(mode==='--off'){
  if(saved!==domain)throw Error('没有匹配的 Routa 私网配置。')
  if(current==='neo')run('serve','--https=8443','off')
  if(state()!=='free')throw Error('未能确认服务关闭。')
  rmSync(file)
  console.log('已关闭 Routa 私网入口。')
  return
 }
 const request=path=>fetch(target+path,{signal:AbortSignal.timeout(3000),redirect:'manual'})
 const page=await request('/')
 if(!page.ok||!(await page.text()).includes('Routa · 远程')||(await request('/gateway')).status!==403)throw Error('账号入口检查失败，请先启动 Routa。')
 if(current==='free')await enable(bin,args)
 if(state()!=='neo'||domainOf(status())!==domain)throw Error('无法确认私网代理，未保存地址。')
 mkdirSync(dir,{recursive:true})
 const tmp=file+'.'+process.pid
 writeFileSync(tmp,domain+'\n',{mode:0o600,flag:'wx'})
 renameSync(tmp,file)
 console.log('已设置私网代理，请在 Gateway 重新生成邀请，用已连接同一私网的手机扫码验证。')
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)main(process.argv.slice(2)).catch(e=>{
 console.error(e.code||e.cmd||e.cause?'请检查 Tailscale 节点与 Routa 账号服务是否运行。':e.message)
 process.exitCode=1
})
