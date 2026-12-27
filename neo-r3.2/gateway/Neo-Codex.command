#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
node_bin="$(command -v node)"
codex_bin="$(command -v codex || true)"
if [[ -z "$codex_bin" ]]; then
  codex_bin="/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"
fi
if [[ ! -x "$codex_bin" ]]; then
  echo '请先安装 Codex CLI。'
  exit 1
fi
if ! curl -fsS --max-time 2 http://127.0.0.1:18742/ >/dev/null; then
  echo '请先打开 Routa.app，再运行本入口。'
  exit 1
fi
config="$("$node_bin" -e 'console.log("mcp_servers.neo={command="+JSON.stringify(process.execPath)+",args=["+JSON.stringify(process.cwd()+"/mcp.mjs")+",\"--connectors-only\"]}")')"
exec "$codex_bin" -c "$config" "$@"
