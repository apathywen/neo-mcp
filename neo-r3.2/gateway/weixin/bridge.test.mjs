import assert from 'node:assert/strict'
import {origin,qr,login,batch,command,run} from './bridge.mjs'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
for(const url of ['https://ilinkai.weixin.qq.com.evil.com','http://ilinkai.weixin.qq.com','https://fake.net'])assert.throws(()=>origin(url))
const ticket=await qr(async()=>({qrcode:'test',qrcode_img_content:'test'}))
const state=await login(ticket,async()=>'1234',async(host,path)=>path.includes('verify_code=1234')?
 {status:'confirmed',ilink_user_id:'owner',ilink_bot_id:'bot',bot_token:'fake'}:{status:'need_verifycode'})
await assert.rejects(()=>login(ticket,null,async()=>({status:'confirmed',bot_token:'fake'})))
const now=Date.now()
const message={message_type:1,message_state:2,from_user_id:'owner',to_user_id:'bot',message_id:'18446744073709551615',create_time_ms:now,context_token:'ctx',item_list:[{type:1,text_item:{text:'Routa 抖音 露营'}}]}
const log=[],saved=[],sent=[],events=[]
const deps={report:value=>events.push(value),started:now-100000,clock:()=>now,save:s=>saved.push(structuredClone(s)),invoke:async(name,args)=>{
 assert.equal(saved.at(-1).seen.at(-1),message.message_id)
 log.push([name,args]);return {status:'browser_requested'}
},send:async(h,p,b,t)=>{
 assert.equal(p,'sendmessage');assert.equal(t,'fake')
 sent.push(b.msg);return {message_id:'1'}
}}
for(const patch of [{from_user_id:'stranger'},{group_id:'group'},{to_user_id:'other'},{message_type:2},{message_state:1},{context_token:''},{message_id:''},{create_time_ms:now-61000},{create_time_ms:now+40000},{item_list:[{type:1,text_item:{text:'打开电脑'}}]},{item_list:[{type:1,text_item:{text:'Routa 状态'},ref_msg:{}}]}]){
 await batch(state,{msgs:[{...message,...patch}]},deps)
}
assert.equal(sent.length+log.length,0)
await batch(state,{msgs:[message,message],get_updates_buf:'next'},deps)
assert.deepEqual(log,[['neo_social_open',{platform:'douyin',device:'mac',query:'露营'}]])
assert.equal(sent.length,1)
assert(events.includes('微信已返回回复编号'))
assert(events.includes('已忽略 · 重复消息'))
assert(events.includes('已忽略 · 发送者与绑定账号不符'))
assert.equal(sent[0].to_user_id,'owner')
assert.equal(sent[0].context_token,'ctx')
assert.equal(saved.at(-1).cursor,'next')
await batch(structuredClone(saved.at(-1)),{msgs:[message]},deps)
assert.equal(log.length,1)
for(const text of ['状态','Routa状态','ＮＥＯ 状态','Routa 状态','neo：状态！']) assert.deepEqual(command(text),['neo_connectors',{}])
assert.equal(command('Routa 状态\nRouta X AI'),undefined)
await batch(state,{msgs:[{...message,message_state:undefined,message_id:'4',item_list:[{type:1,text_item:{text:'Routa 帮助'}}]}]},deps)
assert.match(sent.at(-1).item_list[0].text_item.text,/发送 Routa 状态/)
assert.deepEqual(command('Routa 微信 文件传输助手'),['neo_wechat_select',{name:'文件传输助手'}])
assert.deepEqual(command('neo 推特 @OpenAI'),['neo_social_open',{platform:'x',device:'mac',handle:'OpenAI'}])
assert.deepEqual(command('Routa 删除所有文件'),[])
assert.match(await run(command('Routa X AI'),async()=>({status:'permission_required'})),/授权/)
let count=0
const retry={...message,message_id:'2'}
const lost={...deps,invoke:async()=>{count++;return {status:'browser_requested'}},send:async()=>{throw Error('timeout')}}
await assert.rejects(()=>batch(state,{msgs:[retry]},lost))
await batch(structuredClone(saved.at(-1)),{msgs:[retry]},lost)
assert.equal(count,1)
console.log('login, origin, owner, freshness, duplicates, commands, reply failure and restart passed')
if(process.argv.includes('--local')){
 const client=new Client({name:'test',version:'1'})
 try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs','--connectors-only']}))
  const local={...deps,invoke:async(name,args)=>{
   assert.equal(name,'neo_connectors')
   return JSON.parse((await client.callTool({name,arguments:args})).content[0].text)
  }}
  await batch(state,{msgs:[{...message,message_id:'3',item_list:[{type:1,text_item:{text:'Routa 状态'}}]}]},local)
  assert.match(sent.at(-1).item_list[0].text_item.text,/Routa 已连接 Mac/)
  console.log('Simulated Weixin → real Mac MCP status → simulated reply passed')
 }finally{await client.close()}
}
for(const [q,name] of [['打开计算器','计算器'],['请帮我打开电脑上的微信','微信'],['打开浏览器','Chrome'],['Routa 打开备忘录','备忘录']]){
 assert.deepEqual(command(q),['neo_weixin_launch',{name}])
}
for(const q of ['打开手机微信','不要打开计算器','请打开计算器并删除文件','打开终端','打开计算器，然后启动微信','打开 /tmp/abc','打开计算器 && echo 1','请帮我在微信给小王发消息'])assert(!command(q)?.length,q)
assert.equal(command('在微信找和平')[1].name,'和平')
assert.equal(command('在抖音搜露营')[1].query,'露营')
assert.equal(command('打开推特 @OpenAI')[1].handle,'OpenAI')
assert.equal(command('在推特搜索 AI')[1].query,'AI')
assert.match(await run(command('打开计算器'),async()=>({status:'permission_required'})),/未执行/)
assert.match(await run(command('可用应用'),async()=>({enabled:true,mac:{launchable:['计算器']}})),/计算器/)
console.log('Natural-language routing, rejection and app permissions passed')
const note='打开微信，然后发消息。\n新段落！'
assert.deepEqual(command('记一下：'+note),['neo_weixin_task',{action:'note',value:note}])
assert.deepEqual(command('Routa 打开网站 example.com'),['neo_weixin_task',{action:'site',value:'example.com'}])
assert.deepEqual(command('在谷歌搜索 水冷服'),['neo_weixin_task',{action:'search',value:'水冷服'}])
assert.equal(command('网页搜索 露营')[1].value,'露营')
assert.equal(command('刷新网页')[1].action,'reload')
assert.equal(command('返回上一页')[1].action,'back')
assert(!command('打开网站 file:///tmp/abc'))
let writes=0
const memoMessage={...message,message_id:'901',item_list:[{type:1,text_item:{text:'记一下：'+note}}]}
await batch(state,{msgs:[memoMessage,memoMessage]},{...deps,invoke:async(name,args)=>{
 assert.equal(name,'neo_weixin_task')
 assert.equal(args.value,note)
 writes++;return {status:'saved',characters:args.value.length}
}})
assert.equal(writes,1)
assert(!sent.at(-1).item_list[0].text_item.text.includes(note))
console.log('Weixin memo replay prevention and short receipts passed')
for(const [q,name] of [['打开VS Code','Visual Studio Code'],['打开GitHub Desktop','GitHub Desktop'],['打开剪映','剪映专业版'],['打开抖音直播伴侣','抖音直播伴侣']])assert.deepEqual(command(q),['neo_weixin_launch',{name}])
for(const [q,host] of [['打开Gmail','mail.google.com'],['在B站搜露营','search.bilibili.com'],['在YouTube搜猫','www.youtube.com'],['在GitHub搜foo&x=1','github.com'],['打开Google Drive','drive.google.com'],['打开飞书','www.feishu.cn'],['打开Notion','www.notion.so'],['在知乎搜绘画','www.zhihu.com'],['在小红书搜旅行','www.xiaohongshu.com']]){
 const [tool,args]=command(q)
 assert.equal(tool,'neo_weixin_task')
 assert.equal(new URL(args.value).hostname,host)
 assert(!new URL(args.value).searchParams.has('x'))
}
assert.deepEqual(command('帮我搜索便携咖啡机，分析竞争对手，整理成文档'),['neo_research',{topic:'便携咖啡机'}])
assert(!command('调研 咖啡机，然后打开微信')?.length)
const pending=Promise.withResolvers(),receipt=Promise.withResolvers()
let researchCalls=0
const research={...message,message_id:'22290',item_list:[{type:1,text_item:{text:'调研 咖啡机'}}]}
await batch(state,{msgs:[research,research]},{...deps,invoke:()=>{researchCalls++;return pending.promise},send:async(h,p,b)=>{receipt.resolve(b.msg.item_list[0].text_item.text);return {message_id:'1'}}})
assert.equal(researchCalls,1)
pending.resolve({status:'saved'})
assert.match(await receipt.promise,/已在 Mac 保存/)
console.log('App aliases, web services and async research receipt passed')
assert.deepEqual(command('打开下载文件夹'),['neo_weixin_app',{action:'folder',value:'下载'}])
assert.deepEqual(command('在地图搜上海站'),['neo_weixin_app',{action:'maps',value:'上海站'}])
assert.deepEqual(command('当前网页保存为文稿'),['neo_weixin_app',{action:'clip'}])
assert(!command('打开桌面文件夹然后删除文件')?.length)
assert.equal(command('在淘宝搜露营灯')[1].action,'site')
