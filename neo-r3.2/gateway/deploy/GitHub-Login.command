#!/bin/zsh
set -eu
cd "${0:A:h}/Neo-Connect-ettune"
export PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export HTTPS_PROXY=http://127.0.0.1:8118
echo 'Neo Connect · GitHub 官方登录与私有仓库上传'
if ! gh auth status --hostname github.com >/dev/null 2>&1; then
 echo '请仅在 GitHub 设备登录页面使用本窗口显示的新验证码。请勿发送给任何人。'
 gh auth login --hostname github.com --web --git-protocol https --skip-ssh-key </dev/null
fi
account="$(gh api user --jq .login)"
[[ -n "$account" && "$account" != */* ]] || exit 1
repo="$account/neo-connect-ettune"
echo "当前 GitHub 账号为 $account"
[[ "$(git rev-parse HEAD)" == 8bbd9e57d60200ab4ce330b7c6f9ce6050d4955f && "$(git rev-list --count HEAD)" == 1 && -z "$(git status --porcelain)" ]] || { echo '代码已改变，停止自动上传。'; exit 1; }
if ! gh repo view "$repo" --json visibility >/dev/null 2>&1; then
 gh repo create "$repo" --private
fi
[[ "$(gh repo view "$repo" --json visibility --jq .visibility)" == PRIVATE ]] || { echo '目标不是私有仓库，已停止。'; exit 1; }
url="https://github.com/$repo.git"
if ! git remote get-url origin >/dev/null 2>&1; then git remote add origin "$url"; fi
[[ "$(git remote get-url --push origin)" == "$url" ]] || exit 1
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push -u origin main:main
[[ "$(gh api "repos/$repo/commits/main" --jq .sha)" == "$(git rev-parse HEAD)" ]] || exit 1
echo 'Neo Connect 私有仓库上传完成。'
