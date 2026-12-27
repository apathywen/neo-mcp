export async function dispatch(request,reply,{text,app,device,permission,kind},s){
 s??=await request('state')
 if(!s.ai.enabled||s.ai.busy)return reply({status:s.ai.busy?'busy':'disabled'},true)
 if(device==='phone'&&(!s.device||!s.online))return reply({status:'offline',message:'请在已配对手机上打开 Routa 网页。'},true)
 if(kind==='research'&&!s.rights.textDoc)return reply({status:'permission_required',permission:'textDoc'},true)
 if(permission&&!s.rights[permission])return reply({status:'permission_required',permission,message:s.labels[permission]?'在 Mac 的 Routa 右上角打开设备 → 管理长期授权，按需开启「'+s.labels[permission]+'」。':'请更新 Routa'},true)
 const route={agent:'direct',device,app}
 let result
 try{result=await request('ai/ask',{session:s.version,paired:!!s.device,route,text})}
 catch(e){
  if(e.message.includes('一分钟最多'))return reply({status:'rate_limit'},true)
  if(e.message.includes('HTTPS')||e.message.includes('输入内容'))return reply({status:'invalid'},true)
  throw e
 }
 let entry=result.history.at(-1)
 if(!entry||entry.text!==text||entry.from!=='Mac')throw Error('无法核对操作记录')
 const time=entry.time
 // A cold isolated Chrome may need longer to launch than a normal Mac action.
 // Keep the shorter timeout for ordinary actions while avoiding a false
 // unconfirmed receipt during the first web navigation.
 const until=Date.now()+(kind==='research'?140000:kind==='web'?30000:20000)
 while(!entry.answer&&!entry.error&&Date.now()<until){
  await new Promise(resolve=>setTimeout(resolve,400))
  const next=await request('state')
  if(next.version!==s.version||!!next.device!==!!s.device)throw Error('配对已改变，操作结果未知')
  entry=next.ai.history.find(e=>e.time===time&&e.text===text&&e.from==='Mac')
  if(!entry)throw Error('操作记录不可用，结果未知')
 }
 if(entry.error){
  if(entry.error.includes('工作流网页已改变'))return reply({status:'page_changed'},true)
  if(entry.error.includes('辅助功能'))return reply({status:'accessibility_required'},true)
  if(/Timeout|超时/.test(entry.error))return reply({status:'timeout'},true)
  if(/未正常加载|网页返回 HTTP|net::ERR/.test(entry.error))return reply({status:'load_failed'},true)
  if(/没有可返回|没有可前进/.test(entry.error))return reply({status:'history_end'},true)
  if(/还没有网页|没有可读取/.test(entry.error))return reply({status:'no_page'},true)
 }
 if(kind==='web'&&entry.error){
  if(/还没有网页|没有可返回/.test(entry.error))return reply({status:'no_page'},true)
  if(entry.error.includes('验证'))return reply({status:'verification'},true)
 }
 if(entry.permission||entry.error||!entry.answer)return reply({status:'unconfirmed',message:entry.error||entry.answer||'未能核对结果'},true)
 if(kind==='folder'&&entry.answer.startsWith('已请求访达打开'))return reply({status:'folder_requested'})
 if(kind==='maps'&&entry.answer.startsWith('已请求 Mac 地图搜索'))return reply({status:'maps_requested'})
 if(kind==='clip'&&entry.document&&entry.steps?.length===2&&entry.steps.every(s=>s.status==='done'))return reply({status:'saved',characters:entry.document.length})
 if(kind==='research'&&entry.document&&entry.steps?.length===2&&entry.steps.every(step=>step.status==='done'))return reply({status:'saved'})
 if(kind==='note'){
  const count=entry.answer.match(/^已写入并核对 (\d+) 个字符/)
  if(count)return reply({status:'saved',characters:Number(count[1])})
 }
 if(kind==='read'&&entry.answer.startsWith('Chrome · '))return reply({status:'read',excerpt:entry.answer})
 if(kind==='links')return reply({status:'links',excerpt:entry.answer.slice(0,2400)})
 if(kind==='web'&&entry.answer.startsWith('Chrome · '))return reply({status:'loaded',title:entry.answer.split('\n')[0].slice(9,190)})
 if(kind==='launch'&&entry.launch){
  const launch=entry.launch
  if(['foreground','running'].includes(launch.state))return reply({status:'launch_verified',launch})
  return reply({status:'unconfirmed',launch},true)
 }
 if(kind==='launch'&&entry.answer.startsWith('已向 Mac 发送打开'))return reply({status:'launch_requested'})
 if(kind==='wechat'&&entry.answer.startsWith('已核对 Mac 微信'))return reply({status:'selected',message:entry.answer})
 if(kind==='social'&&device==='phone'&&entry.socialURL)return reply({status:'manual_tap_required',url:entry.socialURL,message:entry.answer})
 if(kind==='social'&&device==='mac'&&entry.answer.startsWith('已请求 Mac 默认浏览器'))return reply({status:'browser_requested',message:entry.answer})
 return reply({status:'unconfirmed',message:entry.answer},true)
}
