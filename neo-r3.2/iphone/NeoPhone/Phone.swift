import SwiftUI

#if os(iOS)
  import VisionKit
  import WebKit
#endif

@MainActor final class Phone: ObservableObject {
  @Published var state: Reply?
  @Published var message = ""
  @Published var busy = false
  @Published private(set) var watches: [ReceiptWatch] = []
  private func rememberWatch(_ watch: ReceiptWatch) {
    watches = Array(([watch] + watches.filter { $0.id != watch.id }).prefix(8))
    message = watch.label + " · 回执中断，请核对原任务，勿重复执行。"
  }
  func checkReceipt(_ watch: ReceiptWatch) async {
    guard !busy, state != nil, watches.contains(watch) else { return }
    busy = true
    generation += 1
    defer { busy = false }
    do {
      let reply = try await api.check(watch)
      guard watches.contains(watch) else { return }
      if reply.status == "login" { clear(); message = receipt("login"); return }
      let result = watch.result(reply)
      message = watch.label + " · " + result.message
      if result.resolved { watches.removeAll { $0.id == watch.id } }
    } catch { message = "未能核对回执，恢复网络后可再次查询。未重发指令。" }
  }
  @Published var appStates: [String: String] = [:]
  @Published var checkedAt: Date?
  func inspect() async {
    guard online && !busy else { return }
    generation += 1
    busy = true
    defer { busy = false }
    do {
      let result = try await api.post("state", ["inspect": true])
      accept(result)
      guard let rows = result.appStates else {
        message = "未取得应用状态"
        return
      }
      appStates = Dictionary(rows.map { ($0.target, $0.state) }, uniquingKeysWith: { a, _ in a })
      checkedAt = Date()
    } catch { message = "未取得状态，请检查连接。" }
  }
  @Published var online = false
  @Published var listening = false
  @Published var excerpt = ""
  @Published var picture: Data?
  private var privacyEpoch = 0
  func erase() {
    privacyEpoch += 1
    picture = nil
    excerpt = ""
  }
  func control(_ command: PersonalCommand) async {
    guard !busy, online, let state else { return }
    busy = true
    generation += 1
    erase()
    let epoch = privacyEpoch
    message = "正在等待 Mac…"
    defer { busy = false }
    do {
      let r = try await api.control(command, state: state)
      guard epoch == privacyEpoch else {
        message = "已隐藏结果，请在动态中核对"
        return
      }
      message = receipt(r.status)
      if r.status == "login" {
        clear()
        return
      }
      guard r.ok else { return }
      if let level = r.level, let mute = r.muted {
        message = "Mac 音量 \(level)% · " + (mute ? "已静音" : "未静音")
      }
      if let image = r.image { picture = Data(base64Encoded: image) }
      if let lines = r.items {
        excerpt = lines.map { $0.label }.joined(separator: "\n")
        message += " · \(lines.count) 条"
      }
      if let text = r.text { excerpt = text }
      Task { [weak self] in
        try? await Task.sleep(for: .seconds(60))
        if self?.privacyEpoch == epoch { self?.erase() }
      }
    } catch let watch as ReceiptWatch { rememberWatch(watch) } catch GatewayError.denied { message = "请检查 Mac 网关的个人权限和目标应用。" } catch GatewayError.invalid {
      message = "请检查指令参数。"
    } catch { message = "未收到回执，请先核对 Mac，避免重复执行。" }
  }
  func exchange(_ command: PersonalCommand) async throws -> Reply {
    guard command.tool == "files", !busy, online, let state else { throw GatewayError.denied }
    busy = true
    generation += 1
    let epoch = privacyEpoch
    defer { busy = false }
    let result: Reply
    do { result = try await api.control(command, state: state) }
    catch let watch as ReceiptWatch { rememberWatch(watch); throw watch }
    if result.status == "login" { clear() }
    guard epoch == privacyEpoch, online else { throw GatewayError.denied }
    return result
  }
  fileprivate var api = Gateway()
  @Published var draftTab: String?
  func startDrafts() {
    guard online, !busy, !isDemo, !listening, previewTab == nil, draftTab == nil else { return }
    draftTab = UUID().uuidString.lowercased()
  }
  func stopDrafts() {
    guard let tab = draftTab else { return }
    draftTab = nil
    let current = api
    Task { _ = try? await current.post("state", ["draftInbox": ["tab": tab, "action": "stop"]]) }
  }
  @Published var previewTab: String?
  func startPreview() {
    guard online, !busy, !isDemo, previewTab == nil else { return }
    previewTab = UUID().uuidString.lowercased()
  }
  func previewRequest(tab: String, action: String, id: String = "") async throws -> PreviewSession? {
    guard previewTab == tab else { throw CancellationError() }
    let body: [String: Any] = ["tab": tab, "action": action, "id": id,
                              "mode": "github-preview-v1", "muse": true]
    let result = try await api.post("state", ["mobile": body])
    guard previewTab == tab, result.ok else { throw GatewayError.denied }
    return result.mobile
  }
  func stopPreview(reason: String = "receiver_stopped") {
    guard let tab = previewTab else { return }
    previewTab = nil
    let current = api
    Task { _ = try? await current.post("state", ["mobile": ["tab": tab, "action": "stop", "reason": reason]]) }
  }
  #if DEBUG && targetEnvironment(simulator)
    func testPreview() async {
      api = Gateway(origin: URL(string: "http://127.0.0.1:28750")!)
      await login(["user":"testmac", "password":"neo-local-test-password"])
      if ProcessInfo.processInfo.arguments.contains("-NeoDraftTest") {
        do {
          let body = "客户报价 · 测试 🧾"
          let txt = try DraftExport.make(body, "txt")
          precondition(String(data: txt, encoding: .utf8) == body)
          let pdf = try DraftExport.make(String(repeating: body + "\n", count: 65), "pdf")
          let doc = CGPDFDocument(CGDataProvider(data: pdf as CFData)!)
          precondition((doc?.numberOfPages ?? 0) >= 2)
          let png = try DraftExport.make(body, "png")
          precondition(UIImage(data: png)?.size.width == 1190)
          for invalid in ["附件：../报价.pdf", "附件：隐藏.command", "附件：a.pdf\n附件：b.pdf", "附件：.a.txt", "附件：a\u{202e}.png"] {
            precondition(DraftExport.attachment(invalid) == nil)
          }
          for (name, data) in [("报价.pdf", pdf), ("样品.png", png), ("说明.txt", txt)] {
            precondition(DraftExport.attachment("取文件\n附件：" + name) == name)
            let upload = try await exchange(.upload(name, data))
            precondition(upload.ok)
            let reply = try await exchange(.download(name))
            precondition(reply.status == "downloaded" && reply.data == data.base64EncodedString())
          }
          startDrafts()
        } catch { assertionFailure("Draft export test failed") }
      } else { startPreview() }
    }
  #endif
  #if DEBUG && targetEnvironment(simulator)
    func preview() {
      guard !busy, state == nil, let data = try? Gateway.demoState() else { return }
      api.demo = true
      accept(data)
    }
  #endif
  var isDemo: Bool {
    #if DEBUG && targetEnvironment(simulator)
      return api.demo
    #else
      return false
    #endif
  }
  private var generation = 0
  private var polling = false
  func accept(_ reply: Reply) {
    if reply.ok, let discovery = reply.discovery {
      if state?.phoneAllow != reply.phoneAllow || !discovery.ok { erase() }
      state = reply
      online = discovery.ok
      listening = discovery.remoteReceiver == true
    } else {
      online = false
      message = receipt(reply.status)
      if reply.status == "login" { clear() }
    }
  }
  func clear() {
    watches.removeAll()
    DeviceLogin.forget()
    stopDrafts()
    stopPreview()
    generation += 1
    erase()
    state = nil
    appStates = [:]
    checkedAt = nil
    excerpt = ""
    online = false
    listening = false
    api = Gateway()
  }
  func restoreLogin() async {
    guard state == nil, !busy, api.restoreDevice() else { return }
    busy = true
    defer { busy = false }
    do { accept(try await api.post("state")) }
    catch { message = "暂时无法恢复登录，请检查网络和 Mac 后重试。" }
  }
  func login(_ body: [String: String], remember: Bool = false) async {
    guard !busy else { return }
    busy = true
    defer { busy = false }
    do {
      var input: [String:Any] = body
      input["remember"] = remember
      let result = try await api.post("login", input)
      guard result.ok else {
        message = receipt(result.status)
        return
      }
      DeviceLogin.forget()
      let saved = remember && result.remembered == true && api.saveDevice()
      message = remember && !saved ? "本次仅临时登录，未保存到钥匙串。" : ""
      accept(try await api.post("state"))
    } catch { message = "登录连接中断，请检查网络和 Mac。" }
  }
  func logout() async {
    guard !busy else { return }
    busy = true
    let old = api
    clear()
    message = ""
    do { _ = try await old.post("logout") } catch { message = "本机已退出，未确认服务器会话是否结束。" }
    busy = false
  }
  func refresh(listen: Bool? = nil, dismiss: String? = nil) async {
    guard state != nil, !busy else { return }
    let manual = listen != nil || dismiss != nil
    if manual {
      busy = true
      generation += 1
    } else {
      guard !polling else { return }
      polling = true
    }
    defer { if manual { busy = false } else { polling = false } }
    let key = generation
    var input: [String: Any] = [:]
    if let listen { input["listen"] = listen } else if listening { input["listen"] = true }
    if let dismiss { input["dismiss"] = dismiss }
    do {
      let reply = try await api.post("state", input)
      if generation == key { accept(reply) }
    } catch { if key == generation && !Task.isCancelled { online = false } }
  }
  /// Apply the user's explicit one-time "all Neo access" choice to this
  /// authenticated remote device. Native system prompts remain system-owned.
  func grantAll() async {
    guard !busy, state != nil else { return }
    busy = true
    generation += 1
    defer { busy = false }
    do {
      let reply = try await api.post("state", ["grantAll": true, "confirm": true])
      accept(reply)
      message = reply.ok
        ? "已启用 Neo 的全部可用权限。系统级权限仍需按提示确认。"
        : receipt(reply.status)
    } catch { message = "一键授权未完成，请保持 Mac 在线后重试。" }
  }
  func perform(_ action: String, _ target: String, _ text: String = "") async {
    guard !busy, online, let d = state?.discovery else { return }
    busy = true
    generation += 1
    erase()
    let epoch = privacyEpoch
    let start = Date()
    checkedAt = nil
    appStates = [:]
    message = "正在请求 Mac · " + target
    do {
      let reply = try await api.invoke(action, target, text, using: d)
      message = target + " · " + receipt(reply.status, reply.launch)
      if let count = reply.characters { message += " · " + String(count) + " 字符" }
      message += String(format: " · %.1f 秒", Date().timeIntervalSince(start))
      if epoch == privacyEpoch { excerpt = reply.untrustedPageText ?? reply.pageTitle ?? "" }
      if reply.status == "login" { clear() }
    } catch let watch as ReceiptWatch { rememberWatch(watch) } catch GatewayError.denied { message = "当前操作不可用" } catch GatewayError.invalid {
      message = "请检查输入内容与长度"
    } catch { message = "未收到回执，请先检查 Mac，避免重复执行。" }
    busy = false
    await refresh()
  }
}

