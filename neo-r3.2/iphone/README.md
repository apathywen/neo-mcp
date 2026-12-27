# Routa · iPhone 0.24.0

手机控制 Mac 的网页入口为 [connect.ettune.io](https://connect.ettune.io/)。原生版使用同一套账号、权限和回执，不需要额外服务器或镜像。

## GitHub 前台自动预览

1. 先停止 Safari 里的任务接收。原生 Routa 登录后，点在线状态进入连接页，选择「开启自动预览」。这会为当前账号开启一个最多 10 分钟的前台接收窗口，停止或离开应用后需重新开启。无需每张卡再点一次。
2. Mac 网关点击「发到手机 · GitHub」，或让已授权的 Muse 使用 phone.open，目标 GitHub。先看 neo_discover 的 mobileReceiver，模式须为 github-preview-v1，预检应返回 native_preview。仅使用原 requestId 下发一次。
3. Routa 在独立临时网页中展示 https://github.com/ 的只读首页预览。只允许固定主页，预览不可交互，不能代替登录、滚动浏览、启动 GitHub App 或操作其他应用。网页请求使用手机自身网络。页面内容不发给 Muse。
4. 用 neo_receipt 查原编号。preview_queued 为排队，preview_loading 为开始加载，preview_loaded 表示客户端收到首页 HTML 200 且检测到正文标题，preview_failed 表示未能验证加载。结果不是系统对第三方 App 的确认。断线、过期或取消不应当作成功。撤回无法收回已经发出的网页请求。
5. 模拟器测试须先启动一台 iPhone 模拟器，执行 iPhone/test-preview.command。测试使用隔离账号和本机中转，访问真实 GitHub 首页，需要网络。仅调试模拟器编译测试登录入口。截图见 [模拟器实际预览](Routa-iPhone-0.24.0.png)。

## 使用

1. Mac 保持唤醒并运行 Routa。在 [Gateway](http://127.0.0.1:18742/gateway) 确认远程连接在线。
2. iPhone 使用 Routa 账号登录，或者从原生版扫描 Mac 的「扫码登录」二维码。请只扫描自己生成的登录码。登录会替换旧的网页会话。账号密码不会写入本地文件。App 进程结束后需重新登录。
3. 在底部输入框输入「打开计算器」「在 GitHub 搜索 Swift」「新建文稿：本周计划」。示例只填入输入框。启动与文件夹直接请求，其他指令先确认。个人控制需要点按确认。支持「查音量」「音量调到 30%」「静音」「取消静音」「截个图」「读取剪贴板」「查看交换目录」「查微信记录 发货」「把微信放左边」。截图、剪贴板、文件列表及微信结果在 60 秒后或页面失活时清空。不会自动检查微信或自动发送。
4. 点输入框左侧 + 打开应用目录，按 Gateway 返回的目标动态分组，可查授权状态、运行状态，并选择操作。点右上角省略号查看动态、管理连接和清空对话，点在线状态也能管理手机接收任务、查看 AI 权限或退出。
5. 旧版 Muse、ChatGPT 链接仍需前台点按。当前未做后台发送。

## 原生框架

- Phone.swift 管理会话、设备刷新和导航。ChatHome.swift 提供对话入口和确认卡，Workspace.swift 保留应用目录。没有常驻底部导航。
- Gateway.swift 负责传输与回执。Capabilities.swift 按动作标识和输入类型筛选 Gateway 返回的目录，未知动作或参数不匹配时不执行。Mac 保留最终权限检查。
- 接入一个应用时，先在 Mac catalog.mjs 配置目标及可用性，沿用已有动作时无需修改手机页面。新增动作要在 relay.mjs 定义路由、输入、权限及回执，再在 Swift MacAction 中声明输入与确认逻辑。补齐 Tests/Smoke.swift 的允许、拒绝与未知动作测试。
- Demo.swift 仅在调试模拟器中编译。运行 preview.command 会构建安装并启动演示，不连接生产账号。若没有独立 Simulator 窗口，可在 Xcode 中选择模拟设备运行并点「体验演示」。预览见 Routa-iPhone-0.23.1.png。
- 本次 0.23.1 只指原生端。云端持久授权、完整语义理解及各 App 深层操作仍待开发。

## 测试与安装

- 在 Routa 源码目录运行 iPhone/test.command。它在 Mac 编译共享界面，用隔离账号测试真实网关和 Mac 计算器，需要 Node 依赖及 Swift 编译器。测试不覆盖 iOS 的摄像头、设备签名和真机网络。
- 使用 Xcode 16 或更高版本打开 RoutaPhone.xcodeproj。目标为 iOS 17 或更高版本。使用「Signing & Capabilities」里的本人开发团队，连接并信任 iPhone，按系统提示启用开发者模式，选择设备运行。只在本机设置团队，勿共享签名材料。
- build-simulator.command 只构建模拟器版本，不签名、不安装。使用完整 Xcode 的 iOS SDK。
- 远程中转可读取账号登录信息、输入与回执。使用独立测试密码，勿输入敏感内容。AI 连接器的工具选择和 Routa 的实际授权范围相互独立，按需在 Routa 端撤销或重新授权。
