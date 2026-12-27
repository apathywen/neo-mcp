import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {fileURLToPath} from 'node:url'
import {compareSources} from './src/evidence.mjs'

export async function connect(args=[]){
  const client=new Client({name:'routa-demo',version:'1.0.0'})
  await client.connect(new StdioClientTransport({command:process.execPath,
    args:[fileURLToPath(new URL('./server.mjs',import.meta.url)),...args]}))
  return client
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const client=await connect()
  try{
    const result=await compareSources(client,{query:'quote',expected:['studio','office']})
    console.log('Routa Core | simulated devices | fictional quotes')
    for(const r of result.rows)console.log(r.device,r.name??'',r.modifiedMs?new Date(r.modifiedMs).toISOString().slice(0,10):'',r.text??r.status)
    if(!result.complete)process.exitCode=1
  }finally{await client.close()}
}
