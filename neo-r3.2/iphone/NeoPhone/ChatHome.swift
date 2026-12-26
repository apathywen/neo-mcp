import SwiftUI
import UniformTypeIdentifiers

private enum Pending {
  case standard(Command)
  case personal(PersonalCommand)
  var description: String {
    switch self {
    case .standard(let c):
      return c.item.kind.title + " · " + c.item.target + (c.item.kind == .chat ? "，可能标记已读" : "")
    case .personal(let c): return c.prompt
    }
  }
}

struct ChatHome: View {
  @ObservedObject var phone: Phone
  let discovery: Discovery
  @Binding var page: WorkspacePage?
  @Environment(\.scenePhase) var scene
  @Environment(\.colorScheme) var scheme
  @FocusState private var focus: Bool
  @State private var sharing = false
  @State private var text = ""
  @State private var last = ""
  @State private var pending: Pending?
  @State private var history: [String] = []
  private let mint = Color(red: 0.05, green: 0.55, blue: 0.43)
  private var muted: Color { Color.primary.opacity(0.055) }
  private var examples: [String] {
    var result = [String]()
    let allowed = phone.state?.phoneAllow ?? []
    if let t = discovery.catalog.first(where: { $0.kind == .launch && $0.status == "ready" }) {
      result.append("打开" + t.target)
    }
    if discovery.allows("draft.create","微信") { result.append("微信草稿：报价已收到，我会尽快核对。") }
    if allowed.contains("screen") { result.append("截个图") }
    if allowed.contains("volume") { result.append("音量调到 30%") }
    if result.count < 3,
      let t = discovery.catalog.first(where: { $0.kind == .search && $0.status == "ready" })
    {
      result.append("在" + t.target + "搜索 Swift")
    }
    return result
  }
  private func reset() {
    pending = nil
    text = ""
    last = ""
    history = []
    phone.erase()
    phone.message = ""
  }
  private func commit(_ p: Pending) {
    guard scene == .active, phone.online, !phone.busy else { return }
    if !phone.message.isEmpty { history = Array((history + [phone.message]).suffix(5)) }
    last = p.description
    pending = nil
    text = ""
    focus = false
    switch p {
    case .personal(let c): Task { await phone.control(c) }
    case .standard(let c):
      Task { await phone.perform(c.item.kind.rawValue, c.item.target, c.value) }
    }
  }
  private func submit() {
    focus = false
    if ["互传文件", "发送文件", "手机互传", "查看电脑文件", "上传文件", "下载文件"].contains(text.trimmingCharacters(in:.whitespacesAndNewlines)) {
      guard phone.state?.phoneAllow?.contains("files") == true else {
        phone.message = "请先在 Mac 授权交换文件。"
        return
      }
      text = ""
      sharing = true
      return
    }
    if let personal = PersonalCommand.parse(text) {
      guard phone.state?.phoneAllow?.contains(personal.tool) == true else {
        phone.message = "请先在 Mac 授权这项个人控制。"
        return
      }
      pending = .personal(personal)
    } else if let c = discovery.parse(text) {
      guard c.item.status == "ready" else {
        phone.message = c.item.target + " · " + c.item.reason
        return
      }
      if c.direct { commit(.standard(c)) } else { pending = .standard(c) }
    } else {
      phone.message = "暂时无法识别。点右上角的「应用」查看支持的操作。"
    }
  }
  var body: some View {
    VStack(spacing: 0) {
      HStack(spacing: 10) {
        VStack(alignment: .leading, spacing: 0) {
          Text("neo").font(.system(size: 29, weight: .bold, design: .rounded)).tracking(-1)
          Text("人类控制台").font(.caption2).foregroundStyle(.secondary)
        }
        Spacer()
        Button {
          page = .devices
        } label: {
          HStack(spacing: 6) {
            Circle().fill(phone.isDemo ? Color.orange : phone.online ? mint : Color.gray).frame(
              width: 7, height: 7)
            Text(phone.isDemo ? "演示模式" : phone.online ? "Mac 在线" : "Mac 离线").font(
              .footnote.weight(.medium))
          }.padding(.horizontal, 11).padding(.vertical, 7).background(muted, in: Capsule())
        }
        Menu {
          ForEach(WorkspacePage.allCases) { item in
            Button(item.rawValue, systemImage: item.icon) { page = item }
          }
          Button("刷新连接", systemImage: "arrow.clockwise") { Task { await phone.refresh() } }
          Button("清空当前对话", systemImage: "square.and.pencil") { reset() }
        } label: {
          Image(systemName: "ellipsis").font(.title3.bold()).frame(width: 40, height: 42)
        }.accessibilityLabel("更多")
      }.foregroundStyle(.primary).padding(.leading, 22).padding(.trailing, 12)
      #if os(iOS)
      if discovery.routes?.contains(where: { $0.action == "muse.draft" }) == true && !phone.isDemo {
        Button("接收 Muse 草稿", systemImage: "tray.and.arrow.down") { phone.startDrafts() }
          .buttonStyle(.bordered).tint(mint).disabled(!phone.online || phone.listening)
      }
      #endif
      if !phone.watches.isEmpty {
        Menu {
          ForEach(phone.watches) { watch in
            Button(watch.label) { Task { await phone.checkReceipt(watch) } }
          }
        } label: {
          Label("核对中断的任务（\(phone.watches.count)）", systemImage:"arrow.clockwise.circle")
        }.disabled(phone.busy).padding(8)
      }
      if phone.state?.card?.url != nil {
        Button("有新的手机任务，点按查看", systemImage: "tray.full") { page = .devices }.padding(10)
      }
      if history.isEmpty && phone.message.isEmpty && pending == nil && !focus {
        Spacer()
        VStack(spacing: 18) {
          ZStack {
            Circle().fill(mint.opacity(0.1)).frame(width: 80, height: 80)
            Image(systemName: "point.3.connected.trianglepath.dotted").font(
              .system(size: 36, weight: .medium)
            ).foregroundStyle(mint)
          }
          Text("想让 Mac 做什么？").font(.system(size: 27, weight: .semibold))
        }
        Spacer()
        Spacer().frame(height: 30)
      } else {
        ScrollViewReader { proxy in
          ScrollView {
            VStack(alignment: .leading, spacing: 18) {
              ForEach(history.indices, id: \.self) { i in
                Text(history[i]).foregroundStyle(.secondary)
              }
              if !last.isEmpty {
                Text(last).padding(.horizontal, 16).padding(.vertical, 11).background(
                  muted, in: RoundedRectangle(cornerRadius: 19)
                ).frame(maxWidth: .infinity, alignment: .trailing)
              }
              if !phone.message.isEmpty {
                HStack(alignment: .top) {
                  if phone.busy { ProgressView() }
                  Text(phone.message)
                }
              }
              if !phone.excerpt.isEmpty { Text(phone.excerpt).textSelection(.enabled) }
              #if os(iOS)
                if let data = phone.picture, let image = UIImage(data: data) {
                  Image(uiImage: image).resizable().scaledToFit().clipShape(
                    RoundedRectangle(cornerRadius: 14))
                }
              #endif
              if phone.picture != nil || !phone.excerpt.isEmpty { Button("清空内容") { phone.erase() } }
              Color.clear.frame(height: 1).id("end")
            }.padding(22).frame(maxWidth: .infinity, alignment: .leading)
          }.scrollDismissesKeyboard(.interactively)
            .onChange(of: phone.message) { _, _ in proxy.scrollTo("end", anchor: .bottom) }
        }
      }
      if let pending {
        VStack(alignment: .leading, spacing: 10) {
          Text(pending.description).bold()
          Text("只执行一次，内容与结果经过云中转。").font(.footnote).foregroundStyle(.secondary)
          HStack {
            Button("取消") { self.pending = nil }
            Spacer()
            Button("确认执行") { commit(pending) }.buttonStyle(.borderedProminent)
          }
        }.padding(16).background(muted, in: RoundedRectangle(cornerRadius: 20)).padding(
          .horizontal, 16)
      } else if text.isEmpty && phone.message.isEmpty {
        ScrollView(.horizontal, showsIndicators: false) {
          HStack(spacing: 8) {
            ForEach(examples, id: \.self) { example in
              Button {
                text = example
                focus = true
              } label: {
                Text(example).font(.subheadline).padding(.horizontal, 14).padding(.vertical, 10)
                  .background(muted, in: Capsule())
              }
            }
          }.padding(.horizontal, 18)
        }.foregroundStyle(.primary)
      }
      HStack(alignment: .bottom, spacing: 10) {
        Button {
          page = .apps
        } label: {
          Image(systemName: "plus").font(.title3).frame(width: 36, height: 40)
        }.foregroundStyle(.primary).accessibilityLabel("应用")
        if phone.state?.phoneAllow?.contains("files") == true {
          Button { focus = false; pending = nil; sharing = true } label: {
            Image(systemName: "paperclip").frame(width: 32, height: 40)
          }.accessibilityLabel("手机互传").disabled(phone.busy || !phone.online)
        }
        TextField("告诉 Neo 你想做什么", text: $text, axis: .vertical).lineLimit(1...5).focused($focus)
          .padding(.vertical, 10)
          .onChange(of: text) { _, _ in pending = nil }
        Button(action: submit) {
          Image(systemName: "arrow.up").font(.headline.bold()).foregroundStyle(.white).frame(
            width: 40, height: 40
          ).background(mint, in: Circle())
        }
        .disabled(
          text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || pending != nil
            || !phone.online
        ).accessibilityLabel("发送")
      }.padding(9).background(
        scheme == .dark ? Color(white: 0.14) : .white, in: RoundedRectangle(cornerRadius: 29)
      )
      .overlay(RoundedRectangle(cornerRadius: 29).stroke(Color.primary.opacity(0.09)))
      .shadow(color: .black.opacity(0.06), radius: 12, y: 4).padding(.horizontal, 16).padding(
        .top, 12
      ).padding(.bottom, 8)
      Text(phone.isDemo ? "模拟数据 · 不会操作真实设备" : "内容经云中转 · 启动应用和打开文件夹直接执行").font(.caption2)
        .foregroundStyle(.secondary).padding(.bottom, 4)
    }.onChange(of: scene) { _, phase in
      if phase != .active {
        text = ""
        pending = nil
        phone.erase()
      }
    }
    .sheet(isPresented: $sharing) { ExchangeView(phone: phone) }
    .onChange(of: page) { _, value in
      if value != nil {
        pending = nil
        phone.erase()
        focus = false
      }
    }
  }
}

