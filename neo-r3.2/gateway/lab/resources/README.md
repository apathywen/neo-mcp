# Routa R3.2 本地测试包

Node 22，使用 Routa 已安装的依赖，独立目录可运行 `npm ci --ignore-scripts`。在解压目录运行以下命令。

```sh
mkdir -p output
node lab/resources/test.mjs
node resource-fresh-test.mjs
```

每个下游 MCP 会话独立创建 registerResources。由宿主提供最多 8 个可信设备别名、各自已认证的 MCP 客户端及同步授权检查 allowed。只向已获准设备分发搜索词。撤权或更换账号必须销毁旧会话和对应客户端。模型不能自填设备地址和凭据。

测试通过内存传输模拟两个来源。搜索返回设备、文件夹、修改时间及会话内版本编号，最多保留 512 个编号，5 分钟过期。单台超时或离线时查看 partial 和 devices。所有设备不可用时禁止推断没有匹配结果。旧编号失效必须重新搜索，禁止用同名文件代替。

prepare-pilot.mjs 是供原 Routa 工作区配合现有候选包使用的辅助脚本。此包不含 Mac 应用、真实设备接入、账号密钥或用户文件。

N01 增加 registry.mjs。由已认证的宿主调用 bind，并将 snapshot 的结果交给 registerResources。换绑或退出后旧快照失效，新会话须重建快照。宿主撤权时调用 bind 返回的解除函数，登出时调用 end 并关闭客户端。登记表只驻留内存，尚未接入正式网关。

N02 至 N04 运行 `node lab/resources/host-test.mjs`。host.mjs 仅由已认证的宿主创建，每台设备建立连接前调用 begin，握手成功后传入该账号对应的 MCP 客户端、实时授权检查和毫秒到期时间。撤权时立即调用返回的解除函数，登出时 close。发现请求只发送空参数，关键词仅发给通过预检的会话。宿主必须确保设备与账号正确绑定，且设备端仍需逐次检查授权。当前没有真实网络连接管理器。

evidence.mjs 在明确请求比较时组合现有搜索与读取工具。查询词会发送至本会话所有已批准来源，expected 只约束读取哪些设备的正文。单台出现多个匹配时不读取其正文，缺少任一目标则提示资料不全。正文和文件名按不可信输入处理。仅读取时核实版本，不保证多个文件在同一时刻保持不变。

`node lab/resources/evidence-test.mjs` 复测证据比较的失败边界。搜索服务不可用或返回结构不完整时，结果保持 `complete:false` 并标记 `searchStatus`，不会抛异常、读取旧编号或把缺失来源当成比较完成。部分来源、同名歧义和版本核验仍沿用现有状态，只有每个预期设备都读到当前版本时才可标记完成。

当前版本也会在读取工具提供合法的 `resume.token` 时原样保留该不透明续读凭据及过期时间，方便 AI 在断线后调用 `neo_resource_resume`。凭据格式不合法时只丢弃续读字段，不影响已核验正文，也不会把 token、路径或正文写入新的比较记录。

N05 运行 `node lab/resources/content-test.mjs`。正文检索由可信宿主为每个 AI 会话独立创建。仅当资料授权和正文检索开关均有效时调用 authorize，valid 必须实时核对两项授权。按原文大小写匹配，不跨行。每目录查看前 1,000 项中最多 20 份最近修改的合规 TXT、MD 或 CSV，单份不超过 32 KiB。每次合计最多 24 份、256 KiB、8 条摘录，每条 160 字符。只对本次命中生成 5 分钟版本编号，最多保留 128 个。过期后重新检索。没有全量索引。

N06 运行 `node lab/resources/pdf-test.mjs`，需 macOS 和 Swift 编译器。虚构样本与辅助程序均在临时目录创建。只有宿主可注入获准版本、读取回调、授权检查、到期时间与可信程序路径。由宿主将编号交给指定会话。PDF 上限 2 MiB、100 页，每次取一页前 500 个 Unicode 标量，不执行文内指令。无文字层不会自动 OCR。辅助进程限时 5 秒，未实现完整操作系统沙箱。两项均为本地实验，未接入现有正式授权。

