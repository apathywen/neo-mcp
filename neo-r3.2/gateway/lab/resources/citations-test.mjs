import assert from 'node:assert/strict'
export async function checkCitations(a,b,pdf,x,w,y,count){
 const check=(...citations)=>a.call('neo_document_check',{citations})
 const left={id:x.id,sheet:'北仓',cell:'B2',quote:'86'}
 const right={...left,id:y.id}
 const word={id:w.id,paragraph:2,quote:'报价 86\n七天'}
 const page={id:pdf.id,page:2,quote:(await a.call(pdf.tool,{id:pdf.id,page:2})).excerpt}
 const before=count()
 assert.equal((await check(left,left)).status,'duplicate_source')
 assert.equal((await check(left,{...page,id:y.id})).status,'format_mismatch')
 assert.equal((await check(left,{...right,id:(await b.list())[0].id})).status,'scope_denied')
 assert.equal(count(),before)
 const same=await check(left,right)
 assert(same.verified&&same.status==='same_text')
 assert.deepEqual(same.citations.map(r=>r.device),['mac','desk'])
 const diff=await check(left,{...right,sheet:'南仓',quote:'91'},page,word)
 assert(diff.verified&&diff.status==='different_text'&&diff.comparison==='exact_text_only')
 assert.equal(diff.citations[2].page,2)
 assert.equal(diff.citations[3].paragraph,2)
 for(const [c,expected] of [
  [{...page,page:1},'quote_mismatch'],[{...word,quote:'86'},'quote_mismatch'],
  [{...word,paragraph:3},'clipped'],[{...right,cell:'C2'},'formula_not_evaluated'],
  [{...page,page:3},'no_text_layer']
 ]){
  const failed=await check(left,c)
  assert.equal(failed.status,expected)
  assert(!failed.verified&&!failed.citations&&failed.index===1)
 }
 console.log('Citations passed: same-name devices, four pinned excerpts, altered quote, wrong page, clipped, formula, image, foreign ID')
}
