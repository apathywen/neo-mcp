import {randomUUID} from 'node:crypto'

export const practice=`<!doctype html><html lang="zh"><meta charset=utf-8>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'">
<title>Routa · 网页操作练习</title>
<style>
body{background:#f5f8f6;color:#163c31;font:17px/1.6 system-ui;margin:10vh auto;width:min(540px,90vw)}
main{padding:34px;border-radius:26px;background:white}small{color:#08775b}
input,textarea,button{font:inherit;padding:10px 16px;border-radius:12px;border:1px solid #d4ddd8}
input,textarea{width:100%;box-sizing:border-box;margin:6px 0 20px}
button{color:white;background:#08775b;cursor:pointer}output{display:block;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:20px}
</style><main><small>neo　/　仅本机练习</small><h1>制作一张产品卡片</h1>
<label>产品名称<input id="product" maxlength=100></label>
<label>产品亮点<textarea id="detail"></textarea></label>
<button type="button" id="preview">生成预览</button><output aria-live="polite"></output></main>
<script>document.querySelector('#preview').onclick=()=>{document.querySelector('output').textContent='预览 · '+document.querySelector('#product').value+' — '+document.querySelector('#detail').value}</script></html>`

// Executed on a specific DOM element. No field values are returned to the client.
function describe(el){
 if(!el.isConnected||el.matches(':disabled,[readonly]')||el.closest('[inert],[aria-disabled=true],[aria-hidden=true]'))return null
 const button=el.matches('button,[role=button],input[type=button]')
 const label=(el.getAttribute('aria-label')||el.labels?.[0]?.innerText||
  (button?(el.tagName==='INPUT'?el.value:el.innerText):el.placeholder)||el.title||el.name||'').replace(/\s+/g,' ').trim()
 if(!label||label.length>80)return null
 const hint=[label,el.name,el.id,el.autocomplete,el.placeholder].join(' ')
 if(/密码|口令|验证码|支付|卡号|银行卡|身份[证号]|密钥|助记词|pass(word|code)?\b|secret|token|one.time|\botp\b|cc-|card|cvv|cvc|captcha|verification|security.code/i.test(hint))return null
 if(button){
  if(el.closest('a,form')||el.form||el.matches('input[type=submit],input[type=reset],button[type=submit],button[type=reset]'))return null
  if(/提交|发送|保存|发布|转发|购买|支付|付款|删除|移除|下单|订阅|授权|同意|确认|登录|注册|上传|下载|结算|转账|退出|send|submit|pay|buy|purchase|order|checkout|save|publish|delete|remove|agree|approve|confirm|upload|download|sign.in|login|subscribe|authorize/i.test(hint))return null
 }else if(!el.matches('textarea')&&!(el.tagName==='INPUT'&&['text','search'].includes(el.type)))return null
 return {kind:button?'click':'fill',label}
}

