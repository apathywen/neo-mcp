// Linux node uses the same safe device protocol as Windows. The adapter is
// supplied by the host and never receives arbitrary shell text from an AI.
import {windowsAgent} from './windows-agent.mjs'
export function linuxAgent({adapter,deviceId='linux',clock=Date.now}={}){
 const node=windowsAgent({adapter,deviceId,clock})
 const original=node.discover
 node.discover=()=>({...original(),device:{...original().device,platform:'linux'}})
 return node
}
