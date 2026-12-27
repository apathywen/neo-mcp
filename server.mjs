import {bindings} from './src/local.mjs'
import {randomBytes,randomUUID} from 'node:crypto'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {resourceHost} from './src/host.mjs'

const reply=data=>({content:[{type:'text',text:JSON.stringify(data)}],isError:!data.ok})
function sample(price,date) {
  const text='Sample quote, USD '+price+' per unit.'
  const file={id:randomBytes(32).toString('hex'),folderId:'sample',folder:'Demo',
    name:'quote.txt',modifiedMs:Date.parse(date),bytes:Buffer.byteLength(text)}
  return {async callTool({name,arguments:args}){
    if(name==='neo_discover')return reply({ok:true,resources:{enabled:true,source:'mac',folderCount:1}})
    if(name==='neo_resource_search')return reply({ok:true,status:'searched',partial:false,
      items:file.name.includes(args.query.toLowerCase())?[file]:[]})
    if(name==='neo_resource_read'&&args.id===file.id)return reply({...file,ok:true,status:'read',text})
    return reply({ok:false,status:'scope_denied'})
  }}
}
const host=resourceHost({account:'sample',agent:'local',session:randomUUID()})
const args=process.argv.slice(2)
if(args.length){
  try{
    for(const {alias,client} of await bindings(args))host.begin(alias)(client,()=>true,Number.MAX_SAFE_INTEGER)
  }catch{
    console.error('Folder mode needs unique aliases and canonical absolute paths with an empty .neo-share file. See README.')
    process.exit(1)
  }
}else for(const [device,price,date] of [['studio',86,'2026-01-01'],['office',91,'2026-01-02']]){
  host.begin(device)(sample(price,date),()=>true,Number.MAX_SAFE_INTEGER)
}
const server=new McpServer({name:args.length?'routa-mcp-local':'routa-mcp-sample',version:'0.1.0-alpha.3'})
host.register(server)
await server.connect(new StdioServerTransport())
