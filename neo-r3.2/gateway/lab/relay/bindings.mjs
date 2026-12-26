// Local lab. authenticate must resolve a trusted session to a stable opaque account ID.
// The caller supplies a separate random 32-byte service secret. Never store it in SQLite.
import {DatabaseSync} from 'node:sqlite'
import {hkdfSync,randomUUID,timingSafeEqual} from 'node:crypto'
import {closeSync,openSync} from 'node:fs'
import {pairing} from './pairing.mjs'
import {sites} from './sites.mjs'

export function bindings({file,secret,authenticate,create=false,clock}){
 if(!Buffer.isBuffer(secret)||secret.length!==32||typeof authenticate!=='function')throw Error('invalid configuration')
 const root=Buffer.from(secret)
 const derive=(purpose,...fields)=>Buffer.from(hkdfSync('sha256',root,'neo-lab-m02',JSON.stringify([purpose,...fields]),32)).toString('hex')
 if(create)closeSync(openSync(file,'wx',0o600))
 else closeSync(openSync(file,'r+'))
 const db=new DatabaseSync(file)
 const relay=sites(clock),active=new Map()
 let closed=false
 const origin=id=>'https://m'+id+'.neo.invalid'
 const keyFor=({owner,id,revision})=>derive('node',owner,id,revision)
 const publicInfo=({id,revision})=>({id,origin:origin(id),revision})
 try{
  // A second process must never continue serving an obsolete authorization snapshot.
  db.exec('PRAGMA locking_mode=EXCLUSIVE; PRAGMA synchronous=FULL; BEGIN EXCLUSIVE;')
  if(create){
   db.exec(`CREATE TABLE metadata(check_id TEXT NOT NULL);
    CREATE TABLE devices(id TEXT PRIMARY KEY, owner TEXT NOT NULL,
     revision INTEGER NOT NULL CHECK(revision>0)) STRICT;`)
   db.prepare('INSERT INTO metadata VALUES(?)').run(derive('check'))
  }
  if(db.prepare('SELECT check_id FROM metadata').get()?.check_id!==derive('check'))throw Error('wrong service secret')
  if(!db.prepare('PRAGMA table_info(devices)').all().some(x=>x.name==='request_ref'))
   db.exec('ALTER TABLE devices ADD COLUMN request_ref TEXT')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS device_request ON devices(request_ref)')
  for(const row of db.prepare('SELECT * FROM devices').all()){
   const handle=relay.add({origin:origin(row.id),key:keyFor(row)})
   active.set(row.id,{...row,handle})
  }
  db.exec('COMMIT')
 }catch(error){db.close();root.fill(0);throw error}

 function account(session){
  if(closed)throw Error('registry closed')
  const owner=authenticate(session)
  if(typeof owner!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(owner))throw Error('unauthorized')
  return owner
 }
 function owned(session,id,revision){
  const owner=account(session),row=active.get(id)
  if(!row||row.owner!==owner||row.revision!==revision)throw Error('device unavailable')
  return row
 }
 const registry={
  start(){
   if(closed)throw Error('registry closed')
   return relay.start()
  },
  presence(session){
   const owner=account(session)
   return [...active.values()].filter(row=>row.owner===owner).map(({id,revision,handle})=>({id,revision,state:handle.presence()}))
  },
  list(session){
   const owner=account(session)
   return [...active.values()].filter(row=>row.owner===owner).map(publicInfo)
  },
  // A credential check is not a node poll. It never changes heartbeat or task state.
  verify(session,id,revision,key){
   const row=owned(session,id,revision)
   if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))throw Error('invalid key')
   const matches=timingSafeEqual(Buffer.from(key),Buffer.from(keyFor(row)))
   return {status:matches?'credential_valid':'credential_rejected'}
  },
  // Host-only. Attach an already trusted node client, never accept this from MCP input.
  // Recheck the session and exact binding at every discovery/read boundary.
  fileSource(session,{id,revision,origin:site,key},{client,device,allowed,until,agent,grant}){
   const row=owned(session,id,revision)
   if(site!==origin(id)||registry.verify(session,id,revision,key).status!=='credential_valid'||
     typeof client?.callTool!=='function'||typeof allowed!=='function'||!Number.isFinite(until)||
     typeof agent!=='string'||!agent||typeof grant!=='string'||!grant)throw Error('invalid file source')
   const bindingId=derive('file-binding',row.owner,id,revision)
   let valid=true
   const check=()=>{
    if(!valid)return false
    try{
     valid=owned(session,id,revision)===row&&allowed()===true&&owned(session,id,revision)===row
    }catch{valid=false}
    return valid
   }
   if(!check())throw Error('file access denied')
   return scope=>{
    if(scope.account!==row.owner||scope.agent!==agent||scope.grant!==grant||!check())throw Error('file access denied')
    return {device,client,until,bindingId,allowed:check}
   }
  },
  bind(session,request=null){
   const owner=account(session)
   if(active.size>=16||[...active.values()].filter(row=>row.owner===owner).length>=4)throw Error('device limit')
   const row={id:randomUUID(),owner,revision:1}
   const key=keyFor(row)
   const handle=relay.add({origin:origin(row.id),key})
   try{db.prepare('INSERT INTO devices(id,owner,revision,request_ref) VALUES(?,?,?,?)').run(row.id,owner,row.revision,request)}
   catch(error){handle.remove();throw error}
   active.set(row.id,{...row,handle})
   return {...publicInfo(row),key}
  },
  rotate(session,id,revision){
   const row=owned(session,id,revision)
   const next={...row,revision:revision+1}
   const key=keyFor(next)
   db.prepare('UPDATE devices SET revision=? WHERE id=?').run(next.revision,id)
   try{next.handle=row.handle.rotate(key)}
   catch(error){row.handle.remove();active.delete(id);throw error}
   active.set(id,next)
   return {...publicInfo(next),key}
  },
  revoke(session,id,revision){
   const row=owned(session,id,revision)
   db.prepare('DELETE FROM devices WHERE id=?').run(id)
   row.handle.remove()
   active.delete(id)
  },
  async close(){
   if(closed)return
   closed=true
   active.clear()
   root.fill(0)
   try{await relay.close()}finally{db.close()}
  }
 }
 // Bind the opaque lookup reference to this session. No ticket or node key is stored.
 const ref=(session,id)=>derive('pair-reference',session,id)
 registry.pair=pairing({account,
  bind:(session,id)=>registry.bind(session,ref(session,id)),
  lookupBound(session,id){
   const owner=account(session)
   const row=db.prepare('SELECT id,revision FROM devices WHERE owner=? AND request_ref=?').get(owner,ref(session,id))
   if(!row||row.revision!==1||!active.has(row.id))return
   return {id:row.id,revision:row.revision}
  }
 })
 return registry
}
