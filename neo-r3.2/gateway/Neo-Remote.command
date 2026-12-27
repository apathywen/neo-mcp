#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
umask 077
dir="$HOME/Library/Application Support/Routa/tailscale"
bin=/opt/homebrew/opt/tailscale/bin
if [[ -d "$dir" && -x "$bin/tailscaled" ]]; then
 if ! launchctl list local.neo.tailnet >/dev/null 2>&1; then
  if [[ "${1:-}" == --status ]]; then
   echo "Routa 私网节点未启动。请双击 Routa-Remote.command。"
   exit 1
  fi
  launchctl submit -l local.neo.tailnet -- "$bin/tailscaled" --tun=userspace-networking --statedir="$dir" --socket="$dir/node.sock" --no-logs-no-support
 fi
 for i in {1..30}; do
  if "$bin/tailscale" --socket="$dir/node.sock" status --json >/dev/null 2>&1; then break; fi
  sleep 0.2
 done
 exec node tailnet.mjs "$bin/tailscale" "$dir/node.sock" "$@"
fi
ts="$(command -v tailscale || true)"
[[ -x "$ts" ]] || ts="/Applications/Tailscale.app/Contents/MacOS/Tailscale"
[[ -x "$ts" ]] || { echo "请先安装 Tailscale。"; exit 1; }
exec node tailnet.mjs "$ts" "" "$@"
