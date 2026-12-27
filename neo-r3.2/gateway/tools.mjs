import {webControls,practice} from './web-controls.mjs'
import {folders} from './catalog.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtemp,writeFile,readFile,mkdir} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {isIP} from 'node:net'
const exec=promisify(execFile)
const prefix=/^(?:请帮我|帮我|请|麻烦你?|你帮我)?\s*/
export function operation(text,route){
 const {app,device}=route
 const t=text.trim().replace(prefix,'').replace(/[。！!]+$/,'').trim()
 const flat=t.replace(/\s+/g,'')
 const phone=/^(?:打开|启动|用|在|操作|让)?(?:我的)?(?:手机|iphone)/i.test(flat)||device==='phone'
 const error=error=>({error})
 const result=(id,op,arg='')=>({kind:'operation',route,id,op,arg})
 if(device!=='phone'&&(!app||app==='文本编辑')){
  const memo=t.match(/^(?:在|用|打开)?(?:Mac|电脑)?(?:上的?)?文本编辑(?:器)?[，, ]*(?:新建|写入|写下|输入|记录|写)(?:一个文档|一段话)?[：: ]+([\s\S]+)$/i)
  if(memo)return result('textDoc','text',memo[1])
 }
 if(/微信/.test(t)||app==='微信'){
  const lookup=(!app||app==='微信')&&t.match(/^(?:(?:在|用|打开)\s*)?(?:(?:电脑|Mac)上?的?\s*)?微信(?:里|上|中)?[，, ]*(?:搜索|查找|找到|找|打开)(?:联系人)?[：: ]*([^，。；,]{1,40})$/i)
  const chat=lookup||/对话|聊天|会话|联系人|搜索|查找|发消息|发送|消息框|聊天框/.test(flat)
  if(chat&&phone)return {kind:'unsupported',route,reason:'Routa 不能在 iPhone 微信里选择会话。Mac 微信可尝试按名称选择已有会话，例如「在 Mac 微信打开与文件传输助手的聊天」。'}
  if(chat){
   if(/发送|发消息|发给|回复|群发/.test(t))return error('Routa 不能代发微信消息。')
   const name=t.match(/(?:打开|进入|切换到|找到|选择)(?:微信)?(?:与|和)?[「“"]?([^「」“”"，。]{1,40}?)[」”"]?(?:的)?(?:对话框?|聊天框?|会话)$/)?.[1]||t.match(/(?:会话|对话框?|聊天框?|联系人)[：: ]+(.{1,40})$/)?.[1]
   if(!name&&lookup&&!/发送|消息|回复|然后|会话|聊天|对话|联系人|发给|并|一个/.test(lookup[1])&&lookup[1].trim())return result('wxChat','wechat',lookup[1].trim())
   if(!name||/微信|一个|随便|任意|某个/.test(name))return error('请指定 Mac 微信左侧列表里的会话名称，例如「在 Mac 微信打开与文件传输助手的聊天」。')
   return result('wxChat','wechat',name.trim())
  }
 }
 if(phone||app&&!['Chrome','Safari'].includes(app))return
 const str=t.replace(/^(?:在|用)?(?:Mac|电脑)(?:上|端)?/i,'').trim()
 if(/^(?:启动|打开|开|新建)(?:一下|一[个扇]|一个新的|新的)?(?:浏览器|浏览器窗口|浏览器标签页|网页浏览器|一个浏览器窗口)$/i.test(str.replace(/\s/g,''))&&app!=='Safari')return result(null,'blank')
 const search=str.match(/^(?:(?:打开|用|在|通过)?(?:一个)?(?:谷歌浏览器|Chrome|浏览器|谷歌|Google)(?:里|中|上)?[，, ]*(?:然后|并|帮我)?)?(?:搜索一下|搜索|搜一下|搜一搜|查找网页)[：: ]*(.{1,300})$/i)
 const url=str.match(/^(?:(?:用|在|打开)?(?:一个)?(?:谷歌浏览器|Chrome|浏览器)(?:里|中|上)?[，, ]*(?:然后|并|帮我)?)?(?:访问|进入|打开|前往)?(?:网站|网页|网址)?[：: ]*((?:https:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?:[/?#][^\s]*)?)$/i)
 const link=str.match(/^(?:在浏览器中?)?(?:点击|点开|打开链接)[：: ]*[「“"]?([^「」“”"]{1,100})[」”"]?$/)
 const basic={'浏览器前进':'forward','网页向下翻页':'down','网页向上翻页':'up','网页回到顶部':'top','网页跳到底部':'bottom','后退':'back','返回上一页':'back','浏览器后退':'back','刷新网页':'reload','刷新页面':'reload','读取当前网页':'read','读取网页':'read','当前网页内容':'read','列出网页链接':'links','查看网页链接':'links'}
 let op=basic[flat]
 if(typeof op!=='string')op=null
 if(!search&&!url&&!link&&!op)return
 if(app==='Safari')return error('网页自动操作目前使用 Routa 的独立 Chrome 窗口，请将应用改成 Chrome 或不指定。')
 if(search)return result('web','search',search[1])
 if(url)return result('web','goto',url[1])
 if(link)return result('web','link',link[1])
 return result('web',op)
}
export function publicURL(input){
 if(/^[a-z]+:/i.test(input)&&!/^https:\/\//i.test(input))throw Error('仅支持 HTTPS')
 const url=new URL(/^https:\/\//i.test(input)?input:'https://'+input)
 const h=url.hostname
 if(url.protocol!=='https:'||url.username||url.password||url.port||isIP(h)||!h.includes('.')||/\.(local|internal|localhost|lan|home)\.?$/i.test(h))throw Error('仅支持公开 HTTPS 网站')
 return url.href
}
export function executor(){
 const panel=webControls()
 let navigation=Symbol()
 let practicePage
 let browser,page,version=0,pending
 function stop(){
  panel.clear();version++;pending?.abort();pending=null
  const b=browser;browser=null;page=null;b?.close().catch(()=>{})
 }
 async function run({op,arg,extended=false,control,guard}){
  if(!control)panel.clear()
  const id=version
  const controller=new AbortController();pending=controller
  const signal=controller.signal
  if(op==='folder'){
   if(!Object.hasOwn(folders,arg))throw Error('只支持预设文件夹。')
   await exec('/usr/bin/open',['-a','Finder',join(homedir(),folders[arg])],{signal,timeout:5000}).catch(()=>{throw Error('未能打开文件夹。')})
   return '已请求访达打开「'+arg+'」文件夹。'
  }
  if(op==='maps'){
   await exec('/usr/bin/open',['-a','Maps','https://maps.apple.com/?q='+encodeURIComponent(arg)],{signal,timeout:5000}).catch(()=>{throw Error('未能打开地图。')})
   return '已请求 Mac 地图搜索「'+arg+'」。'
  }
  if(op==='wechat'){
   if(!process.env.NEO_APP_EXEC)throw Error('请从 Routa.app 启动后再试')
   try{
    const {stdout}=await exec(process.env.NEO_APP_EXEC,['chat',arg],{signal,timeout:18000})
    if(!stdout.includes('SELECTED'))throw Error()
    return '已核对 Mac 微信选中的会话为「'+arg+'」。没有发送消息。'
   }catch(e){throw Error(e.stderr?.trim().split('\n').pop()||'未能核对微信会话，未发送消息。')}
  }
  if(op==='reveal'){
   await exec('/usr/bin/open',['-R',arg],{signal})
   return '已请求访达定位文稿。'
  }
  if(op==='text'){
   const base=join(process.env.NEO_TEST_DIR||join(homedir(),'Library/Application Support/Routa'),'文稿')
   await mkdir(base,{recursive:true})
   const path=join(await mkdtemp(join(base,'Routa-')),'文稿.txt')
   await writeFile(path,arg,{signal,mode:0o600})
   await exec('/usr/bin/open',['-a','TextEdit',path],{signal})
   if(await readFile(path,'utf8')!==arg)throw Error('文稿内容核对失败')
   return '已写入并核对 '+arg.length+' 个字符，已请求文本编辑打开文稿。\n'+path
  }
  if(!browser?.isConnected()||!page||page.isClosed()){
   if(browser?.isConnected())await browser.close()
   if(!['blank','goto','search','practice'].includes(op))throw Error('Routa 浏览器中还没有网页。试试「打开 example.com」。')
   const {chromium}=await import('playwright-core')
   const b=await chromium.launch({channel:'chrome',headless:false,downloadsPath:undefined})
   if(version!==id){await b.close();return}
   browser=b
   page=await b.newPage({viewport:null,acceptDownloads:false,serviceWorkers:'block'})
   page.on('framenavigated',frame=>{if(frame===page?.mainFrame()){navigation=Symbol();practicePage=null;panel.clear()}})
   page.setDefaultTimeout(15000)
   await page.route('**/*',route=>{
    const request=route.request()
    if(request.isNavigationRequest()){
     try{publicURL(request.url())}catch{return route.abort()}
    }
    return route.continue()
   })
   page.on('popup',p=>p.close().catch(()=>{}))
  }
  const p=page
  await p.bringToFront()
  if(op==='practice'){
   await p.goto('about:blank')
   await p.setContent(practice)
   practicePage=p
  }
  const demo=practicePage===p&&p.url()==='about:blank'
  if(op==='controls'||op==='practice'){
   if(!demo)publicURL(p.url())
   let answer=''
   if(control){
    answer=await panel.apply(p,control)
    if(demo&&control.confirm)answer+=' '+(await p.locator('output').innerText()).slice(0,200)
   }
   try{
    const view=await panel.inspect(p,demo,arg)
    return {...view,answer:answer|| (view.items.length?'选择一个输入框或按钮。':'未找到可操作的普通输入框或按钮。')}
   }catch{
    if(answer)return {answer:answer+' 请重新查看网页控件。',items:[]}
    throw Error('无法读取控件，请等待页面加载完成后重试。')
   }
  }
  if(op==='blank')return 'Routa 的独立 Chrome 窗口已打开。可继续说「打开 example.com」或「搜索便携式水冷服」。'
  if(op==='search'||op==='goto'){
   const target=op==='search'?'https://www.google.com/search?q='+encodeURIComponent(arg):publicURL(arg)
   const res=await p.goto(target,{waitUntil:'domcontentloaded'})
   if(!res||res.status()>=400)throw Error('网页未正常加载'+(res?'，HTTP '+res.status():''))
  }else if(['up','down','top','bottom'].includes(op)){
   if(!p.url().startsWith('https://'))throw Error('当前没有可读取的 HTTPS 网页')
   const position=await p.evaluate(direction=>{
    const delta=Math.max(1,Math.floor(innerHeight*.82))
    const height=document.scrollingElement.scrollHeight
    const before=scrollY
    scrollTo({top:direction==='top'?0:direction==='bottom'?height:scrollY+(direction==='down'?delta:-delta),behavior:'instant'})
    return {moved:before!==scrollY,percent:Math.round(100*scrollY/Math.max(1,height-innerHeight)),short:height<=innerHeight}
   },op)
   return 'Chrome · '+(position.short?'网页已完整显示':(position.moved?'已滚动':'位置未变')+' · '+position.percent+'%')
  }else if(op==='back'||op==='reload'||op==='forward'){
   const before=p.url()
   const res=await p[op==='back'?'goBack':op==='forward'?'goForward':'reload']({waitUntil:'domcontentloaded'})
   if(!res&&op==='forward'&&before===p.url())throw Error('没有可前进的下一页')
   if(!res&&op==='back'&&before===p.url())throw Error('没有可返回的上一页')
   if(res&&res.status()>=400)throw Error('网页返回 HTTP '+res.status())
  }else if(op==='link'){
   const anchor=p.getByRole('link',{name:arg,exact:true})
   if(await anchor.count()!==1)throw Error('没有唯一匹配的链接，请先说「列出网页链接」。')
   const raw=await anchor.getAttribute('href')
   if(!raw)throw Error('该元素不是普通网页链接')
   const target=new URL(raw,p.url())
   if(target.protocol!=='https:')throw Error('仅支持 HTTPS 链接')
   const res=await p.goto(publicURL(target.href),{waitUntil:'domcontentloaded'})
   if(res&&res.status()>=400)throw Error('链接返回 HTTP '+res.status())
  }
  if(!p.url().startsWith('https://'))throw Error('当前没有可读取的 HTTPS 网页')
  const checkPage=()=>{
   if(guard&&(p!==page||p.isClosed()||p.url()!==guard.url||guard.navigation!==navigation))throw Error('工作流网页已改变')
  }
  if(guard&&op==='goto')guard.navigation=navigation
  checkPage()
  const title=(await p.title()).slice(0,180)||p.url().split('/')[2]
  const body=(await p.locator('body').innerText()).trim()
  checkPage()
  if(op==='links')return title+'\n'+((await p.getByRole('link').allInnerTexts()).map(s=>s.trim()).filter(Boolean).slice(0,20).join('\n')||'没有文字链接')
  if(/unusual traffic|异常流量|verify you are human|人机验证/i.test(body))throw Error('网站要求验证，未能确认结果。')
  if(op==='read'&&!body)throw Error('页面没有可读取的正文')
  return 'Chrome · '+title+'\n'+body.slice(0,op==='read'?(extended?12000:2200):320)
 }
 async function execute(steps,progress,valid){
  const p=page
  if(!p||p.isClosed())throw Error('网页已关闭，请重新生成计划。')
  await p.bringToFront()
  await panel.execute(p,steps,progress,valid)
  const message='已完成 '+steps.length+' 步。'
  if(p===practicePage&&steps.at(-1).kind==='click')return message+' '+(await p.locator('output').innerText()).slice(0,500)
  return message
 }
 return {run,stop,execute,discard:panel.clear}
}
