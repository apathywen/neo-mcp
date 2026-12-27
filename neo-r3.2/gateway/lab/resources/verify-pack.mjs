// Run only the bundled, fixed lab cases in isolated profiles. Never discover arbitrary scripts.
import {spawnSync} from 'node:child_process'
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {tmpdir,release} from 'node:os'
import {fileURLToPath} from 'node:url'
const matrix='lab/resources/customer-test.mjs'
const cases=[
 ["Windows Agent 安全协议","windows-agent-test.mjs"],
 ["Linux Agent 共享协议","linux-agent-test.mjs"],
 ["iPhone 真机前置检查","iphone-device-check.mjs"],
 ["M09 集中发布前清单","lab/resources/launch-check-test.mjs"],
 ['M08a 项目文件版本与检查范围','project-version-test.mjs'],
 ['M07d 重开关联回执与权限隔离','lab/resources/file-history-test.mjs'],
 ['M07c 仅重新预检未写入目标','lab/resources/file-replan-test.mjs'],
 ['M07b 多目标草稿和部分完成回执','lab/resources/file-batch-test.mjs'],
 ['M07b 开发者本机报价改版演示','lab/resources/file-demo.mjs'],
 ['M07a 报价文件到微信、抖音、邮件草稿','lab/resources/file-drafts-test.mjs'],
 ['M06d 双账号并发断线与撤权隔离','lab/resources/transfer-isolation-test.mjs'],
 ['M06c 中转传输中断与原版恢复','lab/resources/transfer-test.mjs'],
 ['M06b 登记设备续读与撤权','lab/resources/bound-files-test.mjs'],
 ['M06a 跨设备原版本续读','lab/resources/file-resume-test.mjs'],
 ['草稿进程异常退出与回执核对','lab/relay/crash-test.mjs'],
 ['多账号中转重启与迟到回执','lab/relay/reconnect-test.mjs'],
 ['节点并发上限与恢复','lab/relay/capacity-test.mjs'],
 ['原生指令断线与回执找回','lab/relay/receipt-test.mjs'],
 ['账号回执可见性及撤权','lab/relay/watch-test.mjs'],
 ['Mac 回执保留与去重','receipts-test.mjs'],
 ['设备接收状态与断线恢复','lab/relay/presence-test.mjs'],
 ['配对进程重启与只读恢复','lab/relay/restart-test.mjs'],
 ['配对确认页与失败撤销','lab/relay/pair-ui-test.mjs'],
 ['设备登记与双会话撤权','lab/relay/enrollment-test.mjs'],
 ['iPhone 指令与扩展草稿','lab/relay/apps-test.mjs'],
 ['设备登录与持久授权','grants-test.mjs'],
 ['应用目录与独立撤权','connectors/directory-test.mjs'],
 ['微信等应用草稿与搜索','app-connectors-test.mjs'],
 ['一次性设备配对','lab/relay/pairing-test.mjs'],
 ['账号绑定、撤销与重启恢复','lab/relay/bindings-test.mjs'],
 ['多用户中转隔离','lab/relay/sites-test.mjs'],
 ['R4.2、AI 05 副本与原件差异','lab/resources/differences-test.mjs'],
 ['R4.1、AI 05 项目只读进度','lab/resources/progress-test.mjs'],
 ['AI 04、05 目录撤权证据核对','lab/resources/revoke-audit-test.mjs'],
 ['AI 02、04 重连定位双来源','lab/resources/resume-test.mjs'],
 ['AI 04 重连恢复提示与隐私','lab/resources/recovery-test.mjs'],
 ['AI 04–05 重连核验凭据','lab/resources/recheck-test.mjs'],
 ['AI 02、05 报价核验与离线评分','lab/resources/price-test.mjs'],
 ['AI 02–05 逐文档授权与跨文档引用','lab/resources/documents-test.mjs'],
 ['AI 03–04 统一会话','lab/resources/workspace-test.mjs'],
 ['AI 01–05 脚本场景',matrix],
 ['AI 02 验收评分器','lab/resources/acceptance-test.mjs'],
 ['AI 03–04 同机授权与重连','lab/resources/session-test.mjs'],
 ['AI 04 状态与下一步','lab/resources/guidance-test.mjs'],
 ['AI 04 配方兼容','connectors/protocol-test.mjs'],
 ['AI 04 排队兼容','connectors/queue-test.mjs'],
 ['N01','lab/resources/test.mjs'],['N02–04','lab/resources/host-test.mjs'],
 ['N05','lab/resources/content-test.mjs'],['N06','lab/resources/pdf-test.mjs'],
 ['N07','lab/resources/office-test.mjs'],['N08','lab/resources/summary-test.mjs'],
 ['N09–10','lab/resources/patch-test.mjs'],['N11–12','lab/resources/order-test.mjs'],
 ['N13','lab/resources/integrated-test.mjs'],['项目状态兼容','project-status-test.mjs'],
 ['单行任务兼容','project-jobs-test.mjs'],['固定回归兼容','project-suite-test.mjs'],
 ['读取稳定性','resource-fresh-test.mjs'],['连接器兼容','connectors/test.mjs']
]
const root=fileURLToPath(new URL('../../',import.meta.url))
const work=await mkdtemp(join(tmpdir(),'neo-compat-'))
const report=process.argv[2]||join(work,'report.md')
const rows=[]
await mkdir(join(root,'output'),{recursive:true})
try{
 for(const [area,test] of cases){
  const run=spawnSync(process.execPath,test===matrix?[test,join(dirname(report),'ai-simulation.json')]:[test],{cwd:root,timeout:60000,maxBuffer:1024*1024,encoding:'utf8',
   env:{PATH:process.env.PATH,LANG:'en_US.UTF-8',HOME:work,TMPDIR:work,NEO_TEST_DIR:join(work,'state'+rows.length),GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'}})
  const ok=!run.error&&run.status===0
  const label=ok?'通过':run.error?.code==='ETIMEDOUT'?'超时':'失败'
  rows.push({area,test,label,ok})
  console.log(area,label,test)
  if(run.stdout)console.log(run.stdout.trimEnd())
  if(run.stderr)console.log(run.stderr.trimEnd())
 }
 const passed=rows.filter(row=>row.ok).length
 const body=['# Routa 本地实验包兼容性报告','',new Date().toISOString()+' · '+process.platform+' '+release()+' · '+process.arch+' · Node '+process.version,'',
  '本地测试组通过 '+passed+' / '+rows.length+'。详细输出见 tests.log。','',
  '| 范围 | 固定测试 | 结果 |','|---|---|---|',...rows.map(r=>'| '+r.area+' | '+r.test+' | '+r.label+' |'),'',
  '双稿场景明细见 ai-simulation.json。两组脚本调用同一套 MCP 工具，覆盖两组各 10 个正常及 10 个异常场景。进程中止使用独立临时工作进程，任务排队过期使用协议层时钟。未测自然语言自主选工具，人工提示次数留空。','',
  '## 未验收范围','',
  '以上只覆盖虚构资料、临时目录、内存 MCP 和本机工具链。N13 组合场景覆盖两设备、正文、项目摘要和订单状态，其余模块独立测试。',
  '未授权真实应用、未接入真实 Muse 或 iPhone、未连接跨网服务、未部署。未验证其他操作系统或正式版升级。',''].join('\n')
 await writeFile(report,body,{flag:'wx'})
 console.log(body)
 if(passed!==rows.length)process.exitCode=1
}finally{await rm(work,{recursive:true,force:true})}
