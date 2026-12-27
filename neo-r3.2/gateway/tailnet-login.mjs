import {spawn,execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {homedir} from 'node:os'
import {join} from 'node:path'
const socket=join(homedir(),'Library/Application Support/Routa/tailscale/node.sock')
const child=spawn('/opt/homebrew/opt/tailscale/bin/tailscale',['--socket='+socket,'up','--json','--hostname=neo-gateway','--accept-dns=false','--accept-routes=false','--timeout=10m'],{stdio:['ignore','pipe','pipe']})
let opened=false
for(const input of [child.stdout,child.stderr]){
 createInterface({input}).on('line',line=>{
  if(opened)return
  const match=line.match(/https:\/\/login\.tailscale\.com\/[a-zA-Z0-9_/?&=.-]+/)
  if(!match)return
  opened=true
  execFileSync('/usr/bin/open',[match[0]])
  console.log('已在 Mac 打开 Tailscale 登录页，请在浏览器里核对并连接 neo-gateway。')
 })
}
child.on('close',code=>{
 if(code)console.error('尚未完成登录，请检查连接或重新运行 Routa-Remote.command。')
 process.exitCode=code||0
})
