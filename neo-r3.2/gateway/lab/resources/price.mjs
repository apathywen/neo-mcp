// Only compare explicit nominal unit amounts in two verified, structured excerpts.
const pattern=/^([A-Z0-9][A-Z0-9_-]{0,23}) (USD|CNY|EUR) (0|[1-9][0-9]{0,8})(?:\.([0-9]{1,2}))? \/(pc|box|kg)$/
function parse(text){
 if(typeof text!=='string')return
 const m=pattern.exec(text)
 if(!m)return
 return {sku:m[1],currency:m[2],unit:m[5],cents:Number(m[3])*100+Number((m[4]??'').padEnd(2,'0'))}
}
export function priceCheck(quotes){
 if(!Array.isArray(quotes)||quotes.length!==2)return {status:'need_two'}
 const [a,b]=quotes.map(parse)
 if(!a||!b)return {status:'unsupported'}
 for(const field of ['sku','currency','unit'])if(a[field]!==b[field])return {status:field+'_mismatch'}
 const delta=b.cents-a.cents
 return {status:delta===0?'equal':delta>0?'second_higher':'second_lower',
  currency:a.currency,unit:a.unit,deltaMinor:delta}
}
