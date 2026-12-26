#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
target="$PWD/deploy/Neo-Connect-ettune"
mkdir -p "$target/connect"
cp connect/hub.mjs connect/protocol.mjs connect/mcp.mjs "$target/connect/"
cp remote.html deploy/render/{start.mjs,render.yaml,README.md,.gitignore,package.json,package-lock.json} "$target/"
cd "$target"
zip -q -FS ../Neo-Connect-ettune.zip start.mjs render.yaml README.md .gitignore remote.html package.json package-lock.json connect/hub.mjs connect/protocol.mjs connect/mcp.mjs
