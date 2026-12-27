import {mkdirSync,writeFileSync,readFileSync,renameSync,unlinkSync,existsSync} from 'node:fs'
import {createInterface} from 'node:readline/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {panel} from './panel.mjs'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import QR from 'qrcode'
import {qr,login,listen,command,run} from './bridge.mjs'

const folder=join(homedir(),'Library/Application Support/Routa/Weixin')
const file=join(folder,'binding.json')
const web=process.argv.includes('--panel')
let ui
const check=process.argv.includes('--check')
const lock=createServer(s=>s.destroy())
const client=new Client({name:'neo-weixin',version:'0.14.0'})
async function invoke(name,args){
 const response=await client.callTool({name,arguments:args},undefined,{timeout:name==='neo_research'?155000:60000})
 return JSON.parse(response.content[0].text)
}
function save(state){
 const temp=file+'.'+process.pid
 writeFileSync(temp,JSON.stringify(state),{mode:0o600,flag:'wx'})
 renameSync(temp,file)
}
async function start(){
 if(!check){
  if(web){
   ui=panel(()=>process.exit(0))
   await once(ui.server,'listening')
  }else{
   lock.listen(18748,'127.0.0.1')
   await once(lock,'listening')
  }
 }
 if(process.argv.includes('--forget')&&!check){
  if(existsSync(file))unlinkSync(file)
  console.log('本机绑定已清除。请同时在微信中解除机器人授权。')
  return
 }
 await client.connect(new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL('../mcp.mjs',import.meta.url)),'--weixin']}))
 const status=await run(command('Routa 状态'),invoke)
 if(!status.startsWith('Routa 已连接'))throw Error('neo')
 console.log(status)
 if(check)return
 mkdirSync(folder,{recursive:true,mode:0o700})
 if(web){
  const state=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):await ui.pair()
  save(state)
  ui.connected()
  return await listen(state,{invoke,save,report:ui.report,pulse:ui.pulse})
 }
 console.log('\nRouta 微信入口 · 实验版\n只响应绑定账号的单聊指令。它会在 Mac 上执行已授权操作，并把简短状态回复给绑定账号。\n指令可能出现在 Routa 共享对话。选择会话可能标记已读。首次扫码可能替换已有机器人绑定。\n输入 start 启用，输入 forget 清除本机绑定，直接回车退出。')
 const rl=createInterface({input:process.stdin,output:process.stdout})
 let state
 try{
  const choice=(await rl.question('> ')).trim()
  if(choice==='forget'){
   if(existsSync(file))unlinkSync(file)
   console.log('本机绑定已清除。请同时在微信中解除机器人授权。')
   return
  }
  if(choice!=='start')return
  if(existsSync(file))state=JSON.parse(readFileSync(file,'utf8'))
  else{
   const ticket=await qr()
   console.log('用自己的微信扫码确认绑定。不要转发二维码。')
   console.log(await QR.toString(ticket.qrcode_img_content,{type:'terminal',small:true}))
   state=await login(ticket,()=>rl.question('请在本机输入微信显示的配对数字 > '))
   save(state)
  }
 }finally{rl.close()}
 console.log('等待微信单聊。请发 Routa 状态 测试。保持 Mac 唤醒，按 Ctrl+C 停止。')
 await listen(state,{invoke,save})
}
try{await start()}catch(e){
 ui?.error()
 console.error(e.code==='EADDRINUSE'?'入口已在运行或本机端口被占用。':e.message==='expired'?'微信登录已过期。重新打开入口，若已有失效绑定，请先输入 forget。':e.message==='neo'?'请先启动 Mac 上的 Routa.app。':'连接失败，请检查网络、Mac 上的 Routa 和微信绑定状态。')
 process.exitCode=1
}finally{await client.close();if(lock.listening)lock.close()}