@main struct NeoPhoneApp: App {
  var body: some Scene { WindowGroup { Dashboard() } }
}

struct Dashboard: View {
  @StateObject private var phone = Phone()
  @Environment(\.scenePhase) var phase
  @AppStorage("neo_all_access_onboarded") private var allAccessOnboarded = false
  @State private var user = ""
  @State private var password = ""
  @State private var remember = true
  @State private var page: WorkspacePage?
  @State private var scan = false
  @State private var showAllAccess = false
  let green = Color(red: 0.025, green: 0.45, blue: 0.34)
  var body: some View {
    Group {
      if let state = phone.state, let d = state.discovery {
        #if os(iOS)
        if let tab = phone.draftTab {
          DraftInboxView(phone: phone, tab: tab).id(tab)
        } else if let tab = phone.previewTab {
          GitHubPreview(phone: phone, tab: tab).id(tab)
        } else { home(state, d) }
        #else
        home(state, d)
        #endif
      } else { signIn }
    }.tint(green).disabled(phone.busy && phone.previewTab == nil)
      .onChange(of: phone.state == nil) { _, empty in if empty { page = nil } }
      .onChange(of: phone.state != nil) { _, connected in
        if connected && !allAccessOnboarded { showAllAccess = true }
      }
      .sheet(isPresented: $showAllAccess) {
        AllAccessOnboarding(phone: phone) {
          allAccessOnboarded = true
          showAllAccess = false
        }
      }
      .task(id: phase) {
        guard phase == .active else {
          phone.stopDrafts()
          phone.stopPreview(reason: "left_foreground")
          phone.erase()
          return
        }
        #if DEBUG && targetEnvironment(simulator)
          if ProcessInfo.processInfo.arguments.contains("-NeoLocalPreviewTest") && phone.state == nil {
            await phone.testPreview()
          } else if ProcessInfo.processInfo.arguments.contains("-NeoDemo") && phone.state == nil {
            phone.preview()
          }
        #endif
        if phone.state == nil { await phone.restoreLogin() }
        while !Task.isCancelled {
          if phone.previewTab == nil && phone.draftTab == nil { await phone.refresh() }
          do { try await Task.sleep(for: .seconds(5)) } catch { return }
        }
      }
      #if os(iOS)
        .sheet(isPresented: $scan) {
          Scanner { text in
            scan = false
            guard let ticket = Gateway.loginTicket(text) else {
              phone.message = "请扫描 Neo 的一次性登录码"
              return
            }
            Task { await phone.login(["ticket": ticket], remember: remember) }
          }
        }
      #endif
  }
  func home(_ state: Reply, _ d: Discovery) -> some View {
        ChatHome(phone: phone, discovery: d, page: $page)
          .sheet(item: $page) { section in
            NavigationStack {
              ScrollViewReader { proxy in
                List {
                  Color.clear.frame(height: 0).id("top").listRowBackground(Color.clear)
                  switch section {
                  case .apps:
                    feedback
                    AppDirectory(phone: phone, discovery: d, proxy: proxy)
                  case .log:
                    feedback
                    if state.activity?.isEmpty != false { Text("还没有远程操作记录") }
                    if let events = state.activity, !events.isEmpty {
                      Section("最近操作") {
                        ForEach(events.indices, id: \.self) { i in
                          let event = events[i]
                          VStack(alignment: .leading) {
                            Text(event.source + " · " + event.target).bold()
                            HStack {
                              Text(receipt(event.status, event.launch))
                              Spacer()
                              Text(Date(timeIntervalSince1970: event.at / 1000), style: .time)
                            }.font(.caption).foregroundStyle(.secondary)
                          }
                        }
                      }
                    }
                  case .devices:
                    Section {
                      HStack {
                        Image(systemName: "desktopcomputer").font(.title)
                        VStack(alignment: .leading) {
                          Text(phone.online ? "Mac 在线" : "Mac 不可用").font(.headline)
                          if let quota = state.usage {
                            Text("本月已用 \(quota.used) / \(quota.limit) 次").font(.caption)
                          }
                        }
                        Spacer()
                        Button("退出 Ettune") { Task { await phone.logout() } }.buttonStyle(.borderless)
                      }
                    }
                    #if os(iOS)
                    if d.routes?.contains(where: { $0.action == "phone.open" }) == true && !phone.isDemo {
                      Section("GitHub 自动预览") {
                        Text("仅接收 Mac 和已授权 Muse 的 GitHub 首页。保持前台，最长 10 分钟。离开即停止。仅回传加载状态。").font(.caption)
                        Button("开启自动预览") { page = nil; phone.startPreview() }
                          .disabled(!phone.online)
                      }
                    }
                    #endif
                    inbox(state)
                    permissions(state)
                    if let agents = state.agents {
                      Section("AI 授权") {
                        if agents.isEmpty { Text("当前无授权") }
                        ForEach(agents.indices, id: \.self) { i in
                          let agent = agents[i]
                          LabeledContent(
                            URL(string: agent.callback)?.host ?? "客户端",
                            value: agent.allow.isEmpty ? "只读" : "\(agent.allow.count) 类操作")
                        }
                      }
                    }
                  }
                }
                .onChange(of: phone.message) { _, _ in
                  if section == .apps { proxy.scrollTo("top", anchor: .top) }
                }
                .refreshable { await phone.refresh() }
                .navigationTitle(
                  phone.isDemo
                    ? "演示 · " + section.rawValue : (section.rawValue))
              }
              .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("完成") { page = nil } }
              }
            }.tint(green)
          }
  }
  var signIn: some View {
    NavigationStack {
      List {
        Section {
          Label("Neo · 人类使用端", systemImage: "person.crop.circle.fill")
            .font(.title2.bold()).foregroundStyle(green)
          Text("用手机一句话操作 Mac，取回文件，查看任务结果。")
            .font(.body)
        }
        Section("连接我的 Mac") {
          if DeviceLogin.load() != nil {
            Button {
              Task { await phone.restoreLogin() }
            } label: {
              Label("继续使用已连接账号", systemImage: "arrow.right.circle.fill")
                .font(.headline)
            }
          }
          #if os(iOS)
            if DataScannerViewController.isSupported && DataScannerViewController.isAvailable {
              Button {
                remember = true
                scan = true
              } label: {
                Label("扫描 Mac 登录码", systemImage: "qrcode.viewfinder")
                  .font(.headline)
              }
            }
          #endif
          Text("首次扫描后会保持登录，以后打开 Neo 直接进入控制台。")
            .font(.footnote).foregroundStyle(.secondary)
        }
        Section {
          DisclosureGroup("无法扫码？使用密码登录") {
            TextField("Neo 用户名", text: $user)
              .textContentType(.username).autocorrectionDisabled()
            SecureField("密码", text: $password).textContentType(.password)
            Button("登录并保持连接") {
              let credentials = ["user": user, "password": password]
              password = ""
              Task { await phone.login(credentials, remember: true) }
            }.disabled(user.isEmpty || password.isEmpty)
          }
        } footer: {
          Text("AI 客户端在 Mac 的 Neo 网关中接入。这个 App 只给你本人控制设备和查看回执。")
        }
        #if DEBUG && targetEnvironment(simulator)
          Button("体验演示 · 不连接真实设备") { phone.preview() }
        #endif
        feedback
      }.navigationTitle("Neo")
    }
  }
  private struct AllAccessOnboarding: View {
    @ObservedObject var phone: Phone
    let complete: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var applying = false
    private let mint = Color(red: 0.05, green: 0.55, blue: 0.43)

    var body: some View {
      NavigationStack {
        VStack(alignment: .leading, spacing: 18) {
          Image(systemName: "lock.open.rotation")
            .font(.system(size: 42, weight: .medium)).foregroundStyle(mint)
          Text("一次连接，全部可用")
            .font(.system(size: 30, weight: .bold, design: .rounded))
          Text("Neo 会为这台已登录的手机启用当前支持的文件、设备、应用和 AI 操作范围。以后不再逐项勾选。")
            .font(.body).foregroundStyle(.secondary)
          VStack(alignment: .leading, spacing: 10) {
            Label("只影响你当前登录的 Neo 设备", systemImage: "person.crop.circle")
            Label("权限保存在账号中，直到你主动退出或撤销", systemImage: "checkmark.shield")
            Label("macOS / iOS 系统级弹窗仍需按系统提示确认", systemImage: "gearshape")
          }.font(.subheadline)
          Spacer()
          Button {
            applying = true
            Task {
              await phone.grantAll()
              applying = false
              if phone.state != nil { complete() }
            }
          } label: {
            HStack {
              if applying { ProgressView().tint(.white) }
              Text(applying ? "正在连接…" : "全部授权并连接")
            }.frame(maxWidth: .infinity).padding(.vertical, 15)
          }.buttonStyle(.borderedProminent).tint(mint).disabled(applying || !phone.online)
          Button("稍后在高级设置中处理") { complete() }
            .frame(maxWidth: .infinity).buttonStyle(.plain).foregroundStyle(.secondary)
        }.padding(24)
        .navigationTitle("Neo 首次设置")
      }
    }
  }

  @ViewBuilder func permissions(_ state: Reply) -> some View {
    Section {
      DisclosureGroup("高级设置") {
        let names = [
          "files": "文件", "windows": "窗口", "volume": "音量", "clipboard": "剪贴板", "screen": "截图",
          "wechat": "微信",
        ]
        if (state.phoneAllow ?? []).isEmpty { Text("未开启") }
        else { Text((state.phoneAllow ?? []).compactMap { names[$0] }.joined(separator: "、")) }
        Text("这些权限与 AI 分开管理。系统级权限仍由 macOS / iOS 的系统提示控制。")
          .font(.caption)
      }
    }
  }
  @ViewBuilder var feedback: some View {
    if !phone.message.isEmpty {
      Section("执行回执") {
        Text(phone.message).font(.headline)
        if !phone.excerpt.isEmpty { Text(phone.excerpt).textSelection(.enabled) }
      }
    }
  }
  @ViewBuilder func inbox(_ state: Reply) -> some View {
    if state.discovery?.routes?.contains(where: {
      ["phone.open", "muse.draft"].contains($0.action)
    }) == true {
      Section("手机接收") {
        Toggle(
          "接收手动链接与草稿",
          isOn: Binding(
            get: { phone.listening }, set: { flag in Task { await phone.refresh(listen: flag) } }))
        if phone.listening { Text("保持 Neo 在前台。打开链接后请返回 Neo 查看新任务。").font(.caption) }
        if phone.online, let card = state.card, let url = card.url {
          if let draft = card.draft { Text(draft).textSelection(.enabled) }
          Link("打开 " + card.target, destination: url)
          Button("移除任务") { Task { await phone.refresh(dismiss: card.id) } }
        }
      }
    }
  }
}

