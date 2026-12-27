import {access} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'

const root=fileURLToPath(new URL('.',import.meta.url))
const npm=process.platform==='win32'?'npm.cmd':'npm'
const hasTrial=await access(join(root,'.neo-trial','mcp.json')).then(()=>true,()=>false)
const commands=hasTrial?['doctor','pilot']:['setup','doctor','pilot']
const results=[]

function run(script){
 return new Promise(resolve=>{
  const child=spawn(npm,['run',script],{cwd:root,stdio:'inherit',env:{...process.env,CI:'1'}})
  child.once('error',error=>resolve({script,code:1,error:error.message}))
  child.once('exit',(code,signal)=>resolve({script,code:code??1,signal}))
 })
}

for(const script of ['test',...commands]){
 const result=await run(script)
 results.push(result)
 if(result.code!==0)break
}

const failed=results.find(result=>result.code!==0)
console.log('\nRouta pilot check · Routa 私测自检')
console.log(`Trial config: ${hasTrial?'reused existing .neo-trial/mcp.json':'created .neo-trial/mcp.json'}`)
for(const result of results)console.log(`${result.code===0?'PASS':'FAIL'} · npm run ${result.script}`)
if(failed){
 console.error('\nPilot check stopped after a failed step. Keep the existing trial directory and review the first failing command.\n自检在首个失败步骤停止，已保留现有试用目录，请先处理第一个失败命令。')
 process.exitCode=1
}else{
 console.log('\nPASS · local pilot is ready for a fictional AI task.\n通过 · 本地私测已准备好，可开始虚构资料任务。')
}
