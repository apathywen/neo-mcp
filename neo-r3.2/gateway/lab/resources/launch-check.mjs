import {readFile,stat} from 'node:fs/promises'
import {join,relative} from 'node:path'
import {createHash} from 'node:crypto'
const forbidden=/NEO_GATEWAY_KEY|password|token\s*[:=]|BEGIN (RSA|OPENSSH) PRIVATE KEY/i
const required=['package.json','README.md','setup.mjs','pilot.mjs','server.mjs','test.mjs']
export async function checkBundle(root){
 const missing=[]
 for(const f of required)try{await stat(join(root,f))}catch{missing.push(f)}
 const files=[]
 async function walk(dir){for(const e of await (await import('node:fs/promises')).readdir(dir,{withFileTypes:true})){if(e.name==='node_modules'||e.name==='.git')continue;const p=join(dir,e.name);if(e.isDirectory())await walk(p);else files.push(p)}}
 await walk(root)
 const leaks=[]
 for(const p of files){if((await stat(p)).size>1024*1024)continue;const s=await readFile(p,'utf8').catch(()=>null);if(s&&forbidden.test(s))leaks.push(relative(root,p))}
 const manifest=[]; for(const p of files.sort())manifest.push({path:relative(root,p),sha256:createHash('sha256').update(await readFile(p)).digest('hex')})
 return {ok:missing.length===0&&leaks.length===0,status:missing.length?'missing_required':leaks.length?'secret_like_content':'ready',missing,leaks,files:manifest}
}
