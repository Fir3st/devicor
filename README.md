# Devicor

Devicor returns one device model from the browser. It uses reported identifiers first and estimates the most likely iPhone model when Safari hides the identifier. Visitors don't need to install anything or grant permissions.

**[Try it on your device](https://fir3st.github.io/devicor/)**

## Browser usage

Copy `devicor.js`, `signals.js`, `catalog-store.js`, `iphone-estimate.js`, and the `catalog/` directory to the same directory on your HTTPS site. Deploy the four modules and catalog together. No build step, API key, or runtime dependencies are required.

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
| Safari, 393 × 852 CSS px at DPR 3, no AV1, no measured fast refresh | `iPhone 15` | `estimated` |
| Same display and no AV1, measured 120 Hz | `iPhone 14 Pro` | `estimated` |
| Same display, WebGPU reports BC texture support, no measured fast refresh | `iPhone 16` | `estimated` |
| Android model `SM-S918B` | `Samsung Galaxy S23 Ultra` | `reported` |
| Android model `M10` and brand `AOC` | `AOC M10c` | `reported` |
| Android model `M10` alone | `M10` | `code` |

Use `label` for display. For **model-level analytics**, keep `estimated` and `reported` separate. `reported` means a supplied identifier or model name maps to one catalog entry, not that the physical device was authenticated. Other match levels are `code`, `family`, `type`, and `unknown`.

## How iPhone estimation works

1. Match `screen.width`, `screen.height`, and DPR against standard and Display Zoom modes, in either orientation. Rule out models that could not run the reported iOS version and use an explicitly named Apple chip from WebGL when available.
2. On compatible Safari versions, read `texture-compression-bc` from the Apple WebGPU adapter. On iPhone, this distinguishes Apple8 GPUs such as the A16 in iPhone 15 from Apple9 GPUs such as the A18 in iPhone 16. A missing, fallback, or redacted adapter is **unknown**, not a negative. Devicor does not create a GPU device or run a benchmark.
3. Observe fast rendering cadence and test AV1 with known-good codecs as controls. WebKit's WebM AV1 path checks for a hardware decoder. An MP4 `probably` response alone is not enough: Devicor checks Media Capabilities for a power-efficient decode. GPU capabilities and observed fast cadence take precedence over conflicting codec results. An observed 60 fps is **not** evidence against ProMotion.
4. Prefer an exact screen size over a near match, and standard display over Display Zoom among otherwise equal matches. Break remaining ties with the configured or bundled usage order, then release date. If all four standard 393 × 852 profiles remain indistinguishable, the default is iPhone 15 based on the usage snapshot, not on a hardware match.

`estimate.confidence` is `medium` for a single compatible catalog model with an exact screen size and `low` for a tie-break, near match, or conflicting optional observations. These are evidence grades, **not measured probabilities**. `estimate.evidence` explains the choice without exposing a list of other models. A 60 Hz iPhone 14 Pro in Safari can still be labeled `iPhone 15` if the available signals are identical. A missing compatible profile falls back to the known device family; it does not guess a random phone.

You can pass `iphoneOrder: ['iPhone 14 Pro', 'iPhone 15']` to `createDetector()` **if that ordering reflects your audience's independently measured usage**. It only breaks unresolved ties. `estimateIPhone: false` preserves reported-only behavior. `identify()` accepts captured `width`, `height`, `dpr`, `chip` (such as `A16`), `gpuBc` (boolean when known), `av1` (boolean when corroborated), and `refreshHz`. Only `detect()` performs the browser probes. `estimate.observed` and the demo's **Signals** panel expose the GPU, codec, and observed frame cadence results; `null` means unavailable or not checked.

### Research and data

- [detect-apple-device](https://github.com/gormlabenz/detect-apple-device) is an open-source example of screen matching. [iOS Resolution](https://www.ios-resolution.com/) supplies logical display modes; [AppleDB](https://github.com/littlebyteorg/appledb/blob/main/API.md) supplies model names, release dates and chips. OS compatibility is checked against [iOS Ref](https://iosref.com/ios).
- Apple documents BC texture support by GPU family in the [Metal Feature Set Tables](https://developer.apple.com/metal/Metal-Feature-Set-Tables.pdf). [WebKit's WebGPU implementation](https://github.com/WebKit/WebKit/blob/20eaa761a17cddfa7df1a0db999d84f9eff35bff/Source/WebGPU/WebGPU/HardwareCapabilities.mm#L127-L132) exposes Metal's BC capability; WebGPU is available from [Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#webgpu).
- WebKit documents [hardware-dependent AV1](https://webkit.org/blog/14445/webkit-features-in-safari-17-0/#av1), [WebM on iOS 17.4+](https://webkit.org/blog/15063/webkit-features-in-safari-17-4/#media), [the iOS version freeze](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#update-to-ua-string), and [the 60 fps cap](https://bugs.webkit.org/show_bug.cgi?id=294338). Its [WebM implementation](https://github.com/WebKit/WebKit/blob/c1666fc1689e20fe8613ddf27d5569dd16d463c3/Source/WebCore/platform/graphics/cocoa/SourceBufferParserWebM.cpp#L1558) explicitly requires the AV1 hardware decoder.
- [DeviceAtlas](https://deviceatlas.com/resources/clientside/ios-hardware-identification) and [51Degrees](https://51degrees.com/documentation/_device_detection__features__apple_detection.html) report collisions between the iPhone 14 Pro and iPhone 15 despite client-side probes. Devicor ranks its own compatible profiles; it doesn't call these services or run rendering hashes or CPU benchmarks.
- Default tie-breaks use the top ten by app usage in the [TelemetryDeck iPhone survey](https://telemetrydeck.com/survey/apple/iPhone/models/) for the week of 2026-10-26 ([CSV snapshot](https://cdn.sanity.io/files/8botbl6i/production/5b06346e99e688cee194d25c0e378af7343910a7.csv)). That sample ranks iPhone 15 ahead of iPhone 16; it is not a measure of your Safari visitors. Only the ordering, not market-share estimates, is bundled.

## Exact iPhone model

Some in-app browsers report model IDs in their user agent, such as Facebook's `FBDV/iPhone15,4` or Instagram's `(iPhone15,4; ...)`; Devicor prefers those to estimates. An existing native app can call `detectDevice({ appleIdentifier })`, append `Devicor/<identifier>` to its WebView user agent, or use the [optional WKWebView bridge](ios/DevicorBridge.swift). Those integrations are not needed for browser detection.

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

Results include `label`, `deviceType`, `family`, `brand`, `model`, `modelCode`, `match`, `source`, `catalogStatus`, and `catalogRevision`. For an estimate, `modelCode` remains `null` and `estimate` describes the choice. When migrating from v2, handle the new `estimated` match level or disable it with `estimateIPhone: false`.

## Catalog updates

Every **Monday at 04:17 UTC**, [Update device catalog](https://github.com/Fir3st/devicor/actions/workflows/catalog.yml) reads [Google Play's device list](https://support.google.com/googleplay/answer/1727131), AppleDB, and iOS Resolution, validates the generated files, and runs the detector tests. New iPhone display profiles enter the catalog once both sources have them. **Review and merge the PR** to publish changes. No changes means no new PR. Use **Run workflow** for an on-demand refresh.

For a fork, set **Settings → Pages → Source** to **GitHub Actions**, and enable **Allow GitHub Actions to create and approve pull requests** under **Settings → Actions → General**. The workflow only creates or updates a PR; it does not approve it. The deployment workflow targets `main`. If you host your own copy, deploy the updated `catalog/` directory to your site after merging.

Each detection fetches at most one catalog file. The iPhone profile catalog is under 10 kB uncompressed. Extra probes run in parallel only when they can distinguish matching models, with a 180 ms wait limit for each asynchronous probe. The detector rechecks catalog data after 24 hours and falls back to the last valid copy if a refresh fails. `refreshAfterMs` sets the interval; `storage: null` keeps the cache in memory only. The probes run locally, send no analytics events, and do not assign visitor IDs.

## Local development

```sh
node --test                      # Node 22.13+
python3 -m http.server 8000       # open http://localhost:8000/
python3 tools/update_catalog.py   # regenerate the catalog (Python 3.8+)
swiftc -typecheck ios/DevicorBridge.swift  # macOS with Xcode
```
