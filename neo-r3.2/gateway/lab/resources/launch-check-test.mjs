import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os';import {join} from 'node:path';import {checkBundle} from './launch-check.mjs'
const root=await mkdtemp(join(tmpdir(),'neo-launch-'))
try{for(const f of ['package.json','README.md','setup.mjs','pilot.mjs','server.mjs','test.mjs'])await writeFile(join(root,f),'safe')
let r=await checkBundle(root);assert.equal(r.status,'ready');assert.equal(r.ok,true);assert.equal(r.files.length,6)
await writeFile(join(root,'README.md'),'password: bad');r=await checkBundle(root);assert.equal(r.status,'secret_like_content');assert(r.leaks.includes('README.md'))
await rm(join(root,'test.mjs'));r=await checkBundle(root);assert.equal(r.status,'missing_required');assert(r.missing.includes('test.mjs'))
console.log('M09 launch check passed: required files, secret-like scan, deterministic manifest')
}finally{await rm(root,{recursive:true,force:true})}
