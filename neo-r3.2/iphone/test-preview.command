#!/bin/zsh
set -eu
cd "${0:A:h}/.."
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
export NEO_SIM_PREVIEW=1 NEO_TEST=swift-fixture.mjs
./iPhone/build-simulator.command
./verify.command
