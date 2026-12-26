import assert from 'node:assert/strict'
import {projectProgress,patchProgress} from './progress.mjs'
const secret='/tmp/neo-private-sample'
const meta={ok:true,status:'inspected',basis:'filtered_metadata',project:secret,partial:false,git:{status:'no_repository',branch:secret},changesSinceGrant:'unchanged'}
const record={status:'snapshot_match',kind:'test',result:'failed',check:'js_syntax',at:12,id:secret}
const project=projectProgress({...meta,lastCheck:record})
assert.equal(project.repository,'no_repository')
assert.equal(project.result,'failed')
assert(!JSON.stringify(project).includes(secret))
const receiptId='11111111-1111-4111-8111-111111111111'
assert.equal(projectProgress({...meta,lastCheck:{...record,id:receiptId}}).receiptId,receiptId)
for(const change of [{partial:true},{basis:secret},{lastCheck:{...record,status:'unverified'}},{lastCheck:{...record,status:'stale'}},{lastCheck:{...record,result:secret}},{ok:false}]){
 const r=projectProgress({...meta,lastCheck:record,...change})
 assert(!r.result&&!JSON.stringify(r).includes(secret))
}
const good={status:'passed',total:12,passed:12,failures:[]}
const bad={status:'failed',total:12,passed:10,failures:[1,7],log:secret}
const job={ok:true,sourceVersion:'matching',status:'failed',tests:{scope:'isolated_copy',baseline:good,candidate:bad},diff:secret}
const result=patchProgress(job)
assert.equal(result.state,'finished')
assert.equal(result.original.passed,12)
assert.equal(result.copy.passed,10)
assert.deepEqual(result.copy.failedCases,[1,7])
assert(!JSON.stringify(result).includes(secret))
for(const fields of [{failures:[1,1]},{failures:[0,7]},{failures:[secret,7]},{passed:9},{total:13},{status:'passed'}]){
 const r=patchProgress({...job,tests:{...job.tests,candidate:{...bad,...fields}}})
 assert.equal(r.state,'unverified')
 assert(!r.copy&&!r.result&&!JSON.stringify(r).includes(secret))
}
for(const fields of [{status:'running'},{status:'passed'},{sourceVersion:'unknown'},{sourceVersion:'changed'},{ok:false,status:'expired'},{ok:false,status:secret}]){
 const r=patchProgress({...job,...fields})
 assert(!r.copy&&!r.result&&!JSON.stringify(r).includes(secret))
}
assert.equal(patchProgress({ok:true,status:'running'}).next,'poll_same_request')
console.log('Progress checks passed: missing Git, failed check, running, stale, expired, invalid counts and private diagnostics')
