import AppKit
import ApplicationServices
import ScreenCaptureKit
import Foundation

private func emit(_ result: [String: Any]) -> Never {
    guard let bytes = try? JSONSerialization.data(withJSONObject: result) else { exit(2) }
    FileHandle.standardOutput.write(bytes)
    exit(0)
}
private func refuse(_ status: String) -> Never { emit(["ok": false, "status": status]) }

@available(macOS 14.0, *)
private func captureMainScreen() async {
    guard CGPreflightScreenCaptureAccess() else {
        CGRequestScreenCaptureAccess()
        refuse("screen_permission")
    }
    do {
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        guard let main = content.displays.first(where: { $0.displayID == CGMainDisplayID() }) else { refuse("screen_failed") }
        let filter = SCContentFilter(display: main, excludingWindows: [])
        let options = SCStreamConfiguration()
        options.width = min(1500, main.width)
        options.height = max(1, options.width * main.height / main.width)
        options.showsCursor = false
        let image = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: options)
        let rep = NSBitmapImageRep(cgImage: image)
        for quality in [0.75,0.55,0.35,0.2] {
            if let data = rep.representation(using:.jpeg,properties:[.compressionFactor:quality]),data.count <= 1048576 {
                emit(["ok":true,"status":"captured","image":data.base64EncodedString()])
            }
        }
        refuse("too_large")
    } catch { refuse("screen_failed") }
}

private func handleWindow(_ op: String, _ path: String) -> Never {
    guard let app = NSWorkspace.shared.runningApplications.first(where: {
        $0.bundleURL?.path == path && !$0.isTerminated && $0.isFinishedLaunching
    }) else { refuse("not_running") }
    if op == "hide" {
        guard app.isHidden || app.hide() else { refuse("window_failed") }
        emit(["ok":true,"status":"hide_requested"])
    }
    if op == "show" {
        if app.isHidden { _ = app.unhide() }
        let activated = app.activate(options: [])
        guard activated || app.isActive else { refuse("window_failed") }
        emit(["ok":true,"status":"show_requested"])
    }
    guard AXIsProcessTrusted() else { refuse("accessibility_required") }
    let root = AXUIElementCreateApplication(app.processIdentifier)
    var focused: CFTypeRef?
    guard AXUIElementCopyAttributeValue(root,kAXFocusedWindowAttribute as CFString,&focused) == .success,
          let value = focused, CFGetTypeID(value) == AXUIElementGetTypeID() else { refuse("no_window") }
    let window = value as! AXUIElement
    guard let screen = NSScreen.screens.first else { refuse("no_window") }
    let box = screen.visibleFrame
    let width = op=="fill" ? box.width : floor(box.width/2)
    var origin = CGPoint(x:box.minX+(op=="right" ? box.width-width : 0),y:screen.frame.maxY-box.maxY)
    var size = CGSize(width:width,height:box.height)
    guard let point = AXValueCreate(.cgPoint,&origin),let dimensions = AXValueCreate(.cgSize,&size) else { refuse("window_failed") }
    guard AXUIElementSetAttributeValue(window,kAXSizeAttribute as CFString,dimensions) == .success,
          AXUIElementSetAttributeValue(window,kAXPositionAttribute as CFString,point) == .success else { refuse("window_failed") }
    // Applications may accept a resize request but clamp the actual window.
    for _ in 0..<5 {
        Thread.sleep(forTimeInterval:0.1)
        var p:CFTypeRef?, s:CFTypeRef?
        var actual=CGPoint.zero, extent=CGSize.zero
        guard AXUIElementCopyAttributeValue(window,kAXPositionAttribute as CFString,&p) == .success,
              AXUIElementCopyAttributeValue(window,kAXSizeAttribute as CFString,&s) == .success,
              let p,let s,CFGetTypeID(p)==AXValueGetTypeID(),CFGetTypeID(s)==AXValueGetTypeID(),
              AXValueGetValue(p as! AXValue,.cgPoint,&actual),AXValueGetValue(s as! AXValue,.cgSize,&extent) else {continue}
        if abs(actual.x-origin.x)<=3 && abs(actual.y-origin.y)<=3 &&
           abs(extent.width-size.width)<=3 && abs(extent.height-size.height)<=3 {
            emit(["ok":true,"status":"layout_verified"])
        }
    }
    refuse("layout_unconfirmed")
}