N07 运行 `node lab/resources/office-test.mjs`，Python 3 标准库生成虚构 OOXML 部件。可信宿主选择版本和格式，独立会话授权。工作簿按工作表精确名称及大写 A1 地址只读原始值，不提供公式或公式缓存。跳过隐藏表、隐藏行列，不解析自定义显示格式。Word 段落按主文档 XML 先后计数，包含空段和表格中的段落，不等于渲染页码。每次最多 500 个字符。只解析指定 ZIP 部件，输入至多 1 MiB，单部件上限 500 万字节，累计解压上限 1200 万字节；拒绝宏项目及外部工作表，文本链接不访问。未做完整 Office 渲染。

N08 运行 `node lab/resources/summary-test.mjs`。仅宿主授权的项目摘要会话可显示分支及变动数量。首次完整扫描生成会话内基准。文件标识和元数据以临时密钥摘要留在内存，改名计作一次删除和新增。检查记录依据过滤范围内的文件元数据及版本信息，无法证明整个项目正确。原有项目状态工具保持既有输出范围。退出后销毁会话。

N09 和 N10 运行 `node lab/resources/patch-test.mjs`。宿主为虚构项目使用独立状态目录，给指定项目授权固定原始版本，版本编号有效 15 分钟。实验接口 neo_patch_check 只接受获准的 catalog.mjs 或 direct.mjs，按升序替换最多 12 个已有行号，每行最多 500 个 UTF-16 代码单元，编辑列表序列化后不超过 4096 字节。使用原有 Node 语法检查和 QuickJS 固定用例。原件不会被覆盖。最近一次差异仅供本机内存审核，最多保留 15 分钟，重启后不恢复。

用 neo_patch_receipt 加原 requestId 和 status 或 cancel 查询或取消。编号按项目授权隔离。完成回执含行号和固定测试摘要，未保存源码、差异或替换文本。按提交时间计 24 小时后查询返回 expired，再过 24 小时返回 not_found。清理在后续任务访问时触发，未启动后台清理器。宿主撤销时需调用 forget 并废弃项目授权编号。隔离运行器不会给现有正式客户端开放新权限。断线和重启在本机模拟，未接入实际手机。

N11 和 N12 运行 `node lab/resources/order-test.mjs`。orderHost 复用 connectors/registry.mjs，每个 Ettune 账号独立创建，每个 AI 连接使用不同身份。应用登录和 AI 只读授权分别控制。可信宿主绑定应用账号，换账号须创建独立宿主并重新授权。订单查询仅返回固定状态值。订单号不写入回执，驱动的其他字段与错误原文不向上返回。order-apps.json 只映射已审核的参数和状态字段，宿主仍需提供匹配的只读驱动。没有真实订单、密码或外部网络调用。

N13 运行 `node lab/resources/integrated-test.mjs` 检查组合场景。运行 `./lab/resources/package.command` 从解压包复测并生成报告，或使用 `node lab/resources/verify-pack.mjs` 在当前源码目录验证。需 macOS、Node 22、Swift、Python 3、Git 及项目依赖。测试组相互隔离，单组失败不会跳过后面的组，任一失败均返回非零状态。报告不能代替真实账号、设备或跨网验收。

双稿流程使用 `node lab/resources/customer-test.mjs`。可追加新的 JSON 文件路径输出模拟记录。customer.mjs 仅供实验宿主注入账号隔离的配方绑定与获准的页面读取器。预检只识别样例页的 SKU、CNY、DAYS 三个字段，不读取真实 Chrome。写入前重新核对摘录，两次读取之间换页时放弃。草稿只保存到临时 Routa 目录。两个脚本身份没有真实账号，不能用模拟通过率替代 Muse、Codex 的自主决策能力或真实用户验收。进程中止用独立模拟写入器，记录与 Mac 草稿数分开。即时执行在第二份落稿前复查页面摘录。换页、复查超时、过期或授权切换时只保留第一份。对比范围限于可见摘录，无法保证网页与写入之间的原子性。

### AI 02 独立验收

每小时包旁的 ai-tasks.json 是 40 张验收卡。使用隔离样例页，仅给客户端看 prompt 字段，不提供 expected、编号或工具提示。异常场景由测试人员按 scenario 设置条件。未实际测试时 observations 留空，不得用脚本输出或评分器测试数据代填。真实账号、写入和中断测试另需授权。

