import {installer} from './install.mjs'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
const server=installer(),host='192.168.0.104:8080',other='mac.local:8080'
let release
const ios={download:()=>new Promise(r=>release=r)}
const one=await server.issue(ios,host)
const again=await server.issue(ios,host)
assert.equal(one.url,again.url)
function get(path,method='GET'){
 const res=new EventEmitter()
 const t={}
 res.writeHead=(code,h)=>Object.assign(t,{code,h})
 res.end=file=>{t.file=file;res.emit('finish')}
 assert(server.serve({url:path,method},res,(html,code)=>Object.assign(t,{html,code}),host,false))
 return t
}
const path=new URL(one.url).pathname
assert.match(get(path).html,/正在给快捷指令签名/)
release(Buffer.from('test'))
await new Promise(r=>setTimeout(r,5))
await server.issue(ios,other)
assert.match(get(path).html,/已就绪/)
assert.equal(get(path+'/Routa-WeChat.shortcut','HEAD').h['Content-Length'],4)
assert.equal(get(path+'/Routa-WeChat.shortcut').file.toString(),'test')
assert.match(server.state().installPhase,/已发出/)
server.reset()
assert.equal(get(path).code,410)
console.log('installer checks passed')
