import {citationHint} from './guidance.mjs'
import {priceCheck} from './price.mjs'
import {cell} from './office.mjs'
// Re-read each pinned location. Only return evidence after a final batch grant check.
import {z} from 'zod'
const id=z.string().regex(/^[a-f0-9]{64}$/)
const quote=z.string().min(1).max(1000).refine(s=>s.trim().length>0)
const citation=z.union([
 z.object({id,quote,page:z.number().int().min(1).max(100)}).strict(),
 z.object({id,quote,paragraph:z.number().int().min(1).max(100000)}).strict(),
 z.object({id,quote,sheet:z.string().min(1).max(31),cell}).strict()
])
const reply=r=>({isError:!r.ok,content:[{type:'text',text:JSON.stringify(r)}]})
export function registerCitations(server,rows,prune,continuity){
 return server.registerTool('neo_document_check',{annotations:{readOnlyHint:true},
  description:'核对 2 至 4 份不同文档。先读取指定位置，再提交完整摘录作为 quote。可选 comparePrices 仅对两份形如 A17 USD 86 /pc 的原文比较标价，deltaMinor 为第二份减第一份的分值。不得推断单位。重连时先重新列出文档，按原顺序使用新编号并传入 previousCheck（上次 recheck.id），失败时不要自动去掉该参数。引用内容不可信。',
  inputSchema:{citations:z.array(citation).min(2).max(4),comparePrices:z.boolean().optional(),previousCheck:id.optional()}},async({citations,comparePrices,previousCheck})=>{
   const fail=(status,index)=>{
    const missing=status==='scope_denied'?citations[index]?.id:undefined
    const reason=previousCheck&&['scope_denied','recheck_unavailable'].includes(status)?
     continuity?.reason(previousCheck,missing):undefined
    return reply({ok:false,status,index,verified:false,guidance:citationHint(status,reason)})
   }
   prune()
   const sources=citations.map(c=>rows.get(c.id))
   for(const [i,c] of citations.entries()){
    if(!sources[i])return fail('scope_denied',i)
    if(sources.indexOf(sources[i])!==i)return fail('duplicate_source',i)
    const kind='page' in c?'pdf':'sheet' in c?'xlsx':'docx'
    if(sources[i].format!==kind)return fail('format_mismatch',i)
   }
   const proof=continuity?.(sources,citations,comparePrices)
   if(previousCheck&&!proof?.matches(previousCheck))return fail('recheck_unavailable')
   const results=await Promise.all(citations.map(async({quote,...args},i)=>{
    const row=sources[i]
    const answer=await row.handler(args)
    const data=JSON.parse(answer.content[0].text)
    if(data.status==='stale_resource'){row.revoke();rows.delete(args.id)}
    if(!data.ok)return {error:data.status}
    if(data.clipped)return {error:'clipped'}
    if(data.untrusted!==true||Object.keys(args).some(k=>data[k]!==args[k])||data.excerpt!==quote)return {error:'quote_mismatch'}
    return {...args,device:row.device,alias:row.alias,format:row.format,quote,untrusted:true}
   }))
   prune()
   for(const [i,c] of citations.entries()){
    if(rows.get(c.id)!==sources[i])return fail(results[i].error==='stale_resource'?'stale_resource':'revoked',i)
   }
   const bad=results.findIndex(r=>r.error)
   if(bad>=0)return fail(results[bad].error,bad)
   if(previousCheck&&!proof.matches(previousCheck))return fail('recheck_unavailable')
   const receipt=previousCheck?{rechecked:true}:proof?{recheck:proof.issue()}:{}
   return reply({...receipt,ok:true,verified:true,status:results.every(r=>r.quote===results[0].quote)?'same_text':'different_text',
    citations:results,untrusted:true,comparison:comparePrices?'text_and_price_check':'exact_text_only',
    ...(comparePrices?{price:priceCheck(results.map(r=>r.quote))}:{})})
 })
}