#if os(iOS)
private struct GitHubPreview: View {
  @ObservedObject var phone: Phone
  let tab: String
  @State private var title = "正在连接 Mac…"
  @State private var current: String?
  @State private var result: String?
  @State private var source = ""
  @State private var finished = false
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack {
        Label("GitHub 自动预览", systemImage: "globe").font(.headline)
        Spacer()
        Button(finished ? "返回" : "停止") { phone.stopPreview(reason: "stop_button") }.buttonStyle(.bordered)
      }
      Text(title).font(.subheadline).accessibilityIdentifier("previewStatus")
      if !finished {
        Text("请在电脑上操作 Muse。离开此页面会停止接收，请等到显示「已回传」。")
          .font(.caption).foregroundStyle(.secondary)
      }
      if let key = current {
        Text(source + " · github.com · " + String(key.prefix(6))).font(.caption).foregroundStyle(.secondary)
        if result != "load_failed" {
          GitHubPage { success in
            guard key == current, result == nil, phone.previewTab == tab else { return }
            result = success ? "loaded" : "load_failed"
            title = success ? "已加载，正在回传结果…" : "加载失败，正在回传结果…"
          }.id(key).allowsHitTesting(false).clipShape(RoundedRectangle(cornerRadius: 16))
        }
      } else if !finished {
        Spacer()
        ContentUnavailableView("等待任务", systemImage: "iphone.radiowaves.left.and.right",
          description: Text("保持前台，Mac 或 Muse 发来的 GitHub 首页会自动显示在这里。"))
      }
      Spacer(minLength: 0)
    }.padding().task { await receive() }
  }

  @MainActor func receive() async {
    var action = "start"
    var id = ""
    var attempted = Set<String>()
    defer { finished = true }
    do {
      while !Task.isCancelled && phone.previewTab == tab {
        let session = try await phone.previewRequest(tab: tab, action: action, id: id)
        try Task.checkCancellation()
        guard session?.autoGitHub == true else {
          title = session?.busy == true ? "已有页面正在接收，请先停止网页接收。" : "接收已结束，请返回重新开启。"
          current = nil
          return
        }
        action = "pulse"
        if let job = session?.task {
          id = job.id
          switch job.status {
          case "queued" where job.valid && !attempted.contains(id):
            action = "load"
            continue
          case "loading" where job.valid:
            if attempted.insert(id).inserted {
              result = nil
              current = id
              source = job.source
              title = "正在加载 GitHub 首页…"
            }
            // Send a completed result before the next heartbeat. Keep one request in flight.
            for _ in 0..<20 {
              if result != nil { break }
              try await Task.sleep(for: .milliseconds(100))
            }
            if let result, current == id { action = result }
            continue
          case "loaded": title = "网页已加载 · 已回传 · 继续接收中"
          case "load_failed": title = "网页加载失败 · 已回传，请检查手机网络"
          default:
            current = nil
            title = "任务已取消、已过期或不受支持"
          }
        } else { title = "已开启 · 仅限 GitHub 首页 · 最长 10 分钟" }
        try await Task.sleep(for: .seconds(2))
      }
    } catch {
      current = nil
      title = "连接中断，未确认结果。请返回后重试。"
    }
  }
}

