import assert from 'node:assert/strict'
import {access,readFile} from 'node:fs/promises'
import {join} from 'node:path'
const root=join(process.cwd(),'iPhone/NeoPhone')
for(const f of ['Gateway.swift','Phone.swift','Workspace.swift','Capabilities.swift']){await access(join(root,f));const s=await readFile(join(root,f),'utf8');assert(!/BEGIN (RSA|OPENSSH) PRIVATE KEY/i.test(s),f)}
const project=join(process.cwd(),'iPhone/NeoPhone.xcodeproj/project.pbxproj');await access(project)
console.log('iPhone device check passed: native sources, project and no embedded credentials')
console.log('REAL_DEVICE_PENDING: requires unlocked iPhone, trust confirmation and Xcode signing')
