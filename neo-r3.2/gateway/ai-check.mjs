// Inspect local status and Calculator test receipts only. Never print grant IDs or user content.
import {existsSync,readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
const origin='http://127.0.0.1:18742'
const r=await fetch(origin+'/gateway/manage',{method:'POST',headers:{Origin:origin,'X-Routa':'1'},body:JSON.stringify({op:'list'}),redirect:'error',signal:AbortSignal.timeout(5000)})
if(!r.ok)throw Error('Routa 管理服务不可用')
const {enabled,remote}=await r.json()
const file=join(homedir(),'Library/Application Support/Routa/task-receipts-v1.json')
const rows=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[]
const grants=remote.agents.filter(a=>a.until>Date.now()).map(a=>{
 const callback=new URL(a.callback)
 const provider=callback.host==='agent.meta.ai'?'Muse':callback.host==='chatgpt.com'?'ChatGPT':'其他 MCP 客户端'
 const tests=rows.filter(t=>t.grant===a.publicId&&t.owner===a.id&&t.event?.source==='AI'&&t.event?.action==='mac.launch'&&t.event?.target==='计算器'&&t.started>Date.now()-86400000)
 const test=tests[0]
 return {provider,actions:a.allow.length,launch:a.allow.includes('mac.launch'),calculatorTests:tests.length,last:test&&{state:test.event.launch?.state,status:test.event.status,at:new Date(test.started).toLocaleString('zh-CN')}}
})
console.log(JSON.stringify({enabled,connection:remote.connect,grants},null,2))
