# M10 · 跨平台状态报告

运行 `node m10-platform-report.mjs` 生成平台状态 JSON。报告把本地 smoke test、iPhone 原生工程检查和正式跨网回执分开，`readyForM10` 只有在所有平台都完成时才为 `true`。

- Windows 和 Linux 运行各自的发现、允许动作、幂等回执、URL 校验和命令注入拒绝测试。
- iPhone 只有在当前工作树存在 `iPhone/NeoPhone` 源码时才检查 Xcode 工程和嵌入凭据。源码存在也只表示可以开始签名，不能代表真机验收。
- 跨网回执在本地报告为 `not_run`，不会把回环测试当成正式服务验证。

当前工作树的 iPhone 原生源码不在此归档中，因此报告应标记 iPhone 为 `blocked`。这不是失败的模拟测试，也不是已完成的真机验收。
