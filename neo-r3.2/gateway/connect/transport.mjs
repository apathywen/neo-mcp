import {execFileSync} from 'node:child_process'
import {ProxyAgent} from 'undici'

export function localProxy(settings){
 const field=name=>settings.match(new RegExp('^\\s*'+name+'\\s*:\\s*(\\S+)','m'))?.[1]
 const port=Number(field('HTTPSPort'))
 if(field('HTTPSEnable')==='1'&&['127.0.0.1','localhost'].includes(field('HTTPSProxy'))&&Number.isInteger(port)&&port>0&&port<=65535)
  return 'http://127.0.0.1:'+port
}
let next=0,address,dispatcher
export function connectFetch(url,init){
 const target=new URL(url)
 if(process.platform!=='darwin'||target.protocol!=='https:'||['localhost','127.0.0.1','[::1]'].includes(target.hostname))return fetch(url,init)
 if(Date.now()>=next){
  next=Date.now()+15000
  let proxy
  try{proxy=localProxy(execFileSync('/usr/sbin/scutil',['--proxy'],{encoding:'utf8',timeout:1000}))}catch{}
  if(address!==proxy){
   dispatcher?.close().catch(()=>{})
   address=proxy
   dispatcher=proxy?new ProxyAgent(proxy):undefined
  }
 }
 return fetch(url,{...init,dispatcher})
}
