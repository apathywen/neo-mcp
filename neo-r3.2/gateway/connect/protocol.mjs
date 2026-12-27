export const operations=['register','login','logout','state','invoke','disconnect','control']
export function validate({origin,key}){
 const u=new URL(origin)
 if(u.origin!==origin||!(u.protocol==='https:'||u.protocol==='http:'&&u.hostname==='127.0.0.1')||typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))throw Error('Invalid Routa Connect configuration')
 return {origin,key}
}
