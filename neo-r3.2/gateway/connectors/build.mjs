import {readFileSync,writeFileSync} from 'node:fs'
import {defaultDrafts,extraDrafts} from '../catalog.mjs'
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8')
const core=read('registry.mjs').replace(/^import \{defaultDrafts,extraDrafts\} from '..\/catalog\.mjs'\n/,`const defaultDrafts=${JSON.stringify(defaultDrafts)}
const extraDrafts=${JSON.stringify(extraDrafts)}
`).replace(/^export /gm,'')
writeFileSync(new URL('../Routa-Connectors.html',import.meta.url),read('demo.template.html').replace('__CORE__',()=>core))
