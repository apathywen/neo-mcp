import Foundation

// Only explicitly supported schemas can run. Discovery can add targets, never authority.
enum MacAction: String, CaseIterable {
  case launch = "mac.launch"
  case open = "mac.open"
  case search = "mac.search"
  case read = "mac.read"
  case clip = "mac.clip"
  case note = "mac.note"
  case folder = "mac.folder"
  case maps = "mac.maps"
  case browser = "mac.browser"
  case chat = "wechat.select"
  case draft = "draft.create"
  case social = "social.search"
  var input: String {
    switch self {
    case .chat: return "contact"
    case .note, .draft: return "text"
    case .search, .maps, .social: return "query"
    default: return "none"
    }
  }
  var title: String {
    switch self {
    case .launch: return "启动应用"
    case .open: return "打开网站"
    case .search: return "站内搜索"
    case .read: return "读取当前网页"
    case .clip: return "摘录转文稿"
    case .draft: return "保存到 Neo 草稿箱（不发送）"
    case .social: return "在 Mac 打开搜索页"
    case .note: return "新建文稿"
    case .folder: return "打开文件夹"
    case .maps: return "搜索地图"
    case .browser: return "浏览器控制"
    case .chat: return "选择微信会话"
    }
  }
  var hint: String {
    switch self {
    case .chat: return "完整会话名，可能标记已读，不发送消息"
    case .draft: return "仅保存到 Mac，不写入第三方应用"
    case .social: return "只打开搜索页，不读取结果"
    case .note: return "输入文稿正文"
    case .search, .maps: return "搜索关键词"
    default: return ""
    }
  }
  func valid(_ text: String) -> Bool {
    if input == "none" { return text.isEmpty }
    if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return false }
    if input == "text" { return text.utf16.count <= 1500 }
    if text.rangeOfCharacter(from: .controlCharacters) != nil { return false }
    if input == "contact" {
      return text.utf16.count <= 40
        && text.rangeOfCharacter(from: CharacterSet(charactersIn: "「」“”，。")) == nil
    }
    return text.utf16.count <= 120 && !"。！!".contains(text.last!)
  }
}
struct Capability: Identifiable, Hashable {
  let kind: MacAction
  let target: String
  let status: String
  var id: String { kind.rawValue + "|" + target }
  var reason: String {
    [
      "ready": "可用", "permission_required": "需 Mac 授权", "offline": "离线", "busy": "忙碌",
      "disabled": "已暂停", "unavailable": "未安装",
    ][status] ?? "暂不可用"
  }
}
struct Command: Equatable {
  let item: Capability
  let value: String
  var direct: Bool { item.kind == .launch || item.kind == .folder }
}
extension Discovery {
  var catalog: [Capability] {
    controls.flatMap { route -> [Capability] in
      guard let kind = MacAction(rawValue: route.action) else { return [] }
      return route.targets.map { Capability(kind: kind, target: $0.target, status: $0.status) }
    }
  }
  func parse(_ raw: String) -> Command? {
    let q = raw.trimmingCharacters(in: .whitespacesAndNewlines)
      .replacingOccurrences(
        of: #"^(?:请帮我|帮我|请)?\s*(?:在(?:电脑|Mac)上)?\s*"#, with: "", options: .regularExpression)
    func pick(_ kinds: [MacAction], _ name: String? = nil, _ value: String = "") -> Command? {
      let name = name?.trimmingCharacters(in: .whitespaces)
      let alias = ["谷歌浏览器": "Chrome", "谷歌邮箱": "Gmail", "油管": "YouTube", "微信电脑版": "微信", "WeChat": "微信", "企微": "企业微信", "WeCom": "企业微信", "电报": "Telegram", "推特": "X"]
      for k in kinds {
        let found = catalog.filter { c in
          c.kind == k
            && (name.map { c.target.caseInsensitiveCompare(alias[$0] ?? $0) == .orderedSame }
              ?? true)
        }
        if found.count == 1 && k.valid(value) { return Command(item: found[0], value: value) }
      }
      return nil
    }
    if let m = q.wholeMatch(of: #/(?:新建|保存|写)?\s*([^：:\n]+?)\s*草稿\s*[：:]\s*([\s\S]+)/#) {
      return pick([.draft], String(m.1), String(m.2))
    }
    if q == "读取当前网页" { return pick([.read]) }
    if q == "当前网页保存为文稿" { return pick([.clip]) }
    for (prefix, k) in [("新建文稿", MacAction.note), ("微信会话", .chat)] {
      for sep in ["：", ":"] where q.hasPrefix(prefix + sep) {
        return pick([k], nil, String(q.dropFirst(prefix.count + 1)))
      }
    }
    if let m = q.wholeMatch(of: #/在(.+?)\s*(?:搜索|搜一下|查找)\s*(.+)/#) {
      return pick([.search, .maps, .social], String(m.1), String(m.2))
    }
    for prefix in ["打开", "启动"] where q.hasPrefix(prefix) {
      let t = String(q.dropFirst(prefix.count))
      if t.hasSuffix("文件夹") { return pick([.folder], String(t.dropLast(3))) }
      return pick([.launch, .open], t)
    }
    return pick([.browser], q)
  }
}

enum PersonalCommand: Equatable {
  case screen, clipboard, files, volume
  case upload(String, Data), download(String)
  case level(Int)
  case mute(Bool)
  case find(String)
  case window(String, String)
  var tool: String {
    switch self {
    case .screen: return "screen"
    case .clipboard: return "clipboard"
    case .files, .upload, .download: return "files"
    case .find: return "wechat"
    case .window: return "windows"
    default: return "volume"
    }
  }
  var prompt: String {
    switch self {
    case .screen: return "截取一次 Mac 主屏"
    case .clipboard: return "读取 Mac 剪贴板纯文本"
    case .upload: return "发送到 Mac"
    case .download: return "保存到手机"
    case .files: return "列出 Neo 交换目录的文件名和大小"
    case .find: return "查找微信前台会话的可见消息"
    case .level(let n): return "把 Mac 音量调到 \(n)%"
    case .mute(let yes): return yes ? "将 Mac 静音" : "取消 Mac 静音"
    case .volume: return "查询 Mac 音量"
    case .window(let target, let method):
      return target + " · " + (["left": "靠左", "right": "靠右", "fill": "铺满"][method] ?? "调整窗口")
    }
  }
  static func parse(_ text: String) -> Self? {
    let q = text.trimmingCharacters(in: .whitespacesAndNewlines)
    switch q {
    case "截图", "截个图", "查看电脑屏幕": return .screen
    case "读剪贴板", "读取剪贴板", "查看剪贴板": return .clipboard
    case "查文件", "查看交换目录", "查看交换文件": return .files
    case "查音量", "音量多少", "查询音量": return .volume
    case "静音", "取消静音": return .mute(q == "静音")
    default: break
    }
    if let m = q.wholeMatch(of: #/(?:把)?音量(?:调到|设为)\s*([0-9]{1,3})[%％]?/#), let n = Int(m.1),
      n <= 100
    {
      return .level(n)
    }
    if let m = q.wholeMatch(of: #/查微信记录[ ：:]+(.+)/#) { return .find(String(m.1)) }
    if let m = q.wholeMatch(of: #/把(.+?)(放左边|放右边|铺满)/#) {
      return .window(String(m.1), m.2 == "放左边" ? "left" : m.2 == "放右边" ? "right" : "fill")
    }
    return nil
  }
  func payload(_ state: Reply) throws -> [String: Any] {
    guard state.ok, state.discovery?.ok == true, state.phoneAllow?.contains(tool) == true else {
      throw GatewayError.denied
    }
    var body: [String: Any] = ["tool": tool, "requestId": UUID().uuidString.lowercased()]
    switch self {
    case .screen: body["method"] = "screen"
    case .clipboard: body["method"] = "read"
    case .upload(let name, let bytes):
      guard bytes.count <= 1048576 else { throw GatewayError.invalid }
      body["method"] = "upload"
      body["name"] = name
      body["data"] = bytes.base64EncodedString()
    case .download(let name):
      body["method"] = "download"
      body["name"] = name
    case .files: body["method"] = "list"
    case .volume: body["method"] = "status"
    case .mute(let yes): body["method"] = yes ? "mute" : "unmute"
    case .level(let n):
      guard (0...100).contains(n) else { throw GatewayError.invalid }
      body["method"] = "set"
      body["level"] = n
    case .find(let query):
      guard !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, query.utf16.count <= 80
      else { throw GatewayError.invalid }
      body["method"] = "find"
      body["query"] = query
    case .window(let target, let method):
      guard ["left", "right", "fill"].contains(method),
        state.discovery?.allows("mac.launch", target) == true
      else { throw GatewayError.denied }
      body["method"] = method
      body["target"] = target
    }
    return body
  }
}
