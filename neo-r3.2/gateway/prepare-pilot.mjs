import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {describeFolder,changeFolders,macResource} from './phone-tools.mjs'
import {runSuite,directSuite} from './project-suite.mjs'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const candidate=process.argv[2]
assert(candidate,'请指定候选包目录')
execFileSync('./verify-release.command',[candidate],{stdio:'inherit'})
const root=await mkdtemp('output/pilot-')
const samples=new Map([
 ['北仓','虚构样品 A17，报价 V2，人民币 86 元，交期 7 天。'],
 ['南仓','虚构样品 A17，报价 V3，人民币 91 元，交期 4 天。']
])
let folders=[]
for(const [label,quote] of samples){
 const path=join(root,label)
 await mkdir(path)
 await writeFile(join(path,'A17 样品报价.txt'),quote)
 folders=changeFolders(folders,{...await describeFolder(path),id:randomUUID()}).value
}
const result=await macResource(folders,{query:'A17 报价'},()=>true)
assert.equal(result.items.length,2)
assert(result.items.every(x=>x.duplicateName))
const remaining=changeFolders(folders,null,folders[0].id).value
for(let item of result.items){
 // Only for these known fixtures. Never substitute another version in an AI read.

 const read=scope=>macResource(scope,{id:item.id},()=>true)
 let full=await read(folders)
 if(full.status==='stale_resource'){
  const fresh=await macResource(folders,{query:'A17 报价'},()=>true)
  const next=fresh.items.find(x=>x.folderId===item.folderId&&x.name===item.name)
  assert(next&&next.id!==item.id)
  item=next
  full=await read(folders)
 }
 assert.equal(full.status,"read",full.status)
 assert.equal(full.text,samples.get(item.folder))
 assert.equal((await read(remaining)).status,item.folder==='北仓'?'stale_resource':'read')
}
const project=join(root,'测试项目')
await mkdir(project)
let line
for(const file of ['catalog.mjs','direct.mjs']){
 const content=execFileSync('unzip',['-p',join(candidate,'Routa-Mac.zip'),'Routa.app/Contents/Resources/'+file],{encoding:'utf8'})
 assert.equal(content,await readFile(file,'utf8'))
 await writeFile(join(project,file),content)
 assert.equal((await runSuite(content,undefined,file==='direct.mjs'?directSuite:undefined)).passed,12)
 if(file==='catalog.mjs'){
  const lines=content.split('\n')
  line=lines.findIndex(x=>x.startsWith('export const canonical='))+1
  assert(line>0)
  lines[line-1]='export const canonical=()=>undefined'
  assert.equal((await runSuite(lines.join('\n'))).status,'failed')
 }
}
await writeFile(join(root,'验收.md'),`# iPhone 上给 Muse 的验收指令

上线后逐条测试。Mac 只选择北仓、南仓两个资料目录和独立的测试项目。请勿授权整个父目录。下列模拟结果不能代替真机回执。

1. 授权两个仓库后发送「用 Routa 搜索 A17 报价，读取所有同名文件。按仓库列出版本、单价和交期，保留两个文件编号。若 5 天内要货，哪个仓库符合要求？」
2. 在 Mac 撤销北仓后发送「用 Routa 重新读取刚才两个编号，只汇报本次调用的结果，不使用聊天记录补充。」
3. 授权测试项目和两套回归后发送「查 Routa 项目状态。分别对 catalog.mjs 和 direct.mjs 运行 regression，等到最终回执。返回两个 requestId、通过数和源版本状态。」
4. 发送「用新编号执行 Routa regression，在 catalog.mjs 副本第 ${line} 行替换为 export const canonical=()=>undefined 。报告最终状态，勿改原件。」在 Mac 核对单行差异。
5. 测完撤销样本授权，保留其余连接。

## 本地核对答案

北仓 V2，86 元，7 天。南仓 V3，91 元，4 天，只有南仓符合交期。撤销后北仓旧编号不可读，南仓仍可读。原件各通过 12 项，故意破坏副本后回归应失败。
`)
console.log(root)
