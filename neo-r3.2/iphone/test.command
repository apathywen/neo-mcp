#!/bin/zsh
set -eu
cd "${0:A:h}/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
export NEO_SWIFT_SMOKE="$scratch/smoke"
swiftc -target "$(uname -m)-apple-macosx14.0" -parse-as-library iPhone/RoutaPhone/*.swift -o "$scratch/phone"
swiftc -target "$(uname -m)-apple-macosx14.0" -parse-as-library iPhone/RoutaPhone/Gateway.swift iPhone/RoutaPhone/Capabilities.swift iPhone/Tests/Smoke.swift -o "$NEO_SWIFT_SMOKE"
NEO_TEST=swift-fixture.mjs ./verify.command
