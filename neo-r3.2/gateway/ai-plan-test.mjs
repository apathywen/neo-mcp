import {previewActions} from './relay.mjs'
import assert from 'node:assert/strict'
const cases=[
 ['mac.launch','计算器'],['mac.folder','下载'],['mac.maps','地图','上海'],
 ['mac.clip','文本编辑'],['mac.note','文本编辑','SENSITIVE'],['mac.open','GitHub'],
 ['mac.search','GitHub','Swift'],['mac.read','Chrome'],['wechat.select','微信','SENSITIVE'],
 ['draft.create','Gmail','SENSITIVE'],['social.search','抖音','Swift'],
 ['phone.open','ChatGPT'],['phone.search','抖音','旅行'],['muse.draft','Muse','SENSITIVE']
]
const steps=cases.map(([action,target,value])=>({action,target,value}))
const routes=steps.map(({action,target})=>({action,enabledForClient:true,delivery:/^(phone|muse)/.test(action)?'manual_tap':'mac',targets:[{target,status:'ready'}]}))
const plan=(steps,opts={})=>previewActions(routes,steps,{remote:true,...opts})
for(const s of steps){
 const p=plan([s])
 assert.equal(p.status,'ready',s.action)
 assert.equal(p.executed,false)
 assert(!JSON.stringify(p).includes('SENSITIVE'))
 assert.equal(plan([{...s,value:s.value?' ':'x'}]).checks[0].status,'invalid_input')
 assert.equal(plan([{...s,target:'unknown'}]).checks[0].status,'invalid_target')
}
const [launch,folder]=steps
for(const [s,reason] of [
 [{action:'personal.files',target:'list'},'scope_denied'],
 [{...launch,extra:true},'invalid_input'],
 [{...steps[8],value:'甲，乙'},'invalid_input'],
 [{...steps[6],value:'x'.repeat(121)},'invalid_input'],
 [{...steps[4],value:'x'.repeat(1501)},'invalid_input']
]){
 const p=plan([launch,s])
 assert.equal(p.blockedAt,2)
 assert.equal(p.checks[1].status,reason)
 assert(p.checks.every(c=>!c.requestId))
}
assert.equal(plan([launch,folder],{remaining:1}).checks[1].status,'quota')
assert.equal(plan([launch],{busy:true}).checks[0].status,'busy')
assert.equal(plan([]).status,'invalid_input')
assert.equal(plan(steps.slice(0,6)).status,'invalid_input')
assert.equal(new Set(plan(steps.slice(0,5)).checks.map(c=>c.requestId)).size,5)
console.log('AI preview: 14 actions, privacy, argument validation, scope, quota and multi-step checks passed')
