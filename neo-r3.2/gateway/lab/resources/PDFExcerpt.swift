import Foundation
import PDFKit

// Only bounded stdin. No URL or path is interpreted.
func result() -> [String:Any] {
    guard CommandLine.arguments.count == 2, let index = Int(CommandLine.arguments[1]), index > 0 else { return ["status":"invalid_page"] }
    let limit = 2 * 1024 * 1024
    let data = FileHandle.standardInput.readData(ofLength: limit + 1)
    guard data.count <= limit else { return ["status":"too_large"] }
    guard data.starts(with: Data("%PDF-".utf8)), let doc = PDFDocument(data: data) else { return ["status":"invalid_pdf"] }
    guard !doc.isEncrypted && !doc.isLocked else { return ["status":"encrypted"] }
    guard doc.pageCount <= 100 else { return ["status":"too_many_pages"] }
    guard index <= doc.pageCount, let page = doc.page(at:index-1) else { return ["status":"invalid_page"] }
    let text = (page.string ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
    guard !text.isEmpty else { return ["status":"no_text_layer","page":index] }
    let snippet = String(text.unicodeScalars.prefix(500))
    return ["status":"excerpt","page":index,"pages":doc.pageCount,"excerpt":snippet,"clipped":snippet != text]
}
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:result()))