func runMacControls() {
    let args = CommandLine.arguments
    guard args.count >= 3, args[1] == "phone-controls" else { return }
    switch args[2] {
    case "chooseReadingFolder", "chooseAIResource", "chooseRemoteResource", "chooseProject":
        guard args.count == 4 else { refuse("invalid_input") }
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        app.activate(ignoringOtherApps: true)
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.canCreateDirectories = false
        panel.prompt = "允许只读"
        panel.message = "允许「" + args[3] + "」的已登录网页查看此文件夹内现有和新增的支持文件。仅当前层，文件名和预览经过云中转。选择后替换原目录。"
        if args[2] == "chooseProject" {
            panel.prompt = "授权项目状态"
            panel.message = "允许「" + args[3] + "」持续查看所选项目的名称、Git 版本、文件数量、修改时间、变化状态与最近检查结果。递归检查文件元数据，无源码读取或执行权限。远程连接经云中转。选择后替换原项目。"
        }
        if args[2] == "chooseRemoteResource" {
            panel.prompt = "授权远程只读"
            panel.message = "允许「" + args[3] + "」在本次连接授权有效期内持续搜索和读取本层现有和新增的 TXT、MD、CSV（每份最多 32 KiB）。这是新增授权，原目录仍保留。查询、目录名、文件名和正文经 Neo 云中转交给远程 AI。请选择不含密码或密钥的专用目录。可在网关撤销。"
        }
        if args[2] == "chooseAIResource" {
            panel.message = "允许本机 AI 客户端「" + args[3] + "」持续搜索和读取本层现有及新增的 TXT、MD、CSV（每份最多 32 KiB）。这是新增授权，原目录仍保留。目录名和内容可能交给其模型。请选择不含密钥或隐私的专用目录。可在网关撤销。"
        }
        guard panel.runModal() == .OK, let url = panel.url else { refuse("cancelled") }
        emit(["ok":true,"path":url.resolvingSymlinksInPath().path])
    case "preview": renderPage(args)
    case "wxSnapshot","wxReply": wxControl(args[2])
    case "read":
        let paste = NSPasteboard.general
        if paste.types?.contains(where: { ["org.nspasteboard.ConcealedType","org.nspasteboard.TransientType"].contains($0.rawValue) }) == true { refuse("protected_clip") }
        guard let text = paste.string(forType:.string), !text.isEmpty else { refuse("empty_clip") }
        guard text.utf8.count <= 16384 else { refuse("too_large") }
        emit(["ok":true,"status":"clip_read","text":text])
    case "write":
        let bytes = FileHandle.standardInput.readDataToEndOfFile()
        guard bytes.count <= 16384,let text = String(data:bytes,encoding:.utf8),!text.isEmpty else { refuse("invalid_input") }
        let paste = NSPasteboard.general
        paste.clearContents()
        guard paste.setString(text,forType:.string) else { refuse("clip_failed") }
        emit(["ok":true,"status":"clip_written","characters":text.count])
    case "screen":
        if #available(macOS 14.0, *) {
            Task { await captureMainScreen() }
            RunLoop.main.run()
        }
        refuse("screen_failed")
    case "show","hide","left","right","fill":
        guard args.count == 4 else { refuse("invalid_input") }
        handleWindow(args[2],args[3])
    default: refuse("invalid_input")
    }
}

