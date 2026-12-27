#!/bin/zsh
set -eu
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
cli="$(command -v codex || true)"
[[ -n "$cli" ]] || cli="/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex"
[[ -x "$cli" ]] || { echo '未找到 Codex CLI。'; exit 1; }
url=https://connect.ettune.io/mcp
echo '准备连接远程 Routa。请核对浏览器域名为 connect.ettune.io，首次建议保留只读权限。'
if record=$("$cli" mcp get neo_remote --json 2>/dev/null); then
  print -r -- "$record" | node -e 'const r=JSON.parse(require("fs").readFileSync(0));if(r.transport?.url!==process.argv[1]||r.enabled===false)process.exit(1)' "$url" || { echo '已有不同或停用的 neo_remote 配置，已保留原设置。'; exit 1; }
  "$cli" mcp login neo_remote
else
  "$cli" mcp list --json | node -e 'if(JSON.parse(require("fs").readFileSync(0)).some(r=>r.name==="neo_remote"))process.exit(1)'
  "$cli" mcp add neo_remote --url "$url"
fi
echo '若未出现授权页，请再打开本脚本登录。授权完成后在 Codex 新对话中试试「用 neo_remote 查看 Mac 有哪些可用动作，先不执行」。'
