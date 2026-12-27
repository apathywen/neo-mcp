import {nativeCommand,phoneSites,apps as catalog,canonical,siteCommand,researchTopic} from '../catalog.mjs'
export const apps=Object.keys(catalog)
const help='发送 Routa 状态 或直接发「状态」。\n可用应用 · 更多应用 · 打开腾讯会议\n在淘宝搜露营灯 · 打开Shopify\n打开下载文件夹 · 在地图搜上海站\n当前网页保存为文稿\n调研 便携咖啡机\n记一下：明天交样\n打开网站 example.com · 网页搜索 露营\n刷新网页 · 返回上一页\n在微信找文件传输助手\n在抖音搜露营 · 打开推特 @OpenAI\n只操作 Mac，不发送聊天消息。'
const status=['neo_connectors',{}]
export function command(text){
 if(text.length>1540||/[\x00-\x08\x0b\x0c\x0e-\x1f\u2028\u2029]/.test(text))return
 const raw=text.trim()
 const prefix=/^neo(?=[\s:：]|状态|帮助|打开|启动|微信|抖音|推特|$)[\s:：]*/i
 const hasPrefix=prefix.test(raw)
 const payload=raw.replace(prefix,'').replace(/^(?:请帮我|帮我|请|麻烦)\s*/,'')
 const note=payload.match(/^(?:记一下|记下来|新建文稿|保存文稿|写文稿|保存笔记)[：: ]+([\s\S]+)$/)
 if(note)return note[1].trim()&&note[1].length<=1500?['neo_weixin_task',{action:'note',value:note[1].trim()}]:[]
 if(/[\r\n\t]/.test(raw))return
 const address=payload.match(/^(?:访问|打开(?:网站|网页|网址)?)[：: ]*((?:https:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?:[/?#][^\s\\]*)?)$/i)
 if(address)return address[1].length<=300?['neo_weixin_task',{action:'site',value:address[1]}]:[]
 const topic=researchTopic(payload)
 if(topic)return ['neo_research',{topic}]
 const google=payload.match(/^(?:(?:在|用)?(?:谷歌|Google|浏览器|网页)(?:上|里)?)?(?:搜索一下|搜索|搜一下|搜一搜)[：: ]*(.+)$/i)
 if(google)return google[1].length<=300?['neo_weixin_task',{action:'search',value:google[1].trim()}]:[]
 if(/^(?:刷新网页|刷新页面|返回上一页|网页后退)$/.test(payload))return ['neo_weixin_task',{action:payload.startsWith('刷新')?'reload':'back'}]
 if(text.length>170)return
 const q=raw.replace(prefix,'').replace(/^(?:请帮我|麻烦帮我|帮我|请|麻烦)\s*/,'').replace(/[。！!]$/,'').trim()
 if(/^(?:neo[\s:：]*)?状态[。？！!?]?$/iu.test(raw.normalize('NFKC'))||/^(?:查看|检查)?(?:连接|设备)?状态[?？]?$/.test(q))return status
 if(/^(?:帮助|菜单|怎么用|你能做什么[?？]?)$/.test(q))return []
 if(/^(?:可用应用|应用列表|能打开哪些应用[?？]?)$/.test(q))return ['apps',{}]
 if(q==='更多应用')return ['more',{}]
 const reject=hasPrefix?[]:undefined
 if(/[，,；;。]|然后|并且|顺便|并(?:给|发|打开|删除|执行)|发消息|发给|发送|回复|删除|转账|付款|私信|点赞|转发|发帖|发布/.test(q))return reject
 const task=nativeCommand(q)
 if(task)return ['neo_weixin_app',task]
 const url=siteCommand(q)
 if(url)return url.length<=300?['neo_weixin_task',{action:'site',value:url}]:[]
 const launch=q.match(/^(?:在\s*(?:电脑|mac)(?:上)?\s*)?(?:启动|打开)\s*(?:(?:mac|电脑)(?:上)?的?\s*)?(.+)$/i)
 if(launch){
  const name=launch[1]==='浏览器'?'Chrome':canonical(launch[1])
  if(name)return ['neo_weixin_launch',{name}]
 }
 const wx=q.match(/^(?:在|用|打开)?\s*(?:(?:mac|电脑)(?:上)?的?\s*)?微信(?:里|中)?\s*(?:找到|查找|搜索|打开|切换到|找)\s*[「“"]?([^「」“”"]{1,40}?)[」”"]?(?:的(?:聊天|会话|对话)(?:框)?)?$/i)
  ||(hasPrefix&&q.match(/^微信\s+(.{1,40})$/))
 if(wx&&wx[1].trim()){
  const name=/的(?:会话|聊天|对话)(?:框)?$/.test(q)?wx[1].trim().replace(/^[与和]/,''):wx[1].trim()
  if(name)return ['neo_wechat_select',{name}]
 }
 const social=q.match(/^(?:(?:在|用|打开|进入)\s*)?(抖音|推特|twitter|x)(?:上|里|中)?\s*(?:搜索一下|搜一下|搜索|查找|搜)[：: ]*(.{1,120})$/i)
  ||q.match(/^(?:打开|进入)\s*(抖音|推特|twitter|x)(?:\s*(@[a-z0-9_]{1,15}))?$/i)
  ||(hasPrefix&&q.match(/^(抖音|推特|twitter|x)(?:\s+(.{1,120}))?$/i))
 if(!social)return reject
 const platform=social[1]==='抖音'?'douyin':'x'
 const term=social[2]?.trim()
 if(term&&/^(?:搜索|搜|查找|搜一下|搜索一下)$/.test(term))return []
 if(platform==='x'&&term?.startsWith('@')&&!/^@[a-z0-9_]{1,15}$/i.test(term))return []
 const filter=platform==='x'&&term?.startsWith('@')?{handle:term.slice(1)}:term?{query:term}:{}
 return ['neo_social_open',{device:'mac',platform,...filter}]
}
export async function run(plan,invoke){
 if(!plan.length)return help
 const [name,args]=plan
 const result=await invoke(['apps','more'].includes(name)?'neo_connectors':name,args)
 if(name==='more'&&result.mac)return '独立 Chrome 网页入口（需要网页权限）\n支持搜索或打开 '+Object.keys(phoneSites).filter(n=>phoneSites[n].search).join('、')+'。可打开 '+Object.keys(phoneSites).filter(n=>!phoneSites[n].search).join('、')+'。可能需要登录。\n试试「在B站搜露营」。\n'+(result.mac.pending?.length?'Mac 已安装，尚需在 Routa → 设备 → 管理长期授权中开启启动权限的应用有 '+result.mac.pending.join('、'):'发送「可用应用」查看授权列表。')
 if(name==='neo_research'){
  if(result.status==='saved')return '已在 Mac 保存并核对竞品调研文稿。打开 Routa 对话查看来源或下载 TXT。'
  if(result.status==='permission_required')return '未执行。请在 Mac 的 Routa → 设备 → 管理长期授权中开启 Codex 联网调研和新建文本编辑文稿。'
  if(!['busy','disabled'].includes(result.status))return result.status==='rate_limit'?'操作太频繁，请稍后再试。':'未确认调研文稿已保存，请查看 Mac 的 Routa 对话。'
 }
 if(name==='apps'&&result.mac){
  if(!result.enabled)return '请先在 Mac 上开启 Routa 的 AI 连接。'
  return result.mac.launchable?.length?'当前可以打开 '+result.mac.launchable.join('、')+'。\n试试「打开计算器」。':'暂无已授权应用。请在 Mac 的 Routa 设备菜单管理长期授权。'
 }
 if(name==='neo_connectors'&&result.mac){
  const flag=x=>x?'已授权':'未授权'
  return 'Routa 已连接 Mac。设备指令'+(!result.enabled?'已停用':result.busy?'执行中':'可用')+'。\n微信会话 '+flag(result.mac.wechatSelect)+' · 抖音 '+flag(result.mac.douyinOpen)+' · X '+flag(result.mac.xOpen)+'\n文稿 '+flag(result.mac.notes)+' · 网页 '+flag(result.mac.web)+'\n发送「帮助」查看用法。'
 }
 if(name==='neo_weixin_app'){
  if(result.status==='folder_requested')return '已请求 Mac 访达打开文件夹。'
  if(result.status==='maps_requested')return '已请求 Mac 地图搜索地点。'
  if(result.status==='saved')return '已在 Mac 保存并核对网页摘录，共 '+result.characters+' 个字符。'
  if(result.status==='permission_required')return '请在 Mac 的 Routa → 设备 → 管理长期授权中开启'+({folder:'访达打开文件夹',maps:'地图搜索',clip:'独立 Chrome 和新建文稿'})[args.action]+'。'
  if(!['busy','disabled'].includes(result.status))return '未确认结果，请查看 Mac 上的 Routa。'
 }
 if(name==='neo_weixin_task'){
  if(result.status==='saved')return '已在 Mac 保存并核对 '+result.characters+' 个字符。文稿在 Routa 文稿目录，已请求文本编辑打开。'
  if(result.status==='loaded')return ({search:'已在 Mac 的独立 Chrome 中加载 Google 搜索页。',site:'已在 Mac 的独立 Chrome 中加载网页。',reload:'已刷新 Routa 浏览器页面。',back:'已在 Routa 浏览器中返回上一页。'})[args.action]
  if(result.status==='permission_required')return '未执行。请在 Mac 的 Routa → 设备 → 管理长期授权中开启「'+(args.action==='note'?'在 Mac 新建文本编辑文稿':'操作独立 Chrome 窗口')+'」。'
  if(result.status==='invalid')return '未执行。请检查网址或关键词。只支持公开的 HTTPS 地址。'
  if(result.status==='no_page')return '没有可用的页面。请先发送「打开网站 example.com」。'
  if(result.status==='verification')return '网站要求验证，请在 Mac 的 Routa 浏览器内查看。'
  if(result.status==='rate_limit')return '一分钟最多操作 8 次，请稍后再试。'
 }
 const target=args.name|| (args.platform==='x'?'X':'抖音')
 if(result.status==='permission_required')return '未执行。请在 Mac 的 Routa → 设备 → 管理长期授权中开启「'+(name==='neo_wechat_select'?'微信会话':target)+'」相关权限。'
 if(result.status==='launch_verified')return 'Mac 已确认「'+target+'」'+(result.launch?.state==='foreground'?'已在前台。':'正在运行。')
 if(result.status==='launch_requested')return '已请求 Mac 打开'+target+'。'
 if(result.status==='selected')return '已选中 Mac 微信会话「'+target+'」，未发送消息。'
 if(result.status==='browser_requested')return '已请求 Mac 浏览器打开 '+target+(args.query?' 搜索页':args.handle?' 用户页':' 首页')+'，未核对页面内容。'
 if(result.status==='busy')return 'Mac 正忙，请稍后再试。'
 if(result.status==='disabled')return '请先在 Mac 开启 Routa 的 AI 连接。'
 if(result.status==='unavailable')return 'Mac 当前没有可用的'+target+'。'
 if(result.status==='unconfirmed'&&name==='neo_wechat_select'){
  if(result.message?.includes('辅助功能权限'))return '请在 Mac 系统设置 → 隐私与安全性 → 辅助功能中允许 Routa。'
  if(result.message?.includes('同名会话'))return '未能在 Mac 微信中找到唯一匹配的会话。请检查登录和会话完整名称。'
 }
 return '未确认执行结果，请查看 Mac 上的 Routa。'
}
