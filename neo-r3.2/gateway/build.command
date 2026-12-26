#!/bin/zsh
set -e
cd "${0:A:h}"
mkdir -p Neo.app/Contents/MacOS
cat > Neo.app/Contents/Info.plist <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Neo</string>
<key>CFBundleIdentifier</key><string>local.evan.neo</string>
<key>CFBundleName</key><string>Neo</string>
<key>CFBundleVersion</key><string>51</string>
<key>CFBundleIconFile</key><string>Neo.icns</string>
<key>CFBundleShortVersionString</key><string>0.30.0</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>NSPhotoLibraryUsageDescription</key><string>根据你的请求，将指定的最近照片交给 Codex 分析。Neo 只读取，不修改照片。</string>
<key>NSLocalNetworkUsageDescription</key><string>连接已配对的手机。</string>
</dict></plist>
PLIST
mkdir -p Neo.app/Contents/Resources
mkdir -p Neo.app/Contents/Resources/connect
cp connect/grants.mjs connect/transport.mjs connect/client.mjs connect/protocol.mjs Neo.app/Contents/Resources/connect/
mkdir -p Neo.app/Contents/Resources/mobile
cp mobile/*.png mobile/manifest.webmanifest Neo.app/Contents/Resources/mobile/
cp mobile/Neo.icns Neo.app/Contents/Resources/
node roadmap.mjs
cp Neo-Roadmap.html agent-flow.mjs receipts.mjs draft-inbox.mjs social.mjs phone-link.mjs office-reader.mjs phone-tools.mjs project-status.mjs project-jobs.mjs project-suite.mjs install.mjs receiver.mjs workflow.mjs web-controls.mjs tools.mjs routing.mjs ai.mjs mcp.mjs gateway.mjs remote.mjs remote.html relay.mjs direct.mjs gateway.html server.mjs bridge.mjs catalog.mjs permissions.mjs index.html Neo.app/Contents/Resources/
node - <<'JS'
const fs=require('node:fs'), path=require('node:path'),seen=new Set()
function include(name){
 if(seen.has(name)) return
 seen.add(name)
 const folder='node_modules/'+name
 fs.cpSync(folder,'Neo.app/Contents/Resources/'+folder,{recursive:true})
 for(const dep of Object.keys(require('./'+folder+'/package.json').dependencies||{}))if(fs.existsSync('node_modules/'+dep))include(dep)
}
include('quickjs-emscripten');include('saxes');include('yauzl');include('@modelcontextprotocol/sdk');include('zod');include('undici');include('qrcode');include('playwright-core')
JS
mkdir -p .scratch/neo21
cp Neo.swift .scratch/neo21/main.swift
swiftc .scratch/neo21/main.swift MacControls.swift -o Neo.app/Contents/MacOS/Neo
xattr -cr Neo.app
destination="${NEO_DEST:-$HOME/Applications/Neo.app}"
ditto --norsrc Neo.app "$destination"
xattr -cr "$destination"
codesign --force --sign - "$destination"
