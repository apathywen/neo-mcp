#!/bin/zsh
set -eu
cd "${0:A:h}"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
device="${NEO_SIMULATOR_ID:-$(xcrun simctl list devices available -j | /usr/bin/python3 -c 'import sys,json
phones=[p for ps in json.load(sys.stdin)["devices"].values() for p in ps if p["name"].startswith("iPhone")]
print(next((p["udid"] for p in phones if p["state"]=="Booted"),phones[0]["udid"] if phones else ""))')}"
[[ -n "$device" ]] || { echo "没有可用 iPhone 模拟器"; exit 1; }
./build-simulator.command
xcrun simctl bootstatus "$device" -b
[[ ! -d "$DEVELOPER_DIR/Applications/Simulator.app" ]] || open "$DEVELOPER_DIR/Applications/Simulator.app" --args -CurrentDeviceUDID "$device"
app="$HOME/Library/Developer/Xcode/DerivedData/RoutaPhone-Test/Build/Products/Debug-iphonesimulator/RoutaPhone.app"
xcrun simctl install "$device" "$app"
xcrun simctl launch --terminate-running-process "$device" io.ettune.neo.phone -RoutaDemo
