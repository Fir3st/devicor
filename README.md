# Devicor

Devicor identifies phones, tablets, computers, TV terminals, and XR headsets in the browser. It returns a reported model when available, one grounded estimate for supported Apple hardware, or the most specific device description the browser supports. Visitors don't need to install anything or grant permissions.

**[Try it on your device](https://fir3st.github.io/devicor/)**

## Browser usage

Copy `devicor.js`, `signals.js`, `catalog-store.js`, `iphone-estimate.js`, `desktop.js`, and the `catalog/` directory to the same directory on your HTTPS site. Deploy the five modules and catalog together. No build step, API key, or runtime dependencies are required.

For iPhone OS 1 through iOS 12 the demo additionally ships `iphone-classic.js`. Loading it as a classic script exposes `window.DevicorClassic.detect()`, a synchronous firmware/display lookup that returns `null` outside recognized legacy iPhone Safari. On iOS 8–12.1 it can refine a collision using a [named WebGL renderer](https://51degrees.com/blog/device-detection-for-apple-iphone-and-ipad) when actually reported. For example, `Apple A10 GPU` distinguishes iPhone 7 in the 375 × 667 @ 2 cohort; `Apple A9 GPU` at 320 × 568 @ 2 still allows both a zoomed 6s and the first SE. Its tables are compiled from the same estimator and catalog. It needs no module loader, JSON parser, or network lookup after loading. The launch handset's archived [`Mobile/1A543a` user agent](https://www.mattcutts.com/blog/iphone-user-agent/) is recognized. Legacy execution is covered by code replay; transport and startup on historical hardware are unverified.

**Verify coverage:** `npm run verify:iphones` runs the public `identify()` API against all catalog models without model IDs, then exits nonzero and prints a counterexample for each model that has a wrong or unresolved scenario. For exact-model-only grading use `node tools/research/iphone-audit.mjs iPhone --require-single`. The [physical Safari results](tools/research/iphone-results.md#physical-safari-observations) list observed exact labels, correct pairs, failures and models without physical evidence separately from synthetic replay. A passing ordinary regression suite does not mean all models can be identified.

```html
<script type="module">
  import { detectDevice } from './devicor.js';

  const { label, formFactor } = await detectDevice();
  console.log(formFactor.type, formFactor.confidence, label);
</script>
```

### npm package preview

The public package is [`devicor`](https://www.npmjs.com/package/devicor). Preview releases use the `preview` tag so they do not replace `latest`. To build a local preview instead, run `npm pack --ignore-scripts` and install the resulting tarball into your application. The package exports ES modules and includes the `catalog/` JSON files; there are no runtime dependencies.

```js
import { createDetector } from 'devicor';

// Copy node_modules/devicor/catalog/ to this public URL when using a bundler.
const detector = createDetector({ catalogURL: '/assets/devicor/catalog/' });
const { label, formFactor } = await detector.detect();
```

In Node, use an absolute HTTP(S) `catalogURL` and call `identify()` or `fromHeaders()` instead of `detect()`. The package does not read local JSON files through Node's `fetch()` or require the demo site as a catalog host.

| Available information | `label` | `match` |
| --- | --- | --- |
| Native Apple identifier `iPhone15,4` or model number `A3090` | `iPhone 15` | `reported` |
| Facebook or Messenger `FBDV/iPhone15,4` | `iPhone 15` | `reported` |
| Instagram or Threads `(iPhone15,4; ...)` | `iPhone 15` | `reported` |
| Native app bridge `__DEVICOR_APPLE_IDENTIFIER__` | `iPhone 15` | `reported` |
| Safari, 393 × 852 CSS px at DPR 3, no AV1, no measured fast refresh | `iPhone 14 Pro / iPhone 15` | `family` |
| Safari 26.6.1, reported 414 × 896 @ 3, 393 px portrait layout at 1×, Apple WebGPU without BC and no fast cadence | `iPhone 14 Pro / iPhone 15` | `family` |
| Same display and no AV1, measured 120 Hz | `iPhone 14 Pro` | `estimated` |
| Same display, WebGPU reports BC texture support, no measured fast refresh | `iPhone 15 Pro / iPhone 16` | `family` |
| Safari, 430 × 932 CSS px at DPR 3, BC and AV1, 67 fps observed | `iPhone 15 Pro Max / iPhone 16 Plus` | `family` |
| iPhone with 466 × 678 or 626 × 890 CSS px at DPR 3 | `iPhone Duo` | `estimated` |
| Reported iOS 26.2 (not the browser version), 390 × 844 CSS px at DPR 3, corroborated AV1 | `iPhone 16e` (the 17e requires 26.3.x or later) | `estimated` |
| 375 × 667 CSS px at DPR 2, qualified 375 px layout and Apple adapter reports WebGPU subgroups | `iPhone SE (3rd generation)` | `estimated` |
| iPad Safari desktop UA, touch, 820 × 1180 at DPR 2, reported M3 chip | `iPad Air 11-inch (M3)` | `estimated` |
| Mac, M4 renderer, 1470 × 956 at DPR 2 on a verified built-in display | `MacBook Air (13-inch, M4, 2025)` | `estimated` |
| macOS Firefox, masked GPU, 32K WebGPU texture limit, 4 reported processors, ultrawide monitor | `Mac (Apple silicon)` | `family` |
| Same signals with a verified built-in 1800 × 1169 display mode at DPR 2 | `MacBook Pro (M5 series)` | `family` |
| Desktop-style Safari UA and positive immersive-VR support | `Apple Vision` (`xr`) | `family` |
| Windows 11 Client Hints and an explicitly named laptop GPU | `Windows 11 laptop` | `family` |
| Facebook's Windows app reports `FBMD/80VR` | `Lenovo Legion Y720-15IKB` | `reported` |
| Android tablet with model `SM-X710` | `Samsung Galaxy Tab S9` | `reported` |
| Android model `SM-S918B` | `Samsung Galaxy S23 Ultra` | `reported` |
| Android model `M10` and brand `AOC` | `AOC M10c` | `reported` |
| Android model `M10` alone | `M10` | `code` |
| Android model `AGS2-L09` in a `Mobile` UA | `Huawei MediaPad T5` (`tablet`) | `reported` |
| `OculusBrowser` with the shared `Quest 3` device token | `Meta Quest 3 series` (`xr`) | `code` |
| PICO 4 device token with `like Quest` and `OculusBrowser` compatibility markers | `PICO 4` (`xr`) | `reported` |
| HbbTV terminal reports `LGE; 55UJ6307-ZA` | `LG 55UJ6307-ZA` (`tv`) | `reported` |

Use `label` for display. For **model-level analytics**, keep `estimated` and `reported` separate. `reported` means a supplied identifier resolves in a catalog or the source explicitly names the model, not that the physical device was authenticated. Other match levels are `code`, `family`, `type`, and `unknown`. A `family` result can include hardware or a product line without claiming a specific model.

## Detection architecture

| Stage | Implementation |
| --- | --- |
| Collect and normalize | `signals.js` reads User-Agent, Client Hints and basic display and navigator signals, or parses HTTP headers. `identify()` accepts captured signals and does not run browser probes. |
| Resolve | `devicor.js` prefers reported IDs. `iphone-estimate.js` and `desktop.js` run platform-specific WebGL, WebGPU and capability checks when needed. `catalog-store.js` validates and caches the relevant catalog page. |
| Report | The result separates the model or family, physical form factor, and available evidence. The demo displays the raw observations under **Signals**. |

On mobile, Devicor uses the current display's size and pixel ratio. On Mac, even a single visible screen may be an external monitor. [`screen.isExtended`](https://developer.mozilla.org/en-US/docs/Web/API/Screen/isExtended) cannot establish that it is built in. Devicor does not call [`getScreenDetails()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/getScreenDetails) or request screen-management permission.

## Device type without a model

Read `formFactor.type` for the best available physical type, such as `laptop`, `desktop`, `tablet`, or `phone`. `deviceType` retains the broader category for compatibility. `formFactor.source` explains the choice, and `formFactor.confidence` is `high` for a strong report, `medium` for evidence-based inference, `low` for weak evidence or a market default, and `null` when the type is unresolved. These are evidence grades, not probabilities. Market defaults do not populate `hardware.chassis` or change `model`.

For example, an estimate of the M5 series doesn't distinguish [MacBook Pro](https://support.apple.com/en-us/126319) from a [Mac mini](https://support.apple.com/en-us/128108) or [Mac Studio](https://support.apple.com/en-us/128107) with matching hardware. The type can still be `{ type: 'laptop', source: 'mac-laptop-prior', confidence: 'low' }` while `model`, `hardware.chip`, and `hardware.chassis` are `null`. If the hardware constraints leave only desktop profiles, a CPU count can support a desktop estimate. A positive battery signal prevents that CPU-only conclusion.

If the signals cannot distinguish laptop from desktop, Devicor uses [CIRP Mac sales](https://cirpapple.substack.com/p/macbook-pro-vs-macbook-air-what-can), [Omdia PC shipments](https://omdia.tech.informa.com/pr/2026/oct/global-pc-shipments-fall-21percent-in-3q26-as-pull-forward-demand-subsides), and the [IDC ChromeOS form-factor overview](https://services.google.com/fh/files/misc/idc_business_value_of_chrome_os_paper.pdf) as ordinal defaults for Mac, Windows, and ChromeOS respectively. These samples do not measure your visitors. Filter out `source` values ending in `-prior` if your application needs hardware-based results. With no suitable default, for example on generic Linux without further signals, Devicor returns `computer` rather than choosing a chassis arbitrarily.

## Tablets and computers

- **iPad:** Safari can send a Macintosh user-agent. Devicor checks multitouch and screen size before using iPad profiles. An explicit ID wins; otherwise it combines screen/DPR and iPadOS compatibility with an exposed chip, WebGPU BC, positive fast cadence, corroborated AV1, and positive [Display P3 support](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/color-gamut). Display Zoom modes are included. If multiple profiles still tie, the result stays `iPad`. Wi-Fi, storage and regional variants are not inferred. See Apple's [iPad model guide](https://support.apple.com/en-us/108043) and [iPadOS compatibility list](https://support.apple.com/guide/ipad/ipad-models-compatible-with-ipados-27-ipad213a25b2/ipados).
- **Mac:** See the capability-based matching below. The profile catalog covers Apple silicon Macs; a reported identifier can also resolve Intel Macs.
- **Windows, Linux, ChromeOS:** Browsers do not normally expose the OEM, system model, or chassis. The `Desktop` client hint means a personal computer, not a physical desktop. Devicor reads available OS and architecture hints, the active hardware renderer, touch, and form-factor hints. [Windows 11 needs a platform-version hint](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/how-to-detect-win11); `Windows NT 10.0` alone cannot distinguish Windows 10 from 11. A GPU explicitly labeled `Laptop GPU` suggests a laptop; a positive [battery reading](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/getBattery) suggests a portable computer but can also come from a UPS. Missing battery data never implies a desktop, and touch alone never implies a tablet. A reported product line such as ThinkPad, ThinkCentre, or Surface Pro can identify the chassis; a generic OS name cannot.
- **Android tablets:** The model catalog records a type for verified tablet lines. When all entries matching the available model code, brand, and `Build.DEVICE` agree on `tablet`, that type wins over generic `Mobile` hints, even if the exact model is unresolved (`formFactor.source: 'android-model-catalog'`). For other models, Devicor still uses tablet hints, UA syntax, and recognizable model names. [Desktop mode](https://developer.chrome.com/blog/desktop-mode/) can hide both Android and its model, in which case Devicor cannot recover them reliably.

For computers, `hardware` contains `os`, `architecture`, `gpu`, `gpuApproximate`, `chip`, `logicalProcessors`, `memoryGiB`, `touch`, `battery`, `multipleDisplays`, `chassis`, and `chassisSource`. Unavailable observations are `null`; `battery: true` is a positive observation, not a battery percentage. `gpu` is the browser's renderer string, not a list of installed graphics cards. When `gpuApproximate` is `true`, the browser marked the renderer as approximate, so Devicor does not use it as an exact chip or laptop signal. CPU concurrency can be capped; RAM is a rounded browser bucket, not installed memory. `deviceType` remains `computer` or `tablet`; `hardware.chassis` refines it to `laptop`, `desktop`, `tablet`, or `portable` when supported. To turn off model estimates independently, pass `estimateIPad: false` or `estimateMac: false` to `createDetector()`.

### Mac capability matching

1. Prefer a reported Apple identifier. Otherwise use a named chip from [WebGL renderer info](https://developer.mozilla.org/en-US/docs/Web/API/WEBGL_debug_renderer_info) or a non-fallback [WebGPU adapter](https://developer.mozilla.org/en-US/docs/Web/API/GPUAdapter/info). [Firefox groups Apple GPUs](https://github.com/mozilla-firefox/firefox/blob/main/dom/canvas/SanitizeRenderer.cpp) under `Apple M1 … or similar`. This indicates Apple silicon, not an M1 chip.
2. With the chip hidden, intersect catalog profiles compatible with **positive** observations. A [logical processor count](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/hardwareConcurrency) is a lower bound, not an exact core count. [Firefox 160's Metal backend](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_160_0_RELEASE/third_party/rust/wgpu-hal/src/metal/adapter.rs#L959-L974) exposes a 32K texture limit starting at Apple10 ([Apple GPU family table](https://developer.apple.com/metal/Metal-Feature-Set-Tables.pdf)); a smaller limit does not identify an older chip. For 4K video, [Firefox's Media Capabilities implementation](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_160_0_RELEASE/dom/media/mediacapabilities/MediaCapabilities.cpp) can corroborate an AV1 hardware decoder with a positive power-efficiency report. Missing specs keep a model eligible; stale catalogs cannot rule models out with these capability constraints.
3. Use a matching [logical display mode](https://doesitfit.lol/devices/macbook) as additional, low-confidence evidence only if `identify()` receives `builtInDisplay: true` for the supplied dimensions and multiple displays are not reported. This flag is for integrations that already know the display is built in; `detect()` never sets it. A mismatch does not rule out a laptop. When multiple chip tiers still fit, Devicor can report the line or generation without selecting the standard configuration as the model.

`hardware.macProfile` contains the inferred `generation` (or `null`), the `evidence` applied, and the observed `webgpuTexture2D` and `av1PowerEfficient`. An inferred generation never fills `hardware.chip`. `identify()` accepts captured `webgpuTexture2D` and `av1PowerEfficient` in addition to the existing computer signals; it does not run probes.

#### Why Firefox can differ between a local preview and a public page

Compare `navigator.hardwareConcurrency` in the Web Console of both tabs, in the same Firefox window, without changing protection settings. Devicor reads that value directly. In the captured Firefox 160 case, 4 reported processors left both M5 and M6 compatible on the external display; 18 ruled out the known M6 profiles. The code and catalog were identical.

Mozilla's [privacy settings matrix](https://firefox-source-docs.mozilla.org/toolkit/components/antitracking/anti-tracking/etp-matrix/) explains when Fingerprinting Protection applies (including Strict mode and private windows). [Firefox 160's implementation](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_160_0_RELEASE/dom/workers/RuntimeService.cpp#L2102-L2149) returns 8 if Firefox detects at least 8 processors when tiering is active, and 4 otherwise. Its separate hardcoded resistance path also returns 8 on macOS. Without these targets, the `dom.maxHardwareConcurrency` preference can cap the count. The two observations do not identify which browser setting or other condition produced 4; there is no evidence that GitHub Pages itself imposed the cap. Devicor neither diagnoses a privacy mode from the count nor tries to bypass a cap.

### In-app Windows model reports

[node-device-detector](https://github.com/sanchezzzhak/node-device-detector) is a Matomo Device Detector port: it matches User-Agent and Client Hints against rule tables, and calls a generic macOS or Windows browser `desktop` even when the physical machine is a laptop. Devicor does not use that fallback as chassis evidence. It does read the `FBMD` field in a tagged Facebook Windows app User-Agent. Known [Lenovo 80VR](https://psref.lenovo.com/Detail/Lenovo_Legion_Y720_15?M=80VR001BUS), [80SM](https://pcsupport.lenovo.com/us/en/products/laptops-and-netbooks/300-series/310-15isk/80sm), and [80E5](https://pcsupport.lenovo.com/us/en/products/laptops-and-netbooks/lenovo-g-series-laptops/g50-80/80e5) machine types resolve locally; unrecognized codes stay `code`. A standard Firefox or Chrome User-Agent cannot supply this signal.

## XR headsets and TV terminals

- **Apple Vision:** In stock Safari 18–27, a desktop-style UA together with [positive immersive-VR support](https://webkit.org/blog/15865/webkit-features-in-safari-18-0/#webxr) can identify the Apple Vision family. `detect()` checks [`isSessionSupported('immersive-vr')`](https://developer.mozilla.org/en-US/docs/Web/API/XRSystem/isSessionSupported) without opening a session or requesting permission. A negative, blocked, or missing result supplies no evidence. The check does not distinguish M2 from M5; a reported identifier still wins.
- **Meta Quest and PICO:** A known headset model in the UA's system comment or a headset browser identifies `xr` before generic Linux or Android. A browser name alone does not identify a model. PICO can advertise `like Quest` and `OculusBrowser` for compatibility; PICO's own model and browser marker take precedence. [Meta documents](https://developers.meta.com/vr/documentation/web/browser-specs/) that the `Quest 3` token can also mean Quest 3S. Devicor returns `Meta Quest 3 series`, `match: 'code'`, and `model: null` for that shared token. An explicit, distinct model token can be reported. No WebXR session or permission is needed.
- **HbbTV:** Devicor reads the optional manufacturer and model fields in the [HbbTV User-Agent format](https://developer.hbbtv.org/guide/testing-and-certification/hbbtv-application-testing-and-verification). Missing, malformed, or placeholder fields leave the model unset. `tv` includes set-top boxes and other HbbTV terminals; the UA doesn't necessarily identify the attached display. Servers can use `fromHeaders()` for devices unable to run modern JavaScript.

[Matomo Device Detector's test cases](https://github.com/matomo-org/device-detector/tree/b8ce4c2b11befb9b99ddc47acb2ae6bf2701aebd/Tests/fixtures) helped identify these UA formats and Android type gaps. Devicor does not bundle Matomo's parser or data.

## How iPhone estimation works

1. Match `screen.width`, `screen.height`, and DPR against standard and Display Zoom modes, in either orientation. Use an unfrozen iOS token for launch and firmware bounds, and an explicitly named Apple chip from WebGL when available. iPhone estimation does not use a Safari, Chrome, or Firefox version as a substitute for iOS or to enable a probe. A frozen `18_6`/`18_7` OS token does not rule out newer iPhones; a desktop-style UA without iOS leaves the OS unknown. iPad OS inference is unchanged.
2. Read `texture-compression-bc` and, when informative, `subgroups` from a single Apple WebGPU adapter request. On iPhone, BC can distinguish the A16 in iPhone 15 from Apple9 GPUs such as the A18 in iPhone 16. On iPadOS, Apple documents BC exceptions for individual Apple7/8 GPUs, so their unverified support stays unknown. [WebKit gates subgroups on Metal 3](https://github.com/WebKit/WebKit/commit/ab0a2da91f2a99faf20e88c51b33b2c064a75a12), so a positive hardware observation can distinguish the A15 iPhone SE from the same-size A13 SE. An absent subgroup feature, or a missing, fallback, or redacted adapter, is **unknown**. These adapter queries do not create a GPU device.
3. Observe fast rendering cadence and test AV1 with known-good codecs as controls. WebKit's WebM AV1 path checks for a hardware decoder. An MP4 `probably` response alone is not enough: Devicor checks Media Capabilities for a power-efficient decode. Rejection in WebM does not override confirmed MP4 hardware support or turn an inconclusive MP4 result into a negative. GPU capabilities and observed fast cadence take precedence over conflicting codec results. A slow or capped cadence is **not** evidence against ProMotion.
4. Prefer an exact screen size over a near match. If two modes match equally well, a standard mode does not outrank a Display Zoom mode: the browser doesn't report which setting is active. If multiple profiles still tie, return the family and leave `model` unset. Popularity and release date do not break ties. Catalog pages retain the legacy order for older versions.

Exact legacy PowerVR renderer names can constrain an iPhone estimate even when the renderer doesn't name the SoC. For example, SGX 543 can narrow a compatible 320 × 568 @ 2 mode to `iPhone 5 / iPhone 5c`; G6430 identifies the graphics family used in iPhone 5s. This also works with a captured `gpuRenderer` passed to `identify()` and does not change the browser requirements of the modern demo.

Devicor recognizes the [iOS 12.5](https://support.apple.com/en-us/103049), [15.8](https://support.apple.com/en-us/109032), and [16.7.3+](https://support.apple.com/en-us/120301) maintenance branches from the reported OS token. The exact iOS `14.2.1` and `16.0.1` tokens also narrow to the models [eligible for those two updates](tools/research/apple-methodology.md#firmware-distribution). No additional probe is needed. In legacy cohorts the browser's Display P3 report can exclude sRGB-only models. Only on the documented iOS 15.8 branch can a working sRGB query together with a negative P3 query narrow to sRGB models. ASTC HDR in hardware WebGL 2 establishes Apple6 (A13) or later. An LDR-only report is diagnostic, not evidence against HDR-capable hardware. Captured observations can be replayed as `p3`, `srgb`, and `astcProfile` (`'hdr'` or `'ldr'`).

In ambiguous `390 × 844 @ 3` or `428 × 926 @ 3` cohorts, `detect()` can check whether a small native scroller updates faster than the page's animation callbacks. Sustained fast updates can support a low-confidence iPhone 13 Pro or 13 Pro Max estimate when it is the only compatible ProMotion model. The check is restricted to a comparable top-level portrait layout, lasts at most 460 ms once started, and skips hidden tabs and reduced-motion preferences. Slow or missing updates are not negative evidence. Diagnostics report scroll updates separately from animation callbacks; neither is a direct measurement of panel refresh rate.

With a verified 1× layout, Devicor can test color rendering in a tiny offscreen WebGL 2 framebuffer. A verified 8× multisample resolve on an Apple renderer rules out older GPU families. For example, with exact `440 × 956 @ 3` geometry, it leaves `iPhone 17 Pro Max / iPhone 18 Pro Max`. A 4× result, a failed readback or a missing renderer does not rule out newer families. The FP32 shader experiment is not used for identification because the result can change with the shader compiler. Replay accepted MSAA observations with `webGLRender: { samples: 8 }`.

A WebKit report of `375 × 667 @ 2` may be a shared screen size, including a zoomed iPhone 11. With a qualified 375 px layout, positive WebGPU subgroups or a verified 4× `RG32F` WebGL 2 color buffer can distinguish iPhone SE (3rd generation). A missing or single-sample float target cannot exclude it. `identify()` can replay the completed WebGL operation as `webGLRender: { rg32fSamples: 4 }`.

For `402 × 874 @ 3` with a qualified 402 px portrait layout, Devicor can distinguish iPhone 16 Pro, 17, 17 Pro and 18 Pro using an Apple WebGPU adapter with BC and hardware timestamps. A shared `414 × 896 @ 3` screen report can use the same test if the qualified 402 px layout leaves the same known profiles. The probe compares two trials with 16 KiB of workgroup memory against two with 8 KiB. Both heavy trials must agree on their first sustained timing step and both controls must remain flat at that step. This is a low-confidence model estimate, not a GPU specification. Hidden tabs, unavailable timestamps, unrecognized screen profiles, and ambiguous or conflicting timings do not produce a pressure-based estimate. The probe has a 350 ms budget; it uses only local synthetic data. Replay validated captures as `gpuWorkgroupPressure`, a four-trial array in `16, 8, 8, 16` KiB order. Each trial has three timestamp deltas in microseconds at each of `[16, 24, 28, 32, 36, 40, 44, 48, 56, 64]` workgroups. See the [physical measurements](tools/research/apple-methodology.md#differential-shared-memory-pressure-on-four-402-px-phones).

If GPU behavior still leaves the 18 Pro generation tied with tested predecessors, `detect()` can fall back to an experimental memory timing check on a visible iPhone in the supported standard modes. It requires a qualified portrait layout and positive WebGPU BC support; it also works with a shared screen bucket when the qualified width matches only the supported cohort. It uses one hardware WebGPU queue, two 32 MiB buffers, a warm-up, and three sequential measurements within a 350 ms probe budget. Diagnostics expose timings at `observed.gpuMemoryTiming`. Only a consistently fast result supports a low-confidence estimate; a slow, unstable, unavailable, or incomplete result does not rule out either 18 Pro model. `identify()` can replay the three recorded batch durations as `gpuMemoryTiming: { samplesMs }` with `gpuBc: true` and a qualified layout; it recomputes the average. Only `detect()` runs the workload.

For `390 × 844 @ 3` and `428 × 926 @ 3`, Devicor combines **all eight slices from each codec** with a verified GPU timing change and an Apple adapter without BC. The 390 px A14 result can yield `iPhone 12 / iPhone 12 Pro`; the 428 px result can yield `iPhone 12 Pro Max`. The A15 results can yield `iPhone 13 / iPhone 13 Pro` or `iPhone 13 Pro / iPhone 14` at 390 px, and `iPhone 13 Pro Max / iPhone 14 Plus` at 428 px. A rounded 428 px screen requires a qualified 428 px layout and a narrower candidate set corroborated by BC. The browser version is not part of the match. Unknown, changed or partial results (including an IDR without the rest of the HEVC sequence) do not exclude any model. Each probe step has a 180 ms budget and uses synthetic input locally, without camera access. See the [recorded joint measurements](tools/research/apple-methodology.md#joint-390-px-result).

At `375 × 812 @ 3` (or its rounded screen bucket with a qualified 375 px layout), the combined codec and GPU workload can distinguish the A14 pair `iPhone 12 Pro Max / iPhone 12 mini` from the A15 candidates. An A15 result at step 17 retains `iPhone 13 Pro Max / iPhone 13 mini`; at step 21 it retains `iPhone 13 Pro Max / iPhone 14 Plus`. The zoomed Pro Max stays eligible. The GPU path first requires positive Apple7-or-later evidence (WebGPU subgroups or a verified 4× `RG32F` renderbuffer) and the remaining screen profiles must match the measured A14/A15/A16 cohort.

For the full eight-frame codec probe, `detect()` makes one fresh attempt if the first reaches its 180 ms deadline and the page is still visible. A codec signature mismatch is not retried. The GPU sweep starts with three rounds and can add two more within the original 180 ms budget when only one round shows a usable step. A step at the other boundary prevents a match. The GitHub Pages demo starts its initial detection after the page loads and two animation frames have passed; the package does not wait for page load when called by an application.

For the exact, unbucketed `375 × 812 @ 3` mode, `detect()` can also return the A14 pair without WebGPU. The fallback requires both complete five-frame AVC/HEVC signatures and a corroborating WebAssembly timing ratio from verified serial and parallel floating-point work, all within a shared 180 ms acceptance budget. It runs only in an eligible visible top-level layout, with no browser-version check and no camera access. Missing, contradictory or incomplete evidence cannot confirm the pair. It does not distinguish the 12 mini from a zoomed 12 Pro Max, or identify the 11 Pro. See the [physical measurements](tools/research/apple-methodology.md#webassembly-serial-vs-independent-floating-point-additions).

`estimate.confidence` is `medium` for a single compatible catalog model with an exact screen size and `low` for a near match, experimentally measured timing, conflicting optional observations, a qualified layout-width match, or an explicitly configured site preference. These are evidence grades, **not measured probabilities**. On a tie, `match` is `family`, `model` and `modelCode` are `null`, and `modelDiagnostics` contains the reason, evidence, and observations. If exactly two compatible iPhone profiles remain after an exact display match or a corroborated layout-width match, `modelDiagnostics.candidates` contains both names and `label` displays them separated by ` / `. Neither model is selected. If more than two remain, Devicor doesn't truncate the set or invent a series. `estimate` is only present when a model was selected.

[WebKit on iOS can report a shared screen-size bucket](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm). If a known bucket disagrees with a top-level portrait `width=device-width, initial-scale=1` layout, or can represent multiple different heights at the same width and DPR, Devicor considers profiles compatible with the **bucket**. With matching document/layout/visual viewport widths at 1× and corroborating hardware, it may narrow the bucket to one or two models by comparing the observed layout width with catalog modes. It never uses viewport height as screen height or applies a site prior to the bucket. `observed` preserves `screen` and `layoutViewport`, and unresolved and paired results in this path have `reason: 'screen-bucket'`. For replay with `identify()`, supply `layoutViewport: [width, height]` in that layout context, and set `layoutAtUnitScale: true` only if the widths and scale were confirmed.

For a folded iPhone Duo, WebKit documents a [382 px portrait viewport on the outer display](https://webkit.org/blog/18486/webkit-features-for-safari-27-1/#viewport-sizes) because Safari puts controls beside the page. A qualified viewport in that documented range can narrow the `414 × 896` bucket when positive WebGPU BC corroborates it; it does not change the reported screen dimensions.

At 430 × 932 @ 3, iPhone 15 Pro Max and iPhone 16 Plus both support BC and AV1. A named chip or a sustained fast cadence can distinguish them; 67 fps alone cannot.

For compatibility, you can explicitly opt into a tie-break with `iphoneOrder: ['iPhone 14 Pro', 'iPhone 15']` on `createDetector()`. It only selects among matching profiles and is marked `site-prior`, never hardware evidence. `estimateIPhone: false` preserves reported-only behavior. `identify()` accepts captured `width`, `height`, `dpr`, `chip` (such as `A16`), `gpuBc` (boolean when known), `gpuSubgroups: true` (positive only), `av1` (boolean when corroborated), and `refreshHz`. Only `detect()` performs the browser probes. The `observed` fields retain `ios` as a major number and `iosVersion` as a string; the demo's **Signals** panel shows GPU, codec, and frame cadence even when no model is selected. `null` means unknown or not checked.

### Research and data

- [detect-apple-device](https://github.com/gormlabenz/detect-apple-device) is an open-source example of screen matching. [iOS Resolution](https://www.ios-resolution.com/) supplies logical display modes; [AppleDB](https://github.com/littlebyteorg/appledb/blob/main/API.md) supplies model names, release dates and chips. OS compatibility is checked against [iOS Ref](https://iosref.com/ios).
- The [Apple coverage audit](tools/research/apple-methodology.md) replays the estimators against the catalog and checks deliberately misleading inputs. Its results are scenario counts, not measured browser accuracy.
- Apple documents BC texture support by GPU family in the [Metal Feature Set Tables](https://developer.apple.com/metal/Metal-Feature-Set-Tables.pdf). [WebKit's WebGPU implementation](https://github.com/WebKit/WebKit/blob/20eaa761a17cddfa7df1a0db999d84f9eff35bff/Source/WebGPU/WebGPU/HardwareCapabilities.mm#L127-L132) exposes Metal's BC capability; WebGPU is available from [Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#webgpu).
- Selected minor-version lower bounds are cross-checked against the earliest Apple restore builds listed by IPSW Downloads, for example [iPhone 16e](https://api.ipsw.me/v4/device/iPhone17,5?type=ipsw), [iPhone 17e](https://api.ipsw.me/v4/device/iPhone18,5?type=ipsw), and [iPad Air (M4)](https://api.ipsw.me/v4/device/iPad16,8?type=ipsw). Devicor does not rely on Safari reporting an OS patch number or contact IPSW at runtime.
- WebKit documents [hardware-dependent AV1](https://webkit.org/blog/14445/webkit-features-in-safari-17-0/#av1), [WebM on iOS 17.4+](https://webkit.org/blog/15063/webkit-features-in-safari-17-4/#media), [the iOS version freeze](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#update-to-ua-string), and [the 60 fps cap](https://bugs.webkit.org/show_bug.cgi?id=294338). Its [WebM implementation](https://github.com/WebKit/WebKit/blob/c1666fc1689e20fe8613ddf27d5569dd16d463c3/Source/WebCore/platform/graphics/cocoa/SourceBufferParserWebM.cpp#L1558) explicitly requires the AV1 hardware decoder.
- [DeviceAtlas](https://deviceatlas.com/resources/clientside/ios-hardware-identification) and [51Degrees](https://51degrees.com/documentation/_device_detection__features__apple_detection.html) report collisions between the iPhone 14 Pro and iPhone 15 despite client-side probes. Devicor ranks its own compatible profiles; it doesn't call these services or run rendering hashes or CPU benchmarks.

## Exact iPhone model

Some in-app browsers report model IDs in their user agent, such as Facebook's `FBDV/iPhone15,4` or Instagram's `(iPhone15,4; ...)`; Devicor prefers those to estimates. A bare `iPhone` in a model name or `Device/iPhone` only identifies the family and does not prevent estimation. Use a specific identifier such as `iPhone1,1` to report the original iPhone. An existing native app can call `detectDevice({ appleIdentifier })`, append `Devicor/<identifier>` to its WebView user agent, or use the [optional WKWebView bridge](ios/DevicorBridge.swift). Those integrations are not needed for browser detection.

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

`identify()` only uses the signals you supply. `androidDevice` is Android's `Build.DEVICE`, not the build number. The detector also accepts `appleIdentifier`, `modelName`, `userAgent`, `formFactors`, `mobile`, and `maxTouchPoints`. For Mac and PC observations, pass `platformVersion`, `architecture`, `bitness`, `gpuRenderer`, `logicalProcessors`, `memoryGiB`, `hasBattery`, and `multipleDisplays`. iPad estimates also accept `p3: true` when supported. If an existing PC integration knows the model, pass `modelName` and optionally `brandHint` with the platform (for example, `platform: 'Windows'`).

On a server, configure an absolute catalog URL and call `await detector.fromHeaders(request.headers)` with a Fetch API `Headers` object. Request optional hints on HTTPS responses via `Accept-CH: Sec-CH-UA-Model, Sec-CH-UA-Form-Factors, Sec-CH-UA-Platform-Version, Sec-CH-UA-Arch, Sec-CH-UA-Bitness`. Clients can omit them. For existing integrations it also reads `X-Devicor-Apple-Identifier`, `X-Devicor-Model`, and `X-Devicor-Brand`. Treat both hints and integration headers as claims, not authentication.

Results include `label`, `deviceType`, `family`, `brand`, `model`, `modelCode`, `match`, `source`, `catalogStatus`, and `catalogRevision`. For an estimate, `modelCode` remains `null` and `estimate` describes the choice. When migrating from v2, handle the new `estimated` match level or disable it with `estimateIPhone: false`.

## Catalog updates

Every **Monday at 04:17 UTC**, [Update device catalog](https://github.com/Fir3st/devicor/actions/workflows/catalog.yml) reads [Google Play's device list](https://support.google.com/googleplay/answer/1727131), AppleDB, and iOS Resolution, validates the generated files, and runs the detector tests. iPhone and iPad profiles join released devices with display data. Mac chip and model mappings refresh from AppleDB; known Mac CPU ceilings, GPU capabilities, and display modes are curated in `tools/computer_profiles.py`. **Review and merge the PR** to publish changes. No changes means no new PR. Use **Run workflow** for an on-demand refresh.

Google Play doesn't publish a form-factor column. `tools/update_catalog.py` adds sparse `modelTypes` metadata from manufacturer-verified tablet lines: [Samsung Galaxy Tab](https://www.samsung.com/us/tablets/), [Huawei MediaPad](https://consumer.huawei.com/sg/tablets/mediapad-t5/specs/) and [MatePad](https://consumer.huawei.com/en/tablets/), [ASUS MeMO Pad](https://www.asus.com/supportonly/asus%20memo%20pad%207%20%28me375cl%29/helpdesk/), [Pixel C](https://blog.google/products-and-platforms/platforms/android/meet-pixel-c-our-take-on-tablet/) and [Pixel Tablet](https://blog.google/products-and-platforms/devices/pixel/google-pixel-tablet/), and [Walton WALPAD 8G](https://waltonbd.com/walton-walpad-tablet-8g). Older libraries can still read the original brand/model entries.

For a fork, set **Settings → Pages → Source** to **GitHub Actions**, and enable **Allow GitHub Actions to create and approve pull requests** under **Settings → Actions → General**. The workflow only creates or updates a PR; it does not approve it. The deployment workflow targets `main`. If you host your own copy, deploy the updated `catalog/` directory to your site after merging.

Each detection fetches at most one catalog file; Windows, Linux, ChromeOS, and HbbTV or headset UA detections need none. Each Apple model profile file is under 12 kB uncompressed. Optional asynchronous browser calls have a 180 ms wait limit per probe, separate from catalog fetching. Mac capability probes run in parallel with the catalog request. Devicor does not create a WebGPU device, run a benchmark, or request access to screen management. The detector rechecks catalog data after 24 hours and falls back to the last valid copy if a refresh fails. `refreshAfterMs` sets the interval; `storage: null` keeps the cache in memory only. The probes run locally, send no analytics events, and do not assign visitor IDs.

## Local development

```sh
node --test                      # Node 22.13+
python3 tools/preview.py          # open http://127.0.0.1:48832/
python3 tools/update_catalog.py   # regenerate the catalog (Python 3.8+)
swiftc -typecheck ios/DevicorBridge.swift  # macOS with Xcode
```

The preview serves current working-tree demo files without HTTP caching. When bumping `package.json` for a release, update the demo's module URLs in `index.html` to the same version so a cached detector cannot be mixed with a newer page.

## License

Devicor's own work is licensed under [BSD-3-Clause](LICENSE). See
[third-party notices](THIRD-PARTY-NOTICES.md) for catalog sources and the AppleDB license.
