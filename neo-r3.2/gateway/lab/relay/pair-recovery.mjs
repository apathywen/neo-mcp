// Local lab. Use an app-private directory, scoped to one remembered session.
// Store only a non-redeemable reference. Restoring cannot issue a node credential.
import {createHash,randomUUID} from 'node:crypto'
import {writeFileSync,readFileSync,renameSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
export function journal(dir,session){
 if(!/^[a-f0-9]{64}$/.test(session))throw Error('invalid session')
 const digest=v=>createHash('sha256').update(v).digest('hex')
 const file=join(dir,'pending-'+digest('neo-pair:'+session))
 const remove=path=>{try{unlinkSync(path)}catch(e){if(e.code!=='ENOENT')throw e}}
 return {
  save(ticket){
   if(!/^[a-f0-9]{64}$/.test(ticket))throw Error('invalid ticket')
   const tmp=file+'.'+randomUUID()
   try{
    writeFileSync(tmp,digest(ticket),{mode:0o600,flag:'wx',flush:true})
    renameSync(tmp,file)
   }finally{remove(tmp)}
  },
  load(){
   let ref
   try{ref=readFileSync(file,'utf8')}catch(e){if(e.code==='ENOENT')return null;throw e}
   if(!/^[a-f0-9]{64}$/.test(ref))throw Error('invalid reference')
   return ref
  },
  clear(){remove(file)}
 }
}
