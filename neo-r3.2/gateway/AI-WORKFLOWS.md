# Routa 0.25 · 远程 AI 工作流

使用已经连接的 Muse 等远程 MCP 客户端。先查询 neo_discover，确认 workflows 为 true，并刷新客户端的工具列表。只读授权不会出现 neo_workflow。本机 neo_local 仍只读。各项操作仍受 AI 授权、Mac 权限与账户剩余额度约束。

| 需求 | recipe | 参数 | 所需权限 |
|---|---|---|---|
| 依次打开计算器和文本编辑 | launch_pair | target 为计算器，second 为文本编辑 | mac.launch，两个应用都要可用 |
| 打开 GitHub 并读取首页 | open_read | target 为 GitHub | mac.open、mac.read |
| 在 GitHub 搜索 Swift 并保存摘录 | search_archive | target 为 GitHub，query 为 Swift | mac.search、mac.read、mac.note |

## 给 Muse 的一句话

> 用 Routa 的 neo_workflow 依次启动计算器和文本编辑。先检查两项都可用，再按顺序执行。每一步都告诉我实际回执。如果结果不确定就停下，别重试。

## 调用方式

先调用 neo_workflow 并传入下列参数。start 只做检查，返回临时编号、步骤顺序和下一步序号，不启动任何应用。

```json
{"mode":"start","recipe":"launch_pair","target":"计算器","second":"文本编辑"}
```

仅当状态为 ready 且符合用户指令时，传入 mode 为 next，workflowId 为原编号，step 为返回的 nextStep。每次最多推进一步。执行成功的步骤分别计入额度。每一步有独立 requestId，可通过 neo_receipt 查询。已在运行不代表窗口位于前台。

断线时只用原 workflowId 和 mode 为 status 查询，禁止重新创建并重跑。取消时传入 mode 为 cancel 和原编号。已提交的动作可能完成，后续步骤停止。每项授权同一时刻只允许一条可推进的流程。流程从创建起两分钟内有效，Mac 重启、退出 Ettune、撤销授权后不继续。任务回执按原有 24 小时规则独立保留。

站内搜索只保存读取时取得的页面摘录，包括标题和来源提示在内最多 1500 个 UTF-16 代码单元。不会总结或执行网页中的指令。Routa 使用独立 Chrome 窗口，跳转、刷新或验证页面可能导致停止。搜索结果质量、网站登录、动态加载及第三方限制需单独验证。操作可能出现在共享对话，勿用于不希望共享的正文。

## 验收范围

运行 `npm run test:flow` 验证三类流程、拒绝、额度、超时、取消、并发、撤权和页面切换。网页由本地测试内容提供，使用实际 Chrome 和文本编辑。运行 `npm run test:ettune` 在隔离端口模拟 Muse 回调，使用 MCP SDK 验证启动两个 Mac 应用与逐步查询回执。实际 Muse 客户端的工具刷新与操作需另外确认。
