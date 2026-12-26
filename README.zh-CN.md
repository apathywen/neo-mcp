# Neo MCP · AI 读到的是哪份报价？

两台模拟 Mac 都有一份 quote.txt。Neo 让 AI 分别查到设备、日期和版本编号，再按编号读取对应报价。

安装 Node.js 22.14 或以上版本，在项目目录运行

```sh
npm ci --ignore-scripts
npm run demo
npm test
```

演示会显示 studio 在 1 月 1 日报价 86 美元，office 在 1 月 2 日报价 91 美元。两份均为虚构资料。程序列出证据，使用者或 AI 可以据此计算差价。

支持本地 stdio 的客户端可以参考[配置示例](README.md#connect-a-local-mcp-client)，把示例路径换成本机 server.mjs 的绝对路径。随后试着问

> 找到 studio 和 office 的 quote.txt，分别列出来源、日期和单价，比较差额。缺少任何一份就说明原因。

先用 neo_resource_search 查询名称，再用 neo_resource_read 读取指定编号。编号最长有效五分钟，重启后需要重新搜索。查询不完整时不能直接判定某份文件不存在。

示例仅使用内存中的两份资料。没有真实文件访问、手机配对、云中转和远程执行。请保持本地运行。接入第三方 AI 后，其服务商可能收到工具结果。预览版暂未授予开源许可。
