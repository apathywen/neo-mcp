#if DEBUG && targetEnvironment(simulator)
  import Foundation

  extension Gateway {
    static let fixture = """
      {"ok":true,"user":"演示账号","usage":{"used":3,"limit":30},
       "agents":[],"phoneAllow":["screen","clipboard","windows","volume","wechat","files"],
       "activity":[{"source":"演示","action":"mac.launch","target":"计算器","status":"launch_verified","launch":{"state":"foreground"},"at":1797900000000}],
       "discovery":{"ok":true,"routes":[
         {"action":"mac.launch","input":"none","targets":[{"target":"微信","status":"ready"},{"target":"计算器","status":"ready"},{"target":"备忘录","status":"permission_required"}]},
         {"action":"mac.search","input":"query","targets":[{"target":"GitHub","status":"ready"}]},
         {"action":"mac.open","input":"none","targets":[{"target":"Gmail","status":"ready"}]},
         {"action":"mac.folder","input":"none","targets":[{"target":"下载","status":"ready"}]},
         {"action":"wechat.select","input":"contact","targets":[{"target":"微信","status":"ready"}]},
         {"action":"phone.open","input":"none","targets":[{"target":"Muse","status":"ready"}]}
       ]}}
      """
    static func demoState() throws -> Reply {
      try JSONDecoder().decode(Reply.self, from: Data(fixture.utf8))
    }
  }
#endif