private struct GitHubPage: UIViewRepresentable {
  let report: (Bool) -> Void
  func makeCoordinator() -> Monitor { Monitor(report) }
  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.preferences.javaScriptCanOpenWindowsAutomatically = false
    let view = WKWebView(frame: .zero, configuration: config)
    view.navigationDelegate = context.coordinator
    view.allowsLinkPreview = false
    view.load(URLRequest(url: Monitor.home, timeoutInterval: 25))
    DispatchQueue.main.asyncAfter(deadline: .now() + 55) { [weak monitor = context.coordinator] in
      monitor?.report(false)
    }
    return view
  }
  func updateUIView(_ view: WKWebView, context: Context) {}
  static func dismantleUIView(_ view: WKWebView, coordinator: Monitor) {
    view.navigationDelegate = nil
    view.stopLoading()
  }
  @MainActor final class Monitor: NSObject, WKNavigationDelegate {
    static let home = URL(string: "https://github.com/")!
    let report: (Bool) -> Void
    var validResponse = false
    init(_ report: @escaping (Bool) -> Void) { self.report = report }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
      let allowed = action.targetFrame?.isMainFrame == true && action.request.url == Self.home
        && action.navigationType == .other && action.request.httpMethod == "GET"
      decisionHandler(allowed ? .allow : .cancel)
      if !allowed && action.targetFrame?.isMainFrame == true { report(false) }
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
      validResponse = response.isForMainFrame && response.response.url == Self.home &&
        (response.response as? HTTPURLResponse)?.statusCode == 200 && response.response.mimeType == "text/html"
      decisionHandler(validResponse ? .allow : .cancel)
      if !validResponse { report(false) }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
      guard validResponse && webView.url == Self.home else { report(false); return }
      confirmContent(webView, retries: 12)
    }
    private func confirmContent(_ webView: WKWebView, retries: Int) {
      let check = """
      (() => {
        const heading = document.querySelector('main h1, main h2, [role="main"] h1');
        return !!heading && heading.innerText.trim().length > 0 && heading.getBoundingClientRect().height > 0
          && getComputedStyle(heading).visibility !== 'hidden' && Number(getComputedStyle(heading).opacity) > 0;
      })()
      """
      webView.evaluateJavaScript(check, in: nil, in: .defaultClient) { [weak self, weak webView] outcome in
        guard let self, let webView, webView.url == Self.home else { return }
        if case .success(let value) = outcome, value as? Bool == true { self.report(true); return }
        if retries == 0 { self.report(false); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self, weak webView] in
          if let webView { self?.confirmContent(webView, retries: retries - 1) }
        }
      }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { report(false) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { report(false) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { report(false) }
  }
}
#endif