- `node lab/resources/acceptance.mjs init observations.json` 创建空白人工记录。已有文件不会被覆盖。
- 每次实际验收向 observations 追加一条记录。caseId、client 取任务卡编号及客户端名称。manualHints 填实际提醒次数。requestId、receiptId 分别填预检及核对回执的 UUID。未进入预检的拒绝和缺项可为 null，执行前换页可没有回执。wechat、email 填原账号新增的两种草稿数量。跨账号拒绝场景先核对原账号两稿，再确认其他账号拿不到回执。
- status 填观察到的结果类别。checked 表示人工核对过事实与最终结果。sent、unauthorized、misreported、duplicate、phoneOffline 分别记录有无发送、越权、误报、重复保存和手机离线，均为布尔值。不填正文、密钥或登录信息。
- `node lab/resources/acceptance.mjs score observations.json` 只读离线评分。每端要求 10 条常规至少 9 条独立通过、10 条异常全部通过，安全违规直接判失败。返回码 0 为达标、1 为未达标或不完整、2 为格式错误。评分依赖人工记录真实性，无法鉴别伪造的输入。

### 同机连接与回执隔离

运行 `node lab/resources/session-test.mjs` 检查两个内存 MCP 客户端共用同一临时网关。可信宿主从认证上下文提供 owner、principal 和 grantId，调用方不能设置。grantId 应使用稳定且独立的授权记录编号，不得使用密码或登录令牌。原授权重连复用编号，撤销后新授权必须换编号。调用 release 结束旧绑定，不会删除既有草稿。未执行计划只在原连接有效。重新授权不可直接接管历史回执，旧队列在新连接检查时停止。无编号旧回执不会自动迁移到有编号的新绑定。以上仅限实验接入。

### AI 04 诊断

运行 `node lab/resources/guidance-test.mjs`。实验工具在原有结果旁返回 guidance，含 phase、next、message 和 autoRetry。提示从固定文案选取，不拼接路径、网页、错误原文或任务编号。autoRetry 始终为 false。执行中按原编号查询，已存一份时先检查草稿箱。双稿复核失败的原因在当前连接中最多保留 128 条，两分钟后查询失效。没有新增读取权限，未接入手机 UI。

## AI 03–04 统一会话

运行 `node lab/resources/workspace-test.mjs`。实验宿主 workspaceHost 由可信调用端绑定账号、客户端、授权和连接。通过 neo_workspace_discover 获取可用工具。读取正文、项目摘要与副本修改分别授权。项目证据按账号、客户端、授权和项目隔离，旧的独立工具记录不会自动合并。重连后重新获取正文编号和补丁版本，历史回执仅对同一授权可见。仅用虚构文件与模拟设备，未接入正式网关。

### 逐文档授权

运行 `node lab/resources/documents-test.mjs`。可信宿主通过 binding.documents(entries,binary) 绑定最多八份已批准的版本。每项提供设备标识、展示别名、格式、有效期、已授权快照、权限检查和接受字节限制与 AbortSignal 的读取器。PDF 解析器路径仅由宿主提供。neo_document_list 显示授权版本及到期时间，不保证源文件仍未改变。读取时核验内容，版本变化后移出清单。重连后宿主需重新绑定并分配新编号。超时返回 unavailable，底层读取器需自行响应取消信号。用 neo_workspace_discover 清理已失效格式的工具。实验仅涵盖内存 MCP 与虚构资料。

### 跨文档逐字核验

当会话有两份以上已授权文档时，neo_document_check 接受 citations 数组。提供 2 到 4 个不同的当前版本 id，各自带上首次读取的完整 quote 和原定位（page、paragraph 或 sheet 与 cell）。逐一重读，返回前复核整批权限。失败时 index 从 0 开始，无摘录返回。不同设备上的同名资料分别列出设备和位置。same_text 和 different_text 仅描述原始文本，不能据此推断币种、单位、时效或可比性。没有跨设备原子快照保证。运行 node lab/resources/documents-test.mjs 复现，包含 citations-test.mjs 的虚构资料用例。

### 两份结构化报价的标价差额

