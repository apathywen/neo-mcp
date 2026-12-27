import {access, readFile} from 'node:fs/promises'
import {join} from 'node:path'

const root = new URL('.', import.meta.url).pathname
const checks = []
const add = (name, ok, detail) => checks.push({name, ok, detail})
const exists = async file => access(join(root, file)).then(() => true, () => false)
const major = Number(process.versions.node.split('.')[0])
add('node', major >= 22, `Node ${process.versions.node} · requires 22 or newer`)
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
add('package', pkg.name === 'routa-mcp-starter', `${pkg.name}@${pkg.version}`)
add('local_setup', await exists('.neo-trial/mcp.json'), 'local MCP setup file')
add('site_source', await exists('site/index.html'), 'site/index.html')
add('site_domain', (await readFile(join(root, 'site/CNAME'), 'utf8').catch(() => '')).trim() === 'routa.im', 'site/CNAME')
add('public_docs', await exists('docs/index.html'), 'docs/index.html for GitHub Pages')
add('license', await exists('LICENSE'), 'Apache-2.0 license')
const failed = checks.filter(item => !item.ok)
if (process.argv.includes('--json')) console.log(JSON.stringify({ok: failed.length === 0, checks}, null, 2))
else {
  console.log('Routa local readiness check')
  for (const item of checks) console.log(`${item.ok ? 'PASS' : 'FAIL'} · ${item.name} · ${item.detail}`)
  console.log(failed.length ? `FAIL · ${failed.length} check(s) need attention` : 'PASS · local package is ready for the test workflow')
}
process.exitCode = failed.length ? 1 : 0
