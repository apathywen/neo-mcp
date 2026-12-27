# Routa Mac Gateway R3.2

The Gateway exposes discovery, planning, invocation, receipt, resource, project, and draft routes to authorized AI clients. The source is kept in this directory with its relative modules so local tests can run without the original workspace.

跨平台安全协议可以运行 `npm run test:platform-agents`，它会隔离测试 Windows 和 Linux 适配器的发现、允许动作、幂等回执以及命令注入拒绝。iPhone 源码检查单独运行，真机签名仍需解锁设备、信任确认和 Xcode。

Use only a private, fictional test directory during development. Keep generated account files, pairing keys, cookies, Stripe test configuration, and absolute local paths out of version control.
