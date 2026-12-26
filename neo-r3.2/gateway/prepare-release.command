#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
mkdir -p output/candidates
NEO_ARTIFACT_DIR="$(mktemp -d "$PWD/output/candidates/0.30.0-XXXXXXXX")"
[[ -d "$NEO_ARTIFACT_DIR" ]] || exit 1
export NEO_ARTIFACT_DIR
log="$NEO_ARTIFACT_DIR/tests.log"
{
 npm run test:project
 npm run test:resources
 npm run test:gateway
 npm run test:gateway-ui
 node grants-test.mjs
 ./verify-candidate.command
 ./verify-upgrade.command
} >"$log" 2>&1
verify="$PWD/verify-release.command"
cd "$NEO_ARTIFACT_DIR"
shasum -a 256 Neo-Mac.zip Neo-Connect.zip > SHA256SUMS
shasum -a 256 -c SHA256SUMS
"$verify" "$NEO_ARTIFACT_DIR"
echo "$NEO_ARTIFACT_DIR"
