// Print only aggregate counts. Never echo device names, account IDs or offers.
const origin='http://127.0.0.1:18742'
try{
 const response=await fetch(origin+'/gateway/manage',{method:'POST',headers:{Origin:origin,'X-Routa':'1'},body:'{"op":"list"}',redirect:'error',signal:AbortSignal.timeout(5000)})
 if(!response.ok)throw Error()
 const {remote,enabled}=await response.json()
 const users=remote.users
 if(!users.every(u=>Array.isArray(u.receivers)))throw Error()
 const devices=users.flatMap(u=>u.receivers)
 const online=users.filter(u=>u.mobile?.online)
 console.log(JSON.stringify({enabled,connected:remote.connect==='online',registered:devices.length,remembered:devices.filter(d=>d.remembered).length,receiving:online.length,namedReceiving:online.filter(u=>u.receivers.some(d=>d.key===u.mobile.receiverKey)).length,museReceiving:online.filter(u=>u.mobile.muse).length}))
}catch{console.error('无法读取接收设备状态，请检查 Routa 是否已更新至 0.27.3 并运行。');process.exitCode=1}
