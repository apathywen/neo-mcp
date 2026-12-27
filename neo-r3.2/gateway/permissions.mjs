import {readFileSync,writeFileSync,mkdirSync,renameSync,existsSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {execFile,execFileSync} from 'node:child_process'
const dir=process.env.NEO_TEST_DIR||join(homedir(),'Library/Application Support/Routa')
mkdirSync(dir,{recursive:true,mode:0o700})
const path=join(dir,'permissions.json')
const data=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{mac:{},phone:null}
function save(){
 writeFileSync(path+'.tmp',JSON.stringify(data),{mode:0o600})
 renameSync(path+'.tmp',path)
}
export const hash=k=>typeof k==='string'&&k.length===48?createHash('sha256').update(k).digest('hex'):null
export function pair(device,secret){
 data.phone=device?{device,digest:hash(secret),rights:{}}:null;save()
}
export function setHome(secret){
 if(!data.phone)throw Error('请先配对')
 if(secret)data.phone.home=hash(secret)
 else delete data.phone.home
 save()
}
export const paired=()=>data.phone
const testLaunch=()=>process.env.NEO_TEST==='mcp-remote-test.mjs'&&process.env.NEO_TEST_LAUNCH==='1'
import {apps,canonical} from './catalog.mjs'
export const labels={folder:'用访达打开 Mac 上六个常用文件夹（不读取内容）',maps:'在 Mac 地图搜索地点',webPlan:'将网页任务和控件名称交给 Codex 规划步骤',webControl:'在 Routa 独立 Chrome 填写普通文本并点击网页按钮',research:'将调研主题交给 Codex 联网搜索并分析竞品',douyinLink:'在 Mac 默认浏览器打开抖音首页和搜索链接',xLink:'在 Mac 默认浏览器打开 X 首页、用户和搜索链接',webAI:'将当前网页摘录交给 Codex 总结',web:'操作独立 Chrome 窗口并将网页内容返回到对话',wxChat:'在 Mac 微信选择已有会话（不发送）',textDoc:'在 Mac 新建文本编辑文稿',ai:'使用 Codex 账号',images:'AI 读取已传图片',library:'AI 分析 Mac 图库照片'}
for(const [name,path] of Object.entries(apps))if(existsSync(path))labels[name]='启动 Mac 上的'+name
export function rights(privateMode){return privateMode?data.mac:data.phone?.rights||{}}
export function setRight(privateMode,id,value){
 if(!Object.hasOwn(labels,id)||typeof value!=='boolean'||(!privateMode&&!data.phone))throw Error()
 const r=rights(privateMode)
 if(value)r[id]=true;else delete r[id]
 save()
}
export function appName(text){
 text=text.replace(/\s+/g,'').replace(/[。！!]+$/,'')
 const match=text.trim().match(/^(?:请|帮我|请帮我|麻烦)?(?:在)?(?:mac|电脑)?(?:上|端)?(?:打开|启动)(?:我?的?)?(?:mac|电脑)(?:上|端)?(?:的)?(.+?)(?:app)?[！!。]?$/i)||text.trim().match(/^(?:请|帮我|请帮我|麻烦)?(?:在)?(?:mac|电脑)?(?:上|端)?(?:打开|启动)(.+?)(?:app)?[！!。]?$/i)
 if(!match)return
 const name=match[1]==='浏览器'?'Safari':canonical(match[1])||canonical(match[1]+'app')
 if(name&&Object.hasOwn(labels,name))return name
}
export function launch(id){
 if(!Object.hasOwn(apps,id))throw Error()
 if(testLaunch())return
 execFileSync('/usr/bin/open',[apps[id]],{timeout:5000,stdio:'ignore'})
}
export function verifyLaunch(id){
 const receipt=state=>({state,checkedAt:Date.now()})
 if(!Object.hasOwn(apps,id))return receipt('unknown')
 if(testLaunch())return receipt('foreground')
 const script=`function run(args){
  ObjC.import('AppKit')
  const ws=$.NSWorkspace.sharedWorkspace
  const app=ws.runningApplications.js.find(x=>{
   // Some background processes have no bundle URL, or terminate during enumeration.
   try{
    const url=x.bundleURL
    return url && url.path && url.path.js===args[0] && x.finishedLaunching && !x.terminated
   }catch(e){return false}
  })
  return !app?'unknown':app.active?'foreground':'running'
 }`
 // A new process obtains a fresh NSWorkspace snapshot during a cold launch.
 const until=Date.now()+3200
 do{
  try{
   const state=execFileSync('/usr/bin/osascript',['-l','JavaScript','-e',script,apps[id]],{timeout:1300,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
   if(['foreground','running'].includes(state))return receipt(state)
  }catch{return receipt('unknown')}
 }while(Date.now()<until)
 return receipt('unknown')
}
export function photo(index,callback){
 return execFile(process.env.NEO_APP_EXEC||new URL('./Routa.app/Contents/MacOS/Routa',import.meta.url).pathname.split('/').map(decodeURIComponent).join('/'),['photo',String(index)],{encoding:'buffer',timeout:90000,maxBuffer:12*1024*1024},(err,data,stderr)=>callback(err?String(stderr||'').trim().split('\n').pop().slice(0,90)||'未能读取图库，请检查照片权限':null,data))
}

export function openSocial(url){
 if(!/^https:\/\/(?:www\.douyin\.com|x\.com)\//.test(url))throw Error('未知网站')
 execFileSync('/usr/bin/open',[url],{timeout:5000,stdio:'ignore'})
}
