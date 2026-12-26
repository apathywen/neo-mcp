import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {appSessionStore} from './app-session-store.mjs'

const dir=mkdtempSync(join(tmpdir(),'neo-app-session-'))
const file=join(dir,'app-sessions.json')
let clock=Date.now()
const open=()=>appSessionStore(file,{now:()=>clock})
const ref='fictional-device-session-proof-2026'
const base={owner:'owner-a',device:'mac-fictional',app:'微信',account:'shop-demo',scopes:['orders.read'],allowedAi:['muse'],sessionRef:ref,expiresAt:clock+60000}
try{
 let store=open()
 const registered=store.register(base)
 assert.equal(registered.ok,true)
 assert.equal(registered.status,'ready')
 assert(!JSON.stringify(registered).includes(ref))
 assert(!JSON.stringify(registered).toLowerCase().includes('password'))
 assert(!JSON.stringify(registered).toLowerCase().includes('token'))
 assert(!readFileSync(file,'utf8').includes(ref))
 const listed=store.list('owner-a')
 assert.equal(listed.sessions.length,1)
 assert(!JSON.stringify(listed).includes('proofHash'))
 assert.equal(store.diagnostics().mode,'600')
 assert.equal(store.inspect({owner:'owner-a',device:'mac-fictional',app:'微信',account:'shop-demo'}).status,'ready')
 const id=registered.sessionId
 assert.equal(store.use({owner:'owner-a',ai:'muse',sessionId:id,action:'orders.list',scope:'orders.read',sessionRef:ref}).status,'ready')
 assert.equal(store.use({owner:'owner-a',ai:'codex',sessionId:id,scope:'orders.read',sessionRef:ref}).status,'scope_denied')
 assert.equal(store.use({owner:'owner-a',ai:'muse',sessionId:id,scope:'orders.read',sessionRef:'wrong-fictional-proof'}).status,'reauth_required')
 assert.equal(store.use({owner:'owner-b',ai:'muse',sessionId:id,scope:'orders.read',sessionRef:ref}).status,'not_available')
 store=open()
 assert.equal(store.use({owner:'owner-a',ai:'muse',sessionId:id,scope:'orders.read',sessionRef:ref}).status,'ready')
 const replacement=store.register({...base,sessionRef:'fictional-device-session-proof-2026-new'})
 assert.notEqual(replacement.sessionId,id)
 assert.equal(store.use({owner:'owner-a',ai:'muse',sessionId:id,scope:'orders.read',sessionRef:ref}).status,'not_available')
 assert.equal(store.use({owner:'owner-a',ai:'muse',sessionId:replacement.sessionId,scope:'orders.read',sessionRef:'fictional-device-session-proof-2026-new'}).status,'ready')
 assert.equal(store.revoke({owner:'owner-a',sessionId:replacement.sessionId}).status,'revoked')
 assert.equal(store.use({owner:'owner-a',ai:'muse',sessionId:replacement.sessionId,scope:'orders.read',sessionRef:'fictional-device-session-proof-2026-new'}).status,'reauth_required')
 const other=store.register({...base,device:'iphone-fictional',app:'Gmail',account:'mail-demo',allowedAi:['codex'],sessionRef:'fictional-gmail-session-proof-2026'})
 assert.equal(other.ok,true)
 assert.equal(store.revokeDevice({owner:'owner-a',device:'iphone-fictional'}).count,1)
 assert.equal(store.inspect({owner:'owner-a',device:'iphone-fictional',app:'Gmail',account:'mail-demo'}).status,'not_found')
 const expiring=store.register({...base,device:'ipad-fictional',sessionRef:'fictional-ipad-session-proof-2026',expiresAt:clock+1000})
 assert.equal(expiring.ok,true)
 clock+=61000
 assert.equal(store.inspect({owner:'owner-a',device:'ipad-fictional',app:'微信',account:'shop-demo'}).status,'reauth_required')
 const corrupt=join(dir,'corrupt.json')
 writeFileSync(corrupt,JSON.stringify({version:1,rows:[{sessionId:'bad'}]}))
 assert.equal(appSessionStore(corrupt,{now:()=>clock}).list('owner-a').status,'storage')
 console.log('R5 app sessions: opaque proof, persistence, AI isolation, replacement, revoke and expiry passed')
}finally{rmSync(dir,{recursive:true,force:true})}
