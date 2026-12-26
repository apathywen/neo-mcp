# Neo Connect · ettune.io

此目录仅供单台 Mac 私测，部署一个 Web Service 实例。手机和 Mac 共用 HTTPS 入口 https://connect.ettune.io 。HTTPS 在托管平台终止，平台与中转程序能读取请求内容。使用专用测试密码，不接入敏感数据。

1. 将本目录作为独立私有仓库的根目录。在 Render 创建 Blueprint，核对免费规格和单实例。不要上传 Neo 工作区或本地 connect.json。
2. 在 Mac 本地的空白私有目录运行项目里的 node /path/to/Neo/connect/setup.mjs https://connect.ettune.io 。把生成文件里的 key 仅填入 Render 的 NEO_CONNECT_KEY 密钥栏。不要发到聊天、提交到仓库或写入日志。
3. 在 Render 查收实际分配的 onrender.com 主机名，按控制台提示只为 connect 新增 CNAME，目标填写该主机名，不含协议和路径。保留现有 NS、根域、www 和邮件记录。若 DNS 已存在同名记录，先停下核对。
4. 等域名与证书验证通过。GET /healthz 应返回 200，GET /gateway 应返回 403。健康检查仅表示进程可用。默认托管域名不能打开账号页。
5. 在 Mac Neo 0.23 B 的 Gateway 导入 connect.json。邀请测试账号，仅开启启动应用动作，并核对 Mac 端的应用授权范围，在 iPhone 上关闭 Wi-Fi 后扫码验证。
6. 结束私测时先暂停 Mac 连接，撤销测试账号，移除专用 CNAME，再解除域名绑定和停用服务。密钥泄露后必须在两端轮换。

免费实例可能休眠或重启。请求、连接状态只保存在内存，操作超时时请先确认结果，避免重复执行。

## 0.23 B 远程 MCP

客户端连接 https://connect.ettune.io/mcp 。使用 OAuth 授权码、PKCE S256 和动态客户端注册。只开放 neo_discover 和经明确勾选后可用的 neo_invoke。回调仅支持已列入允许列表的本机客户端路径、ChatGPT 和 Muse 固定回调。授权码 60 秒有效，访问令牌最长 1 小时，刷新时轮换，单次授权最长 24 小时。完成授权的客户端登记由中转加密并随令牌摘要保存在 Mac。首次升级或更换配置需重新授权。暂停 Connect 会清除授权。浏览器登录状态不跨 Mac 重启恢复。

构建时运行 npm ci --omit=dev --ignore-scripts。当前实例从 Render 的 Secret File 加载配置，保留原有启动命令。Mac 端也需要升级到 0.23 B。不要将密钥、用户密码、验证码或带回调参数的地址写入日志。
