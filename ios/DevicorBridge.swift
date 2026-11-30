import Foundation
import WebKit

/// Injects the device's exact hardware identifier into a WKWebView.
///
/// Safari and SFSafariViewController do not allow this injection. Use it only
/// for a web view your own app owns.
enum Devicor {
    /// Examples: iPhone15,4, iPad14,3, Mac14,2.
    static var hardwareIdentifier: String {
        var info = utsname()
        uname(&info)
        return withUnsafePointer(to: &info.machine) {
            $0.withMemoryRebound(to: CChar.self, capacity: 1) {
                String(cString: $0)
            }
        }
    }

    /// Add this script before creating the web view.
    static func userScript() -> WKUserScript {
        let source = "window.__DEVICOR_APPLE_IDENTIFIER__ = \(jsonString(hardwareIdentifier));"
        return WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    private static func jsonString(_ value: String) -> String {
        let data = try! JSONSerialization.data(withJSONObject: [value])
        let array = String(decoding: data, as: UTF8.self)
        return String(array.dropFirst().dropLast())
    }
}

// Usage:
// let configuration = WKWebViewConfiguration()
// configuration.userContentController.addUserScript(Devicor.userScript())
// let webView = WKWebView(frame: .zero, configuration: configuration)
