import {randomBytes} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {validate} from './protocol.mjs'
const config=validate({origin:process.argv[2],key:randomBytes(32).toString('hex')})
if(!config.origin.startsWith('https://'))throw Error('请使用 HTTPS 域名')
writeFileSync('connect.json',JSON.stringify(config),{flag:'wx',mode:0o600})
console.log('已生成专用 connect.json。请通过安全渠道导入 Mac，勿上传至仓库或聊天。')
