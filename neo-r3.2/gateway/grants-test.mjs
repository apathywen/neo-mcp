import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,rmSync,writeFileSync,statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes,createHash} from 'node:crypto'
import {grantStore} from './connect/grants.mjs'
const dir=mkdtempSync(join(tmpdir(),'neo-test-grants-'))
const file=join(dir,'agent-grants-v1.json')
const random=()=>randomBytes(32).toString('hex')
const hash=x=>createHash('sha256').update(x).digest('hex')
const key=random(),origin='https://example.invalid',hour=3600000
let now=100000000,store
const users={a:{enabled:true,allow:['mac.launch']},b:{enabled:true,allow:[]}}
function load(binding=key){
 store=grantStore(dir,id=>users[id],()=>now)
 store.bind(origin,binding)
}
function tokens(clientId='test'){
 const access=random(),refresh=random()
 return {access,refresh,body:{clientId,access:hash(access),refresh:hash(refresh),registration:'mock'}}
}
function grant(){
 const approved=store.grant('a',['mac.launch'],'http://localhost:5555/callback','test')
 const pair=tokens()
 assert.equal(store.change('agentIssue',pair.body,approved.key).ttl,3600)
 assert.equal(store.change('agentIssue',pair.body,approved.key).status,'login')
 return pair
}
try{
 load()
 assert.equal(store.grant('b',['mac.launch'],'test','test').status,'scope_denied')
 const legacy=grant()
 const db=JSON.parse(readFileSync(file,'utf8'))
 db.version=1;delete db.devices;delete db.rows[0].persistent
 writeFileSync(file,JSON.stringify(db))
 load()
 const before=store.lookup(legacy.access)
 assert(before&&!before.persistent)
 assert.equal(store.remember('invalid').ok,false)
 assert.equal(store.remember(before.publicId).ok,true)
 load()
 assert.deepEqual(store.lookup(legacy.access).allow,before.allow)
 assert.equal(store.lookup(legacy.access).accessUntil,before.accessUntil)
 assert(store.lookup(legacy.access).persistent)
 store.revoke(before.publicId)
 const trusted=hash(random()),otherDevice=hash(random())
 assert(store.signIn('a',trusted,true).ok)
 assert(store.signIn('b',otherDevice,true).ok)
 const label={key:random(),name:'测试 iPhone'}
 assert(!store.registerReceiver('b',trusted,label))
 assert(store.registerReceiver('a',trusted,label))
 assert(!store.registerReceiver('a',trusted,label))
 assert(!store.forgetReceiver('b',label.key))
 assert.deepEqual(store.receivers('a'),[{...label,remembered:true}])
 assert.deepEqual(store.receivers('b'),[])
 const forever=store.grant('a',['mac.launch'],'test','test',true)
 const t=tokens()
 assert.equal(store.change('agentIssue',t.body,forever.key).ttl,3600)
 load()
 now+=90*24*hour
 assert(store.device(trusted,true).renew)
 assert.deepEqual(store.device(trusted).receiver,label)
 assert.equal(store.device(otherDevice).id,'b')
 assert.equal(store.lookup(t.access),undefined)
 const rotated=tokens()
 assert(store.change('agentRotate',rotated.body,t.refresh).ok)
 assert(store.lookup(rotated.access))
 const waiting=store.grant('a',[],'test','test',true)
 assert(store.signOut('a').ok)
 load()
 assert.equal(store.change('agentIssue',tokens().body,waiting.key).status,'login')
 assert(!store.device(trusted))
 assert.deepEqual(store.receivers("a"),[])
 assert(store.device(otherDevice))
 assert(!store.lookup(rotated.access))
 assert(store.list('a')[0].paused)
 assert(store.signIn('b',hash(random()),false).ok)
 assert(!store.lookup(rotated.access))
 assert(store.signIn('a',hash(random()),false).ok)
 assert(store.lookup(rotated.access))
 store.signOut('a')
 assert(store.revoke(store.list('a')[0].publicId,'a'))
 store.signIn('a',hash(random()),false)
 assert(!store.lookup(rotated.access))
 for(let i=0;i<8;i++)assert(store.signIn('a',hash(random()),true).ok)
 assert.equal(store.signIn('a',hash(random()),true).status,'device_limit')
 store.signOut('a')
 now+=366*24*hour
 assert(!store.device(otherDevice))
 console.log('Ettune: persistent approval, token rotation, device isolation, signout, resume and revocation passed')
 const first=grant()
 assert.equal(statSync(file).mode&0o777,0o600)
 assert.equal(store.revoke(store.list('a')[0].publicId,'b'),false)
 assert.equal(store.list('b').length,0)
 const end=store.list()[0].until
 load()
 now+=hour+1
 assert(!store.lookup(first.access))
 const second=tokens()
 assert.equal(store.change('agentRotate',tokens('other').body,first.refresh).status,'login')
 assert(store.change('agentRotate',second.body,first.refresh).ok)
 assert.equal(store.list()[0].until,end)
 now=end-30000
 const third=tokens()
 assert.equal(store.change('agentRotate',third.body,second.refresh).ttl,30)
 now=end
 assert.equal(store.lookup(third.access),undefined)
 assert.equal(store.change('agentRotate',tokens().body,third.refresh).status,'login')
 const reduced=grant()
 users.a.allow=[]
 assert.equal(store.lookup(reduced.access),undefined)
 users.a.allow=['mac.launch']
 load()
 assert(!store.lookup(reduced.access))
 const paused=grant()
 users.a.enabled=false
 load()
 users.a.enabled=true
 assert(!store.lookup(paused.access))
 const old=grant()
 load(random())
 load()
 assert(!store.lookup(old.access))
 const clear=grant()
 store.clear()
 load()
 assert(!store.lookup(clear.access))
 const pending=store.grant('a',[],'test','test')
 now+=61000
 assert.equal(store.change('agentIssue',tokens().body,pending.key).status,'login')
 writeFileSync(file,'bad')
 load()
 assert.equal(store.issue(),'storage')
 assert.equal(store.grant('a',[],'test','test').status,'storage')
 store.clear();load()
 assert(grant())
 console.log('Grant lifecycle passed: account binding, scope reduction, expiry, refresh cap, pause, config change, damaged storage and reset')
}finally{rmSync(dir,{recursive:true,force:true})}
