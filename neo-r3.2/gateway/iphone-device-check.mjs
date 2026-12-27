import assert from 'node:assert/strict'
import {access,readFile} from 'node:fs/promises'
import {join} from 'node:path'
const candidates=[
 join(process.cwd(),'iphone/NeoPhone'),
 join(process.cwd(),'../iphone/NeoPhone'),
 join(process.cwd(),'iPhone/NeoPhone'),
 join(process.cwd(),'../iPhone/NeoPhone')
]
let root
for(const candidate of candidates){try{await access(candidate);root=candidate;break}catch{}}
assert(root,'NeoPhone source directory not found')
for(const f of ['Gateway.swift','Phone.swift','Workspace.swift','Capabilities.swift']){await access(join(root,f));const s=await readFile(join(root,f),'utf8');assert(!/BEGIN (RSA|OPENSSH) PRIVATE KEY/i.test(s),f)}
const projectCandidates=candidates.map(candidate=>join(candidate,'../NeoPhone.xcodeproj/project.pbxproj'))
let project
for(const candidate of projectCandidates){try{await access(candidate);project=candidate;break}catch{}}
assert(project,'NeoPhone Xcode project not found')
console.log('iPhone device check passed: native sources, project and no embedded credentials')
console.log('REAL_DEVICE_PENDING: requires unlocked iPhone, trust confirmation and Xcode signing')
