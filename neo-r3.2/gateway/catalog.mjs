// Extra draft labels require an explicit per-client directory entry.
export const defaultDrafts=['微信','Gmail','抖音','X']
export const extraDrafts=['企业微信','QQ','飞书','钉钉','Telegram','WhatsApp','Slack','Outlook','小红书','邮件']
export const apps={
 '企业微信':'/Applications/WeCom.app',QQ:'/Applications/QQ.app','飞书':'/Applications/Lark.app','钉钉':'/Applications/DingTalk.app',
 WhatsApp:'/Applications/WhatsApp.app',Slack:'/Applications/Slack.app',Outlook:'/Applications/Microsoft Outlook.app',
 Excel:'/Applications/Microsoft Excel.app',Teams:'/Applications/Microsoft Teams.app',Discord:'/Applications/Discord.app',
 '文本编辑':'/System/Applications/TextEdit.app','微信':'/Applications/WeChat.app','Safari':'/Applications/Safari.app','Chrome':'/Applications/Google Chrome.app','邮件':'/System/Applications/Mail.app','照片':'/System/Applications/Photos.app','日历':'/System/Applications/Calendar.app','备忘录':'/System/Applications/Notes.app','计算器':'/System/Applications/Calculator.app','地图':'/System/Applications/Maps.app','Telegram':'/Applications/Telegram.app','ChatGPT':'/Applications/ChatGPT.app','Cursor':'/Applications/Cursor.app','Word':'/Applications/Microsoft Word.app','PowerPoint':'/Applications/Microsoft PowerPoint.app',
 '腾讯会议':'/Applications/TencentMeeting.app',Zoom:'/Applications/zoom.us.app',OBS:'/Applications/OBS.app',
 'GitHub Desktop':'/Applications/GitHub Desktop.app','Visual Studio Code':'/Applications/Visual Studio Code.app',
 '剪映专业版':'/Applications/VideoFusion-macOS.app','抖音直播伴侣':'/Applications/Douyin Webcast Mate.app',
 Sogni:'/Applications/Sogni.app',CAD快速看图:'/Applications/CAD快速看图.app',
 ...Object.fromEntries(Object.entries({提醒事项:'Reminders',时钟:'Clock',音乐:'Music',预览:'Preview',图书:'Books',天气:'Weather',无边记:'Freeform',通讯录:'Contacts',信息:'Messages',快捷指令:'Shortcuts',播客:'Podcasts',语音备忘录:'VoiceMemos',词典:'Dictionary',FaceTime:'FaceTime',QuickTime:'QuickTime Player'}).map(([key,name])=>[key,'/System/Applications/'+name+'.app']))
}
const normalize=s=>s.replace(/\s+/g,'').toLowerCase()
const names=new Map(Object.keys(apps).map(name=>[normalize(name),name]))
for(const [key,name] of Object.entries({wechat:'微信',wecom:'企业微信',企微:'企业微信',lark:'飞书',feishu:'飞书',dingtalk:'钉钉',微软邮箱:'Outlook',谷歌浏览器:'Chrome',相册:'照片',电报:'Telegram',vscode:'Visual Studio Code',剪映:'剪映专业版',ppt:'PowerPoint',zoom会议:'Zoom',腾讯视频会议:'腾讯会议',闹钟:'时钟',录音:'语音备忘录'}))names.set(key,name)
export const canonical=name=>names.get(normalize(name))

export const folders={下载:'Downloads',桌面:'Desktop',文稿:'Documents',图片:'Pictures',影片:'Movies',音乐:'Music'}
export function nativeCommand(q){
 const s=q.trim().replace(/^(?:请帮我|帮我|请)\s*/,'')
 const folder=s.match(/^(?:在访达)?打开(?:电脑|Mac)?(?:上的?)?(下载|桌面|文稿|图片|影片|音乐)(文件夹|目录)?$/i)
 if(folder&&(folder[2]||['下载','桌面'].includes(folder[1])))return {action:'folder',value:folder[1]}
 const map=s.match(/^(?:在|用)?(?:苹果|Apple |Mac )?地图(?:里|上)?(?:搜索|查找|搜)[：: ]*(.{1,100})$/i)
 if(map&&map[1].trim())return {action:'maps',value:map[1].trim()}
 if(/^(?:把|将)?当前网页保存为文稿$/.test(s))return {action:'clip'}
}
const sites=[
 ['淘宝|taobao','www.taobao.com','s.taobao.com/search?q='],
 ['京东|JD','www.jd.com','search.jd.com/Search?keyword='],
 ['亚马逊|Amazon','www.amazon.com','www.amazon.com/s?k='],
 ['微博|weibo','weibo.com','s.weibo.com/weibo?q='],
 ['豆瓣|douban','www.douban.com','www.douban.com/search?q='],
 ['百度|baidu','www.baidu.com','www.baidu.com/s?wd='],
 ['Reddit','www.reddit.com','www.reddit.com/search/?q='],
 ['eBay','www.ebay.com','www.ebay.com/sch/i.html?_nkw='],
 ['1688','www.1688.com'],['Shopify','admin.shopify.com'],['腾讯文档','docs.qq.com'],['QQ邮箱','mail.qq.com'],
 ['B站|哔哩哔哩|bilibili','www.bilibili.com','search.bilibili.com/all?keyword='],
 ['YouTube|油管','www.youtube.com','www.youtube.com/results?search_query='],
 ['GitHub','github.com','github.com/search?q='],
 ['知乎','www.zhihu.com','www.zhihu.com/search?type=content&q='],
 ['小红书','www.xiaohongshu.com','www.xiaohongshu.com/search_result?keyword='],
 ['Gmail|谷歌邮箱','mail.google.com'],['Google Drive|谷歌云端硬盘','drive.google.com'],
 ['Notion','www.notion.so'],['飞书','www.feishu.cn']
]
export const phoneSites=Object.fromEntries(sites.map(([aliases,home,search])=>[aliases.split('|')[0],{home,search:search?.split('/')[0]}]))
export function siteCommand(text){
 const q=text.trim().replace(/^(?:请帮我|帮我|请|麻烦)\s*/,'').replace(/[。！!]$/,'')
 for(const [aliases,home,search] of sites){
  if(new RegExp('^打开\\s*(?:'+aliases+')$','i').test(q))return 'https://'+home+'/'
  if(!search)continue
  const m=q.match(new RegExp('^(?:在|用)?(?:'+aliases+')(?:上|里)?\\s*(?:搜索一下|搜索|搜一下|搜)[：: ]*(.+)$','i'))
  if(m&&m[1].trim())return 'https://'+search+encodeURIComponent(m[1].trim())
 }
}
export function researchTopic(text){
 const q=text.trim().replace(/^(?:请帮我|帮我|请)\s*/,'')
 const match=q.match(/^(?:竞品调研|调研)[：: ]*(.+)$/)||q.match(/^搜索(.+?)[，, ]+分析(?:竞争对手|竞品)[，, ]+整理成(?:文档|文稿)[。！!]?$/)
 const topic=match?.[1].trim()
 if(topic&&topic.length<=100&&/^[\p{L}\p{N}][\p{L}\p{N} .+&()（）-]*$/u.test(topic))return topic
}
