import {execFileSync,spawn} from 'node:child_process'
import {mkdtemp,rm,symlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const repoRoot=join(process.cwd(),'../..')
const tests=[
 ['N13 integrated MCP','lab/resources/integrated-test.mjs'],
 ['R5 app sessions','app-session-test.mjs'],
 ['N12 config adapters','connectors/config-adapter-test.mjs'],
 ['N11 session host','connectors/session-host-test.mjs'],
 ['N17 project receipt isolation','lab/resources/project-receipt-isolation-test.mjs'],
 ['iPhone source tree','iphone-device-check.mjs'],
 ['N14 comparison evidence','lab/resources/evidence-test.mjs'],
 ['N15 file continuity','lab/resources/file-resume-test.mjs'],
 ['Windows Agent','windows-agent-test.mjs'],
 ['Linux Agent','linux-agent-test.mjs'],
]
if(process.platform==='darwin')tests.push(
 ['Swift receipt recovery (loopback)','lab/relay/receipt-test.mjs'],
 ['Swift app commands (fixtures)','lab/relay/apps-test.mjs']
)
const run=(file,cwd)=>new Promise(resolve=>{
 const env={...process.env}
 for(const key of ['NEO_TEST','NEO_TEST_DIR','NEO_REMEMBER_TEST','NEO_TEST_PROVIDER','NEO_TEST_CONFIDENTIAL'])delete env[key]
 const child=spawn(process.execPath,[file],{cwd,env,stdio:['ignore','pipe','pipe']})
 let stdout='',stderr=''
 child.stdout.on('data',chunk=>{stdout+=chunk})
 child.stderr.on('data',chunk=>{stderr+=chunk})
 child.on('error',error=>resolve({code:1,stdout,stderr:String(error)}))
 child.on('close',(code,signal)=>resolve({code:code??1,signal,stdout,stderr}))
})
const stage=await mkdtemp(join(tmpdir(),'neo-n13-bundle-'))
const report={sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:repoRoot,encoding:'utf8'}).trim(),bundle:'git archive HEAD',tests:[],realDevice验收:false}
try{
 const archive=execFileSync('git',['archive','HEAD','neo-r3.2/gateway','neo-r3.2/iphone'],{cwd:repoRoot,maxBuffer:64*1024*1024})
 execFileSync('tar',['-xf','-'],{cwd:stage,input:archive})
 const gateway=join(stage,'neo-r3.2/gateway')
 await symlink(join(process.cwd(),'node_modules'),join(gateway,'node_modules'),'junction')
 for(const [name,file] of tests){
  const result=await run(file,gateway)
  const output=(result.stdout+'\n'+result.stderr).trim()
  report.tests.push({name,file,ok:result.code===0,exitCode:result.code,tail:output.slice(-600)})
  console.log(`${result.code===0?'PASS':'FAIL'} ${name}`)
  if(result.code!==0)console.log(output.slice(-1200))
 }
 report.ok=report.tests.every(item=>item.ok)
 console.log(JSON.stringify(report,null,2))
 if(!report.ok)process.exitCode=1
}finally{await rm(stage,{recursive:true,force:true})}