export function webControls(){
 let current
 function clear(){
  if(current)for(const x of current.targets.values())x.handle.dispose().catch(()=>{})
  current=null
 }
 async function inspect(page,demo,filter=''){
  clear()
  const url=page.url()
  if(!demo&&!url.startsWith('https://'))throw Error('请先打开一个 HTTPS 网页。')
  const host=demo?'本机练习页':new URL(url).hostname
  const targets=new Map(),items=[]
  const handles=await page.locator('input:visible,textarea:visible,button:visible,[role=button]:visible').elementHandles()
  try{
   for(const handle of handles.slice(0,80)){
    const meta=await handle.evaluate(describe)
    if(!meta||filter&&meta.label!==filter)continue
    const id=randomUUID()
    targets.set(id,{handle,...meta})
    items.push({id,...meta})

   }
   if(page.url()!==url)throw Error('页面已变化，请重新查看。')
   const unique=items.filter(x=>items.filter(y=>x.kind===y.kind&&x.label===y.label).length===1).slice(0,24)
   for(const x of items)if(!unique.includes(x))targets.delete(x.id)
   current={page,url,targets,expires:Date.now()+120000}
   return {host,items:unique}
  }finally{
   const kept=new Set(current?[...targets.values()].map(x=>x.handle):[])
   await Promise.all(handles.filter(h=>!kept.has(h)).map(h=>h.dispose().catch(()=>{})))
  }
 }
 async function apply(page,control,keep=false){
  const target=current?.targets.get(control.id)
  const stale=()=>Error('控件已变化、过期或已使用，请重新查看网页控件。')
  if(!target||current.page!==page||current.url!==page.url()||Date.now()>current.expires)throw stale()
  const {handle,label,kind}=target
  const url=current.url
  if(!keep)current.targets.delete(control.id)
  if(!keep)clear()
  try{
   const meta=await handle.evaluate(describe).catch(()=>null)
   if(!meta||meta.label!==label||meta.kind!==kind||page.url()!==url||!await handle.isVisible())throw stale()
   if(kind==='fill'){
    const value=control.value
    if(typeof value!=='string'||!value.trim()||value.length>500)throw Error('请填写 1 至 500 个字符。')
    try{
     await handle.fill(value,{timeout:3500})
     if(await handle.inputValue({timeout:1200})!==value)throw Error()
    }catch{throw Error('未能核对填写内容，请检查 Mac 页面。')}
    return '已填写并核对「'+label+'」，没有点击提交。'
   }
   if(control.confirm!==true)throw Error('点击前请确认目标。')
   try{await handle.click({timeout:4500})}catch{throw Error('未确认点击结果，请检查 Mac 页面，避免重复操作。')}
   return '已点击「'+label+'」。'
  }finally{if(!keep)await handle.dispose().catch(()=>{})}
 }
 async function execute(page,steps,progress,valid){
  try{
   for(const [i,step] of steps.entries()){
    if(!valid())throw Error('已停止')
    const row=progress[i]
    row.status='running'
    try{
     if(step.kind==='click'){
      for(const previous of steps.slice(0,i)){
       const handle=current?.targets.get(previous.id)?.handle
       const value=handle&&await handle.inputValue({timeout:1000}).catch(()=>null)
       if(value!==previous.value)throw Error('先前填写的内容有变化，未点击。')
      }
     }
     if(!valid())return
     await apply(page,step,true)
     if(!valid())return
     row.status='done'
     row.detail=step.kind==='click'?'已点击，网站处理结果请在 Mac 核对':'输入内容已核对'
    }catch(e){
     if(valid()){
      row.status='failed'
      for(const later of progress.slice(i+1))later.status='skipped'
     }
     throw Error('第 '+(i+1)+' 步未完成。'+e.message.split('\n')[0].slice(0,130)+' 已完成的操作保留。')
    }
   }
  }finally{clear()}
 }
 return {inspect,apply,clear,execute}
}

// Model proposals reference numbered visible controls only, never selectors or URLs.
export function validatePlan(raw,items,request){
 const invalid=()=>Error('无法可靠匹配控件。请使用页面上的字段名称和明确的填写内容。')
 if(!Array.isArray(raw)||!raw.length||raw.length>6)throw invalid()
 const used=new Set()
 return raw.map((step,index)=>{
  if(!step||!Number.isInteger(step.index)||used.has(step.index))throw invalid()
  const target=items[step.index]
  if(!target)throw invalid()
  used.add(step.index)
  const {kind,id,label}=target
  if(kind==='fill'){
   const value=step.value
   if(typeof value!=='string'||!value.trim()||value.length>500||!request.includes(value))throw invalid()
   return {kind,id,label,value}
  }
  if(kind!=='click'||index!==raw.length-1||!request.includes(label)||!/^(生成预览|预览|展开|收起|显示更多|筛选|应用筛选|搜索|查询|preview|show more|filter|search|expand)$/i.test(label))throw Error('只能在最后一步点击明确指定的预览、展开或搜索等按钮。请写明按钮原名。')
  return {kind,id,label,confirm:true}
 })
}
export function localPlan(request,items){
 const raw=request.split(/[；;\n]/).map(part=>{
  const text=part.trim()
  const match=text.match(/^([^=＝]+)[=＝](.+)$/)
  const kind=match?'fill':'click'
  const label=match?match[1].trim():text.replace(/^点击\s*/,'')
  return {index:items.findIndex(x=>x.label===label&&x.kind===kind),value:match?.[2].trim()}
 })
 return validatePlan(raw,items,request)
}