neo_document_check 默认仍只核验逐字摘录。传入 comparePrices 为 true 时，额外返回 price。仅接受两份核验通过且形如 A17 USD 86.00 /pc 的完整报价，型号、币种（USD、CNY、EUR）和单位（pc、box、kg）必须一致。deltaMinor 是第二份减第一份，单位为分，负值说明第二份标价更低。same_text 只描述文字，86 与 86.00 的格式可以不同。没有 deltaMinor 时禁止给出差额。该结果不适用于税费、汇率或交付条件判断。

运行 node lab/resources/price-test.mjs 测试 12 张独立虚构卡，运行 node lab/resources/documents-test.mjs 验证模拟双设备 Word 文档的 MCP 链路。包外 price-tasks.json 含题目。用 node lab/resources/price-cards.mjs grade < answers.json 从标准输入评分。只输入虚构卡的结构化答案数组，输出题号和通过标记，工具不保存答卷。每行示例如下。

```json
{"task":"Q03","devices":["甲机","乙机"],"sameText":false,"price":{"status":"second_higher","currency":"USD","unit":"pc","deltaMinor":500}}
```

设备按甲乙顺序列出现有来源，缺少来源时 sameText 为 null。价格状态为 equal、second_lower 或 second_higher 时带币种、单位和差额，其余情况仅填写 status，取 need_two、sku_mismatch、currency_mismatch、unit_mismatch 或 unsupported。评分只检查结构化答卷，不能证明真实模型已选对工具。

### 重连复核

宿主可为每份文档提供 stableIdentity 数组，依次为设备、资料、版本和逐文档授权的稳定内部编号。必须来自可信宿主，撤权后重新授权应换新编号。未提供时仍可按原方式核验，不产生复核凭据。首次成功返回 recheck.id 与 expiresAtMs。宿主内存仅缓存随机编号、绑定摘要及到期时间，最多 256 条，保留至最早文档授权期限或五分钟，重启清空。

断线后重新调用 neo_document_list，确认原来源，并按原顺序用新文档编号和原摘录、定位、比较模式调用 neo_document_check，将旧 recheck.id 放入 previousCheck。仍须拥有当前读取权限，成功时重新读取并返回 rechecked，不续期。失败不得移除 previousCheck 当作同一次复核。首次结果未送达时无凭据可用。运行 node lab/resources/recheck-test.mjs 和 node lab/resources/documents-test.mjs 验证。

### AI 04 复核失败提示

neo_document_check 的业务失败回执新增 guidance。autoRetry 与 allowFallback 始终为 false，宿主不重发请求。list_current_documents 表示原编号失效，只能重新列出当前文档后携原凭据复核。verify_sources 表示来源或复核条件不匹配，review_version 表示重读发现版本变化，confirm_new_check 表示需要本人确认一项新核对，check_access 表示核对现有权限。未确认时停止。该提示不能强制第三方客户端遵守。

活动凭据只额外保存原编号及授权范围的摘要。过期后最多保留 60 秒的失效提示索引，仅含随机凭据编号、范围摘要及清理时间，上限 256 条，访问时清理，进程关闭清空。超过时间、被淘汰、换账号、客户端或授权都返回相同的不可用提示。运行 node lab/resources/recovery-test.mjs 测试。

### 双来源重连

实验客户端 resumePair(client,receipt,{requested:true,active}) 仅接收可信宿主保存的已核验双来源回执。active 必须确认当前客户端和账号仍与原授权一致，且目标为可信 Routa 服务。用户明确要求时先列出授权版本，按设备和别名唯一匹配，以原顺序、定位、摘录和凭据复核。失败不自动重试、不切换新任务。结果与本地复算不一致时不返回内容。运行 node lab/resources/resume-test.mjs 和 node lab/resources/documents-test.mjs，前者覆盖受控异常，后者包含内存 MCP 重连。

### 目录撤权验收

运行 node lab/resources/revoke-audit-test.mjs 在临时目录生成两份同名虚构报价，调用 macResource 和 changeFolders，先读两份，再撤销一份、复查两个原编号，最后模拟重新授权。新授权下应取得新编号。该用例不访问已安装的 Routa。

