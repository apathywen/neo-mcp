// Short-lived process. Read one in-memory package, never extract it or follow external links.
import {fromBufferPromise} from 'yauzl'
import {SaxesParser} from 'saxes'
import {posix} from 'node:path'
import {crc32} from 'node:zlib'

function check(ok){if(!ok)throw Error('Unsupported document')}
const local=key=>key.split(':').at(-1)
function parse(xml,open,close=()=>{},text=()=>{}){
 const p=new SaxesParser()
 let depth=0
 p.on('doctype',()=>check(false))
 p.on('opentag',n=>{check(++depth<=100);open(local(n.name),n.attributes)})
 p.on('closetag',n=>{close(local(n.name));depth--})
 p.on('text',text);p.on('cdata',text)
 p.write(xml).close()
}
function paragraphs(xml,location){
 let index=0,selected=null,start=0
 let out='',capture=false,hidden=0
 parse(xml,k=>{
  if(['del','moveFrom','txbxContent'].includes(k))hidden++
  if(hidden)return
  if(location&&k==='p'){start=out.length;index++}
  if(k==='t')capture=true
  if(k==='br'||k==='cr')out+='\n'
  if(k==='tab')out+='\t'
 },k=>{
  if(k==='t')capture=false
  if(!hidden&&k==='p'){
   if(location&&index===location.paragraph)selected={value:out.slice(start)}
   out+='\n'
  }
  if(['del','moveFrom','txbxContent'].includes(k))hidden--
 },s=>{if(capture&&!hidden)out+=s})
 return location?selected:out.trim()
}
function sharedStrings(xml){
 const strings=[]
 let collecting=false,value=''
 parse(xml,k=>{if(k==='si')value='';if(k==='t')collecting=true},
 k=>{if(k==='t')collecting=false;if(k==='si')strings.push(value)},
 s=>{if(collecting)value+=s})
 return strings
}
function cells(xml,strings,location){
 let selected=null
 let row=[],result='',cell,reading=false,skip=false,formula=false,value=''
 let hiddenCount=0,expanded=0
 const hidden=new Set()
 parse(xml,(k,a)=>{
  if(k==='col'&&['1','true'].includes(a.hidden)){
   check(Number.isInteger(+a.min)&&Number.isInteger(+a.max)&&+a.min>0&&+a.max<=16384&&+a.max>=+a.min)
   hiddenCount+=+a.max-(+a.min)+1;check(hiddenCount<=32768)
   for(let i=+a.min;i<=+a.max;i++)hidden.add(i)
  }
  if(k==='row'){skip=['1','true'].includes(a.hidden);row=[]}
  if(k==='c'){cell=a;value='';formula=false}
  if(k==='f')formula=true
  if(k==='v'||k==='t')reading=true
 },k=>{
  if(k==='v'||k==='t')reading=false
  if(k==='c'&&!skip){
   const ref=cell.r
   check(/^[A-Z]{1,3}[0-9]+$/.test(ref))
   const col=Array.from(ref.match(/^[A-Z]+/)[0]).reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)
   if(hidden.has(col))return
   if(cell.t==='s'){check(/^\d+$/.test(value)&&+value<strings.length);value=strings[+value]}
   if(cell.t==='b')value=value==='1'?'TRUE':'FALSE'
   if(location&&ref===location.cell){
    check(!selected)
    selected={value,formula}
   }
   if(formula)value=value?'[缓存] '+value:'[公式未计算]'
   expanded+=value.length+ref.length;check(expanded<=1500000)
   if(value)row.push(ref+' '+value)
  }
  if(k==='row'&&row.length)result+=row.join('   ·   ')+'\n'
  check(result.length<1500000)
 },s=>{if(reading)value+=s})
 return location?selected:result.trim()
}
function excerpt(hit){
 if(!hit)return {ok:false,status:'location_unavailable'}
 if(hit.formula)return {ok:false,status:'formula_not_evaluated'}
 const chars=Array.from(hit.value)
 return {ok:true,status:'excerpt',excerpt:chars.slice(0,500).join(''),clipped:chars.length>500,untrusted:true}
}
async function preview(input,ext,page,location){
 check(input.length<=1048576&&Number.isSafeInteger(page)&&page>0)
 const zip=await fromBufferPromise(input,{strictFileNames:true})
 const parts=new Map()
 let total=0
 try{
  for await(const e of zip.eachEntry()){
   check(!e.isEncrypted()&&!parts.has(e.fileName)&&parts.size<2000)
   parts.set(e.fileName,e)
  }
  async function load(name){
   const entry=parts.get(name)
   check(entry&&entry.uncompressedSize<=5000000)
   total+=entry.uncompressedSize;check(total<=12000000)
   const stream=await zip.openReadStreamPromise(entry)
   const chunks=[]
   for await(const chunk of stream)chunks.push(chunk)
   const data=Buffer.concat(chunks)
   check(crc32(data)===entry.crc32)
   return new TextDecoder('utf-8',{fatal:true}).decode(data)
  }
  const pages=[]
  let emitted=0
  function push(title,text){
   emitted+=text.length
   check(emitted<=1500000)
   const chars=Array.from(text||'（没有可提取的文字）')
   for(let i=0;i<chars.length;i+=6000)pages.push({title,text:chars.slice(i,i+6000).join('')})
  }
  if(location){
   check(ext==='docx'||ext==='xlsx')
   for(const name of parts.keys())check(!/(?:vbaProject[.]bin|^xl[/]externalLinks[/])/i.test(name))
   if(ext==='docx')return excerpt(paragraphs(await load('word/document.xml'),location))
  }
  if(ext==='docx')push('Word · 正文',paragraphs(await load('word/document.xml')))
  else{
   const excel=ext==='xlsx'
   check(excel||ext==='pptx')
   const dir=excel?'xl':'ppt',base=excel?'workbook':'presentation'
   const refs=new Map(),order=[],seen=new Set()
   parse(await load(dir+'/_rels/'+base+'.xml.rels'),(k,a)=>{
    if(k==='Relationship'&&a.TargetMode!=='External'){
     check(!refs.has(a.Id))
     refs.set(a.Id,a.Target)
    }
   })
   parse(await load(dir+'/'+base+'.xml'),(k,a)=>{
    if(k!==(excel?'sheet':'sldId')||['hidden','veryHidden'].includes(a.state))return
    const target=refs.get(a['r:id'])
    check(target&&target.length<240)
    const path=posix.resolve('/'+dir,target).slice(1)
    check((excel?/^xl\/worksheets\/sheet\d+\.xml$/:/^ppt\/slides\/slide\d+\.xml$/).test(path))
    check(!seen.has(path));seen.add(path)
    order.push({path,name:(a.name||'').slice(0,60)})
    check(order.length<=300)
   })
   const strings=excel&&parts.has('xl/sharedStrings.xml')?sharedStrings(await load('xl/sharedStrings.xml')):[]
   if(location){
    const matches=order.filter(x=>x.name===location.sheet)
    if(matches.length!==1)return excerpt(null)
    return excerpt(cells(await load(matches[0].path),strings,location))
   }
   for(const [i,item] of order.entries()){
    const xml=await load(item.path)
    if(excel)push('Excel · '+item.name+' · 原始值，未计算公式',cells(xml,strings))
    else if(!/<(?:\w+:)?sld\b[^>]*\bshow=["'](?:0|false)["']/.test(xml))push('PowerPoint · 第 '+(i+1)+' 张',paragraphs(xml))
   }
  }
  check(page<=pages.length)
  return {ok:true,status:'preview_ready',page,pages:pages.length,...pages[page-1]}
 }finally{zip.close()}
}
try{
 const chunks=[]
 for await(const chunk of process.stdin)chunks.push(chunk)
 let data=Buffer.concat(chunks),location
 if(process.argv[4]==='locate'){
  const end=data.indexOf(10)
  check(end>0&&end<=1024)
  location=JSON.parse(data.subarray(0,end))
  check(location&&typeof location==='object')
  data=data.subarray(end+1)
 }
 console.log(JSON.stringify(await preview(data,process.argv[2],Number(process.argv[3]),location)))
}catch{console.log(JSON.stringify({ok:false,status:'preview_failed'}))}
