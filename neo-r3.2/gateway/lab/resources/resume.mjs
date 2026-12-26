// Client recipe. Only the trusted host can supply the original verified receipt,
// current MCP connection, same-account guard and explicit request to recheck.
import {isDeepStrictEqual} from 'node:util'
import {priceCheck} from './price.mjs'
import {citationHint} from './guidance.mjs'
const token=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const stop=(status,reason)=>({ok:false,verified:false,status,guidance:citationHint(status,reason)})
export async function resumePair(client,receipt,{requested=false,active,now=Date.now}={}){
 if(requested!==true)return stop('confirmation_required')
 try{
  if(active()!==true)return stop('scope_denied')
  const prior=structuredClone(receipt)
  const pair=prior.citations
  const ticket=prior.recheck
  if(prior.ok!==true||prior.verified!==true||!token(ticket?.id)||!Number.isFinite(ticket.expiresAtMs)||
    !Array.isArray(pair)||pair.length!==2||!['text_and_price_check','exact_text_only'].includes(prior.comparison)||
    pair.some(r=>!token(r.id)||r.untrusted!==true||typeof r.quote!=='string'||!r.quote.trim())||
    pair[0].id===pair[1].id)return stop('invalid_receipt')
  const expired=()=>now()>=ticket.expiresAtMs
  const expiry=()=>stop('recheck_unavailable','expired')
  if(expired())return expiry()
  const call=async(name,args)=>{
   const result=await client.callTool({name,arguments:args})
   const body=JSON.parse(result.content[0].text)
   return !result.isError&&body.ok===true?body:null
  }
  const listing=await call('neo_document_list',{})
  if(active()!==true)return stop('revoked')
  if(expired())return expiry()
  if(listing?.status!=='authorized_versions'||listing.partial||!Array.isArray(listing.items)||listing.items.length>8)return stop('scope_denied')
  const args=[],expected=[]
  for(const r of pair){
   const found=listing.items.filter(x=>x.device===r.device&&x.alias===r.alias)
   if(found.length!==1)return stop('scope_denied')
   const row=found[0]
   if(row.format!==r.format||!token(row.id)||!Number.isFinite(row.expiresAtMs)||row.expiresAtMs<=now()||
     listing.items.filter(x=>x.id===row.id).length!==1||pair.some(p=>p.id===row.id))return stop('recheck_unavailable')
   const loc=r.format==='pdf'?{page:r.page}:r.format==='docx'?{paragraph:r.paragraph}:
    r.format==='xlsx'?{sheet:r.sheet,cell:r.cell}:null
   if(!loc)return stop('invalid_receipt')
   const input={id:row.id,quote:r.quote,...loc}
   args.push(input)
   expected.push({...input,device:r.device,alias:r.alias,format:r.format,untrusted:true})
  }
  if(args[0].id===args[1].id)return stop('duplicate_source')
  const comparePrices=prior.comparison==='text_and_price_check'
  const data=await call('neo_document_check',{previousCheck:ticket.id,citations:args,comparePrices})
  if(active()!==true)return stop('revoked')
  if(expired())return expiry()
  const status=pair[0].quote===pair[1].quote?'same_text':'different_text'
  const price=comparePrices?{price:priceCheck(pair.map(x=>x.quote))}:{}
  const verified={ok:true,verified:true,rechecked:true,status,citations:expected,untrusted:true,comparison:prior.comparison,...price}
  return isDeepStrictEqual(verified,data)?verified:stop('recheck_unavailable')
 }catch{return stop('unavailable')}
}
