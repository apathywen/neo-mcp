# Routa 本地实验包兼容性报告

2026-12-26T17:20:16.880Z · darwin 27.2.0 · arm64 · Node v22.14.0

本地测试组通过 60 / 60。详细输出见 tests.log。

| 范围 | 固定测试 | 结果 |
|---|---|---|
| Windows Agent 安全协议 | windows-agent-test.mjs | 通过 |
| Linux Agent 共享协议 | linux-agent-test.mjs | 通过 |
| iPhone 真机前置检查 | iphone-device-check.mjs | 通过 |
| M09 集中发布前清单 | lab/resources/launch-check-test.mjs | 通过 |
| M08a 项目文件版本与检查范围 | project-version-test.mjs | 通过 |
| M07d 重开关联回执与权限隔离 | lab/resources/file-history-test.mjs | 通过 |
| M07c 仅重新预检未写入目标 | lab/resources/file-replan-test.mjs | 通过 |
| M07b 多目标草稿和部分完成回执 | lab/resources/file-batch-test.mjs | 通过 |
| M07b 开发者本机报价改版演示 | lab/resources/file-demo.mjs | 通过 |
| M07a 报价文件到微信、抖音、邮件草稿 | lab/resources/file-drafts-test.mjs | 通过 |
| M06d 双账号并发断线与撤权隔离 | lab/resources/transfer-isolation-test.mjs | 通过 |
| M06c 中转传输中断与原版恢复 | lab/resources/transfer-test.mjs | 通过 |
| M06b 登记设备续读与撤权 | lab/resources/bound-files-test.mjs | 通过 |
| M06a 跨设备原版本续读 | lab/resources/file-resume-test.mjs | 通过 |
| 草稿进程异常退出与回执核对 | lab/relay/crash-test.mjs | 通过 |
| 多账号中转重启与迟到回执 | lab/relay/reconnect-test.mjs | 通过 |
| 节点并发上限与恢复 | lab/relay/capacity-test.mjs | 通过 |
| 原生指令断线与回执找回 | lab/relay/receipt-test.mjs | 通过 |
| 账号回执可见性及撤权 | lab/relay/watch-test.mjs | 通过 |
| Mac 回执保留与去重 | receipts-test.mjs | 通过 |
| 设备接收状态与断线恢复 | lab/relay/presence-test.mjs | 通过 |
| 配对进程重启与只读恢复 | lab/relay/restart-test.mjs | 通过 |
| 配对确认页与失败撤销 | lab/relay/pair-ui-test.mjs | 通过 |
| 设备登记与双会话撤权 | lab/relay/enrollment-test.mjs | 通过 |
| iPhone 指令与扩展草稿 | lab/relay/apps-test.mjs | 通过 |
| 设备登录与持久授权 | grants-test.mjs | 通过 |
| 应用目录与独立撤权 | connectors/directory-test.mjs | 通过 |
| 微信等应用草稿与搜索 | app-connectors-test.mjs | 通过 |
| 一次性设备配对 | lab/relay/pairing-test.mjs | 通过 |
| 账号绑定、撤销与重启恢复 | lab/relay/bindings-test.mjs | 通过 |
| 多用户中转隔离 | lab/relay/sites-test.mjs | 通过 |
| R4.2、AI 05 副本与原件差异 | lab/resources/differences-test.mjs | 通过 |
| R4.1、AI 05 项目只读进度 | lab/resources/progress-test.mjs | 通过 |
| AI 04、05 目录撤权证据核对 | lab/resources/revoke-audit-test.mjs | 通过 |
| AI 02、04 重连定位双来源 | lab/resources/resume-test.mjs | 通过 |
| AI 04 重连恢复提示与隐私 | lab/resources/recovery-test.mjs | 通过 |
| AI 04–05 重连核验凭据 | lab/resources/recheck-test.mjs | 通过 |
| AI 02、05 报价核验与离线评分 | lab/resources/price-test.mjs | 通过 |
| AI 02–05 逐文档授权与跨文档引用 | lab/resources/documents-test.mjs | 通过 |
| AI 03–04 统一会话 | lab/resources/workspace-test.mjs | 通过 |
| AI 01–05 脚本场景 | lab/resources/customer-test.mjs | 通过 |
| AI 02 验收评分器 | lab/resources/acceptance-test.mjs | 通过 |
| AI 03–04 同机授权与重连 | lab/resources/session-test.mjs | 通过 |
| AI 04 状态与下一步 | lab/resources/guidance-test.mjs | 通过 |
| AI 04 配方兼容 | connectors/protocol-test.mjs | 通过 |
| AI 04 排队兼容 | connectors/queue-test.mjs | 通过 |
| N01 | lab/resources/test.mjs | 通过 |
| N02–04 | lab/resources/host-test.mjs | 通过 |
| N05 | lab/resources/content-test.mjs | 通过 |
| N06 | lab/resources/pdf-test.mjs | 通过 |
| N07 | lab/resources/office-test.mjs | 通过 |
| N08 | lab/resources/summary-test.mjs | 通过 |
| N09–10 | lab/resources/patch-test.mjs | 通过 |
| N11–12 | lab/resources/order-test.mjs | 通过 |
| N13 | lab/resources/integrated-test.mjs | 通过 |
| 项目状态兼容 | project-status-test.mjs | 通过 |
| 单行任务兼容 | project-jobs-test.mjs | 通过 |
| 固定回归兼容 | project-suite-test.mjs | 通过 |
| 读取稳定性 | resource-fresh-test.mjs | 通过 |
| 连接器兼容 | connectors/test.mjs | 通过 |

双稿场景明细见 ai-simulation.json。两组脚本调用同一套 MCP 工具，覆盖两组各 10 个正常及 10 个异常场景。进程中止使用独立临时工作进程，任务排队过期使用协议层时钟。未测自然语言自主选工具，人工提示次数留空。

## 未验收范围

以上只覆盖虚构资料、临时目录、内存 MCP 和本机工具链。N13 组合场景覆盖两设备、正文、项目摘要和订单状态，其余模块独立测试。
未授权真实应用、未接入真实 Muse 或 iPhone、未连接跨网服务、未部署。未验证其他操作系统或正式版升级。

## 当前公开 Core 归档的复核边界

历史验收记录保留用户现场的真机确认。当前仓库的 iPhone 原生工程位于 `neo-r3.2/iphone/RoutaPhone`，M10 检查已支持该路径。`npm run report:m10` 的 iPhone 工程检查可以通过，但实体 iPhone 真机签名、安装和正式跨网回执仍需单独验收。模拟检查不能被解读为当前归档已经完成真机或公网验收。
