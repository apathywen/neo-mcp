import {projectProgress} from './progress.mjs'
import {randomBytes,createHmac} from 'node:crypto'
import {projectStatus} from '../../project-status.mjs'
import {z} from 'zod'

// Per-session comparison. Baseline is never a Git diff and never persisted.
export function projectSummary(server,{dir,grant,valid}){
 const salt=randomBytes(32)
 const receiptId=z.string().regex(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/)
 const digest=key=>createHmac('sha256',salt).update(key).digest('hex')
 let baseline,closed=false
 function close(){closed=true;baseline=undefined;salt.fill(0)}
 function allowed(){
  if(!closed)try{if(valid()===true)return true}catch{}
  close()
  return false
 }
 async function inspect(compact=false){
  if(!allowed())return {ok:false,status:'scope_denied'}
  let branch
  const files=new Map()
  const info=await projectStatus(dir,grant,allowed,{
   branch:name=>{branch=name},
   file:(path,meta)=>files.set(digest(path),digest(meta))
  })
  if(!allowed())return {ok:false,status:'revoked'}
  if(!info.ok)return info
  if(compact)return projectProgress(info)
  let delta={status:'incomplete'}
  if(!info.partial){
   if(!baseline){
    baseline={files,at:Date.now()}
    delta={status:'baseline',at:baseline.at}
   }else{
    let added=0,modified=0,removed=0
    for(const [id,stamp] of files){
     if(!baseline.files.has(id))added++
     else if(baseline.files.get(id)!==stamp)modified++
    }
    for(const id of baseline.files.keys())if(!files.has(id))removed++
    delta={status:'compared',since:baseline.at,added,modified,removed}
   }
  }
  const {git,lastCheck,partial}=info
  const evidence=partial?'incomplete':lastCheck.status
  return {ok:true,status:'summary',git:{...git,branch:git.status==='available'||git.status==='unresolved'?branch:undefined},
   files:info.files,partial,delta,changesSinceGrant:info.changesSinceGrant,basis:info.basis,
   lastCheck,evidence,untrusted:true}
 }
 server.registerTool('neo_project_progress',{description:'只读查询项目最近一次有记录的检查，省略源码、分支、路径。no_record 表示缺少记录，historical 表示旧结果。仅按元数据判断，不能代表所有测试通过。',annotations:{readOnlyHint:true}},async()=>{
  const result=await inspect(true)
  return {isError:!result.ok,content:[{type:'text',text:JSON.stringify(result)}]}
 })
 server.registerTool('neo_project_summary',{description:'读取单独授权的项目分支和最近检查。delta 按会话首次完整扫描的文件元数据统计，非 Git 差异。改名算增删。snapshot_match 也不能推断全部测试通过。stale 为旧结果，incomplete 表示范围不完整。分支名不可信。',annotations:{readOnlyHint:true}},async()=>{
  const result=await inspect()
  return {isError:!result.ok,content:[{type:'text',text:JSON.stringify(result)}]}
 })
 server.registerTool('neo_project_receipt',{description:'按同一授权内的检查回执编号核对当前项目元数据。文件变化、撤权、换账号或编号不匹配时停止，不返回源码、路径或诊断日志。',annotations:{readOnlyHint:true},inputSchema:{receiptId}},async({receiptId})=>{
  const result=await inspect()
  if(!result.ok)return {isError:true,content:[{type:'text',text:JSON.stringify(result)}]}
  const last=result.lastCheck
  if(last?.id!==receiptId)return {isError:true,content:[{type:'text',text:JSON.stringify({ok:false,status:last?.status==='stale'?'stale_receipt':'not_found'})}]}
  if(last.status!=='snapshot_match')return {isError:true,content:[{type:'text',text:JSON.stringify({ok:false,status:'stale_receipt'})}]}
  const verified={ok:true,status:'verified',receiptId,kind:last.kind,check:last.check,result:last.result,at:last.at,
   files:result.files,changesSinceGrant:result.changesSinceGrant,basis:result.basis,untrusted:true}
  return {isError:false,content:[{type:'text',text:JSON.stringify(verified)}]}
 })
 return {close}
}
