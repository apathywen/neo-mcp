import assert from 'node:assert/strict'
import {patchProgress} from './progress.mjs'
function score(failures){
 return {failures,passed:12-failures.length,total:12,status:failures.length?'failed':'passed'}
}
const receipt={ok:true,check:'neo_dispatch_v1',sourceVersion:'matching',status:'failed',
 tests:{scope:'isolated_copy',baseline:score([7,3]),candidate:score([3,8])}}
const d=patchProgress(receipt).difference
assert.deepEqual(d.fixed,[{index:7,scenario:'已请求启动'}])
assert.deepEqual(d.introduced,[{index:8,scenario:'前台确认'}])
assert.deepEqual(d.persistent,[{index:3,scenario:'手机离线'}])
for(const change of [{check:'PRIVATE'},{status:'running'},{sourceVersion:'changed'},{ok:false,status:'expired'},{tests:{...receipt.tests,candidate:score([3,3])}}]){
 const r=patchProgress({...receipt,...change})
 assert(!r.difference&&!JSON.stringify(r).includes('PRIVATE'))
}
for(const check of ['neo_catalog_v1','neo_dispatch_v1']){
 for(let i=1;i<=12;i++)for(let j=1;j<=12;j++){
  const row=patchProgress({...receipt,check,tests:{scope:'isolated_copy',baseline:score([i]),candidate:score([j])}})
  const {fixed,introduced,persistent}=row.difference
  assert.deepEqual(fixed.map(x=>x.index),i===j?[]:[i])
  assert.deepEqual(introduced.map(x=>x.index),i===j?[]:[j])
  assert.deepEqual(persistent.map(x=>x.index),i===j?[i]:[])
 }
}
console.log('Differences passed: two suites, 288 equal-score comparisons, mixed outcomes and stale suppression')
