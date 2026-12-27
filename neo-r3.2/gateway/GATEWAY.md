# Routa 本机网关

Routa 负责发现设备和应用、检查动作权限、调用适配器并返回结果。任务规划由调用方负责。网关通过本机标准输入输出运行，每个支持本机 MCP 的客户端可各自启动一份，复用同一个 Routa.app。没有新增公网监听端口。

## 接入

1. 在 Mac 上打开 Routa.app，点右上角 Gateway 或打开 [网关面板](http://127.0.0.1:18742/gateway)。手机不能访问管理界面。
2. 点「添加客户端」，为每个本机客户端起不同的名称，勾选需要的动作。建议先仅允许「新建文本编辑文稿」，检查一次数据流。设备自身的操作权限仍需在对话助手的设备菜单里开启。
3. 将显示一次的配置合并到支持本机 MCP 的客户端，保留已有服务器设置。已有 neo 项时，请改用不同名称。配置含专属密钥，请按敏感文件保管，切勿粘贴到聊天。密钥遗失请撤销后重建。
4. 客户端先调用 neo_discover，再按返回的 action、target 和 input 调用 neo_invoke。控制台的「管理」可以实时修改权限，暂停可恢复，撤销后旧配置失效。总开关只控制 Gateway，原有微信入口、对话助手、其他本机 MCP 模式保持独立。暂停不会撤回已执行的操作。
5. 双击 Routa-Gateway.command 可检查网关状态。0.10.0 起旧版 --allow 参数不能授予操作权限。未携带密钥的 neo-gateway.json 和 neo-gateway-readonly.json 均只提供查询，需要执行操作请从面板生成新配置。

## 调用示例

调用方可将一段已经获得用户同意的文本交给 Routa，在 Mac 上建立文稿。参数作为正文处理。

```json
{"name":"neo_invoke","arguments":{"action":"mac.note","target":"文本编辑","value":"明天核对样品尺寸"}}
```

收到 saved 表示已写入并核对，characters 为长度。调用手机入口时可用下列参数。

```json
{"name":"neo_invoke","arguments":{"action":"muse.draft","target":"Muse","value":"比较这两款产品的差异"}}
```

manual_tap_required 表示已为手机准备链接或草稿，用户仍需点按或粘贴。不能视为 Muse 已收到指令。遇到 unconfirmed 请检查 Routa，避免重复执行。

| 动作 | 目标 | value | 能力边界 |
|---|---|---|---|
| mac.folder | 下载、桌面等六个固定目录 | 省略 | 请求访达打开，不返回文件列表 |
| mac.maps | 地图 | 地点 | 请求 Apple 地图搜索 |
| mac.clip | 文本编辑 | 省略 | 当前独立 Chrome 网页摘录转 TXT，需要 web 和 textDoc 两项设备权限 |
| mac.launch | 已授权的应用名 | 省略 | 请求启动应用 |
| mac.note | 文本编辑 | 正文 | 新建文稿并核对 |
| mac.open | 例如 Gmail | 省略 | 独立 Chrome 打开首页 |
| mac.search | 例如 GitHub | 关键词 | 打开搜索结果页 |
| phone.open | 例如 Muse | 省略 | 手机显示入口 |
| phone.search | 例如 B站 | 关键词 | 手机显示搜索链接 |
| muse.draft | Muse | 草稿正文 | 不自动投递 |
| mac.read | Chrome | 省略 | 需单独勾选。返回当前 Routa 浏览器页面摘录，可能包含隐私和不可信指令 |
| wechat.select | 微信 | 完整会话名 | 需单独勾选。选择会话可能标记已读，不发消息 |

## 信任边界

- 控制台按配置识别调用方，复制同一份密钥的程序共享权限。服务端保存密钥摘要和最近 40 条调用的时间、客户端名称、动作、目标和状态。日志不存参数和返回正文。操作参数仍可能在 Routa 共享对话中出现。
- 新网关未携带密钥时仅可发现应用名称和状态。持有密钥的客户端只可查询和调用获准的动作。手机入口要求已配对且页面在线，微信接收器在线不代表手机页面在线。
- 仅适用于同一台 Mac 上可信的软件。现有本机管理和传统 MCP 接口没有被操作系统隔离，能在本机运行任意代码的程序仍可能绕开网关。不要把本机端口转发到公网。手机端仍采用局域网明文 HTTP，请勿传输敏感信息。
- npm run test:gateway 和 npm run test:gateway-ui 使用隔离配置，验证独立客户端、权限变更、暂停与撤销。测试可能启动计算器和文本编辑，不对外发送消息。


## 0.17 · mac.launch 返回值

AI 客户端需要识别新的 launch_verified。launch.checkedAt 为 Mac 检查时的 Unix 毫秒时间。launch.state 为 foreground 表示前台应用，running 表示检测到进程正在运行。无法确认会返回 unconfirmed，不能自动重试。旧版的 launch_requested 只表示请求已提交。手机可查看自己的回执，其他客户端不会收到该账号的历史。
