#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
mkdir -p .scratch/connect
cp connect/*.mjs .scratch/connect/
mkdir -p .scratch/weixin
cp weixin/commands.mjs .scratch/weixin/
node roadmap.mjs
cp Routa-Roadmap.html agent-flow.mjs receipts.mjs draft-inbox.mjs social.mjs phone-link.mjs office-reader.mjs phone-tools.mjs project-status.mjs project-jobs.mjs project-suite.mjs install.mjs receiver.mjs workflow.mjs web-controls.mjs tools.mjs routing.mjs catalog.mjs permissions.mjs ai.mjs index.html bridge.mjs remote.mjs remote.html relay.mjs direct.mjs gateway.html server.mjs mcp.mjs gateway.mjs remote-test.mjs connect-test.mjs mcp-remote-test.mjs connect-ui-test.mjs gateway-test.mjs gateway-ui-test.mjs plan-test.mjs home-test.mjs test.mjs .scratch/
mkdir -p .scratch/mobile
cp mobile/*.png mobile/manifest.webmanifest .scratch/mobile/
if [[ "${NEO_TEST:-}" == swift-fixture.mjs ]]; then
 sed "s@'../connect/hub.mjs'@'./connect/hub.mjs'@" iPhone/Tests/fixture.mjs > .scratch/swift-fixture.mjs
fi
cd .scratch
sed -i '' 's/18742/28742/g;s/8080/28080/g' server.mjs mcp.mjs remote-test.mjs connect-test.mjs mcp-remote-test.mjs connect-ui-test.mjs gateway-test.mjs gateway-ui-test.mjs plan-test.mjs home-test.mjs test.mjs
export NEO_TEST_DIR="$PWD/test-prefs-$$"
if [[ "${NEO_TEST:-}" == connect-test.mjs || "${NEO_TEST:-}" == mcp-remote-test.mjs || "${NEO_TEST:-}" == swift-fixture.mjs ]]; then
 mkdir -p "$NEO_TEST_DIR"
 node -e 'require("fs").writeFileSync(process.env.NEO_TEST_DIR+"/connect.json",JSON.stringify({origin:"http://127.0.0.1:28750",key:require("crypto").randomBytes(32).toString("hex")}),{mode:0o600})'
fi
if [[ "${NEO_TEST:-}" == connect-ui-test.mjs ]]; then
 mkdir -p "$NEO_TEST_DIR"
 export NODE_EXTRA_CA_CERTS="$NEO_TEST_DIR/cert.pem"
 /opt/homebrew/bin/openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 -addext 'subjectAltName=IP:127.0.0.1' -keyout "$NEO_TEST_DIR/test.key" -out "$NODE_EXTRA_CA_CERTS" 2>/dev/null
 sed -i '' 's/^const addressV4=.*/const addressV4=undefined/' server.mjs
fi
if [[ "${NEO_TEST:-}" == mcp-remote-test.mjs ]]; then
 export NEO_TEST_LAUNCH=1
 if [[ "${NEO_TEST_RESOURCE:-}" == 1 ]]; then
  sed -i '' 's/^const addressV4=.*/const addressV4=undefined/' server.mjs
 fi
 exec node mcp-remote-test.mjs
fi
if [[ "${NEO_TEST:-}" == resource-live-test.mjs ]]; then
 NEO_TEST_DIR="$(mktemp -d)"
 [[ -d "$NEO_TEST_DIR" ]] || exit 1
 export HOME="$NEO_TEST_DIR"
 export NEO_APP_EXEC="$HOME/chooser"
 mkdir "$HOME/docs"
 echo '交期 7 天' > "$HOME/docs/报价.md"
 cat > "$NEO_APP_EXEC" <<'SH'
#!/bin/sh
[ "$1" = phone-controls ] && [ "$2" = chooseAIResource ] || exit 1
printf '{"ok":true,"path":"%s/docs"}' "$HOME"
SH
 chmod 700 "$NEO_APP_EXEC"
 cp ../resource-live-test.mjs .
 sed -i '' 's/^const addressV4=.*/const addressV4=undefined/' server.mjs
fi
node server.mjs &
pid=$!
trap 'kill $pid 2>/dev/null || true' EXIT
if [[ "${NEO_TEST:-}" == resource-live-test.mjs ]]; then
 trap 'kill $pid 2>/dev/null || true; wait $pid || true; rm -rf "$NEO_TEST_DIR"' EXIT
fi
sleep 1
kill -0 $pid
node "${NEO_TEST:-test.mjs}"
