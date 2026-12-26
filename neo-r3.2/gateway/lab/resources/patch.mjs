import {patchProgress} from './progress.mjs'
import {patchHint} from './guidance.mjs'
import {z} from 'zod'
import {randomUUID,createHash} from 'node:crypto'
import {projectJobs} from '../../project-jobs.mjs'
import {suitesFor} from '../../project-suite.mjs'
const digest=text=>createHash('sha256').update(text).digest('hex')
const fileSchema=z.enum(['catalog.mjs','direct.mjs'])
const key=z.string().uuid().toLowerCase()
const line=z.string().max(500).regex(/^[^\r\n\x00-\x08\x0b-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]*$/u).refine(t=>t.isWellFormed())
const edit=z.object({line:z.number().int().min(1).max(262144),replacement:line}).strict()
const patch=z.object({version:key,edits:z.array(edit).min(1).max(12)}).strict()
const fail=status=>({ok:false,status})
const ttl=900000

// One runner per isolated state directory. Only the local fixture host pins a base.
// It never accepts a path, source text, command or test definition from MCP.
export function patchRunner(dir,{clock=Date.now}={}){
 const versions=new Map(),revoked=new Set()
 function pin(g,file,original){
  if(revoked.has(g.id)||!g.checks||!g.preview||!suitesFor(g).includes(file)||typeof original!=='string'||Buffer.byteLength(original)>262144)throw Error('invalid fixture')
  const version=randomUUID()
  versions.set(version,{owner:g.id,file,base:digest(original),expires:clock()+ttl})
  if(versions.size>64)versions.delete(versions.keys().next().value)
  return version
 }
 function accepts(g,file,{version}){
  const v=versions.get(version)
  return v?.owner===g.id&&v.file===file&&v.expires>clock()
 }
 const patchPolicy={accepts,
  validate(value){
   const r=patch.safeParse(value)
   if(!r.success)return
   const edits=r.data.edits
   if(edits.some((e,i)=>i&&e.line<=edits[i-1].line)||Buffer.byteLength(JSON.stringify(edits))>4096)return
   return r.data
  },
  apply(g,file,value,original){
   if(!accepts(g,file,value)||versions.get(value.version).base!==digest(original))return fail('stale_version')
   const lines=original.split('\n')
   const length=lines.length-Number(original.endsWith('\n'))
   const changedLines=[]
   for(const {line,replacement} of value.edits){
    if(line>length)return fail('invalid_line')
    const i=line-1
    const next=replacement+(lines[i].endsWith('\r')?'\r':'')
    if(next!==lines[i])changedLines.push(line)
    lines[i]=next
   }
   const text=lines.join('\n')
   if(!changedLines.length)return fail('unchanged')
   if(Buffer.byteLength(text)>262144)return fail('too_large')
   return {ok:true,text,changedLines}
  }}
 const jobs=projectJobs(dir,{patchPolicy,clock})
 function register(server,g,authorized){
  const valid=()=>{try{return !revoked.has(g.id)&&authorized()===true}catch{return false}}
  const reply=value=>({isError:!value.ok,content:[{type:'text',text:JSON.stringify({...value,guidance:patchHint(value)})}]})
  server.registerTool('neo_patch_check',{description:'在单独批准的样本副本上按原版行号替换最多 12 行，运行固定测试。仅 Mac 本机查看差异，不改原件。使用同一 requestId 重查，不重复执行。',inputSchema:{requestId:key,file:fileSchema,version:key,edits:patch.shape.edits}},async({requestId,file,version,edits})=>
   reply(await jobs(g,{operation:'regression',requestId,file,patch:{version,edits}},valid)))
  server.registerTool('neo_patch_progress',{description:'只读查看指定副本任务。running 用原编号查询，finished 区分原件和副本通过数与失败用例序号，difference 分别列出已修复、新增失败、仍失败的用例。场景名不证明根因。historical 表示源文件已变。不会取消、重跑或写回。',annotations:{readOnlyHint:true},inputSchema:{requestId:key}},async({requestId})=>{
   const row=await jobs(g,{operation:'status',requestId},valid)
   const result=patchProgress(valid()?row:fail('revoked'))
   return {isError:!result.ok,content:[{type:'text',text:JSON.stringify(result)}]}
  })
  server.registerTool('neo_patch_receipt',{description:'按原编号查进度或取消。仅 matching 表示原版内容一致。测试通过仅限副本固定用例。24 小时后回执过期。',inputSchema:{requestId:key,operation:z.enum(['status','cancel'])}},async({requestId,operation})=>
   reply(await jobs(g,{operation,requestId},valid)))
 }
 function detach(g){
  jobs.forget(g)
  for(const [k,v] of versions)if(v.owner===g.id)versions.delete(k)
 }
 return {pin,register,detach,review:(g,valid)=>jobs.review(g,()=>!revoked.has(g.id)&&valid()),forget(g){revoked.add(g.id);detach(g)}}
}
