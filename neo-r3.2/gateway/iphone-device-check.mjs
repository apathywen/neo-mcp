import assert from 'node:assert/strict'
import {statSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const base=fileURLToPath(new URL('.',import.meta.url))
const sources=['Gateway','Phone','Workspace','Capabilities','Scanner','ChatHome','Demo'].map(name=>'RoutaPhone/'+name+'.swift')
const required=[...sources,'RoutaPhone.xcconfig','RoutaPhone.xcodeproj/project.pbxproj']

// A flat test bundle and a split checkout must never fill each other's gaps.
export function phoneRoot(dir=base){
 const roots=['../iphone','../iPhone','iphone','iPhone'].map(p=>resolve(dir,p))
 return roots.find(root=>required.every(file=>statSync(join(root,file),{throwIfNoEntry:false})?.isFile()))
}
export function swiftFixture(name){
 const root=phoneRoot()
 assert(root,'Incomplete RoutaPhone source tree')
 return ['RoutaPhone/Gateway.swift','RoutaPhone/Capabilities.swift','Tests/'+name+'.swift'].map(f=>join(root,f))
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=phoneRoot()
 assert(root,'Missing complete RoutaPhone source tree')
 for(const f of required){
  const s=readFileSync(join(root,f),'utf8')
  assert(s.trim()&&!/BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY/i.test(s),f)
 }
 console.log('RoutaPhone source, configuration and project files present. No private key headers detected in checked files.')
 console.log('REAL_DEVICE_PENDING: signing and device execution not checked')
}
