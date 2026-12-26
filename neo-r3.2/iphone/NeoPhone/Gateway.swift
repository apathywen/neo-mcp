import Foundation
import Security

// Only a server-issued session for this installation. No account password or QR ticket.
enum DeviceLogin {
  private static var query: [String:Any] {
    [kSecClass as String:kSecClassGenericPassword,
     kSecAttrService as String:"io.ettune.connect.neo.session.v1",
     kSecAttrAccount as String:"connect.ettune.io",
     kSecAttrSynchronizable as String:false]
  }
  static func forget() {
    SecItemDelete(query as CFDictionary)
  }
  static func load() -> String? {
    var q = query
    q[kSecReturnData as String] = true
    var result: CFTypeRef?
    guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess,
      let data = result as? Data, let token = String(data:data, encoding:.utf8),
      token.wholeMatch(of: #/[a-f0-9]{64}/#) != nil else { return nil }
    return token
  }
  static func save(_ value: String) -> Bool {
    guard value.wholeMatch(of: #/[a-f0-9]{64}/#) != nil else { return false }
    var q = query
    q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    q[kSecValueData as String] = Data(value.utf8)
    forget()
    return SecItemAdd(q as CFDictionary,nil) == errSecSuccess
  }
}

struct Target: Codable, Identifiable {
  let target: String
  let status: String
  var id: String { target }
}
struct Route: Codable, Identifiable {
  let action: String
  let targets: [Target]
  let input: String
  var id: String { action }
  var ready: [Target] { targets.filter { $0.status == "ready" } }

}
struct Discovery: Codable {
  let ok: Bool
  let routes: [Route]?
  let remoteReceiver: Bool?
  var controls: [Route] {
    (routes ?? []).filter { MacAction(rawValue: $0.action)?.input == $0.input }
  }
  func allows(_ action: String, _ target: String) -> Bool {
    ok && controls.contains { $0.action == action && $0.ready.contains { $0.target == target } }
  }
}
struct TaskCard: Codable, Identifiable {
  let id, target, action: String
  let draft: String?
  let until: Double
  var url: URL? {
    guard until > Date().timeIntervalSince1970 * 1000 else { return nil }
    switch (action, target) {
    case ("phone.open", "ChatGPT"): return URL(string: "https://chatgpt.com/")
    case ("phone.open", "Muse"), ("muse.draft", "Muse"): return URL(string: "https://muse.ai/")
    default: return nil
    }
  }
}
struct Activity: Codable {
  let source, action, target, status: String
  let at: Double
  let ms: Int?
  let launch: Launch?
}
struct Launch: Codable { let state: String }
struct Usage: Codable { let used, limit: Int }
struct Agent: Codable {
  let callback: String
  let allow: [String]
}
struct AppStatus: Codable { let target, state: String }
enum ResultItem: Codable {
  struct FileInfo: Codable {
    let name: String
    let size: Int
  }
  case line(String)
  case file(FileInfo)
  init(from decoder: Decoder) throws {
    let c = try decoder.singleValueContainer()
    if let text = try? c.decode(String.self) {
      self = .line(text)
    } else {
      self = .file(try c.decode(FileInfo.self))
    }
  }
  func encode(to encoder: Encoder) throws {
    var c = encoder.singleValueContainer()
    switch self {
    case .line(let s): try c.encode(s)
    case .file(let f): try c.encode(f)
    }
  }
  var label: String {
    switch self {
    case .line(let s): return s
    case .file(let f):
      return f.name + " · "
        + ByteCountFormatter.string(fromByteCount: Int64(f.size), countStyle: .file)
    }
  }
}
struct PreviewSession: Codable {
  struct Job: Codable {
    let id, target, source, status: String
    let until: Double
    var valid: Bool {
      UUID(uuidString: id) != nil && target == "GitHub" && ["Mac", "Muse"].contains(source)
        && until > Date().timeIntervalSince1970 * 1000
    }
  }
  let busy, autoGitHub: Bool?
  let task: Job?
}
struct TaskSummary: Codable {
  struct Event: Codable {
    let id, action, target, status, source: String
    let launch: Launch?
  }
  let id, phase: String
  let event: Event?
}

// The original payload is never retained. Only a matching Mac event can resolve a watch.
struct ReceiptWatch: Error, Identifiable, Equatable {
  let id, action, target: String
  var label: String { target + " · " + String(id.prefix(8)) }
  func result(_ reply: Reply) -> (message: String, resolved: Bool) {
    let unknown = ("结果未确认，请核对 Mac，勿重复执行。", false)
    guard reply.ok, let task = reply.task, task.id == id else { return unknown }
    if task.phase == "pending" { return ("Mac 仍在处理，请稍后核对。", false) }
    guard task.phase == "done", let event = task.event, event.id == id,
      event.action == action, event.target == target,
      event.source == (action.hasPrefix("personal.") ? "手机" : "网页") else { return unknown }
    let info = event.status == "downloaded" ? "Mac 已处理下载请求，未确认手机保存" : receipt(event.status,event.launch)
    return ("已找回回执 · " + info + "。未重发指令，仅核对状态。", true)
  }
}
struct Reply: Codable {
  let task: TaskSummary?
  let remembered: Bool?
  let mobile: PreviewSession?
  let level: Int?
  let muted: Bool?
  let image, text, data: String?
  let items: [ResultItem]?
  let phoneAllow: [String]?
  let appStates: [AppStatus]?
  let characters: Int?
  let pageTitle: String?
  let ok: Bool
  let status, user, target, untrustedPageText: String?
  let discovery: Discovery?
  let launch: Launch?
  let activity: [Activity]?
  let card: TaskCard?
  let usage: Usage?
  let agents: [Agent]?
}
func receipt(_ status: String?, _ launch: Launch? = nil) -> String {
  if status == "demo" { return "演示模式，未操作真实设备" }
  if status == "launch_verified" {
    switch launch?.state {
    case "foreground": return "已在 Mac 前台"
    case "running": return "正在运行"
    default: return "尚未确认是否打开"
    }
  }
  if let label = [
    "draft_saved": "已存入 Neo 的 Mac 草稿箱，未发送", "draft_limit": "Mac 草稿箱已满",
    "browser_requested": "已请求 Mac 打开搜索页，未读取结果", "device_limit": "已记住 8 台设备，请先选择临时登录",
    "preview_queued": "等待手机预览", "preview_loading": "手机正在加载",
    "preview_loaded": "手机报告网页已加载", "preview_failed": "手机报告网页加载失败",
    "screen_permission": "请在 Mac 允许 Neo 录屏", "wx_front": "请把 Mac 微信当前会话放在前台",
    "wx_unverified": "未能识别微信消息", "empty_clip": "没有可读取的纯文本", "protected_clip": "已跳过受保护内容",
    "not_running": "请先打开应用", "wx_found": "已查询微信",
    "wx_requested": "已请求发送，待核对", "wx_baseline": "已记录起点", "wx_miss": "未匹配",
    "wx_duplicate": "已跳过重复消息", "volume_state": "已返回音量", "clip_read": "已读取剪贴板",
    "clip_written": "已写入剪贴板", "captured": "已截取主屏", "layout_verified":"窗口位置和大小已核实","layout_unconfirmed":"窗口调整未核实，请检查 Mac","receipt_unavailable":"无法保存任务状态，已停止执行","receipt_limit":"任务记录已满","layout_requested": "已请求窗口布局", "uploaded": "已上传",
    "file_exists": "Mac 有同名文件，请改名后重试", "folder_full": "交换目录已满",
    "unsafe_file": "文件超限或不可用", "file_changed": "文件已变化，请刷新",
    "file_name": "不支持该文件名或类型", "scope_denied": "请在 Mac 开启交换文件权限",
    "listed": "已查询目录", "downloaded": "已下载",
  ][status ?? ""] {
    return label
  }
  return [
    "history_end": "已到浏览历史尽头", "no_page": "请先打开网站", "load_failed": "网页未加载，请检查网络",
    "verification": "请在 Mac 完成网站验证", "accessibility_required": "请在 Mac 开启 Neo 辅助功能",
    "links": "已读取链接列表", "selected": "已选择会话，未发消息", "saved": "已保存文稿", "loaded": "网页已加载",
    "read": "已读取网页摘录", "folder_requested": "已请求打开文件夹", "maps_requested": "已请求地图搜索",
    "login": "请重新登录", "login_failed": "账号或密码错误", "expired_qr": "请在 Mac 刷新登录码", "busy": "Mac 正忙",
    "mac_offline": "Mac 已离线", "manual_tap_required": "需在手机点按", "permission_required": "请在 Mac 检查权限",
    "scope_denied": "未授权此操作", "quota": "已用完本月额度", "format": "请检查账号和密码格式",
    "rate_limit": "请求过于频繁，请稍后再试",
  ][status ?? ""] ?? "结果未知，请先核对 Mac，避免重复执行"
}
enum GatewayError: Error { case invalid, denied }
final class Gateway: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
  static let production = URL(string: "https://connect.ettune.io")!
  #if DEBUG && targetEnvironment(simulator)
    var demo = false
  #endif
  private let origin: URL
  private let session: URLSession
  init(origin: URL = production) {
    self.origin = origin
    let config = URLSessionConfiguration.ephemeral
    config.timeoutIntervalForRequest = 32
    config.urlCache = nil
    session = URLSession(configuration: config)
    super.init()
  }
  static func sessionCookie(_ token: String) -> HTTPCookie? {
    guard token.wholeMatch(of: #/[a-f0-9]{64}/#) != nil else { return nil }
    return HTTPCookie.cookies(withResponseHeaderFields:[
      "Set-Cookie":"__Host-neoConnect="+token+"; Path=/; Secure; HttpOnly; SameSite=Strict"
    ], for: production).first
  }
  func restoreDevice() -> Bool {
    guard origin == Self.production, let token = DeviceLogin.load(),
      let jar = session.configuration.httpCookieStorage,
      let cookie = Self.sessionCookie(token) else { return false }
    jar.setCookie(cookie)
    return jar.cookies(for:origin)?.contains(where:{$0.name == cookie.name && $0.value == token}) == true
  }
  func saveDevice() -> Bool {
    guard origin == Self.production,
      let cookie = session.configuration.httpCookieStorage?.cookies(for:origin)?.first(where:{
        $0.name == "__Host-neoConnect" && $0.domain == "connect.ettune.io" && $0.path == "/" && $0.isSecure && $0.isHTTPOnly
      }) else { return false }
    return DeviceLogin.save(cookie.value)
  }
  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) { completionHandler(nil) }
  func post(_ path: String, _ body: [String: Any] = [:]) async throws -> Reply {
    guard ["login", "logout", "state", "invoke"].contains(path) else { throw GatewayError.invalid }
    #if DEBUG && targetEnvironment(simulator)
      if demo {
        if path == "state" || path == "logout" { return try Self.demoState() }
        return try JSONDecoder().decode(
          Reply.self, from: Data(#"{"ok":false,"status":"demo"}"#.utf8))
      }
    #endif
    return try await request(path, body)
  }
  func control(_ action: PersonalCommand, state: Reply) async throws -> Reply {
    let body = try action.payload(state)
    #if DEBUG && targetEnvironment(simulator)
      if demo {
        return try JSONDecoder().decode(
          Reply.self, from: Data(#"{"ok":false,"status":"demo"}"#.utf8))
      }
    #endif
    guard let id = body["requestId"] as? String, let method = body["method"] as? String else {
      throw GatewayError.invalid
    }
    return try await dispatch("control",body,ReceiptWatch(id:id,action:"personal."+action.tool,target:method))
  }
  private func dispatch(_ path: String, _ body: [String:Any], _ watch: ReceiptWatch) async throws -> Reply {
    do {
      let reply = try await request(path,body)
      if reply.status == "already_processed" || reply.status == "uncertain" { throw watch }
      return reply
    } catch { throw watch }
  }
  func check(_ watch: ReceiptWatch) async throws -> Reply {
    try await post("state",["watch":watch.id,"receiptOnly":true])
  }
  private func request(_ path: String, _ body: [String: Any]) async throws -> Reply {
    var request = URLRequest(url: origin.appendingPathComponent(path))
    request.httpMethod = "POST"
    request.setValue(origin.absoluteString, forHTTPHeaderField: "Origin")
    request.setValue("1", forHTTPHeaderField: "X-Neo-Remote")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try JSONSerialization.data(withJSONObject: body, options: [.withoutEscapingSlashes])
    let (data, response) = try await session.data(for: request, delegate: self)
    guard let http = response as? HTTPURLResponse, !(300...399).contains(http.statusCode) else {
      throw GatewayError.invalid
    }
    return try JSONDecoder().decode(Reply.self, from: data)
  }
  func invoke(_ action: String, _ target: String, _ value: String, using d: Discovery) async throws
    -> Reply
  {
    guard d.allows(action, target), let route = d.controls.first(where: { $0.action == action })
    else { throw GatewayError.denied }
    guard MacAction(rawValue: action)?.valid(value) == true else { throw GatewayError.invalid }
    var input = ["action": action, "target": target]
    if route.input != "none" {
      guard !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
        value.utf16.count <= 1500
      else { throw GatewayError.invalid }
      input["value"] = value
    }
    let watch = ReceiptWatch(id:UUID().uuidString.lowercased(),action:action,target:target)
    #if DEBUG && targetEnvironment(simulator)
      if demo { return try await post("invoke",["input":input,"requestId":watch.id]) }
    #endif
    return try await dispatch("invoke",["input":input,"requestId":watch.id],watch)
  }
  static func loginTicket(_ link: String) -> String? {
    let prefix = production.absoluteString + "/#login-"
    guard link.hasPrefix(prefix) else { return nil }
    let value = String(link.dropFirst(prefix.count))
    guard value.utf8.count == 64,
      value.allSatisfy({ $0.isASCII && $0.isHexDigit && !$0.isUppercase })
    else { return nil }
    return value
  }
}
