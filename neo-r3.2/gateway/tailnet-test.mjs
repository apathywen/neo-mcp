import assert from 'node:assert/strict'
import {domainOf,serviceState} from './tailnet.mjs'
const domain=domainOf({Self:{DNSName:'neo-gateway.test.ts.net.'}})
assert.equal(domain,'neo-gateway.test.ts.net')
assert.throws(()=>domainOf({Self:{DNSName:domain+'.invalid'}}))
const key=domain+':8443'
const config={TCP:{8443:{HTTPS:true}},Web:{[key]:{Handlers:{'/':{Proxy:'http://127.0.0.1:18749'}}}}}
const check=(conf,want)=>assert.equal(serviceState(conf,domain),want)
check(null,'free')
check({TCP:{443:{HTTPS:true}}},'free')
check(config,'neo')
check({...config,AllowFunnel:{[key]:true}},'conflict')
check({...config,TCP:{8443:{TCPForward:'127.0.0.1:8080'}}},'conflict')
assert.equal(serviceState(config,'other.test.ts.net'),'conflict')
config.Web[key].Handlers['/'].Proxy='http://127.0.0.1:18742'
check(config,'conflict')
config.Web[key].Handlers['/'].Proxy='http://127.0.0.1:18749/'
check(config,'neo')
config.Web[key].Handlers['/other']={Text:'other'}
check(config,'conflict')
console.log('私网域名、Serve 端口、目标和公网冲突检查通过')
