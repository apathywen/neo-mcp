# Routa Gateway · Mac 内测

在你已经用的 AI 里，把整理好的文字保存到 Mac 的文本编辑，或将链接交给已配对的 iPhone。先在同一台 Mac 上运行 Routa 0.17 和支持本地工具的 Agent。手机接力需要打开 Routa 并手动点按。

## 第一次调用

打开 [Gateway](http://127.0.0.1:18742/gateway)，点「添加客户端」，只给测试客户端勾选「新建文本编辑文稿」。在 Routa 设备设置中也允许对应动作。

- 支持 MCP 的客户端可合并 Gateway 生成的一次性配置。先调用 neo_discover，再调用 neo_invoke。
- 支持 Skill 和本地命令的客户端可加载 neo-gateway 目录。通过客户端的私密环境设置配置 NEO_GATEWAY_KEY。不要把密钥粘到提示词、日志或仓库里。脚本使用 Node.js 22 或以上版本，不需要安装依赖。

先问 AI「用 Routa 查一下能不能在 Mac 上新建文稿，先别执行」。确认权限后再说「通过 Routa 新建文本编辑文稿，写入『周五检查库存』，告诉我写入了多少个字符」。

CLI 也可以从此目录直接运行。

```sh
node neo-gateway/scripts/neo.mjs discover
printf '%s' '{"action":"mac.note","target":"文本编辑","value":"周五检查库存"}' | node neo-gateway/scripts/neo.mjs invoke
```

仅在返回 saved 时报告成功，文本编辑里的新文稿未必已落盘。暂停此客户端后再运行，应该收到 client_paused。操作内容可能在共享对话中出现，请使用测试文本。此包不含 Routa.app、云端 MCP 或远程登录凭据。
