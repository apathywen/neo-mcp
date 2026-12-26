import Foundation

@main struct AppCommands {
  static func main() throws {
    func route(_ action: String, _ targets: [String], _ input: String) -> Route {
      Route(action:action, targets:targets.map { Target(target:$0,status:"ready") },input:input)
    }
    let d = Discovery(ok:true,routes:[
      route("draft.create",["微信","企业微信","WhatsApp","Telegram"],"text"),
      route("wechat.select",["微信"],"contact"),
      route("social.search",["X","抖音"],"query"),
      route("mac.launch",["微信","WhatsApp"],"none")
    ],remoteReceiver:false)
    let draft = d.parse("帮我写微信草稿：请确认报价。\n不要发送")
    precondition(draft?.item.kind == .draft && draft?.value == "请确认报价。\n不要发送" && draft?.direct == false)
    precondition(d.parse("企微草稿：hello")?.item.target == "企业微信")
    precondition(d.parse("写WhatsApp草稿：hi")?.item.kind == .draft)
    precondition(d.parse("微信会话：张三")?.item.kind == .chat)
    precondition(d.parse("在推特搜索天气")?.item.target == "X")
    precondition(d.parse("在抖音搜索样品")?.item.kind == .social)
    precondition(d.parse("打开微信")?.direct == true)
    precondition(d.parse("微信草稿： ") == nil)
    precondition(d.parse("微信草稿：" + String(repeating:"a",count:1501)) == nil)
    precondition(d.parse("QQ草稿：未授权") == nil)
    precondition(d.parse("打开微信并发送") == nil)
    let reply = try JSONDecoder().decode(Reply.self,from:Data(#"{"ok":true,"remembered":true}"#.utf8))
    precondition(reply.remembered == true)
    precondition(receipt("draft_saved").contains("未发送"))
    let token = String(repeating:"a",count:64)
    let cookie = Gateway.sessionCookie(token)
    precondition(cookie?.isHTTPOnly == true && cookie?.isSecure == true)
    precondition(cookie?.domain == "connect.ettune.io" && cookie?.value == token)
    precondition(Gateway.sessionCookie(token+"; invalid") == nil)
    let ephemeral = URLSession(configuration:.ephemeral)
    let jar = ephemeral.configuration.httpCookieStorage!
    jar.setCookie(cookie!)
    precondition(jar.cookies(for:Gateway.production)?.first?.value == token)
    precondition(jar.cookies(for:URL(string:"https://example.invalid")!)?.isEmpty != false)
    ephemeral.invalidateAndCancel()
    print("iPhone application commands, permission filtering and remember response passed")
  }
}
