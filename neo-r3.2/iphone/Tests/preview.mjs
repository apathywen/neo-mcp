import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
export async function runPreview(manage,id){
 const sim=(...args)=>promisify(execFile)('xcrun',['simctl',...args],{encoding:'utf8'})
 const app='io.ettune.neo.phone'
 await sim('install','booted',process.env.HOME+'/Library/Developer/Xcode/DerivedData/RoutaPhone-Test/Build/Products/Debug-iphonesimulator/RoutaPhone.app')
 await sim('launch','--terminate-running-process','booted',app,'-RoutaLocalPreviewTest')
 const state=async()=> (await manage({op:'list'})).remote.users.find(u=>u.id===id)?.mobile
 let receiver
 for(let i=0;i<70;i++){
  receiver=await state().catch(()=>undefined)
  if(receiver?.offer)break
  await wait(500)
 }
 assert(receiver?.autoGitHub&&receiver.muse&&receiver.offer,'No native receiver')
 assert(!(await manage({op:'sendMobile',id,offer:receiver.offer,target:'Gmail'})).ok)
 let previous
 for(let attempt=0;attempt<2;attempt++){
  const receiver=await state()
  assert(receiver?.offer)
  assert((await manage({op:'sendMobile',id,offer:receiver.offer,target:'GitHub'})).ok)
  const sent=(await state()).task.id
  assert.notEqual(sent,previous)
  previous=sent
  const events=[]
  for(let i=0;i<135;i++){
   const task=(await state())?.task
   assert.equal(task?.id,sent)
   if(events.at(-1)!==task?.status){events.push(task?.status);console.log('Simulator:',task?.status)}
   if(['loaded','load_failed'].includes(task?.status))break
   await wait(500)
  }
  assert(['loaded','load_failed'].includes(events.at(-1)))
  await wait(800)
  await sim('io','booted','screenshot',process.cwd()+'/preview275.png')
  console.log('Real WKWebView reported',events.at(-1))
  assert.equal(events.at(-1),'loaded','No GitHub content confirmed on this network')
 }
}