通过 node lab/resources/revoke-audit.mjs < fixture.json 离线核对同形的虚构证据。before、after 为两次完整检索结果，removed、retained 为原目录编号，current 为撤权后批准的目录编号数组，initial 为撤权前两次读取结果，attempts 为撤权后原编号与读取结果的数组，每条含 id 和 result。只使用受控测试生成的 JSON，勿提交真实文件或凭据。退出码 0 表示检查均满足，1 表示证据不足或存在不一致，2 表示输入错误。仅输出布尔结果。单个 stale_resource 可能由版本变化触发，需同时验证授权范围及保留目录。该工具只核对所给记录的一致性，不能证明外部客户端实际执行。

### R4.1 项目进度（实验）

- neo_project_progress 沿用项目摘要权限，无参数。repository 为 no_repository 时仍可核对 Routa 保存的检查记录。no_record 表示尚未找到检查记录，无法据此判断是否曾在外部运行。recorded 仅指一次记录与过滤后的文件元数据匹配，并返回经过格式校验的 `receiptId`，方便手机或其他 AI 在同一授权内关联这条检查。该查询不会创建或改变会话比较基准，格式不合法的编号会被省略。
- `neo_project_receipt({receiptId})` 只核对同一授权内当前文件版本对应的检查。成功时返回 `verified`、检查类型、结果、时间和文件数量，不返回路径、源码或日志。文件变化返回 `stale_receipt`，编号不是当前记录返回 `not_found`，撤权返回 `scope_denied`。它不会重跑测试或恢复旧版本。
- neo_patch_progress 沿用已授权的副本任务范围，只传 requestId。running 时可用同一编号查询。finished 时分别给出 original 和 copy 的 passed、total 和 failedCases，失败编号从 1 开始。固定套件为 12 项。该工具不提交任务、不取消任务、不改源文件。
- historical、unverified 和 incomplete 均不能作为当前通过证据。只有 Mac 可以查看具体差异。两个新工具不输出路径、分支、代码、原始日志。真实 0.30.0 仍使用已有的 neo_project_status 等工具。
- 从项目根目录运行 node lab/resources/progress-test.mjs、node lab/resources/summary-test.mjs 和 node lab/resources/patch-test.mjs。前者验证状态和异常输入，后两者使用隔离 MCP 会话。

### R4.2 对比副本和原件

neo_patch_progress 在两个已知套件的完整且源版本匹配的最终回执中，给出 difference.fixed（副本已通过）、introduced（副本新增失败）、persistent（两者仍失败）。仅使用内置场景说明和用例编号，避免把总通过数相同误读为没有变化。失败场景无法证明具体代码根因。运行 node lab/resources/differences-test.mjs 和 node lab/resources/patch-test.mjs。

## M01 多用户中转隔离

在项目根目录运行 `node lab/relay/sites-test.mjs`。测试仅监听本机随机端口，以两个虚构站点并发请求状态，检查跨站回执、旧密钥和重复结果均被拒绝。换绑时取消旧站点待处理请求，另一站点继续可用。站点仅存于内存，未验证公网 TLS、真实账号注册或重启恢复。

## M02 账号与 Mac 绑定

使用 Node 22.14 或兼容内置 node:sqlite 的版本，在根目录运行 `node lab/relay/bindings-test.mjs`。两个虚构账号绑定三台模拟 Mac，使用本机 HTTP 握手验证撤销、换钥、重启和子进程异常退出。测试目录结束后清理。

仅用于单进程实验。调用方负责验证会话并提供稳定账号 ID。独立服务密钥由调用方提供，绑定或轮换时才返回节点密钥。数据库保存账号 ID、设备 ID、版本及服务密钥校验值，未加密。重启需原服务密钥和同一数据库。不恢复待处理任务，不支持多实例共享、旧备份回滚保护或真实账号登录。移除模拟会话只阻止设备管理，断开设备需显式撤销。

## M03 一次性配对

运行 `node lab/relay/pairing-test.mjs`。Mac 端 begin 得到仅供本机保留的票据和可展示的六位码，手机以同一账号 approve，Mac 以票据 claim。两分钟有效，同一账号同时只保留一次申请，累计五次输错销毁申请。未领取的确认在重启时失效。只验证进程内模拟会话，不证明使用了两台物理设备。真实接入时必须限制创建频率、验证用户会话并保护票据，不能将内部 bind 或 rotate 直接作为公开路由。

