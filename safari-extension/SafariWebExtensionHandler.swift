import SafariServices

/// Replies to the background script with the exact hardware identifier.
/// Add this file and `ios/DevicorBridge.swift` to the Safari Extension target.
class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        let response = NSExtensionItem()
        response.userInfo = [SFExtensionMessageKey: ["identifier": Devicor.hardwareIdentifier]]
        context.completeRequest(returningItems: [response], completionHandler: nil)
    }
}
