import {z} from 'zod'
// Register on the isolated server only. Identity and write access are host decisions.
export function registerRecipes(server,api,{writable=false}={}){
 const call=(tool,description,inputSchema,fn,readOnlyHint=true)=>{
  server.registerTool(tool,{description,inputSchema,annotations:{readOnlyHint}},async args=>{
   const result=await fn(args)
   return {content:[{type:'text',text:JSON.stringify(result)}]}
  })
 }
 call('neo_recipe_discover','列出当前授权可用的本地草稿模板和字段。',{},()=>api.discover())
 const id={requestId:z.string().uuid()}
 call('neo_recipe_receipt','按原编号查询每一步，uncertain 时不要重发。',id,b=>api.receipt(b.requestId))
 if(!writable)return
 call('neo_recipe_plan','仅预检。返回两分钟内有效的编号，不写草稿。',{
  ...(api.cancel?{delivery:z.enum(['immediate','queued']).optional().describe('仅经明确同意时选 queued，排队最多十分钟。')}:{ }),
  template:z.string().max(32),values:z.record(z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),z.string().min(1).max(1500))
 },b=>api.plan(b.template,b.values,b.delivery))
 if(api.cancel)call('neo_recipe_cancel','取消尚未执行的步骤。已完成的草稿会保留。',id,b=>api.cancel(b.requestId),false)
 call('neo_recipe_execute','按预检编号写入 Routa 本地草稿箱，不发送或发布。queued 仅表示排队，中断时查原编号。',id,b=>api.execute(b.requestId),false)
}