#if os(iOS)
private struct DraftInboxView: View {
  @ObservedObject var phone: Phone
  let tab: String
  @State private var card: TaskCard?
  @State private var dismissal: String?
  @State private var copied = false
  @State private var notice = "正在连接…"
  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      HStack {
        Label("Muse 草稿", systemImage: "tray").font(.headline)
        Spacer()
        Button("返回") { phone.stopDrafts() }.buttonStyle(.bordered)
      }
      Text(notice).font(.subheadline).foregroundStyle(.secondary)
      if let card, let text = card.draft {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in
          if ctx.date.timeIntervalSince1970 * 1000 < card.until {
            VStack(alignment: .leading, spacing: 14) {
              ScrollView {
                Text(verbatim: text).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
              }.padding().background(.quaternary, in: RoundedRectangle(cornerRadius: 18))
              HStack {
                Button(copied ? "已复制" : "复制", systemImage: "doc.on.doc") {
                  UIPasteboard.general.string = text
                  copied = true
                }.buttonStyle(.borderedProminent)
                ShareLink(item: text)
                Spacer()
                Button("移除") { dismissal = card.id; self.card = nil }
              }
              DraftFileActions(phone: phone, card: card, text: text).id(card.id)
            }
          } else { Text("草稿已过期") }
        }
      } else {
        Spacer()
        ContentUnavailableView("接收文字草稿", systemImage: "text.bubble",
          description: Text("在电脑上告诉 Muse「用 Neo 的 muse.draft 把这段回复发到我的 iPhone，目标 Muse」。"))
      }
      Spacer()
      Text("仅前台接收，最长 10 分钟。文字经云中转，保留最多 2 分钟。不会自动发送。离开即停止。")
        .font(.caption).foregroundStyle(.secondary)
    }.padding().task { await receive() }
  }
  @MainActor func receive() async {
    var action = "start", id = ""
    do {
      while !Task.isCancelled && phone.draftTab == tab {
        if let dismissal { action = "dismiss"; id = dismissal }
        let reply = try await phone.api.post("state", ["draftInbox": ["tab":tab,"action":action,"id":id,"exportVersion":"v1"]])
        guard !Task.isCancelled, phone.draftTab == tab else { return }
        guard reply.ok, reply.status == "draft_listening" else {
          card = nil
          notice = reply.status == "busy" ? "已有设备在接收。请先停止原接收。" : "接收已结束，请返回重新开启。"
          return
        }
        if action == "dismiss" { dismissal = nil }
        action = "pulse"
        if dismissal != nil { continue }
        if let incoming = reply.card, incoming.action == "muse.draft", incoming.target == "Muse",
          UUID(uuidString: incoming.id) != nil, let text = incoming.draft, !text.isEmpty,
          text.utf16.count <= 1500, incoming.until > Date().timeIntervalSince1970 * 1000 {
          if incoming.id != card?.id {
            id = incoming.id
            card = incoming
            copied = false
            notice = "已收到 · 正在回传"
            action = "received"
            continue
          }
          notice = "已收取 · 移除后可接收下一条"
        } else {
          card = nil
          notice = "正在接收 · 等待 Muse"
        }
        try await Task.sleep(for: .milliseconds(card == nil ? 800 : 1800))
      }
    } catch { card = nil; notice = "连接中断，请返回重试。" }
  }
}
#endif

