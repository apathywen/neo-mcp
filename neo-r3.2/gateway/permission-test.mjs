import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {PNG} from 'pngjs'
import {setTimeout as wait} from 'node:timers/promises'
if(!process.env.NEO_TEST_DIR||!process.cwd().endsWith('/.scratch'))throw Error('Only in isolated test')
let proc
async function start(){
 proc=spawn(process.execPath,['server.mjs'],{stdio:'inherit'})
 await wait(700)
 assert.equal(proc.exitCode,null)
}
async function end(){if(proc.exitCode===null&&proc.signalCode===null){proc.kill();await once(proc,'exit')}}
const base='http://127.0.0.1:28742/'
let lan,key,session
async function send(path,data={},mobile=false,ok=true){
 const input=data instanceof Buffer
 const r=await fetch((mobile?lan:base)+path,{method:'POST',headers:{'X-Routa':'1','X-Key':key||'','X-Name':'green.png'},body:input?data:JSON.stringify({key,session,paired:true,...data})})
 const j=await r.json()
 assert.equal(r.ok,ok,path+' '+j.error)
 return j
}
try{
await start()
let s=await send('state')
lan='http://'+s.lan+'/'
session=s.version
key=(await send('join',{pin:s.pin,device:'iPhone'},true)).key
await send('ai/access',{enable:true})
await send('permission',{id:'images',enable:true},true,false)
await send('permission',{id:'images',enable:true})
await send('ai/ask',{text:'打开 Mac 上的计算器'.replaceAll(' ','')},true)
assert.equal((await send('state')).ai.history.at(-1).permission,'计算器')
await send('permission',{id:'计算器',enable:true})
await end();await start()
s=await send('state',{},true)
assert(s.ai.enabled&&s.rights.images&&s.rights['计算器'])
session=(await send('state')).version
await send('ai/ask',{text:'打开电脑上的计算器'},true)
assert.match((await send('state')).ai.history.at(-1).answer,/已向 Mac/)
const png=new PNG({width:128,height:128})
for(let i=0;i<png.data.length;i+=4){png.data[i+1]=236;png.data[i+3]=255}
const bytes=PNG.sync.write(png)
const f=await send('upload',bytes,true)
for(let i=0;i<2;i++)assert.equal((await send('image',{id:f.id})).data,bytes.toString('base64'))
console.log('restart, app launch, repeat reads passed')
if(process.env.NEO_AI_TEST){
 await send('ai/ask',{text:'仅回答这张图的主色调是什么颜色',imageId:f.id},true)
 for(let i=0;i<130;i++){s=await send('state');if(!s.ai.busy)break;await wait(1000)}
 console.log(s.ai.history.at(-1));assert.match(s.ai.history.at(-1).answer,/绿|green/i)
}
await send('permission',{id:'images',enable:false})
await send('image',{id:f.id},false,false)
await send('reset');await send('state',{},true,false)
assert(!(await send('state')).device)
console.log('revoked and unpaired')
}finally{await end()}
