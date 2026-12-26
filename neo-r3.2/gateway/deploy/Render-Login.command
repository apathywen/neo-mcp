#!/bin/zsh
set -eu
export PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export HTTPS_PROXY=http://127.0.0.1:8118
echo 'Neo Connect · 请在 Render 官方页面核对账号并授权命令行。无需购买或添加付款方式。'
render login
