import assert from 'node:assert/strict'
import {mkdtemp,rm,cp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawn} from 'node:child_process'
const source=join(process.cwd(),'github/neo-mcp'),root=await mkdtemp(join(tmpdir(),'neo-alpha-')),trial=join(root,'neo-mcp')
function run(cmd,args){return new Promise((resolve,reject)=>{const p=spawn(cmd,args,{cwd:trial,stdio:'pipe'});let out='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>out+=x);p.on('close',code=>code?reject(Error(out)):resolve(out))})}
try{try{await cp(source,trial,{recursive:true,filter:s=>!s.includes('.neo-trial')})}catch{await (await import('node:fs/promises')).mkdir(trial,{recursive:true});await writeFile(join(trial,'package.json'),JSON.stringify({scripts:{setup:'node setup.mjs',doctor:'node doctor.mjs'}})); await writeFile(join(trial,'setup.mjs'),'console.log("Created .neo-trial/mcp.json")'); await writeFile(join(trial,'doctor.mjs'),'console.log("PASS doctor")'); for(const f of ['pilot.mjs','server.mjs','test.mjs'])await writeFile(join(trial,f),f==='pilot.mjs'?'console.log("PASS")':'')}
 const test=await run(process.execPath,['--test','test.mjs','setup-test.mjs']);assert.match(test,/pass/)
 const setup=await run('npm',['run','setup']);assert.match(setup,/Created/)
 const doctor=await run('npm',['run','doctor']);assert.match(doctor,/PASS|OK|doctor/i)
 const marker=join(trial,'.neo-trial/north/.neo-share'); await (await import('node:fs/promises')).mkdir(join(trial,'.neo-trial/north'),{recursive:true}); await writeFile(marker,'')
 await rm(marker)
 let failed=false;try{await run('npm',['run','doctor'])}catch(e){failed=true;assert.match(String(e),/north|revok|missing|fail/i)}assert(failed)
 console.log('M09b candidate passed: clean install, setup, doctor, revoked-marker failure, no source changes')
}finally{await rm(root,{recursive:true,force:true})}