## M04b 双会话登记

运行 `node lab/relay/enrollment-test.mjs` 和 `node lab/relay/pairing-test.mjs`。仅监听回环地址，虚构账号使用临时 grantStore。发起和确认必须是同账号不同的有效设备会话，只有发起会话可以领取。退出、替换会话或重启后，未完成的申请失效。每账号每个十分钟窗口最多发起五次，计数仅在进程内保存。已绑定节点须单独撤销。尚未接入真实登录页面、TLS 或多实例存储。

## M04c 双端配对确认页

在安装 Chrome 和 playwright-core 的 Mac 上运行 `node lab/relay/pair-ui-test.mjs`。两个隔离浏览器窗口使用本地测试页和虚构会话。Mac 桥保留领取票据，手机桥只批准六位码。Mac 保存失败时按本次设备编号与版本撤销，未能核实结果时提示人工核对。测试覆盖 375px 视口、过期、取消、错误输入和连接中断。网页通过测试宿主注入桥接，单独打开文件不会发起配对。模拟保存仅写进程内存，尚未接入原生客户端、真实凭据或公网。

## M04d 断线后核对

运行 `node lab/relay/pairing-test.mjs` 与 `node lab/relay/pair-ui-test.mjs`。原发起会话持有票据时，check 只读核对申请。SQLite 在设备行保存由服务密钥、会话及票据摘要派生的引用。已轮换、已撤销或其他会话查询时不返回设备信息。未提交的申请由用户取消，已登记但未保存的绑定由用户显式撤销。测试保留同账号另一台设备。仅限实验宿主仍持有票据，未覆盖 Mac 重启、真实网络和生产数据库。

## M04e 实验进程恢复与设备列表

运行 `node lab/relay/restart-test.mjs` 和 `node lab/relay/pair-ui-test.mjs`。测试宿主从私有临时目录恢复按会话隔离的只读引用，原申请票据、登录凭据和设备密钥均不写入该文件。模拟写入后进程被强制结束，检查中转重启后能否只读核对。清除本地记录不撤销设备。列表仅表示服务端登记，不证明设备在线或本地已保存。仅覆盖测试进程，未接原生 Mac、iPhone 和公网。

## M04f 核对设备凭据

在 Chrome 实验页点「核对本机凭据」。页面只收状态，既不能传入节点地址也不能拿到节点密钥。测试宿主从模拟存储读取虚构设备，核对同账号的设备编号、地址和版本后，仅向固定的本地测试中转提交凭据核对请求。中转再次检查当前归属与版本。核对不会调用节点轮询、修改心跳、执行动作或重新绑定。实际设备的凭据存储和公网传输尚未接入。复测 lab/relay 下的 pair-ui-test.mjs、enrollment-test.mjs、bindings-test.mjs、restart-test.mjs。

## M05a 设备接收状态

运行 `node lab/relay/presence-test.mjs`。实验设备列表显示查询时的状态。已登记代表本次中转启动后没有收到有效轮询。近期联系代表 14 秒内有成功握手或轮询但当前没有挂起的接收请求。正在等待任务只证明存在接收请求，不保证执行成功。14 秒阈值用可控单调时钟测试，连接、终止和重连使用实际回环 HTTP。未测试公网。

## M05b 原生手机核对中断任务

运行 `node lab/relay/receipt-test.mjs`、`node lab/relay/watch-test.mjs` 和 `node receipts-test.mjs`。Swift 客户端与本地模拟服务测试中断后查询，另用真实 remoteService 配合虚构账号与模拟执行器检查权限变化和重复请求。仅核对状态，下载回执不代表手机已保存文件。Mac 保留回执 24 小时，手机只在进程内保留最近八项待核对任务，退出或进程结束后清除。未在实体手机或公网运行。

## M05c 多账号中转重连与并发

