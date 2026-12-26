import {connectFetch as fetch} from '../connect/transport.mjs'
import {resolveCname} from 'node:dns/promises'
import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
const host='connect.ettune.io'
const expected=process.argv[2]?.toLowerCase()
if(!/^[a-z0-9-]+\.onrender\.com$/.test(expected||''))throw Error('请提供 Render 实际分配的主机名')
const names=await resolveCname(host)
if(names.length!==1||names[0].toLowerCase()!==expected)throw Error('DNS 尚未指向指定实例')
const origin='https://'+host
const request=(path,init)=>fetch(origin+path,{...init,signal:AbortSignal.timeout(12000),redirect:'error'})
if(!(await (await request('/healthz')).json()).ok)throw Error('服务未就绪')
if((await request('/gateway')).status!==403)throw Error('管理路径未拒绝')
if(!(await (await request('/')).text()).includes('Neo · 远程'))throw Error('手机页面不匹配')
if((await request('/node/poll',{method:'POST',body:'{}'})).status!==403)throw Error('节点未拒绝未授权请求')
console.log('DNS、HTTPS、手机入口和访问限制检查通过')
const cfg=JSON.parse(readFileSync(join(homedir(),'Library/Application Support/Neo/ettune-setup/connect.json'),'utf8'))
if(cfg.origin!==origin)throw Error('本机配置与域名不匹配')
const answer=await request('/node/poll',{method:'POST',headers:{Authorization:'Bearer '+cfg.key,'Content-Type':'application/json'},body:'{"hello":true}'})
if(!answer.ok||(await answer.json()).neoConnect!==1)throw Error('节点身份校验失败')
console.log('节点身份校验通过')
