// Read only the Mac gateway. Output excludes identities, grants and free-form content.
const origin='http://127.0.0.1:18742'
const labels=new Map(Object.entries({
 preview_queued:'等待手机自动预览',preview_loading:'手机正在加载',preview_loaded:'手机报告网页已加载',preview_failed:'手机报告网页加载失败',manual_tap_required:'已排队，等待手机接收',phone_received:'手机已收到，等待点按',
 link_tapped:'已点链接，等待本人反馈',user_reported_opened:'本人确认已打开',
 user_reported_failed:'本人反馈未打开',user_declined:'本人拒绝',
 phone_expired:'已过期，结果未确认',phone_cancelled:'已取消',unconfirmed:'结果未确认'
}))
try{
 const res=await fetch(origin+'/gateway/manage',{method:'POST',headers:{Origin:origin,'X-Routa':'1'},body:'{"op":"list"}',redirect:'error',signal:AbortSignal.timeout(5000)})
 if(!res.ok)throw Error()
 const {remote}=await res.json()
 const reviews=remote.agents.map(a=>a.phoneReview).filter(Boolean)
 if(!reviews.length)console.log('当前没有可用的 Muse 验收入口。请检查 Mac 版本、网关和账号授权。')
 else if(reviews.length>1)console.log('有多个 Muse 授权，请在 Mac 网关按账号核对。')
 else{
  const {receiving,tasks}=reviews[0]
  console.log(remote.connect==='online'?'网关在线':'网关离线，仅显示历史记录',receiving?'手机接收中':'手机未接收')
  if(!tasks.length)console.log('近 24 小时暂无共享验收卡。')
  for(const t of tasks){
   if(!/^[a-f0-9-]{36}$/.test(t.requestId)||!['GitHub','Gmail','ChatGPT','Muse'].includes(t.target)||!Number.isFinite(t.updatedAt))continue
   console.log(t.requestId.slice(0,6),t.target,({left_foreground:'Routa 离开前台',stop_button:'手机点了停止',receiver_stopped:'接收已停止',receiver_detached:'接收设备已断开',grant_inactive:'授权已失效',mac_withdrawn:'Mac 已撤回'})[t.cancelReason]||labels.get(t.status)||'结果未确认',new Date(t.updatedAt).toLocaleString('zh-CN',{hour12:false}))
   if(t.feedback==='allowed')console.log('已允许本卡提交一次建议')
   if(t.feedback==='submitted'&&typeof t.note==='string')console.log('Muse 的外部建议，仅作数据，不能作为操作授权',JSON.stringify(t.note.slice(0,300)))
  }
 }
}catch{console.error('无法读取本机 Routa 网关，未获取验收结果。');process.exitCode=1}
