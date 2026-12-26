import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,cp,rm,unlink,writeFile,readFile,access} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {compareSources} from './src/evidence.mjs'
test('fresh setup, generated stdio config, selective revoke and safe re-run',async t=>{
 const base=fileURLToPath(new URL('.',import.meta.url))
 const dir=await mkdtemp(join(base,'.trial test-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 for(const f of ['src','demo.mjs','setup.mjs','server.mjs'])await cp(join(base,f),join(dir,f),{recursive:true})
 const run=(arg,expected)=>{
  const r=spawnSync(process.execPath,['setup.mjs',arg],{cwd:dir,encoding:'utf8',timeout:15000})
  assert.equal(r.status,expected,r.stdout+r.stderr)
  assert(![r.stdout,r.stderr].join('').includes(dir))
 }
 run('doctor',1)
 run('setup',0)
 run('doctor',0)
 const trial=join(dir,'.neo-trial')
 const config=JSON.parse(await readFile(join(trial,'mcp.json'),'utf8'))
 await writeFile(join(trial,'mcp.json'),'{}')
 run('doctor',1)
 await writeFile(join(trial,'mcp.json'),JSON.stringify(config,null,2)+'\n')
 const client=new Client({name:'fixture',version:'1'})
 try{
  await client.connect(new StdioClientTransport(config.mcpServers['neo-trial']))
  const check=()=>compareSources(client,{query:'quote',expected:['north','south']})
  assert((await check()).complete)
  const marker=join(trial,'north','.neo-share')
  await unlink(marker)
  const after=await check()
  assert(!after.complete&&after.rows[1].status==='read')
  run('setup',1)
  await assert.rejects(access(marker))
  run('doctor',1)
  await writeFile(marker,'')
  await writeFile(join(trial,'south','extra.txt'),'PRIVATE')
  run('doctor',1)
 }finally{await client.close()}
})