struct ExchangeFile: FileDocument {
  static var readableContentTypes: [UTType] { [.data] }
  let bytes: Data
  init(_ data: Data) { bytes = data }
  init(configuration: ReadConfiguration) throws {
    guard let data = configuration.file.regularFileContents else { throw GatewayError.invalid }
    bytes = data
  }
  func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
    FileWrapper(regularFileWithContents: bytes)
  }
}

private struct ExchangeView: View {
  @ObservedObject var phone: Phone
  @Environment(\.dismiss) private var dismiss
  @Environment(\.scenePhase) private var phase
  @State private var rows: [ResultItem.FileInfo] = []
  @State private var picking = false
  @State private var saving = false
  @State private var document: ExchangeFile?
  @State private var filename = ""
  @State private var note = "点刷新查看 Mac 交换目录。"
  private let extensions = ["txt","md","csv","json","pdf","jpg","jpeg","png","webp","heic","docx","xlsx","pptx"]
  var body: some View {
    NavigationStack {
      List {
        Section {
          Button { picking = true } label: { Label("选择文件并发送到 Mac", systemImage: "arrow.up.doc") }
          Button { Task { await transfer(.files) } } label: { Label("刷新 Mac 文件", systemImage: "arrow.clockwise") }
        } footer: {
          Text("仅本账号交换目录。文件经云中转，单个 ≤ 1 MB，同名不覆盖。Mac 端从网关点「手机互传」放入或取走文件。")
        }
        Section {
          if phone.busy { ProgressView() }
          Text(note).font(.callout).foregroundStyle(.secondary)
          ForEach(rows, id: \.name) { row in
            Button { Task { await transfer(.download(row.name)) } } label: {
              HStack {
                VStack(alignment: .leading) {
                  Text(verbatim: row.name)
                  Text(row.size > 1048576 ? "超过 1 MB" : ByteCountFormatter.string(fromByteCount: Int64(row.size), countStyle: .file))
                    .font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Image(systemName: "square.and.arrow.down")
              }
            }.disabled(row.size > 1048576)
          }
        } header: { Text("点文件保存到本机") }
      }.disabled(phone.busy || !phone.online)
      .navigationTitle("手机互传")
      .toolbar { Button("完成") { dismiss() } }
    }
    .fileImporter(isPresented: $picking, allowedContentTypes: extensions.compactMap { UTType(filenameExtension:$0) }) { result in
      do {
        let url = try result.get()
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        guard extensions.contains(url.pathExtension.lowercased()) else { note = "请选择支持的文档或图片"; return }
        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        let bytes = try file.read(upToCount: 1048577) ?? Data()
        guard bytes.count <= 1048576 else { note = "文件超过 1 MB"; return }
        Task { await transfer(.upload(url.lastPathComponent, bytes)) }
      } catch { note = "未能读取文件，未发送。" }
    }
    .fileExporter(isPresented: $saving, document: document, contentType: .data, defaultFilename: filename) { result in
      document = nil
      switch result {
      case .success: note = "已保存到所选位置"
      case .failure: note = "未确认保存"
      }
    }
    .onChange(of: phone.state?.phoneAllow) { _, allowed in
      if allowed?.contains("files") != true { dismiss() }
    }
    .onChange(of: phase) { _, next in
      if next == .background { rows = []; document = nil; filename = ""; dismiss() }
    }
  }
  private func transfer(_ command: PersonalCommand) async {
    do {
      let reply = try await phone.exchange(command)
      guard reply.ok else { note = receipt(reply.status); return }
      switch command {
      case .files:
        rows = (reply.items ?? []).compactMap { if case .file(let f) = $0 { return f }; return nil }
        note = rows.isEmpty ? "交换目录为空" : "共 \(rows.count) 个文件"
      case .upload: note = "已写入 Mac 交换目录，点刷新查看。"
      case .download(let name):
        guard let raw = reply.data, let bytes = Data(base64Encoded: raw), bytes.count <= 1048576 else {
          note = "下载不完整，请重新获取"; return
        }
        filename = name
        document = ExchangeFile(bytes)
        note = "请选择保存位置"
        saving = true
      default: break
      }
    } catch is ReceiptWatch { note = "请回到首页核对中断的任务，勿重新上传。" }
    catch { note = "未收到确认，请刷新核对。" }
  }
}
