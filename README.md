# Devicor

Devicor translates a device identifier into a model name, such as `SM-S918B` → **Samsung Galaxy S23 Ultra**. When the browser withholds the model, it returns one supported label instead of guessing from screen dimensions.

**[Try it on your device](https://fir3st.github.io/devicor/)**

## Browser usage

Copy `devicor.js`, `signals.js`, `catalog-store.js`, and the `catalog/` directory to the same directory on your HTTPS site. No build step, API key, or runtime dependencies are required.

```html
<script type="module">
  import { detectDevice } from './devicor.js';

  const device = await detectDevice();
  console.log(device.label, device.deviceType, device.match);
</script>
```

| Reported information | `label` | `match` |
| --- | --- | --- |
| Native Apple identifier `iPhone15,4` or model number `A3090` | `iPhone 15` | `reported` |
| Facebook or Messenger `FBDV/iPhone15,4` | `iPhone 15` | `reported` |
| Instagram or Threads `(iPhone15,4; ...)` | `iPhone 15` | `reported` |
| Native app bridge `__DEVICOR_APPLE_IDENTIFIER__` | `iPhone 15` | `reported` |
| Standard iPhone Safari user agent | `iPhone` | `family` |
| Android model `SM-S918B` | `Samsung Galaxy S23 Ultra` | `reported` |
| Android model `M10` and brand `AOC` | `AOC M10c` | `reported` |
| Android model `M10` alone | `M10` | `code` |

Use `label` for display. For **model-level analytics**, count only `match === 'reported'`: it means the reported identifier maps to one catalog entry, not that the physical device was authenticated. Other match levels are `code`, `family`, `type`, and `unknown`.

## Exact iPhone model

Safari does not expose the hardware model. This is a platform limit, not a parser gap:

- WebKit sends a generic `iPhone` user agent. Safari and other iOS browsers have no UA Client Hints (`navigator.userAgentData` is unavailable).
- `UIDevice.current.model` returns only `iPhone`; the exact hardware identifier requires `utsname.machine` in a native app.
- [51Degrees](https://51degrees.com/documentation/_device_detection__features__apple_detection.html), which fingerprints screen, GPU, colour gamut and rendered 3D geometry, still returns a **group** for an iPhone 15: 80.45% of submissions resolve to “iPhone 14 Pro, iPhone 15”.
- [WURFL](https://docs.scientiamobile.com/documentation/wurfl-js/wurflDotjs-getting-started-guide) returns specific iPhone models in its commercial tier, but documents candidate matches and misidentification between consecutive generations.

No JavaScript library can guarantee `iPhone 15` over `iPhone 14 Pro` from Safari alone: both report 393 × 852 at DPR 3, use an A16 chip, have 6 GB RAM and a Dynamic Island.

Exact identification works when the identifier is present:

| Context | Signal |
| --- | --- |
| Facebook, Messenger | `FBDV/iPhone15,4` in the in-app browser UA |
| Instagram, Threads | `(iPhone15,4; ...)` in the in-app browser UA |
| Your iOS app (WKWebView) | `window.__DEVICOR_APPLE_IDENTIFIER__` injected by [ios/DevicorBridge.swift](ios/DevicorBridge.swift) |
| Native app calling JS directly | `detectDevice({ appleIdentifier: 'iPhone15,4' })` |
| Server receiving an app request | `X-Devicor-Apple-Identifier: iPhone15,4` passed to `fromHeaders()` |
| Signed-in app user on your website | server-rendered `<meta name="devicor:apple-identifier" content="iPhone15,4">` |

For a `WKWebView` you control, add the bridge before loading the page:

```swift
import WebKit

let configuration = WKWebViewConfiguration()
configuration.userContentController.addUserScript(Devicor.userScript())
let webView = WKWebView(frame: .zero, configuration: configuration)
```

The script sets `window.__DEVICOR_APPLE_IDENTIFIER__` from `utsname.machine` at document start; `detectDevice()` reads it automatically. If a signed-in user has already sent that identifier from your app to your backend, the backend can render it into the page instead:

```html
<meta name="devicor:apple-identifier" content="iPhone15,4">
```

### Safari extension

A Safari Web Extension can read `utsname.machine` through native messaging and write `data-devicor-apple-identifier` into every page. The complete extension is in [safari-extension](safari-extension/README.md). It must be installed per device, so use it for your own device, an internal app, or a managed fleet. For anonymous analytics, distribute it to visitors or use the in-app path.

### Shortcut

For your own iPhone without Xcode, create a Shortcut: **Get Device Details → Device Model**, **URL Encode**, then **Open URLs** with `https://fir3st.github.io/devicor/?model=[URL Encoded Text]`. The demo maps the value through the catalog and shows the exact model with `source: shortcut`. This is user-declared and requires one tap each time.

A native app can also append `Devicor/iPhone15,4` to its WebView UA. `identify()` accepts `appleIdentifier`, `modelName` and `source` fields for custom integrations.

## Other inputs

```js
import { createDetector } from './devicor.js';

const detector = createDetector({ catalogURL: '/assets/devicor/catalog/' });
const device = await detector.identify({
  platform: 'Android', modelHint: 'M10',
  brandHint: 'Pritom', androidDevice: 'M10_A06_EEA',
});
console.log(device.label); // Pritom M10_A06_EEA
```

`identify()` only uses the signals you supply. `androidDevice` is Android's `Build.DEVICE`, not the build number. The detector also accepts `appleIdentifier`, `modelName`, `userAgent`, `formFactors`, `mobile`, and `maxTouchPoints`.

On a server, configure an absolute catalog URL and call `await detector.fromHeaders(request.headers)` with a Fetch API `Headers` object. Send `Accept-CH: Sec-CH-UA-Model, Sec-CH-UA-Form-Factors` on HTTPS responses to request optional hints on subsequent requests. Clients can omit them. `fromHeaders()` also reads `X-Devicor-Apple-Identifier` and `X-Devicor-Model` for native-app integrations.

Results include `label`, `deviceType`, `family`, `brand`, `model`, `modelCode`, `match`, `source`, `catalogStatus`, and `catalogRevision`. `source` distinguishes `native-bridge`, `safari-extension`, `shortcut`, `app-user-agent`, `client-hints`, and `user-agent`. When migrating from v1, read `label` instead of `candidates`, and deploy the new modules and catalog together.

## Catalog updates

Every **Monday at 04:17 UTC**, [Update device catalog](https://github.com/Fir3st/devicor/actions/workflows/catalog.yml) reads [Google Play's device list](https://support.google.com/googleplay/answer/1727131) and [AppleDB](https://github.com/littlebyteorg/appledb/blob/main/API.md), validates the generated files, and runs the detector tests. If the data changed, it opens or updates one pull request. **Review and merge the PR** to publish the new catalog and demo. No changes means no new PR. Use **Run workflow** for an on-demand refresh.

For a fork, set **Settings → Pages → Source** to **GitHub Actions**, and enable **Allow GitHub Actions to create and approve pull requests** under **Settings → Actions → General**. The workflow only creates or updates a PR; it does not approve it. The deployment workflow targets `main`. If you host your own copy, deploy the updated `catalog/` directory to your site after merging.

Each detection fetches at most one catalog file. By default the detector rechecks it after 24 hours of use and falls back to the last valid copy if a refresh fails. `refreshAfterMs` sets the interval; `storage: null` keeps the cache in memory only. The library sends no analytics events and does not assign visitor IDs.

## Local development

```sh
node --test                      # Node 22.13+
python3 -m http.server 8000       # open http://localhost:8000/
python3 tools/update_catalog.py   # regenerate the catalog (Python 3.8+)
swiftc -typecheck ios/DevicorBridge.swift  # macOS with Xcode
```
