import {operation} from './tools.mjs'
import {appName} from './permissions.mjs'
const titles={goto:'访问网页',blank:'打开 Chrome',search:'搜索网页',back:'返回上一页',reload:'刷新网页',link:'打开链接',read:'读取网页',links:'提取链接',summary:'用 Codex 总结网页',save:'保存并核对文稿',reveal:'在访达定位文件',launch:'启动应用',text:'创建文稿'}
const summary=/^(?:帮我|请|用AI|用Codex)?(?:总结|概括|提炼|归纳|整理)(?:一下)?(?:这个|该|此|当前|这篇|这张|其中的|它的)?(?:网页|页面|文章|网站|全文|正文)?(?:的)?(?:主要内容|内容|重点|要点|大意)?(?:成|为)?(?:[一二三四五六七八九十1-9]条?要?点?)?$/i
const save=/^(?:将|把)?(?:它|内容|网页|正文|结果|上一步的结果|摘要|总结|总结结果|网页内容|页面内容)?(?:用文本编辑)?(?:保存|存|写入|写到|导出)(?:到|为|成|在)?(?:一份|一个)?(?:文本编辑器?|文本文件|文稿|文本|txt文件|txt|本地|文件)(?:里|中)?$/i
export function workflow(text,route){
 if(route.device==='phone'||route.agent==='codex'||/微信/.test(text)||route.app&&!['Chrome','文本编辑'].includes(route.app))return
 let clean=text.trim().replace(/[。！!]+$/,'').replace(/^(请帮我|请|帮我|麻烦你?)\s*/,'')
 if(/文本编辑.{0,12}(写|记录|输入).{0,6}[：:]/.test(clean))return
 if(/^(?:打开|启动)[^，,。；;]+(?:和|以及|、)/.test(clean)){
  const list=clean.replace(/^(打开|启动)/,'').split(/和|以及|、/).map(name=>'打开'+name.trim())
  if(list.every(appName))clean=list.join('，')
 }
 clean=clean.replace(/(总结|概括|读取网页)后(?=保存|导出|写入)/g,'$1，').replace(/([，,])\s*然后再/g,'$1')
 const parts=clean.split(/(?:[，,；;。\n]+\s*(?:(?:接着|随后|然后|最后|再|并且|并)\s*)*|(?:然后|接着|随后|并且|并|再)(?=打开|读取|点击|总结|概括|提炼|搜索|保存|写入|把|将|返回|在访达))/).map(p=>p.trim()).filter(Boolean)
 const first=parts[0]||''
 const standalone=summary.test(first.replace(/\s/g,''))&&/网页|页面|网站/.test(first)
 if(parts.length<2&&!standalone)return
 if(!standalone&&!/^(?:打开|进入|访问|前往|浏览|读取|列出|启动|用|在|搜索|点击|点开|刷新|返回|查看|https?:)/i.test(first))return
 const steps=[],error=msg=>({error:msg})
 const add=(op,id,arg='')=>steps.push({op,id,arg,title:titles[op]+(arg?' · '+arg.slice(0,70):'')})
 let current='',hasPage=false
 for(const part of parts){
  const p=part.replace(/\s/g,'')
  if(summary.test(p)){
   if(route.agent==='direct')return error('总结需要调用 Codex。请切换为自动模式，或改成「读取网页」。')
   if(!hasPage&&steps.length)return error('总结前需要先打开网页')
   if(current!=='read')add('read','web')
   add('summary','webAI',part);steps.at(-1).title='用 Codex 总结网页';current='summary'
  }else if(save.test(p)){
   if(current==='page'){add('read','web');current='read'}
   if(!['summary','read','links'].includes(current))return error('请先指定要保存的网页或摘要')
   add('save','textDoc');current='save'
  }else if(/^(?:在)?(?:访达|Finder)(?:中|里)?(?:定位|显示|打开)(?:文件|文稿)?$/i.test(p)){
   if(current!=='save')return error('请先保存文稿')
   add('reveal','textDoc');current='reveal'
  }else{
   const op=operation(part.replace(/^浏览(?=\s*[a-zA-Z])/,'打开'),{device:'mac',app:''})
   if(op?.kind==='operation'&&['goto','blank','search','link','back','reload','read','links'].includes(op.op)){
    if(route.app==='文本编辑')return error('跨应用任务请清除指定应用')
    add(op.op,op.id,op.arg);hasPage=true
    current=['read','links'].includes(op.op)?op.op:'page'
   }else{
    const app=appName(part)
    if(app&&!route.app){add('launch',app,app);current='launch'}
    else if(steps.length)return error('尚不支持这一步，整条任务未执行：「'+part.slice(0,60)+'」')
    else return
   }
  }
  if(steps.length>8)return error('单次最多执行 8 步')
 }
 if(steps.length<2)return
 const saves=steps.filter(s=>s.op==='save')
 if(saves.length>1||steps.some((s,i)=>s.op==='save'&&steps.slice(i+1).some(next=>next.op!=='reveal')))return error('请把保存文稿放在最后，后面只能跟「在访达中显示文件」。')
 return {kind:'workflow',route,steps}
}