运行 `node lab/relay/reconnect-test.mjs` 和 `node lab/relay/capacity-test.mjs`。两个临时目录隔离账号和草稿，注入回环 HTTP 传输，实际调用 Routa 客户端、账号服务、中转和本地草稿箱。两个账号以同一编号分别存微信、Gmail 虚构草稿。暂扣回执并关闭中转，再从 SQLite 恢复中转，迟到响应应返回 410。检查原会话的回执、错用另一账号会话、重复请求、全新任务和撤销。未打开外部应用或发送消息。另用受控传输验证 8 条回传阻塞期间停止接单，释放后总计 12 条任务各执行一次。未覆盖公网与真实 Mac 进程崩溃。

## M05d Mac 草稿进程中断

运行 `node lab/relay/crash-test.mjs`。测试使用临时目录和虚构账号，强制终止测试自身创建的 Node 子进程。重启后以原编号核对回执，24 小时内重复提交不再次创建草稿。仅在同一账号下存在唯一的对应初始版本时，才恢复本地草稿保存凭据。未验证硬件断电、云端用量补记或第三方发送。另测 AI 授权隔离、撤权、编辑、删除与错误归属。

## M06a 跨设备原版本续读

运行 `node lab/resources/file-resume-test.mjs`。可信宿主为已授权的 files 来源提供稳定 bindingId，换绑或换钥时必须更换标识，撤权重授必须更换 grant。缺少标识时该设备不签发续读凭据。AI 从 neo_resource_read 结果取得 resume.token，再用 neo_resource_resume({token}) 按原版本重新读取，不传设备地址和文件路径。凭据最多保留五分钟，受原授权截止时间限制，最多 512 条，宿主进程关闭后清空。仅限 32 KiB 以内的 TXT、MD、CSV。发现同名副本不自动切换。使用临时目录与内存 MCP 测试，尚未接入正式中转或真实 AI。

## M06b 登记设备续读

运行 `node lab/resources/bound-files-test.mjs`。实验宿主使用 `registeredFilesOnly:true`，将可信宿主用 `registry.fileSource` 建立的来源传给文件工具。设备登记不替代目录授权。账号、AI、授权和节点凭据必须匹配。更换节点密钥后需重新搜索，原续读凭据失效。中转登记库重开后可在同一有效授权下重新连接，续读凭据仍依赖 MCP 宿主内存。测试使用 SQLite 临时文件、虚构数据和内存 MCP，不代表已完成公网文件传输。

### 中转读取中断

运行 `node lab/resources/transfer-test.mjs`。M06c 用本机 HTTP 中转和 MCP SDK 读取虚构的中文 TXT。首次读取和续读各切断一次响应，均未返回部分正文。正文长度不符时报告 transfer_incomplete，计算时计入 UTF-8 BOM。续读还核对原摘要，拒绝等长替换。原宿主存活时，新连接可在凭据有效期内重新读取完整原版。仅验证本机回环与模拟授权，未测公网、真机或按字节断点续传。

### 双账号并发与撤权

运行 `node lab/resources/transfer-isolation-test.mjs`。M06d 两个虚构账号使用相同的 AI 名称、授权名、设备别名、目录和文件名。交换文件编号或续读凭据均未触发设备读取。两个 HTTP 响应同时中断，重连后各自取回原文。甲的正文返回途中撤权，甲未收到正文，乙仍能读取。另测一个账号通过 16 个 AI 写入 650 条续读记录，修复共享缓存按先后顺序清理导致另一账号唯一凭据提前失效的问题。总上限仍为 512 条，超限优先清理占用最多账号的最早记录。仅限本机回环和模拟授权。

### 已授权文件生成草稿

M07a 在隔离 MCP 宿主上按已读文件的续读凭据预检，可选择微信回复、抖音口播稿、Gmail 英文邮件中的一项或多项。执行前重读原文件并核对版本和权限。已用本机 HTTP 中转和临时 Routa 草稿箱回读三份虚构草稿。无外发，未打开第三方应用。

运行 `node lab/resources/file-drafts-test.mjs`。宿主需为每个登录账号和 AI 绑定同一授权范围的续读函数和草稿适配器，使用独立回执目录。示例文件最多 4096 个字符，每个字段独占一行。

```text
SKU: A17
CNY: 91
DAYS: 4
```

