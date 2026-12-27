import {phoneRoot} from './iphone-device-check.mjs'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('.',import.meta.url))
const run=file=>new Promise(resolve=>{
 const child=spawn(process.execPath,[file],{cwd:root,env:{...process.env},stdio:['ignore','pipe','pipe']})
 let stdout='',stderr=''
 child.stdout.on('data',chunk=>{stdout+=chunk})
 child.stderr.on('data',chunk=>{stderr+=chunk})
 child.on('error',error=>resolve({code:1,stdout,stderr:String(error)}))
 child.on('close',(code,signal)=>resolve({code:code??1,signal,stdout,stderr}))
})
const report={scope:'M10',formalEnvironmentTouched:false,tests:[]}
for(const [platform,file] of [['windows','windows-agent-test.mjs'],['linux','linux-agent-test.mjs']]){
 const result=await run(file)
 report.tests.push({platform,status:result.code===0?'passed':'failed',file,tail:(result.stdout+'\n'+result.stderr).trim().slice(-600)})
}
if(!phoneRoot())report.tests.push({platform:'iphone',status:'blocked',file:'iphone-device-check.mjs',reason:'未在同一目录找到完整的 RoutaPhone 源码、配置和工程文件'})
else{
 const result=await run('iphone-device-check.mjs')
 report.tests.push({platform:'iphone',status:result.code===0?'source_ready_signing_pending':'failed',file:'iphone-device-check.mjs',tail:(result.stdout+'\n'+result.stderr).trim().slice(-600)})
}
report.tests.push({platform:'cross_network_receipts',status:'not_run',reason:'本轮禁止部署、重启正式服务或修改账号授权'})
report.readyForM10=report.tests.every(item=>item.status==='passed')
report.simulatedPlatforms=report.tests.filter(item=>['windows','linux'].includes(item.platform)&&item.status==='passed').map(item=>item.platform)
report.pending=report.tests.filter(item=>item.status!=='passed').map(item=>({platform:item.platform,status:item.status,reason:item.reason}))
console.log(JSON.stringify(report,null,2))
