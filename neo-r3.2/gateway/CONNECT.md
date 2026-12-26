# Neo Connect 0.19 · 单台 Mac 试用版

Mac 主动向专用中转服务器发起 HTTPS 长轮询。手机直接访问该域名，使用 Mac 生成的邀请注册。无需手机 VPN。一个域名、一个服务实例、一个 Mac 节点，可邀请多个独立账号。Mac 需要保持联网、唤醒并运行 Neo。手机端仍为网页。

## 信任范围

只在自己控制的服务器上部署。HTTPS 在服务器终止，中转进程可以读取密码、会话、指令与结果。尚未实现端到端加密。请使用独立密码，不记录请求正文、Authorization 或 Cookie。持有 connect.json 的人能冒充节点。配置文件不能放在网页目录或提交到仓库。此版本供私测，未加多租户隔离和公网防滥用服务。

## 部署到 Linux

准备一个独立域名指向服务器，确保 Node.js 22.14 或更高版本位于 /usr/bin/node，并已有可用的 systemd 和 Caddy。解压到 /opt/neo-connect，以下命令以管理员身份在该目录运行。将示例域名换成实际域名。服务账号只创建一次。

```sh
npm ci --omit=dev --ignore-scripts
useradd --system --no-create-home --shell /usr/sbin/nologin neo-connect
install -d -m 700 -o neo-connect -g neo-connect /etc/neo-connect
(cd /etc/neo-connect && runuser -u neo-connect -- /usr/bin/node /opt/neo-connect/connect/setup.mjs https://neo.example.com)
install -m 644 connect/neo-connect.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now neo-connect
```

将 connect/Caddyfile.example 中的站点块改为同一域名，合并进现有 Caddyfile，保留原站点。验证配置后重载。只开放 HTTPS 所需的 443 和证书签发所需的 80，保留原有管理通道。中转服务仅监听服务器回环地址 18750。不要转发 Mac 端口。

```sh
caddy validate --config /etc/caddy/Caddyfile
systemctl reload caddy
curl -fsS https://neo.example.com/ | grep 'Neo · 远程'
curl -s -o /dev/null -w '%{http_code}\\n' https://neo.example.com/gateway
```

最后一个请求应返回 403。通过可信文件通道将 /etc/neo-connect/connect.json 安全复制到 Mac，打开 Mac 的 [Gateway](http://127.0.0.1:18742/gateway)，点击「导入配置」，核对域名并确认信任。Mac 会先通过 HTTPS 验证服务器版本和密钥，通过后立即连接。请使用 0.16 版中转服务。配置位于 ~/Library/Application Support/Neo/connect.json。点「暂停连接」会停止新任务、撤销 Connect 会话和邀请，将配置改名为 connect.json.paused。暂停状态下可恢复连接或更换配置。已开始的任务可能继续执行。密钥泄露时更换两端配置并重启两端。

## 手机验证

刷新 Mac 的 http://127.0.0.1:18742/gateway，确认显示 Neo Connect 已连接。点「邀请账号」，只勾选需要的动作。在 Neo 设备设置中开放对应权限。iPhone 关闭 Wi-Fi，用蜂窝网络扫码，在 10 分钟内创建账号，试用「启动 Mac 应用」中的计算器。暂停账号后刷新，检查是否退出。超时先检查 Mac 实际操作结果，服务不会自动重试任务。

开发环境运行 npm run test:connect-ui 测试无局域网时的 HTTPS 配置导入、会话撤销和恢复。另可运行 npm run test:connect。该测试使用本机回环地址、临时配置和手机浏览器视口，实际请求 Mac 打开计算器，无需部署公网服务。
