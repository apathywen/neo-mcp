import {hub} from './connect/hub.mjs'
const origin='https://connect.ettune.io'
const key=process.env.NEO_CONNECT_KEY
if(!/^[a-f0-9]{64}$/.test(key||''))throw Error('Missing or invalid NEO_CONNECT_KEY')
const server=hub({origin,key})
server.listen(Number(process.env.PORT||10000),'0.0.0.0',()=>console.log('Neo Connect ready'))
