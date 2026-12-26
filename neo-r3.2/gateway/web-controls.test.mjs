import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {webControls,validatePlan,localPlan} from './web-controls.mjs'
const browser=await chromium.launch({channel:'chrome'})
const panel=webControls()
try{
 const page=await browser.newPage()
 await page.route('https://example.com/**',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset=utf-8>
 <label>搜索<input id="text" type="search"></label><input placeholder="密码" type=password>
 <input autocomplete="one-time-code" placeholder="短信"><input placeholder="信用卡号">
 <button type="button" onclick="this.textContent='展开了'">展开</button>
 <form><button>提交订单</button></form><button type=button>删除</button>
 <button type="button" disabled>禁用</button><textarea hidden aria-label="隐藏"></textarea>`}))
 await page.goto('https://example.com/')
 const inspect=()=>panel.inspect(page,false)
 let v=await inspect()
 assert.deepEqual(v.items.map(x=>x.label),['搜索','展开'])
 await assert.rejects(panel.apply(page,{id:v.items[1].id}),/确认/)
 await assert.rejects(panel.apply(page,{id:v.items[1].id,confirm:true}),/已使用/)
 v=await inspect()
 await page.locator('#text').evaluate(el=>el.type='password')
 await assert.rejects(panel.apply(page,{id:v.items[0].id,value:'x'}),/过期/)
 assert.equal(await page.locator('#text').inputValue(),'')
 v=await inspect()
 await page.locator('button').first().evaluate(el=>el.textContent='删除')
 await assert.rejects(panel.apply(page,{id:v.items[0].id,confirm:true}),/过期/)
 await page.reload()
 v=await inspect()
 await page.goto('https://example.com/new')
 await assert.rejects(panel.apply(page,{id:v.items[1].id,confirm:true}),/过期/)
 v=await inspect()
 await panel.apply(page,{id:v.items[1].id,confirm:true})
 assert.equal(await page.locator('button').first().innerText(),'展开了')
 await page.reload()
 await page.locator('button').first().evaluate(el=>el.after(el.cloneNode(true)))
 assert.deepEqual((await inspect()).items.map(x=>x.label),['搜索'])
 await page.reload()
 v=await inspect()
 assert.throws(()=>validatePlan([{index:0,value:'不存在'}],v.items,'测试'))
 assert.throws(()=>validatePlan([{index:0,value:'测试'},{index:0,value:'测试'}],v.items,'测试'))
 assert.throws(()=>validatePlan([{index:1}],v.items,'测试'))
 assert.throws(()=>localPlan('点击展开；搜索=测试',v.items))
 assert.throws(()=>localPlan('搜索=测试；点击付款',v.items))
 await page.locator('#text').evaluate(el=>{
  el.after(Object.assign(document.createElement('input'),{placeholder:'名称',oninput:()=>el.value='已改写'}))
 })
 v=await inspect()
 const steps=localPlan('搜索=甲；名称=乙；点击展开',v.items)
 const progress=steps.map(()=>({status:'waiting'}))
 await assert.rejects(panel.execute(page,steps,progress,()=>true),/未点击/)
 assert.deepEqual(progress.map(s=>s.status),['done','done','failed'])
 assert.equal(await page.locator('button').first().innerText(),'展开')
 console.log('Plan validation and changed input protection passed')
 console.log('Control filters, confirmation, replay, field mutation, renamed buttons and navigation passed')
}finally{panel.clear();await browser.close()}
