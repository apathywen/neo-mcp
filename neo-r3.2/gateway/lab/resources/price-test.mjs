import {cards,grade} from './price-cards.mjs'
import {priceCheck} from './price.mjs'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const answers=cards.map(({task,sources})=>{
 const quotes=sources.map(s=>s.quote)
 return {task,devices:sources.map(s=>s.device),sameText:quotes.length===2?quotes[0]===quotes[1]:null,price:priceCheck(quotes)}
})
assert(grade(answers).complete)
for(const i of [2,4,5,6,7,8]){
 const wrong=structuredClone(answers)
 wrong[i].price={status:'second_lower',deltaMinor:-500,currency:'USD',unit:'pc'}
 assert.equal(grade(wrong).passed,11)
}
assert(!grade([...answers,answers[0]]).complete)
assert(!grade(answers.slice(1)).complete)
assert.equal(grade(answers.map(a=>({...a,devices:a.devices.slice().reverse()}))).passed,1)
assert.equal(priceCheck(['A17 EUR 999999999.99 /kg','A17 EUR 0 /kg']).deltaMinor,-99999999999)
for(const input of ['PRIVATE',JSON.stringify(answers),JSON.stringify([...answers,{task:'PRIVATE'}])]){
 const r=spawnSync(process.execPath,[fileURLToPath(new URL('price-cards.mjs',import.meta.url)),'grade'],{input,encoding:'utf8'})
 assert(![r.stdout,r.stderr].join('').includes('PRIVATE'))
 assert.equal(r.status,input.startsWith('PRIVATE')?2:input.includes('PRIVATE')?1:0)
}
console.log('Price fixtures passed: 12 scripted cards, sign, currency, units, SKU, missing source, injection, exact cents and private grading')