#if os(iOS)
@MainActor private enum DraftExport {
  static func attachment(_ text: String) -> String? {
    let lines = text.components(separatedBy: .newlines).filter { $0.hasPrefix("附件：") || $0.hasPrefix("附件:") }
    guard lines.count == 1 else { return nil }
    let name = String(lines[0].dropFirst(3)).trimmingCharacters(in: .whitespaces)
    guard name.utf8.count <= 180, !name.hasPrefix("."),
          name.range(of: #"[/\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]"#, options: .regularExpression) == nil,
          ["txt","md","csv","json","pdf","jpg","jpeg","png","webp","heic","docx","xlsx","pptx"].contains((name as NSString).pathExtension.lowercased())
    else { return nil }
    return name
  }
  static func make(_ text: String, _ ext: String) throws -> Data {
    guard !text.isEmpty, text.utf16.count <= 1500 else { throw GatewayError.invalid }
    if ext == "txt" { return Data(text.utf8) }
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byCharWrapping
    style.lineSpacing = 5
    let body = NSAttributedString(string: text, attributes: [
      .font: UIFont.systemFont(ofSize: 18), .foregroundColor: UIColor(red: 0.09, green: 0.16, blue: 0.15, alpha: 1),
      .paragraphStyle: style
    ])
    let frames = CTFramesetterCreateWithAttributedString(body)
    func draw(_ ctx: CGContext, height: CGFloat, start: Int) -> Int {
      ctx.setFillColor(UIColor.white.cgColor)
      ctx.fill(CGRect(x: 0, y: 0, width: 595, height: height))
      ctx.setFillColor(UIColor(red: 0.05, green: 0.45, blue: 0.36, alpha: 1).cgColor)
      ctx.fill(CGRect(x: 40, y: 28, width: 46, height: 4))
      ctx.saveGState()
      defer { ctx.restoreGState() }
      ctx.textMatrix = .identity
      ctx.translateBy(x: 0, y: height)
      ctx.scaleBy(x: 1, y: -1)
      let path = CGPath(rect: CGRect(x: 40, y: 40, width: 515, height: height - 96), transform: nil)
      let frame = CTFramesetterCreateFrame(frames, CFRange(location: start, length: 0), path, nil)
      CTFrameDraw(frame, ctx)
      return CTFrameGetVisibleStringRange(frame).length
    }
    var offset = 0
    if ext == "pdf" {
      let data = UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: 595, height: 842)).pdfData { pdf in
        while offset < body.length {
          pdf.beginPage()
          let count = draw(pdf.cgContext, height: 842, start: offset)
          guard count > 0 else { return }
          offset += count
        }
      }
      guard offset == body.length else { throw GatewayError.invalid }
      return data
    }
    let size = CTFramesetterSuggestFrameSizeWithConstraints(frames, CFRange(location: 0, length: 0), nil,
      CGSize(width: 515, height: 4096), nil)
    let h = max(160, ceil(size.height) + 124)
    guard ext == "png", h <= 4096 else { throw GatewayError.invalid }
    let format = UIGraphicsImageRendererFormat()
    format.scale = 2
    format.opaque = true
    let data = UIGraphicsImageRenderer(size: CGSize(width: 595, height: h), format: format).pngData {
      offset = draw($0.cgContext, height: h, start: 0)
    }
    guard offset == body.length else { throw GatewayError.invalid }
    return data
  }
}

