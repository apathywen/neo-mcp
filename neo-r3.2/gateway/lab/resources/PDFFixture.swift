import AppKit
import PDFKit

let buffer = NSMutableData()
var box = CGRect(x:0,y:0,width:400,height:400)
let context = CGContext(consumer: CGDataConsumer(data: buffer)!, mediaBox:&box, nil)!
for i in 1...3 {
    context.beginPDFPage(nil)
    if i == 3 {
        let image = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:10,pixelsHigh:10,bitsPerSample:8,samplesPerPixel:3,hasAlpha:false,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        context.draw(image.cgImage!, in:box)
    } else {
        context.textPosition = CGPoint(x:30,y:200)
        let line = NSAttributedString(string:"Fixture A17 - \(i == 1 ? 86 : 91) USD",attributes:[.font:NSFont.systemFont(ofSize:16)])
        CTLineDraw(CTLineCreateWithAttributedString(line),context)
    }
    context.endPDFPage()
}
context.closePDF()
let doc = PDFDocument(data:buffer as Data)!
let url = URL(fileURLWithPath:CommandLine.arguments[1])
try (buffer as Data).write(to:url.appendingPathComponent("quotes.pdf"))
let testKey = UUID().uuidString
precondition(doc.write(to:url.appendingPathComponent("locked.pdf"),withOptions:[.userPasswordOption:testKey,.ownerPasswordOption:testKey]))
