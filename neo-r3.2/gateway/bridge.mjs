import {homedir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'
import {writeFileSync,mkdirSync} from 'node:fs'
import {Buffer} from 'node:buffer'
const limit=20*1024*1024
export function bridge(allow){
 const files=new Map()
 let note=null,busy=false
 function state(){
  return {files:[...files.values()].map(({data,...f})=>f),note}
 }
 async function handle(req,res,admin,send,valid){
  const error=(error,status=409)=>send({error},status)
  const from=admin?'Mac':'手机'
  if(req.url==='/upload'){
   if(busy)return error('另一份文件正在传输')
   if(files.size>=20||[...files.values()].reduce((n,f)=>n+f.size,0)+Number(req.headers["content-length"])>80*1024*1024)return error('传输区已满，请先移除文件')
   const size=Number(req.headers['content-length'])
   if(!Number.isInteger(size)||size<1||size>limit)return error('文件须大于 0 且不超过 20 MB',413)
   const name=decodeURIComponent(req.headers['x-name']||'').replace(/[\\/:\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').slice(-150)
   if(!name||/^\.+$/.test(name))return error('请修改文件名')
   busy=true
   try{
    const chunks=[]
    for await(const chunk of req){if(!valid())return error('配对已解除');chunks.push(chunk)}
    if(!valid())return error('配对已解除')
    const id=randomUUID()
    const data=Buffer.concat(chunks)
    let image=null
    if(size<=5*1024*1024){
     if(data.subarray(0,8).toString('hex')==='89504e470d0a1a0a')image='image/png'
     if(data.subarray(0,3).toString('hex')==='ffd8ff')image='image/jpeg'
    }
    files.set(id,{time:Date.now(),name,id,from,size,data,image,allowed:false})
    return send({id})
   }finally{busy=false}
  }
  let body=''
  req.setEncoding('utf8')
  for await(const part of req){body+=part;if(body.length>5000)return error('内容过长')}
  if(!valid())return error('配对已解除')
  const {id,text,accept}=JSON.parse(body)
  const f=files.get(id)
  if(req.url==='/grant'&&admin&&f?.image&&typeof accept==='boolean'){
   f.allowed=accept;return send({ok:true})
  }
  if(req.url==='/image'&&admin&&f?.image&&(f.allowed||allow())){
   f.allowed=false
   return send({mimeType:f.image,data:f.data.toString('base64')})
  }
  if(req.url==='/download'&&f){
   res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
   return res.end(f.data)
  }
  if(req.url==='/remove'&&f&&(admin||f.from===from)){files.delete(id);return send({ok:true})}
  if(!admin&&req.url==='/note'&&(!note||note.result)&&typeof text==='string'&&text.trim()&&text.length<=1000){
   note={time:Date.now(),id:randomUUID(),text};return send({ok:true})
  }
  if(admin&&req.url==='/decide'&&note&&note.id===id&&!note.result&&typeof accept==='boolean'){
   if(accept){
    const folder=process.env.NEO_APP_EXEC?pathToFileURL(homedir()+'/Library/Application Support/Routa/收件箱/'):new URL('./收件箱/',import.meta.url)
    const name='Routa-'+Date.now()+'.txt'
    try{
     mkdirSync(folder,{recursive:true})
     writeFileSync(new URL(name,folder),note.text,{flag:'wx',mode:0o600})
     note.result='已保存到 '+(process.env.NEO_APP_EXEC?'~/Library/Application Support/Routa/收件箱/':'Routa/收件箱/')+name
    }catch{return error('写入失败，请检查收件箱权限')}
   }else note.result='Mac 已拒绝'
   return send({ok:true})
  }
  error('内容已更新，请刷新后重试')
 }
 return {handle,state,revoke(){for(const f of files.values())f.allowed=false},image(id){
 const f=id?files.get(id):[...files.values()].reverse().find(f=>f.image)
 if(!f?.image)return null
 return f
 }}
}
