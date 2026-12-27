# Routa MCP · AI 读到的是哪份报价？

默认演示用两份虚构报价，也可在本机指定两个样本目录。Routa 让 AI 分别查到设备、日期和版本编号，再按编号读取对应报价。

## 开源核心与收费服务

本仓库包含 **Routa Core**，使用 [Apache License 2.0](LICENSE) 授权。免费核心包括本地 MCP 服务、明确选择资源、撤销访问、本地设备工具和可验证回执。任何人都可以按许可证使用、修改和再发布。

**Routa Cloud** 是独立的托管产品。跨网络中转、设备托管登记、持久任务队列、团队权限、用量额度、托管存储、技术支持和服务级别承诺可以放在收费方案中。许可证不授予 Routa Cloud 账号、生产凭据或官方托管服务承诺。

Routa 名称、标志、域名和托管服务不随 Apache-2.0 获得商标授权。根目录 `package.json` 仍保留 `private`，用于避免这个复合预览仓库被意外发布到 npm，不影响 GitHub 下载和 Apache-2.0 授权。

Routa Cloud 的官方部署包和运维脚本已经放入私有仓库 `apathywen/neo-connect-ettune`，不会出现在这个公开的 Core 仓库中。公开仓库仍保留本地连接器和协议代码，便于自托管开发。

安装 Node.js 22.14 或以上版本，在项目目录运行

```sh
npm ci --ignore-scripts
npm run pilot
npm run demo
npm test
```

也可以运行 `npm run pilot:check` 做一次可重复的首次检查。它会运行本地测试，仅在没有 `.neo-trial` 时创建虚构样本，再检查配置并运行撤权示例。失败会停在第一个失败命令，并保留已有试用目录。

pilot 自动创建两个临时文件夹，读取报价，撤销北仓后确认南仓仍可读取，最后清理样本。看到 PASS 即为通过。

另一个 demo 演示会显示 studio 在 1 月 1 日报价 86 美元，office 在 1 月 2 日报价 91 美元。两份均为虚构资料。程序列出证据，使用者或 AI 可以据此计算差价。

支持本地 stdio 的客户端可以参考[配置示例](README.md#connect-a-local-mcp-client)，把示例路径换成本机 server.mjs 的绝对路径。随后试着问

> 找到 studio 和 office 的 quote.txt，分别列出来源、日期和单价，比较差额。缺少任何一份就说明原因。

先用 neo_resource_search 查询名称，再用 neo_resource_read 读取指定编号。编号最长有效五分钟，重启后需要重新搜索。查询不完整时不能直接判定某份文件不存在。

### 让本机 AI 客户端试读报价

安装依赖后，在 macOS 或 Linux 运行 `npm run setup`。它会新建 .neo-trial 目录，放入两份虚构报价和 mcp.json 配置，用本地 MCP 客户端读取核验，不改已有 AI 配置。`npm run pilot:check` 可以按同一顺序检查首次安装，而且不会覆盖已有试用目录。

1. 看到 PASS 后，把 mcp.json 中的 neo-trial 条目合并到支持本地 stdio 的客户端，保留原有其他条目。配置含本机路径，勿上传。
2. 问「对比 north 和 south 的 quote.txt，哪个仓库的交期在五天以内？」预期为 south，91 元，4 天。交期不代表运输到货承诺。
3. 运行 `npm run doctor` 核验配置和样本。删除 north 的 .neo-share 后，检查应提示北仓不可用。重新运行 setup 不会恢复授权。重启客户端前需移除该目录的三个参数。检查仅限本地，不能证明手机或第三方 AI 已连通。

这两个目录只放虚构资料。若要停止，移除客户端的 neo-trial 条目并结束该服务器进程。

### 选用本机样本目录

macOS 或 Linux 用户可参照[目录配置](README.md#try-your-own-sample-folders-macos-and-linux)。在每个独立测试目录创建空文件 `.neo-share`，用 --folder 传入别名和规范绝对路径，重启客户端。支持 1–8 个不同目录，设备字段代表本机目录别名。仅允许读取顶层不超过 32 KiB 的 UTF-8 TXT、MD 和 CSV。扫描上限为每目录 500 项、20 个匹配文件。不会读取隐藏文件、链接或子目录。partial 表示结果不完整。

同一目录后续新增的符合条件的文件也可读取。删除标记可停止后续访问，重启前一并移除对应参数。已传给 AI 的内容无法撤回。只使用你独自管理的虚构资料目录，不要选择个人资料、密码或生产目录。此核心预览保持本地运行，不包含 Routa Cloud 的托管服务。接入第三方 AI 后，其服务商可能收到工具结果。Routa Core 使用 Apache-2.0 授权。

## 反馈

跑完演示后可[提交预览反馈](https://github.com/apathywen/routa/issues/new?template=preview.yml)。你最常让助手找什么资料？每周几次？只用虚构例子，仓库公开后反馈也会公开。此示例免费，暂未开放真实设备报名和付费。
