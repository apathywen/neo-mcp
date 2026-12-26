#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
echo '本机微信配对页 http://127.0.0.1:18748/  请保持终端打开。'
exec node weixin/start.mjs --panel
