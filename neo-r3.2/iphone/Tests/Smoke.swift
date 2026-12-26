import Foundation

@main struct Smoke {
  static func main() async throws {
    let sample = Discovery(
      ok: true,
      routes: [
        Route(
          action: "mac.launch",
          targets: [
            Target(target: "微信", status: "ready"),
            Target(target: "备忘录", status: "permission_required"),
          ], input: "none"),
        Route(
          action: "mac.search", targets: [Target(target: "GitHub", status: "ready")], input: "query"
        ),
        Route(
          action: "mac.unknown", targets: [Target(target: "微信", status: "ready")], input: "none"),
        Route(
          action: "mac.note", targets: [Target(target: "文本编辑", status: "ready")], input: "none"),
      ], remoteReceiver: false)
    precondition(sample.catalog.count == 3)
    precondition(sample.parse("帮我在电脑上打开微信")?.direct == true)
    precondition(sample.parse("不要打开微信") == nil)
    precondition(sample.parse("打开微信并发送消息") == nil)
    precondition(sample.parse("在 GitHub 搜索 Swift")?.value == "Swift")
    precondition(!sample.allows("mac.launch", "备忘录"))
    precondition(!sample.allows("mac.unknown", "微信"))
    precondition(!sample.allows("mac.note", "文本编辑"))
    precondition(PersonalCommand.parse("音量调到 30%") == .level(30))
    precondition(PersonalCommand.parse("音量调到101")==nil)
    precondition(PersonalCommand.parse("不要截图")==nil)
    precondition(PersonalCommand.parse("查微信记录 发货") == .find("发货"))
    precondition(PersonalCommand.parse("把微信放左边") == .window("微信","left"))
    let ticket = String(repeating: "f", count: 64)
    precondition(Gateway.loginTicket("https://connect.ettune.io/#login-" + ticket) == ticket)
    precondition(Gateway.loginTicket("https://example.com/#login-" + ticket) == nil)
    precondition(Gateway.loginTicket("https://connect.ettune.io/#login-" + ticket + "1") == nil)
    let api = Gateway(origin: URL(string: "http://127.0.0.1:28750")!)
    let login = try await api.post(
      "login", ["user": "testmac", "password": "neo-local-test-password"])
    precondition(login.ok)
    let state = try await api.post("state")
    guard let d = state.discovery, d.allows("mac.launch", "计算器") else { throw GatewayError.invalid }
    let all = try await api.post("state", ["grantAll": true, "confirm": true])
    precondition(all.ok && Set(["files", "windows", "volume", "clipboard", "screen", "wechat"]).isSubset(of: Set(all.phoneAllow ?? [])))
    precondition(all.discovery?.routes?.contains(where: { $0.action == "mac.read" }) == true)
    let files=try await api.control(.files,state:state)
    precondition(files.ok && files.items?.isEmpty==true)
    let bytes = Data(repeating: 255, count: 1048576)
    let upload = try await api.control(.upload("互传.pdf", bytes), state:state)
    precondition(upload.ok && upload.status == "uploaded")
    let dupe = try await api.control(.upload("互传.pdf", bytes), state:state)
    precondition(!dupe.ok && dupe.status == "file_exists")
    let listed = try await api.control(.files, state:state)
    precondition(listed.items?.count == 1)
    let saved = try await api.control(.download("互传.pdf"), state:state)
    precondition(saved.ok && Data(base64Encoded:saved.data ?? "") == bytes)
    print("Swift → hub → Mac → Swift 1 MiB exact round trip and duplicate refusal passed")
    for command in [PersonalCommand.screen,.clipboard,.find("测试"),.mute(true)]{
      do { _ = try command.payload(state);fatalError("unexpected grant") } catch GatewayError.denied {}
    }
    for denied in [("mac.launch", "终端"), ("mac.read", "Chrome")] {
      do {
        _ = try await api.invoke(denied.0, denied.1, "", using: d)
        fatalError("unexpected operation")
      } catch GatewayError.denied {}
    }
    let r = try await api.invoke("mac.launch", "计算器", "", using: d)
    precondition(
      r.ok && r.status == "launch_verified"
        && ["foreground", "running"].contains(r.launch?.state ?? ""), "receipt \(r.status ?? "missing") \(r.launch?.state ?? "unknown")")
    let after = try await api.post("state")
    precondition(after.usage?.used == 1 && after.activity?.first?.target == "计算器")
    _ = try await api.post("logout")
    let end = try await api.post("state")
    precondition(!end.ok && end.status == "login")
    print("Swift → Neo → Mac 计算器 · " + receipt(r.status, r.launch) + " · 登录、权限、用量、退出通过")
  }
}
