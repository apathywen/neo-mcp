import {readFileSync,writeFileSync} from 'node:fs'
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8')
writeFileSync(new URL('../Neo-Connectors.html',import.meta.url),read('demo.template.html').replace('__CORE__',()=>read('registry.mjs').replace(/^export /gm,'')))
