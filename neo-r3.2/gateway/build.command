#!/bin/zsh
set -e
cd "${0:A:h}"
mkdir -p Routa.app/Contents/MacOS
cat > Routa.app/Contents/Info.plist <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Routa</string>
<key>CFBundleIdentifier</key><string>local.evan.neo</string>
<key>CFBundleName</key><string>Routa</string>
<key>CFBundleVersion</key><string>51</string>
<key>CFBundleIconFile</key><string>Routa.icns</string>
<key>CFBundleShortVersionString</key><string>0.30.0</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>NSPhotoLibraryUsageDescription</key><string>根据你的请求，将指定的最近照片交给 Codex 分析。Routa 只读取，不修改照片。</string>
<key>NSLocalNetworkUsageDescription</key><string>连接已配对的手机。</string>
</dict></plist>
PLIST
mkdir -p Routa.app/Contents/Resources
mkdir -p Routa.app/Contents/Resources/connect
cp connect/grants.mjs connect/transport.mjs connect/client.mjs connect/protocol.mjs Routa.app/Contents/Resources/connect/
mkdir -p Routa.app/Contents/Resources/mobile
cp mobile/*.png mobile/manifest.webmanifest Routa.app/Contents/Resources/mobile/
cp mobile/Routa.icns Routa.app/Contents/Resources/
node roadmap.mjs
cp Routa-Roadmap.html agent-flow.mjs receipts.mjs draft-inbox.mjs social.mjs phone-link.mjs office-reader.mjs phone-tools.mjs project-status.mjs project-jobs.mjs project-suite.mjs install.mjs receiver.mjs workflow.mjs web-controls.mjs tools.mjs routing.mjs ai.mjs mcp.mjs gateway.mjs remote.mjs remote.html relay.mjs direct.mjs gateway.html server.mjs bridge.mjs catalog.mjs permissions.mjs index.html Routa.app/Contents/Resources/
node - <<'JS'
const fs=require('node:fs'), path=require('node:path'),seen=new Set()
function include(name){
 if(seen.has(name)) return
 seen.add(name)
 const folder='node_modules/'+name
 fs.cpSync(folder,'Routa.app/Contents/Resources/'+folder,{recursive:true})
 for(const dep of Object.keys(require('./'+folder+'/package.json').dependencies||{}))if(fs.existsSync('node_modules/'+dep))include(dep)
}
include('quickjs-emscripten');include('saxes');include('yauzl');include('@modelcontextprotocol/sdk');include('zod');include('undici');include('qrcode');include('playwright-core')
JS
mkdir -p .scratch/neo21
cp Routa.swift .scratch/neo21/main.swift
swiftc .scratch/neo21/main.swift MacControls.swift -o Routa.app/Contents/MacOS/Routa
xattr -cr Routa.app
destination="${NEO_DEST:-$HOME/Applications/Routa.app}"
ditto --norsrc Routa.app "$destination"
xattr -cr "$destination"
codesign --force --sign - "$destination"
