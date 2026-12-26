import {difference} from './differences.mjs'
// Explicit allowlists only. No branch, path, task input, source or raw diagnostics.
const pick=(v,values)=>values.includes(v)?v:'unknown'
const outcome=v=>pick(v,['passed','failed'])
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const blocked={ok:false,state:'unavailable',next:'verify_access'}
export function projectProgress(s){
 if(s?.ok!==true||!['inspected','summary'].includes(s.status))return {...blocked}
 const repository=pick(s.git?.status,['available','no_repository','detached','unresolved','unavailable','unsupported'])
 const changes=pick(s.changesSinceGrant,['changed','unchanged','unknown'])
 const info={ok:true,repository,changes,basis:'filtered_metadata'}
 if(s.partial!==false||s.basis!=='filtered_metadata')return {...info,state:'incomplete',next:'check_scope'}
 const e=s.lastCheck
 if(e?.status==='missing')return {...info,state:'no_record',next:'check_history'}
 const result=outcome(e?.result)
 if(!e||result==='unknown'||!['test','task'].includes(e.kind)||!Number.isSafeInteger(e.at)||e.at<0)
  return {...info,state:'unverified',next:'check_history'}
 if(e.status==='stale')return {...info,state:'historical',next:'review_changes'}
 if(e.status!=='snapshot_match')return {...info,state:'unverified',next:'check_history'}
 return {...info,state:'recorded',kind:e.kind,check:pick(e.check,['js_syntax','neo_catalog_v1','neo_dispatch_v1']),
  result,at:e.at,next:'review_scope',...(uuid.test(e.id)?{receiptId:e.id}:{})}
}
function counts(row){
 if(row?.total!==12||!Number.isInteger(row.passed)||row.passed<0||row.passed>row.total||
    !Array.isArray(row.failures)||new Set(row.failures).size!==row.failures.length||
    row.failures.some(i=>!Number.isInteger(i)||i<1||i>12)||row.failures.length!==12-row.passed||
    row.status!==(row.passed===12?'passed':'failed'))return null
 return {passed:row.passed,total:12,failedCases:[...row.failures]}
}
export function patchProgress(r){
 if(r?.ok!==true)return {...blocked,state:pick(r?.status,['expired','not_found','revoked','scope_denied','unavailable'])}
 const info={ok:true,scope:'isolated_copy'}
 if(r.status==='running')return {...info,state:'running',next:'poll_same_request'}
 if(['cancelled','interrupted','timeout','syntax_failed','source_changed','stale_version','evaluation_error','source_unavailable'].includes(r.status))
  return {...info,state:r.status,next:'review_on_mac'}
 if(outcome(r.status)==='unknown'||r.tests?.scope!=='isolated_copy')return {...info,state:'unverified',next:'check_history'}
 if(r.sourceVersion==='changed')return {...info,state:'historical',next:'review_changes'}
 const original=counts(r.tests.baseline),copy=counts(r.tests.candidate)
 if(r.sourceVersion!=='matching'||!original||!copy||r.tests.candidate.status!==r.status)
  return {...info,state:'unverified',next:'check_history'}
 return {...info,state:'finished',result:r.status,original,copy,difference:difference(r.check,original,copy),next:'review_on_mac'}
}
