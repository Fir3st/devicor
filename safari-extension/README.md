# Exact iPhone model in Safari
## Safari extension

Safari does not expose the hardware model to page JavaScript. This extension reads `utsname.machine` in the native Safari Extension handler and writes it to the page as `data-devicor-apple-identifier`. `detectDevice()` reads that attribute and returns `iPhone 15` instead of `iPhone`.

This is per-device: each visitor must install the extension. It is suitable for an internal app, a managed fleet, or your own device, not for anonymous analytics without distribution and consent.

### Build

1. In Xcode, create an iOS App named `Devicor`.
2. Add a **Safari Extension** target named `Devicor Extension`.
3. Replace the generated `Resources` folder with `safari-extension/Resources`.
4. Add `ios/DevicorBridge.swift` and `safari-extension/SafariWebExtensionHandler.swift` to the **extension** target.
5. Set your signing team and a unique bundle identifier for both targets.
6. Run the app on the iPhone. In **Settings → Safari → Extensions → Devicor**, enable it and allow it on the sites you use.
7. Open `https://fir3st.github.io/devicor/` (or your own page). It should show the exact model.

The content script sets `data-devicor-bridge="pending"` before page scripts run. `detectDevice()` waits up to 300 ms for `data-devicor-apple-identifier`, so an async native reply still resolves exactly. If the extension is disabled, the page falls back to `iPhone`.

The extension requests the `nativeMessaging` permission and injects one script into all HTTP(S) pages. It reads only the hardware identifier; it does not collect browsing data.

## Shortcut alternative

If you need only your own device and do not want to build an extension:

1. Open **Shortcuts** and create a shortcut.
2. Add **Get Device Details**, choose **Device Model**.
3. Add **URL Encode** with the Device Model as input.
4. Add **Open URLs** with `https://fir3st.github.io/devicor/?model=[URL Encoded Text]`.
5. Run it from the Share Sheet or a Home Screen shortcut.

The demo reads `?model=` and shows the supplied model in the lookup section, separately from live detection. This is a user-declared value, not passive detection. The browser's built-in estimate requires no Shortcut.

## Native app alternative

If your own app hosts the page in `WKWebView`, [ios/DevicorBridge.swift](../ios/DevicorBridge.swift) injects the identifier automatically at document start. That is the best path for an app you control; see the main README.

## Verification

The manifest is validated, both JavaScript files pass `node --check`, and the Swift handler typechecks together with `ios/DevicorBridge.swift`. The extension has **not** been installed on a physical iPhone in this environment, so its end-to-end Safari behavior is unverified here.
