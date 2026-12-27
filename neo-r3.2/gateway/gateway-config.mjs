import {fileURLToPath} from 'node:url'
import {writeFileSync} from 'node:fs'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
const path=fileURLToPath(new URL('./mcp.mjs',import.meta.url))
const spec={command:process.execPath,args:[path,'--gateway']}
const client=new Client({name:'neo-gateway-check',version:'2'})
try{
 await client.connect(new StdioClientTransport(spec))
 const r=await client.callTool({name:'neo_discover',arguments:{}})
 const result=JSON.parse(r.content[0].text)
 if(r.isError)throw Error(result.status==='gateway_paused'?'网关已暂停，请在 Mac 上开启。':'请先在本机打开 Routa.app。')
 console.log('Routa Gateway · 本机只读检查')
 console.log('手机'+(result.paired?'已配对':'未配对')+' · '+(result.phoneOnline?'在线':'离线'))
 for(const route of result.routes)console.log(route.action,route.targets.filter(x=>x.status==='ready').length+'/'+route.targets.length+' 个目标可用')
 console.log('在 http://127.0.0.1:18742/gateway 为每个可信客户端单独生成配置。')
 if(process.argv.includes('--write'))writeFileSync(new URL('neo-gateway-readonly.json',import.meta.url),JSON.stringify({mcpServers:{neo:spec}},null,2)+'\n')
}finally{await client.close()}
