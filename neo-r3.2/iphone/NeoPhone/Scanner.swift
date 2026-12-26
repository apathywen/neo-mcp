#if os(iOS)
import SwiftUI
import VisionKit
import Vision

struct Scanner: UIViewControllerRepresentable {
    let completed: (String) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(completed) }
    func makeUIViewController(context: Context) -> DataScannerViewController {
        let scanner = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])], recognizesMultipleItems: false)
        scanner.delegate = context.coordinator
        DispatchQueue.main.async {
            do { try scanner.startScanning() }
            catch { context.coordinator.finish("") }
        }
        return scanner
    }
    func updateUIViewController(_ uiViewController: DataScannerViewController, context: Context) {}
    static func dismantleUIViewController(_ uiViewController: DataScannerViewController, coordinator: Coordinator) {
        coordinator.done = true
        uiViewController.stopScanning()
    }
    @MainActor final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let completed: (String) -> Void
        var done = false
        init(_ completed: @escaping (String)->Void) { self.completed = completed }
        func finish(_ link: String) {
            guard !done else { return }
            done = true
            completed(link)
        }
        func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            for item in addedItems {
                if case .barcode(let code) = item, let text = code.payloadStringValue {
                    dataScanner.stopScanning()
                    finish(text)
                    return
                }
            }
        }
    }
}
#endif