private struct ChatRow: Codable, Equatable {
    let text: String
    let sender: String
    let incoming: Bool
    let stamp: String
}
private struct ChatRequest: Decodable {
    let contact: String?
    let rows: [ChatRow]?
    let reply: String?
}
private func wxControl(_ op: String) -> Never {
    guard AXIsProcessTrusted() else { refuse("accessibility_required") }
    guard let input = try? JSONDecoder().decode(ChatRequest.self, from:FileHandle.standardInput.readDataToEndOfFile()) else {refuse("invalid_input")}
    guard let app=NSWorkspace.shared.frontmostApplication,app.bundleIdentifier=="com.tencent.xinWeChat",!app.isHidden else {refuse("wx_front")}
    let root=AXUIElementCreateApplication(app.processIdentifier)
    AXUIElementSetMessagingTimeout(root,0.35)
    func attr(_ e:AXUIElement,_ k:String)->CFTypeRef?{
        var out:CFTypeRef?
        guard AXUIElementCopyAttributeValue(e,k as CFString,&out) == .success else{return nil}
        return out
    }
    func str(_ e:AXUIElement,_ k:String)->String{attr(e,k) as? String ?? ""}
    func role(_ e:AXUIElement)->String{str(e,"AXRole")}
    func label(_ e:AXUIElement)->String{
        for k in ["AXValue","AXTitle","AXDescription"]{
            let s=str(e,k).trimmingCharacters(in:.whitespacesAndNewlines)
            if !s.isEmpty{return s}
        }
        return ""
    }
    func kids(_ e:AXUIElement)->[AXUIElement]{attr(e,"AXChildren") as? [AXUIElement] ?? []}
    func rect(_ e:AXUIElement)->CGRect?{
        guard let p=attr(e,"AXPosition"),let s=attr(e,"AXSize"),CFGetTypeID(p)==AXValueGetTypeID(),CFGetTypeID(s)==AXValueGetTypeID() else{return nil}
        var pos=CGPoint.zero, size=CGSize.zero
        guard AXValueGetValue(p as! AXValue,.cgPoint,&pos),AXValueGetValue(s as! AXValue,.cgSize,&size) else{return nil}
        return CGRect(origin:pos,size:size)
    }
    guard let w=attr(root,"AXFocusedWindow"),CFGetTypeID(w)==AXUIElementGetTypeID() else{refuse("wx_front")}
    let window=w as! AXUIElement
    func verify(){
        guard app.isActive,let now=attr(root,"AXFocusedWindow"),CFEqual(now,window),attr(window,"AXMinimized") as? Bool != true else{refuse("wx_changed")}
    }
    func collect(_ node:AXUIElement,_ depth:Int,_ inside:Bool=false)->[AXUIElement]{
        if depth==0{return []}
        let r=role(node)
        if ["AXMenuBar","AXWebArea","AXSheet","AXTextField"].contains(r){return []}
        if ["AXTable","AXList","AXOutline","AXTextArea","AXButton","AXStaticText","AXScrollBar"].contains(r){return [node]}
        if !inside && r=="AXRow"{return []}
        return kids(node).prefix(80).flatMap{collect($0,depth-1,inside)}
    }
    func snapshot()->([ChatRow],[AXUIElement],CGRect){
        verify()
        let nodes=collect(window,12)
        let lists=nodes.filter{e in
            guard ["AXTable","AXList","AXOutline"].contains(role(e)) else{return false}
            let tags=["AXDescription","AXTitle","AXIdentifier"].map{str(e,$0).lowercased()}
            return tags.contains{["消息","聊天消息","聊天记录","消息列表","聊天内容","messages","message list","chat messages","messagelist","chatmessagelist"].contains($0)}
        }
        guard lists.count==1,let list=lists.first,let bounds=rect(list),bounds.width>100,bounds.height>40 else{refuse("wx_unverified")}
        let vis=(attr(list,"AXVisibleRows") as? [AXUIElement]) ?? (attr(list,"AXVisibleChildren") as? [AXUIElement]) ?? []
        guard !vis.isEmpty else{refuse("wx_unverified")}
        if let name=input.contact {
            let headers=nodes.filter{e in
                guard role(e)=="AXStaticText",let b=rect(e),b.midX>=bounds.minX,b.midX<=bounds.maxX,b.maxY<=bounds.minY+4,b.maxY>=bounds.minY-100 else{return false}
                return label(e)==name
            }
            guard !name.isEmpty,headers.count==1 else{refuse("wx_contact")}
            let all=(attr(list,"AXRows") as? [AXUIElement]) ?? kids(list)
            guard let final=all.last,let end=vis.last,CFEqual(final,end) else{refuse("wx_bottom")}
        }
        var result=[ChatRow]()
        for row in vis.suffix(50){
            guard let b=rect(row),bounds.contains(b),!b.isEmpty else{if input.contact != nil && CFEqual(row,vis.last!){refuse("wx_bottom")};continue}
            let children=collect(row,7,true)
            let texts=children.filter{role($0)=="AXStaticText"}.compactMap{e->String? in
                guard let frame=rect(e),bounds.contains(frame) else{return nil}
                let s=label(e)
                return s.isEmpty ? nil:s
            }
            let avatars=children.filter{role($0)=="AXButton" && str($0,"AXDescription").hasSuffix("的头像")}
            let sender=avatars.count==1 ? String(str(avatars[0],"AXDescription").dropLast(3)):""
            let incoming=avatars.count==1 && (rect(avatars[0])?.midX ?? bounds.maxX)<bounds.midX
            let text=texts.filter{$0 != sender}.joined(separator:" ")
            if text.isEmpty {
                if input.contact != nil && CFEqual(row,vis.last!){refuse("wx_unverified")}
                continue
            }
            result.append(ChatRow(text:String(text.prefix(1200)),sender:sender,incoming:incoming,stamp:str(row,"AXIdentifier")))
        }
        verify()
        guard !result.isEmpty else{refuse("wx_unverified")}
        return (result,nodes,bounds)
    }
    let (rows,nodes,bounds)=snapshot()
    if op=="wxSnapshot"{
        guard let encoded=try? JSONEncoder().encode(rows),let data=try? JSONSerialization.jsonObject(with:encoded) else{refuse("wx_unverified")}
        emit(["ok":true,"rows":data,"contact":input.contact ?? ""])
    }
    guard let name=input.contact,let reply=input.reply,!reply.isEmpty,reply.count<=300,rows==input.rows,rows.last?.sender==name,rows.last?.incoming==true else{refuse("wx_changed")}
    func below(_ e:AXUIElement)->Bool{
        guard let b=rect(e) else{return false}
        return b.minY>=bounds.maxY-3 && b.midX>=bounds.minX && b.midX<=bounds.maxX
    }
    let editors=nodes.filter{role($0)=="AXTextArea" && below($0)}
    let senders=nodes.filter{role($0)=="AXButton" && below($0) && ["发送","Send"].contains(label($0))}
    guard editors.count==1,senders.count==1,let editor=editors.first,let send=senders.first,attr(editor,"AXValue") as? String=="" else{refuse("wx_editor")}
    verify()
    guard AXUIElementSetAttributeValue(editor,"AXValue" as CFString,reply as CFString) == .success else{refuse("wx_editor")}
    let check=snapshot()
    guard check.0==rows,check.1.contains(where:{CFEqual($0,editor)}),check.1.contains(where:{CFEqual($0,send)}),str(editor,"AXValue")==reply,attr(send,"AXEnabled") as? Bool==true else{refuse("wx_changed")}
    verify()
    guard AXUIElementPerformAction(send,"AXPress" as CFString) == .success else{refuse("wx_uncertain")}
    emit(["ok":true,"status":"wx_requested"])
}

