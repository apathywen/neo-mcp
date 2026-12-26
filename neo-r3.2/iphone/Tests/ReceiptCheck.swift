import Foundation

@main struct ReceiptCheck {
  static func main() async throws {
    let api = Gateway(origin:URL(string:CommandLine.arguments[1])!)
    let discovery = Discovery(ok:true,routes:[
      Route(action:"draft.create",targets:[Target(target:"微信",status:"ready")],input:"text")
    ],remoteReceiver:false)
    let state = try JSONDecoder().decode(Reply.self,from:Data(#"{"ok":true,"discovery":{"ok":true},"phoneAllow":["files"]}"#.utf8))
    for n in 0..<2 {
      do {
        if n == 0 { _ = try await api.invoke("draft.create","微信","SAMPLE_ONLY",using:discovery) }
        else { _ = try await api.control(.upload("test.txt",Data("SAMPLE_ONLY".utf8)),state:state) }
        fatalError("expected interrupted receipt")
      } catch let watch as ReceiptWatch {
        let r = try await api.check(watch)
        let check = watch.result(r)
        precondition(check.resolved && check.message.contains(n == 0 ? "未发送" : "已上传"))
        precondition(!watch.result(state).resolved)
        for bad in [ReceiptWatch(id:"wrong",action:watch.action,target:watch.target),
                    ReceiptWatch(id:watch.id,action:"wrong",target:watch.target),
                    ReceiptWatch(id:watch.id,action:watch.action,target:"wrong")] {
          precondition(!bad.result(r).resolved)
        }
        for phase in ["pending","uncertain"] {
          let raw = try JSONSerialization.data(withJSONObject:["ok":true,"task":["id":watch.id,"phase":phase]])
          let reply = try JSONDecoder().decode(Reply.self,from:raw)
          precondition(!watch.result(reply).resolved)
        }
      }
    }
  }
}