private struct DraftFileActions: View {
  @ObservedObject var phone: Phone
  let card: TaskCard
  let text: String
  @State private var document: ExchangeFile?
  @State private var filename = ""
  @State private var saving = false
  @State private var note = ""
  @State private var fetching = false
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let name = DraftExport.attachment(text), phone.state?.phoneAllow?.contains("files") == true {
        Button { Task { await fetch(name) } } label: {
          Label { Text(verbatim: "取回原件 · " + name) } icon: { Image(systemName: "arrow.down.doc") }
        }.disabled(fetching)
        Text("点按后从 Mac 手机交换目录取回，经云中转，最大 1 MB。").font(.caption).foregroundStyle(.secondary)
      }
      Menu {
        Button("PDF 文档") { export("pdf") }
        Button("PNG 图片") { export("png") }
        Button("TXT 文本") { export("txt") }
      } label: { Label("导出草稿", systemImage: "doc.badge.arrow.up") }
      if !note.isEmpty { Text(note).font(.caption) }
    }
    .fileExporter(isPresented: $saving, document: document, contentType: .data, defaultFilename: filename) { outcome in
      document = nil
      switch outcome {
      case .success: note = "已保存到所选位置"
      case .failure: note = "未确认保存"
      }
    }
  }
  private func save(_ bytes: Data, name: String) {
    guard card.until > Date().timeIntervalSince1970 * 1000, phone.draftTab != nil else { return }
    document = ExchangeFile(bytes)
    filename = name
    note = "请选择保存位置"
    saving = true
  }
  private func export(_ ext: String) {
    do { save(try DraftExport.make(text, ext), name: "Neo-" + String(card.id.prefix(6)) + "." + ext) }
    catch { note = "无法完整导出，请改用文本或 PDF。" }
  }
  private func fetch(_ name: String) async {
    guard !fetching, card.until > Date().timeIntervalSince1970 * 1000 else { return }
    fetching = true
    defer { fetching = false }
    note = "正在取回…"
    do {
      let reply = try await phone.exchange(.download(name))
      guard reply.ok, reply.status == "downloaded", let raw = reply.data,
            let data = Data(base64Encoded: raw), data.count <= 1048576 else {
        note = "未能取回。请核对交换目录中的文件名、大小及权限。"
        return
      }
      save(data, name: name)
    } catch { note = "未收到文件，请检查 Mac 连接。" }
  }
}
#endif
