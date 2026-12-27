import {chromium} from 'playwright-core'
import {randomBytes} from 'node:crypto'
import {readFileSync,statSync,existsSync} from 'node:fs'
import https from 'node:https'
import {hub} from './connect/hub.mjs'
import assert from 'node:assert/strict'
const root='http://127.0.0.1:18742'
const dir=process.env.NEO_TEST_DIR
const cfg={origin:'https://127.0.0.1:28751',key:randomBytes(32).toString('hex')}
const relay=hub(cfg)
const server=https.createServer({cert:readFileSync(dir+'/cert.pem'),key:readFileSync(dir+'/test.key')},(req,res)=>relay.emit('request',req,res))
server.listen(28751,'127.0.0.1')
const post=async(path,b)=>await (await fetch(root+path,{method:'POST',headers:{Origin:root,'X-Routa':'1'},body:JSON.stringify(b)})).json()
const manage=b=>post('/gateway/manage',b)
const phone=async(path,b,cookie='')=>fetch(cfg.origin+'/'+path,{method:'POST',headers:{Origin:cfg.origin,'X-Routa-Remote':'1',Cookie:cookie},body:JSON.stringify(b)})
let browser
try{
 const local=await post('/state',{})
 assert.equal(local.lan,null)
 assert.equal(local.qr,null)
 browser=await chromium.launch({channel:'chrome'})
 const d=await browser.newPage()
 d.setDefaultTimeout(11000)
 await d.goto(root+'/gateway')
 const label=text=>d.locator('#connectLabel',{hasText:text}).waitFor()
 await label('未设置')
 const file=config=>d.setInputFiles('#connectionFile',{name:'connect.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(config))})
 await file({...cfg,origin:'http://neo.example'})
 await d.getByText(/配置无效，请选择/).waitFor()
 await file({...cfg,key:'a'.repeat(64)})
 await d.click('#connectAccept')
 await d.getByText(/密钥不匹配/).waitFor()
 assert(!existsSync(dir+'/connect.json'))
 await file(cfg)
 await d.click('#connectAccept')
 await label('已连接')
 assert.equal(statSync(dir+'/connect.json').mode&0o777,0o600)
 const list=await manage({op:'list'})
 assert(!JSON.stringify(list).includes(cfg.key))
 const client=await manage({op:'create',name:'TLS',remote:true,allow:['mac.launch'],revision:list.revision})
 const invite=await manage({op:'invite',id:client.clients.at(-1).id})
 assert(invite.qr&&invite.url.startsWith(cfg.origin+'/#'))
 const login=await phone('register',{invite:invite.url.split('#')[1],user:'test-https',password:'only-a-test-password'})
 assert((await login.json()).ok)
 const cookie=login.headers.get('set-cookie')
 assert(cookie.startsWith('__Host-')&&cookie.includes('Secure')&&cookie.includes('HttpOnly'))
 const token=cookie.split(';')[0]
 assert((await (await phone('state',{},token)).json()).ok)
 await d.click('#connectToggle')
 await d.click('#connectAccept')
 await label('已暂停')
 assert(existsSync(dir+'/connect.json.paused'))
 await d.click('#connectToggle')
 await label('已连接')
 assert.equal((await (await phone('state',{},token)).json()).status,'login')
 console.log('No LAN + TLS verified: invalid config, key rejection, import, QR, secure session, pause, resume and revocation passed')
}finally{
 await browser?.close()
 server.close()
 server.closeAllConnections()
}
