import SwiftUI

enum WorkspacePage: String, CaseIterable, Identifiable {
  var id: String { rawValue }
  case apps = "应用"
  case log = "动态"
  case devices = "连接"
  var icon: String {
    switch self {
    case .apps: return "square.grid.2x2"
    case .log: return "clock.arrow.circlepath"
    case .devices: return "desktopcomputer"
    }
  }
}

struct AppDirectory: View {
  @ObservedObject var phone: Phone
  let discovery: Discovery
  let proxy: ScrollViewProxy
  @State private var query = ""
  @State private var selected: Capability?
  @State private var value = ""
  private var groups: [String: [Capability]] {
    Dictionary(
      grouping: discovery.catalog.filter {
        query.isEmpty || $0.target.localizedCaseInsensitiveContains(query)
          || $0.kind.title.contains(query)
      }, by: { $0.target })
  }
  var body: some View {
    Section {
      TextField("搜索应用、网站或操作", text: $query)
      Button("查询授权应用的运行状态", systemImage: "arrow.clockwise") { Task { await phone.inspect() } }
        .disabled(!phone.online)
      if let date = phone.checkedAt { Text(date, style: .time).font(.caption) }
    }
    if let selected {
      Section(selected.target + " · " + selected.kind.title) {
        if selected.kind.input != "none" {
          Text(selected.kind.hint).font(.footnote)
          TextField("输入内容", text: $value, axis: .vertical)
        }
        Button("确认执行") {
          let text = value
          value = ""
          self.selected = nil
          Task { await phone.perform(selected.kind.rawValue, selected.target, text) }
        }.disabled(
          !phone.online || !discovery.allows(selected.kind.rawValue, selected.target)
            || !selected.kind.valid(value))
        Button("取消") {
          self.selected = nil
          value = ""
        }
      }
    }
    let rows = groups
    Section("Mac 目标 · \(rows.count)") {
      if rows.isEmpty { Text("没有匹配的目标，请检查搜索词和网关授权。") }
      ForEach(rows.keys.sorted(), id: \.self) { name in
        DisclosureGroup {
          ForEach(rows[name] ?? []) { item in
            Button {
              selected = item
              value = ""
              proxy.scrollTo("top", anchor: .top)
            } label: {
              HStack {
                Text(item.kind.title)
                Spacer()
                Text(item.reason).font(.caption)
              }
            }.disabled(!phone.online || item.status != "ready")
          }
        } label: {
          HStack {
            Text(name)
            Spacer()
            Text(
              ["foreground": "前台", "running": "运行中", "hidden": "隐藏", "closed": "未运行"][
                phone.appStates[name] ?? ""] ?? ""
            ).font(.caption)
          }
        }
      }
    }
  }
}
