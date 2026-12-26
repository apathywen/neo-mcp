#!/bin/zsh
set -eu
cd "${0:A:h}"
mkdir -p .scratch/connect
cp connect/*.mjs .scratch/connect/
cp phone-link.mjs phone-tools.mjs project-status.mjs project-jobs.mjs project-suite.mjs office-reader.mjs agent-flow.mjs social.mjs receipts.mjs draft-inbox.mjs install.mjs receiver.mjs workflow.mjs web-controls.mjs tools.mjs routing.mjs catalog.mjs permissions.mjs permission-test.mjs ai.mjs index.html bridge.mjs remote.mjs remote.html relay.mjs direct.mjs gateway.html server.mjs .scratch/
mkdir -p .scratch/mobile
cp mobile/*.png mobile/manifest.webmanifest .scratch/mobile/
cd .scratch
sed -i '' 's/18742/28742/g;s/8080/28080/g' server.mjs
export NEO_TEST_DIR="$PWD/test-prefs-$$"
node permission-test.mjs
