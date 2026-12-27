#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
umask 077
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
file="${1:-}"
if [[ -z "$file" ]]; then
 file="$(osascript -e 'POSIX path of (choose file with prompt "选择你信任的 Routa Connect 服务器生成的 connect.json")')"
fi
node --input-type=module - "$file" <<'JS'
import {validate} from './connect/protocol.mjs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createInterface} from 'node:readline/promises'
import {ReadStream} from 'node:tty'
import {openSync} from 'node:fs'
try{
 const cfg=validate(JSON.parse(readFileSync(process.argv[2],'utf8')))
 if(!cfg.origin.startsWith('https://'))throw Error()
 const tty=new ReadStream(openSync('/dev/tty','r'))
 const reader=createInterface({input:tty,output:process.stdout})
 const yes=await reader.question('服务器 '+cfg.origin+' 可读取账号和任务内容。确认信任并连接？输入 YES 继续 ')
 reader.close()
 tty.destroy()
 if(yes.trim()!=='YES')process.exit(0)
 const dir=join(homedir(),'Library/Application Support/Routa')
 mkdirSync(dir,{recursive:true,mode:0o700})
 writeFileSync(join(dir,'connect.json'),JSON.stringify(cfg),{flag:'wx',mode:0o600})
 console.log('导入完成。退出并重新打开 Routa，在 Gateway 查看连接状态。')
}catch(e){
 console.error(e.code==='EEXIST'?'已有配置，未覆盖。':'导入失败，请检查域名与配置文件。')
 process.exitCode=1
}
JS
