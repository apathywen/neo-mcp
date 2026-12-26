import {mkdir,readFile,writeFile,realpath,lstat,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {bindings} from './src/local.mjs'
import {connect} from './demo.mjs'
import {compareSources} from './src/evidence.mjs'

const base=await realpath(fileURLToPath(new URL('.',import.meta.url)))
const root=join(base,'.neo-trial')
const folders=['north','south']
const args=folders.flatMap(alias=>['--folder',alias,join(root,alias)])
const config={mcpServers:{'neo-trial':{command:process.execPath,args:[join(base,'server.mjs'),...args]}}}
const prices=['A17 | CNY 86 | 7 days','A17 | CNY 91 | 4 days']
async function setup(){
 // Never merge with a pre-existing directory or re-enable a removed grant.
 await mkdir(root,{mode:0o700})
 for(const [i,name] of folders.entries()){
  const dir=join(root,name)
  await mkdir(dir,{mode:0o700})
  await writeFile(join(dir,'quote.txt'),prices[i],{flag:'wx',mode:0o600})
  await writeFile(join(dir,'.neo-share'),'',{flag:'wx',mode:0o600})
 }
 await writeFile(join(root,'mcp.json'),JSON.stringify(config,null,2)+'\n',{flag:'wx',mode:0o600})
 console.log('Created .neo-trial/mcp.json · 已生成本机配置，未修改 AI 客户端。')
}
// Newly created macOS files can get metadata updates after the initial write.
// Wait for the fixed sample files to settle before binding. Never retry a revoked read.
async function settle(){
 const paths=folders.flatMap(alias=>['quote.txt','.neo-share'].map(name=>join(root,alias,name)))
 const snapshot=async()=>JSON.stringify(await Promise.all(paths.map(async path=>{
  const s=await lstat(path,{bigint:true})
  if(!s.isFile()||s.nlink!==1n)throw Error()
  return [s.ino,s.birthtimeNs,s.mtimeNs,s.ctimeNs,s.size].join(':')
 })))
 let previous=await snapshot()
 for(let i=0;i<6;i++){
  await new Promise(done=>setTimeout(done,350))
  const current=await snapshot()
  if(current===previous)return
  previous=current
 }
 throw Error()
}
async function doctor(){
 if(!(await lstat(root)).isDirectory()||await realpath(root)!==root)throw Error()
 const configPath=join(root,'mcp.json')
 const file=await lstat(configPath)
 if(!file.isFile()||file.nlink!==1||file.size>32768||
    await readFile(configPath,'utf8')!==JSON.stringify(config,null,2)+'\n'){
  console.error('Config changed or moved. 配置或安装路径已变更，请先核对。')
  throw Error()
 }
 let ok=true
 for(const alias of folders){
  const dir=join(root,alias)
  try{
   await bindings(['--folder',alias,dir])
   const names=await readdir(dir)
   if(names.length!==2||!names.includes('quote.txt'))throw Error()
   const s=await lstat(join(dir,'quote.txt'))
   if(!s.isFile()||s.nlink!==1||s.size>32768)throw Error()
   console.log(alias,'· marker and sample present · 已找到标记和样本')
  }catch{console.log(alias,'· stopped or unexpected files · 检查授权标记和样本目录');ok=false}
 }
 if(!ok)throw Error()
 await settle()
 const client=await connect(args)
 try{
  const r=await compareSources(client,{query:'quote.txt',expected:folders})
  if(!r.complete)console.error('Incomplete sample check',r.rows.map(x=>x.status))
  if(!r.complete||r.rows.some((x,i)=>x.text!==prices[i]||x.device!==folders[i]))throw Error()
  console.log('PASS · two local quotes verified · 本地读取已验证。')
  console.log('Use .neo-trial/mcp.json with a local stdio client. Keep its paths private. 配置含本机路径，请勿公开。')
 }finally{await client.close()}
}
try{
 if(!['darwin','linux'].includes(process.platform))throw Error()
 if(process.argv[2]==='setup')await setup()
 else if(process.argv[2]!=='doctor')throw Error()
 await doctor()
}catch(e){
 console.error(e.code==='EEXIST'?'Existing trial preserved. Run npm run doctor. 已保留原目录和授权。':'Trial unavailable. Check README and sample permissions. 请核对样本目录与依赖。')
 process.exitCode=1
}
