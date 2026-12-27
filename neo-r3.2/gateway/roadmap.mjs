import {readFileSync,writeFileSync} from 'node:fs'
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8')
const rows=JSON.parse(read('roadmap.json'))
const save=(f,s)=>writeFileSync(new URL(f,import.meta.url),s)
if(new Set(rows.map(r=>r[0])).size!==rows.length||rows.some(r=>r.length!==7||r.some(x=>typeof x!=='string'||/[<>|\n]/.test(x))))throw Error('Invalid roadmap rows')
save('Routa-Roadmap.html',read('roadmap.template.html').replace('__DATA__',JSON.stringify(rows)))
const doc=read('NEO-ROADMAP.md')
save('NEO-ROADMAP.md',doc.slice(0,doc.indexOf('## 版本与验收'))+'## 版本与验收\n\n| 版本 | 进度 | 目标 | 交付与依赖 | 验收条件 | 模块 |\n|---|---|---|---|---|---|\n'+rows.map(([v,s,title,g,i,t,a])=>'| '+[v,s,'**'+title+'** '+g,i,t,a].join(' | ')+' |').join('\n')+'\n\n'+(doc.match(/^## (?:AI 怎么用|后续工作流回归)[^]*$/m)?.[0]??''))
