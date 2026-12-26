import Foundation
import AppKit
import Photos
import ImageIO
import UniformTypeIdentifiers
runMacControls()
let root = Bundle.main.resourceURL!
func fail(_ message:String) -> Never {
 FileHandle.standardError.write(Data(message.utf8)); exit(1)
}
import ApplicationServices
if CommandLine.arguments.dropFirst().first == "app-status" {
 let requested = Set(CommandLine.arguments.dropFirst(2))
 var running = [String:String]()
 for app in NSWorkspace.shared.runningApplications {
  guard let path = app.bundleURL?.path, requested.contains(path), app.isFinishedLaunching, !app.isTerminated else { continue }
  if running[path] != "foreground" { running[path] = app.isActive ? "foreground" : app.isHidden ? "hidden" : "running" }
 }
 FileHandle.standardOutput.write(try JSONEncoder().encode(running))
 exit(0)
}
if CommandLine.arguments.dropFirst().first == "chat" {
 let target=CommandLine.arguments.last ?? ""
 guard !target.isEmpty, target.count<=40 else{fail("请指定完整会话名称")}
 guard AXIsProcessTrusted() else{
  fail("Neo 尚未获得辅助功能权限。请在 Mac 系统设置 → 隐私与安全性 → 辅助功能中允许 Neo，再重试。")
 }
 let identifier="com.tencent.xinWeChat"
 let open=Process()
 open.executableURL=URL(fileURLWithPath:"/usr/bin/open")
 open.arguments=["-b",identifier]
 try? open.run()
 Thread.sleep(forTimeInterval:1)
 guard let proc=NSRunningApplication.runningApplications(withBundleIdentifier:identifier).first else{fail("微信没有启动")}
 let root=AXUIElementCreateApplication(proc.processIdentifier)
 AXUIElementSetMessagingTimeout(root,0.45)
 func attr(_ el:AXUIElement,_ name:String)->CFTypeRef? {
  var out:CFTypeRef?
  if AXUIElementCopyAttributeValue(el,name as CFString,&out) == .success{return out}
  return nil
 }
 func str(_ el:AXUIElement,_ key:String)->String{attr(el,key) as? String ?? ""}
 var remaining=1200
 var matches=[AXUIElement]()
 func visit(_ el:AXUIElement,_ depth:Int,_ row:AXUIElement?){
  if depth>15 || remaining<=0{return}
  remaining-=1
  let role=str(el,"AXRole")
  if ["AXTextArea","AXTextField","AXWebArea","AXMenuBar"].contains(role){return}
  let candidate=role=="AXRow" ? el:row
  if let candidate=candidate, ["AXStaticText","AXRow","AXCell"].contains(role){
   let titles=["AXTitle","AXDescription","AXValue"].map{str(el,$0).trimmingCharacters(in:.whitespacesAndNewlines)}
   if titles.contains(target), !matches.contains(where:{CFEqual($0,candidate)}){matches.append(candidate)}
  }
  for child in (attr(el,"AXChildren") as? [AXUIElement] ?? []){visit(child,depth+1,candidate)}
 }
 guard let windows=attr(root,"AXWindows") as? [AXUIElement], let window=windows.first else{fail("没有找到微信主窗口，请确认已登录。")}
 visit(window,0,nil)
 guard matches.count==1 else{fail(matches.isEmpty ? "当前微信窗口没有可识别的同名会话行。未操作。":"找到多个同名会话，未操作。")}
 let row=matches[0]
 if AXUIElementSetAttributeValue(row,"AXSelected" as CFString,kCFBooleanTrue) != .success {
  _=AXUIElementPerformAction(row,"AXPress" as CFString)
 }
 Thread.sleep(forTimeInterval:0.4)
 guard attr(row,"AXSelected") as? Bool == true else{fail("微信未报告该会话已选中，无法确认结果。")}
 print("SELECTED");exit(0)
}
if CommandLine.arguments.dropFirst().first == "photo" {
 let index = Int(CommandLine.arguments.last ?? "") ?? 0
 guard (1...20).contains(index) else { fail("请选择最近 20 张中的一张") }
 func read(_ permission:PHAuthorizationStatus) {
  guard permission == .authorized || permission == .limited else {fail("请在系统设置的隐私与安全性中允许 Neo 访问照片")}
  let options = PHFetchOptions()
  options.sortDescriptors = [NSSortDescriptor(key:"creationDate",ascending:false)]
  options.fetchLimit = index
  let assets = PHAsset.fetchAssets(with:.image,options:options)
  guard assets.count >= index else { fail("Mac 图库里没有对应照片") }
  let opts = PHImageRequestOptions()
  opts.isNetworkAccessAllowed = true
  opts.deliveryMode = .highQualityFormat
  PHImageManager.default().requestImage(for:assets.object(at:index-1),targetSize:CGSize(width:1600,height:1600),contentMode:.aspectFit,options:opts){ image, info in
   if (info?[PHImageResultIsDegradedKey] as? Bool) == true {return}
   guard let cg = image?.cgImage(forProposedRect:nil,context:nil,hints:nil) else {fail("照片暂不可用，请检查 iCloud 同步")}
   let jpg = NSBitmapImageRep(cgImage:cg).representation(using:.jpeg,properties:[.compressionFactor:0.84])
   guard let data=jpg else {fail("转换照片失败")}
   FileHandle.standardOutput.write(data); exit(0)
  }
 }
 PHPhotoLibrary.requestAuthorization(for:.readWrite){status in DispatchQueue.main.async{read(status)}}
 dispatchMain()
}
let server = Process()
server.executableURL=URL(fileURLWithPath:"/usr/local/bin/node")
server.currentDirectoryURL=root
server.arguments=["server.mjs"]
var env=ProcessInfo.processInfo.environment
env["PATH"]="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
env["NEO_APP_EXEC"]=Bundle.main.executableURL!.path
server.environment=env
let app=NSApplication.shared
let menu=NSMenu()
let submenu=NSMenu()
let item=NSMenuItem()
menu.addItem(item);item.submenu=submenu
submenu.addItem(withTitle:"打开 Neo",action:#selector(Delegate.show),keyEquivalent:"o")
submenu.addItem(withTitle:"退出 Neo",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
app.mainMenu=menu
class Delegate:NSObject,NSApplicationDelegate {
 @objc func show(){
  let p=Process()
  p.executableURL=URL(fileURLWithPath:"/usr/bin/open")
  p.arguments=["-na","Google Chrome","--args","--app=http://127.0.0.1:18742/","--user-data-dir="+NSHomeDirectory()+"/Library/Application Support/Neo/Browser","--no-first-run","--no-default-browser-check"]
  try? p.run()
 }
 func applicationDidFinishLaunching(_ n:Notification){
  do {try server.run()} catch {fail("Neo 启动失败")}
  waitForServer(30)
 }
 func waitForServer(_ count:Int){
  URLSession.shared.dataTask(with:URL(string:"http://127.0.0.1:18742/")!){data,_,_ in
   DispatchQueue.main.async{
    if let bytes=data, String(decoding:bytes,as:UTF8.self).contains("Neo · 对话"){self.show();return}
    if count>0{DispatchQueue.main.asyncAfter(deadline:.now()+0.4){self.waitForServer(count-1)};return}
    let alert=NSAlert()
    alert.messageText="Neo 未能启动"
    alert.informativeText="请确认 Node 已安装，端口 18742 和 8080 可用。"
    alert.runModal()
    app.terminate(nil)
   }
  }.resume()
 }
 func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{show();return true}
 func applicationWillTerminate(_ n:Notification){if server.isRunning{server.terminate()}}
}
let delegate=Delegate()
submenu.items.first?.target=delegate
app.delegate=delegate
app.setActivationPolicy(.regular)
app.run()
