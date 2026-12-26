// Labels describe the fixed scenario being tested, never a conjectured root cause.
const suites=new Map([
 ['neo_catalog_v1',['微信中文名','微信英文别名','大小写及空格','Chrome 中文别名','VS Code 别名','PowerPoint 缩写','Zoom 中英混合名','Telegram 中文别名','剪映中文别名','时钟别名','空输入','未知应用']],
 ['neo_dispatch_v1',['网关关闭','网关忙碌','手机离线','网页权限','研究权限','辅助功能权限','已请求启动','前台确认','运行确认','启动未确认','笔记写入确认','无法核对回执']]
])
export function difference(check,original,copy){
 const labels=suites.get(check)
 if(!labels)return undefined
 const cases=ids=>new Set(ids)
 const before=cases(original.failedCases),after=cases(copy.failedCases)
 const fixed=[],introduced=[],persistent=[]
 for(let index=1;index<=labels.length;index++){
  if(!before.has(index)&&!after.has(index))continue
  const group=!before.has(index)?introduced:after.has(index)?persistent:fixed
  group.push({index,scenario:labels[index-1]})
 }
 return {check,fixed,introduced,persistent}
}
