# M10 · 跨平台状态报告

运行 `node m10-platform-report.mjs` 生成平台状态 JSON。报告把本地 smoke test、iPhone 原生工程检查和正式跨网回执分开，`readyForM10` 只有在所有平台都完成时才为 `true`。

- Windows 和 Linux 运行各自的发现、允许动作、幂等回执、URL 校验和命令注入拒绝测试。
- iPhone 检查支持当前仓库的 `neo-r3.2/iphone/RoutaPhone` 和同层大小写变体。源码和 Xcode 工程检查通过只表示可以开始签名，不能代表真机验收。
- 跨网回执在本地报告为 `not_run`，不会把回环测试当成正式服务验证。

当前仓库可找到 iPhone 原生源码时，报告会标记 `source_ready_signing_pending`。这表示同一目录下的七份 Swift 源码、配置及工程文件存在且非空，未匹配到私钥头标记。此检查不判断签名或全部凭据，也不执行真机测试。只有源码不可找到时才标记 `blocked`。
