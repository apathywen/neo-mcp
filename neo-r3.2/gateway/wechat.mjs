import http from 'node:http'
import {networkInterfaces} from 'node:os'
import {hostname} from 'node:os'
import QR from 'qrcode'
const ip=networkInterfaces().en0.find(a=>a.family==='IPv4').address
const url='http://'+hostname().toLowerCase()+':8081/'
const qr=await QR.toDataURL(url,{width:360})
const layout=body=>'<!doctype html><html lang="zh"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Routa · 打开微信</title><style>body{background:#f4f6f9;text-align:center;font:17px -apple-system,sans-serif;color:#13213a;padding:10vh 4vw}main{background:white;max-width:430px;margin:auto;padding:30px 16px;border-radius:22px}a{display:block;padding:17px;color:white;text-decoration:none;background:#078d50;border-radius:14px}img{width:80%;max-width:310px}p{line-height:1.7;color:#546480}b{font-size:30px;color:#3656ef}</style><main><b>neo</b><h2>帮我打开微信 App</h2>'+body+'</main></html>'
const host=(address,body)=>http.createServer((req,res)=>{
 if(req.url!=='/'){res.writeHead(404);return res.end()}
 res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'})
 res.end(layout(body))
}).listen(8081,address)
host('127.0.0.1','<p>用 iPhone 系统相机扫描此操作码<br>无需重新配对</p><img src="'+qr+'"><p>'+url+' · 10 分钟有效</p>')
host(ip,'<p>点击下方按钮，在系统提示中选择「打开」。</p><a href="weixin://">打开微信</a><p>仅启动 App，不读取或发送消息。</p>')
console.log(url)
setTimeout(()=>process.exit(),600000)
