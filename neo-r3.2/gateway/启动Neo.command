#!/bin/zsh
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
node server.mjs &
pid=$!
trap 'kill $pid 2>/dev/null' EXIT
sleep 1
open http://127.0.0.1:18742
wait $pid
