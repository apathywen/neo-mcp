import assert from 'node:assert/strict'
import {resolveRoute as route,macApps} from './routing.mjs'
for(const app of macApps){
 const cmd='打开'+app
 assert.equal(route(cmd,{agent:'direct',device:'mac',app},true).kind,'launch',cmd)
 assert.equal(route(cmd,{agent:'codex',device:'mac',app},true).kind,'chat')
}
for(const [app,action] of Object.entries({微信:'wechat',相机:'camera',照片:'photos',文件:'file'})){
 const r={device:'phone',app}
 assert.equal(route('打开'+app,r,true).action,action)
 assert(route('打开'+app,r,false).error)
}
assert(route('打开微信',{app:'计算器',device:'mac'},true).error)
assert(route('打开 Mac 上的微信',{device:'phone'},true).error)
assert(route('打开微信',{agent:'unknown'},true).error)
assert(route('用一句话介绍自己',{agent:'direct'},true).error)
assert.equal(route('打开微信',{},true).kind,'phone')
assert.equal(route('打开微信',{},false).kind,'launch')
console.log('tested',macApps.length,'Mac apps and four phone actions')
const task='打开 example.com，点击 Learn more，总结网页，保存成文稿，在访达中显示文件'
assert.deepEqual(route(task,{},true).steps.map(s=>s.op),['goto','link','read','summary','save','reveal'])
assert(route(task,{agent:'direct'},true).error)
assert.equal(route(task,{agent:'codex'},true).kind,'chat')
assert(!route(task,{device:'phone'},true).steps)
assert(route('打开 example.com，然后删除文件',{},true).error)
assert(route('打开 example.com，保存为文稿，返回上一页',{},true).error)
assert.deepEqual(route('打开计算器和备忘录',{},true).steps.map(s=>s.arg),['计算器','备忘录'])
assert.equal(route('用文本编辑写：打开网页，搜索手机',{},true).op,'text')
console.log('Workflow checks passed')
assert.equal(route('在抖音搜索露营',{},true).url,'https://www.douyin.com/search/'+encodeURIComponent('露营'))
assert.equal(route('在 X 搜索 a & b',{},true).url,'https://x.com/search?q=a%20%26%20b')
assert.equal(route('打开推特 @OpenAI',{},true).url,'https://x.com/OpenAI')
assert.equal(route('打开手机抖音',{},true).phone,true)
assert.equal(route('搜索 AI',{app:'X',device:'phone'},true).phone,true)
assert(route('打开手机抖音',{device:'mac'},true).error)
assert(route('在抖音搜索..',{},true).error)
assert.equal(route('在微信找文件传输助手',{},true).arg,'文件传输助手')
assert.equal(route('在手机微信搜索好友',{},true).kind,'unsupported')
assert.equal(route('打开抖音',{agent:'codex'},true).kind,'chat')
assert(route('在推特搜索天气，然后发布',{},true).error)
console.log('Social routing checks passed')
const fixedRoute={device:'mac',app:'Chrome',agent:'direct'}
assert.equal(route('网页搜索：微信聊天，然后打开计算器',fixedRoute,true).op,'search')
assert.equal(route('打开网站：example.com',fixedRoute,true).op,'goto')
assert.equal(route('刷新网页',fixedRoute,true).op,'reload')
assert.equal(route('返回上一页',fixedRoute,true).op,'back')
for(const url of ['http://example.com','file:///etc/hosts','https://user:pass@example.com','https://127.0.0.1','https://a.local','https://a.internal','localhost','https://[::1]'])assert(route('打开网站：'+url,fixedRoute,true).error,url)
const note='打开微信，然后发消息。\n这只是文字！'
assert.equal(route('新建文稿：'+note,{...fixedRoute,app:'文本编辑'},true).arg,note)
assert(route('新建文稿：'+note,{device:'phone'},true).error)
console.log('Literal documents and browser task routing passed')
for(const [q,page] of [['打开手机Muse','chat'],['打开手机上的 Muse 资料库','library'],['打开Muse记忆','memory'],['打开Muse搜索','search']]){
 assert.equal(route(q,{},true).url,'https://muse.ai/'+page)
 assert(route(q,{device:'mac'},true).error)
 assert(route(q,{},false).error)
}
assert.equal(route('打开计算器',{device:'phone',app:'Muse'},true).draft,'打开计算器')
assert.equal(route('交给Muse：打开微信',{},true).url,'https://muse.ai/chat')
assert.equal(route('打开手机Gmail',{},true).url,'https://mail.google.com/')
assert.equal(route('在手机B站搜露营',{},true).phone,true)
assert.equal(route('打开Gmail',{device:'mac'},true).op,'goto')
assert(route('打开手机Gmail',{device:'mac'},true).error)
assert(route('打开Gmail',{device:'phone',app:'YouTube'},true).error)
assert.equal(route('搜咖啡',{device:'phone',app:'小红书'},true).name,'小红书')
for(const [name,host] of Object.entries({淘宝:'s.taobao.com',京东:'search.jd.com',亚马逊:'www.amazon.com',微博:'s.weibo.com',豆瓣:'www.douban.com',百度:'www.baidu.com',Reddit:'www.reddit.com',eBay:'www.ebay.com'})){
 const m=route('搜索 a&b',{app:name,device:'mac'},true)
 assert.equal(m.kind,'operation')
 assert.equal(new URL(m.arg).host,host)
 assert(m.arg.endsWith('a%26b'))
 assert.equal(route('在手机'+name+'搜灯',{},true).phone,true)
}
for(const name of ['Shopify','1688','QQ邮箱','腾讯文档'])assert.equal(route('打开'+name,{device:'mac',app:name},true).op,'goto')
assert.equal(route('打开下载文件夹',{},true).id,'folder')
assert.equal(route('在地图搜上海站',{},true).id,'maps')
assert.deepEqual(route('当前网页保存为文稿',{},true).steps.map(x=>x.id),['web','textDoc'])
assert(!route('打开../../Downloads文件夹',{agent:'direct'},true).op)
assert(route('打开桌面文件夹',{device:'phone'},true).error)
console.log('Twelve web destinations, Finder allowlist, Maps and page transfer passed')
