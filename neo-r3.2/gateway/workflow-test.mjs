import {spawn} from 'node:child_process'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
const proc=spawn(process.execPath,['server.mjs'],{env:{...process.env,NEO_TEST_DIR:process.cwd()+'/flows-'+process.pid},stdio:'inherit'})
const b=await chromium.launch({channel:'chrome'})
try{
 await wait(800);assert.equal(proc.exitCode,null)
 const d=await b.newPage(),p=await b.newPage({viewport:{width:390,height:844}})
 await d.goto('http://127.0.0.1:28742')
 await d.click('#devices')
 const data=await(await fetch('http://127.0.0.1:28742/state',{method:'POST',headers:{'X-Routa':'1'},body:'{}'})).json()
 await p.goto('http://'+data.lan)
 await p.fill('#digits',data.pin);await p.click('#join button')
 await d.click('#access')
 await p.waitForFunction(()=>!document.querySelector('#question').disabled)
 async function send(text){await p.fill('#question',text);await p.click('#submitAI')}
 await send('打开 example.com，点击 Learn more，总结网页，保存为文稿，在访达中显示文件')
 await d.getByText('允许并记住').click()
 await p.getByText(/已请求访达定位文稿/).waitFor({timeout:155000})
 const state=async()=>await(await fetch('http://127.0.0.1:28742/state',{method:'POST',headers:{'X-Routa':'1'},body:'{}'})).json()
 const e=(await state()).ai.history.at(-1)
 assert.equal(e.steps.length,6)
 assert(e.steps.every(x=>x.status==='done'))
 const {readFileSync}=await import('node:fs')
 const dl=p.waitForEvent('download')
 await p.getByText('下载文稿 · TXT').click()
 const path=await (await dl).path()
 const doc=readFileSync(path,'utf8')
 assert(doc.length>5&&e.answer.includes(doc))
 const {readdirSync}=await import('node:fs')
 const root=process.cwd()+'/flows-'+process.pid+'/文稿'
 assert.equal(readFileSync(root+'/'+readdirSync(root).find(x=>x.startsWith('Routa-'))+'/文稿.txt','utf8'),doc)
 console.log('6 steps, saved document checked:',doc.slice(0,75))
 await p.screenshot({path:'workflow-mobile.png'})
 await send('打开 example.com，点击 不存在的链接，保存为文稿')
 await p.getByText(/第 2 步未完成/).waitFor()
 const failure=(await state()).ai.history.at(-1)
 assert.deepEqual(failure.steps.map(s=>s.status),['done','failed','waiting','waiting'])
 console.log('missing link halted downstream steps')
}finally{await b.close();proc.kill()}
