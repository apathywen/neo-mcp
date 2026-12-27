#!/bin/zsh
set -eu
cd "${0:A:h}"
if [[ -d /Applications/Xcode.app/Contents/Developer ]]; then
 export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi
if ! xcrun --sdk iphonesimulator --show-sdk-path >/dev/null 2>&1; then
 echo '缺少 iOS 模拟器 SDK。请先完成 Xcode 安装和首次启动。'
 exit 1
fi
xcodebuild -project RoutaPhone.xcodeproj -scheme RoutaPhone -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath "$HOME/Library/Developer/Xcode/DerivedData/RoutaPhone-Test" CODE_SIGNING_ALLOWED=NO build
