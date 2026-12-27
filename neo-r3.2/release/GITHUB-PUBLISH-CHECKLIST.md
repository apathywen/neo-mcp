# GitHub 集中发布清单

仓库目标：`apathywen/neo-mcp`

## 发布前必须完成

- [x] iPhone 真机验收已通过，按用户现场确认记录
- [x] Muse 只读查询 Mac 资料并核对回执，按用户现场确认记录
- [x] Muse 启动 Mac 应用并核对回执，按用户现场确认记录
- [x] 断线和旧请求行为已纳入本地隔离测试
- [x] 重新连接后的幂等行为已纳入本地隔离测试
- [ ] 复核源码、测试包和文档不含密码、令牌、个人路径或真实资料
- [ ] 用户确认公开仓库范围和发布说明

## 集中发布内容

- Mac Gateway 源码和安装说明
- iPhone Xcode 工程和真机前置检查
- MCP 只读工具、回执协议和隔离测试
- Windows/Linux Agent 协议测试
- `Routa-R3.2-test.zip`、`compatibility.md`、`SHA256SUMS`
- 明确标注本地测试与真机验收结果

## 当前状态

候选包已在本地生成。iPhone 原生工程位于仓库的 `neo-r3.2/iphone/RoutaPhone`，M10 检查工程文件和源码是否齐全。实体真机安装、签名和跨网回执仍需单独验收。公开仓库和正式发布需要另行授权，当前不执行 `git push`。
