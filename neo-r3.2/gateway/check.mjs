import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
const c=new Client({name:'neo-check',version:'1'})
await c.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs']}))
try{
for(let i=0;i<24;i++){
 const s=JSON.parse((await c.callTool({name:'neo_status',arguments:{}})).content[0].text)
 if(i===0||i===23||s.task?.reply)console.log(s.device,s.online,s.task?.reply)
 if(s.task?.reply)break
 if(s.online&&!s.task){await c.callTool({name:'neo_request',arguments:{text:'你好 Evan，这条测试请求由 Mac 通过 Routa 的 MCP 接口发出。请点击「确认收到」。'}});console.log('sent')}
 await new Promise(resolve=>setTimeout(resolve,1500))
}
}finally{await c.close()}