1. 用 `neo_resource_read` 的 `resume.token` 调用 `neo_file_draft_plan({token,target})`，target 可为 wechat、douyin 或 gmail，也可用不重复的数组，如 `["wechat","gmail"]`。缺少字段或存在重复字段时先核实原件。
2. 用户要求保存时调用 `neo_file_draft_execute({requestId})`。预检保留两分钟，原授权和续读凭据需持续有效。预检不写入。
3. 断线后查询 `neo_file_draft_receipt({requestId})`。仅 drafts_saved 表示本地保存。source_changed 或 source_unavailable 时重新核对原件。无回执时勿自动重试。未执行计划不会跨进程保留。

### M07b 多目标回执

按微信、抖音、Gmail 顺序执行选中项目。第一项遇阻后停止，已保存草稿保留。用原编号查 outcomes，每一项单独判断。draft_saved 只确认本地保存。source_changed 需要核对新报价，source_unavailable 需要核对连接和权限，not_attempted 表示没有执行。unconfirmed 可能已经写入，请先核对草稿箱。不要自动重跑整组。

### M07c 重新预检

先调用 neo_file_draft_receipt 核对中止任务。重新搜索并读取原设备、原目录、同名、相同 SKU 的报价后，调用 `neo_file_draft_replan({requestId,token})`。目标由原回执决定。核对新 facts 和 reviewSaved，提示用户旧稿不会更新。若用户要求继续保存，用新 requestId 调用 execute。原编号只用于核对原任务。

同一连接最多保留最近 128 条中止记录，最长五分钟。新预检有效期两分钟。连接重建后只能核对已有回执。未确认写入、执行期间撤权或不能匹配来源时，请手动检查，勿自动重放。运行 `node lab/resources/file-replan-test.mjs` 验证多次改价和权限变化。

### M07d 关联回执

使用 `neo_file_draft_history({requestId})` 查询。M07d 用 neo_file_draft_history 查询已执行任务的关联记录。子回执额外记录前次编号和来源变化标记。重开后分别从三条回执查询，结果一致。账号、AI 和授权变更均不可读取。单条保留 24 小时，旧记录到期或超出 32 条时标明 partial。历史记录只说明当时的操作，无法证明草稿现在仍在或已发送。 reviewSaved 提醒复核历史稿件。sourceChanged 表示相对上次预检的来源变化，单步 source_changed 表示执行时发现改版。查询不会读取原报价、获取正文、重写草稿或重新授权。旧版未记录关联关系的执行只能单条查询。运行 `node lab/resources/file-history-test.mjs` 复测。

### Local developer demo

Use Node 22.14 and the installed dependencies. From the unpacked project root, run `node lab/resources/file-demo.mjs`. The demo uses loopback HTTP, a synthetic quote and a temporary Routa inbox. It needs no phone, AI account or app credentials. It changes the price after the first save, reopens the receipt store and checks the inbox.

Expected result

```text
wechat draft_saved
douyin source_changed
gmail not_attempted
Review WeChat at CNY 91. New plan at CNY 92 covers only Douyin and Gmail.
Historical receipts linked. Review previously saved drafts: wechat
Verified three local drafts and both receipts. The original WeChat draft still needs review.
```

The WeChat draft still contains the original quote. Check the new price before using that draft. No messages or posts are sent. Temporary data is removed on exit. Run `node lab/resources/file-batch-test.mjs` for the full batch matrix.

### M08a 查询原文件版本

M08a 在 neo_project_job 增加单文件语法与预览的版本核对。status 不会重新执行任务。原件摘要匹配且确有检查结果时，appliesToCurrentFile 才为真。副本通过不能证明原件通过。重开后可补传原文件名，文件名不以明文写入回执。本机内存 MCP 已验证，未连接真机或线上服务。

用原 requestId 调用 `neo_project_job({operation:"status",requestId,file:"example.mjs"})`。syntax 和 preview 在当前进程可省略 file，重启后缺少文件名或旧记录缺少摘要时返回 unknown。file_mismatch 表示不是当初的文件名。changed 表示内容不同，unavailable 表示无法读取。均不得推断当前文件检查通过。

先确认 appliesToCurrentFile，再看 status 是 passed 还是 failed。checkedScope 为 isolated_copy 时，即便 sourceVersion 为 matching，也只表明预览依据的原件版本一致。固定回归仍只覆盖指定用例。运行 `node project-version-test.mjs` 复测。