import ImageIO
import PDFKit

// Input is a bounded snapshot read by the exchange directory handler.
private func renderPage(_ args: [String]) -> Never {
    guard args.count == 5, let page = Int(args[4]), page > 0 else { refuse("invalid_input") }
    let data = FileHandle.standardInput.readDataToEndOfFile()
    guard data.count <= 1048576 else { refuse("too_large") }
    let image: NSImage
    var pages = 1
    if args[3] == "pdf" {
        guard let doc = PDFDocument(data: data), !doc.isLocked,
              let sheet = doc.page(at: page - 1) else { refuse("preview_failed") }
        pages = doc.pageCount
        let size = sheet.bounds(for: .cropBox).size
        guard size.width > 0, size.height > 0, size.width.isFinite, size.height.isFinite else { refuse("preview_failed") }
        let scale = 1700 / max(size.width, size.height)
        image = sheet.thumbnail(of: NSSize(width:size.width * scale,height:size.height * scale), for: .cropBox)
    } else {
        guard page == 1, let src = CGImageSourceCreateWithData(data as CFData, nil),
              let type = CGImageSourceGetType(src),
              ["public.jpeg","public.png","public.heic","public.heif","org.webmproject.webp"].contains(type as String),
              let cg = CGImageSourceCreateThumbnailAtIndex(src, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways:true,
                kCGImageSourceCreateThumbnailWithTransform:true,
                kCGImageSourceThumbnailMaxPixelSize:1700
              ] as CFDictionary) else { refuse("preview_failed") }
        image = NSImage(cgImage:cg,size:.zero)
    }
    guard let cg = image.cgImage(forProposedRect:nil,context:nil,hints:nil) else { refuse("preview_failed") }
    let rep = NSBitmapImageRep(cgImage:cg)
    for q in [0.82,0.62,0.4,0.22] {
        if let bytes = rep.representation(using:.jpeg,properties:[.compressionFactor:q]), bytes.count <= 900000 {
            emit(["ok":true,"status":"preview_ready","image":bytes.base64EncodedString(),"page":page,"pages":pages])
        }
    }
    refuse("preview_failed")
}
