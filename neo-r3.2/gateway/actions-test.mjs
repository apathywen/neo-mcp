import {resolveRoute} from './routing.mjs'
import assert from 'node:assert/strict'
import {executor} from './tools.mjs'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
const app=executor()
const route=t=>resolveRoute(t,{},true)
assert(route('打开手机微信，然后打开一个对话框').reason)
assert.equal(route('在 Mac 微信打开与文件传输助手的聊天').arg,'文件传输助手')
assert.equal(route('打开一个浏览器').op,'blank')
assert.equal(route('打开一个浏览器，搜索便携水冷服').arg,'便携水冷服')
process.env.NEO_TEST_DIR=await mkdtemp(tmpdir()+'/neo-verify-')
try{
 for(const [text,match] of [['打开一个浏览器',/Chrome/],['打开 example.com',/Example Domain/],['列出网页链接',/Learn more/],['点击 Learn more',/IANA|Example Domains/i],['返回上一页',/Example Domain/],['读取当前网页',/domain is for/],['用文本编辑写：Routa 文稿自动化测试',/已写入并核对/]]){
  const answer=await app.run(route(text));console.log(text,answer.slice(0,60));assert.match(answer,match)
 }
}finally{app.stop()}
