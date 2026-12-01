# Apple model estimation: optimize across the catalog

## Decision

Prioritize by how many otherwise ambiguous cases a defensible observable can resolve, not by whether it resolves one interesting pair. A case is a catalog model observed in a specific browser/OS/display state. Keep model identity and physical form factor separate. The audit runs offline; the decision to ship a signal is separate.

## Method

1. **Define the level of identity.** Prefer an explicit, unambiguous machine ID when the current client actually reports one. In stock browsers, estimate the product model, not storage, color, cellular configuration, or market variant unless there is evidence for that distinction. Define eligible families separately from claims about whether a particular browser exposes their hardware.
2. **Generate collisions from the catalog.** For iPhone and iPad start with OS compatibility and all applicable display modes (including zoom). For Mac include external-only and unknown displays as separate observations; a screen property describes an output, not necessarily the enclosure. Catalog hardware facts predict what could be possible, not what a browser will expose.
3. **Evaluate observations, not feature checklists.** For each proposed signal record its source, engine/OS scope, confirmed values, missing behavior and confounders. For a live ambiguous set predict which candidates each trustworthy outcome excludes. Count *both* directions independently: a positive fast cadence may exclude 60 Hz models; absence of fast cadence does not exclude ProMotion. Missing or unsupported controls preserve candidates. Two observations of the same upstream capability are not independent evidence.
4. **Rank by marginal gain at fixed risk.** Replay all ambiguous cases with and without the proposed signal; record new correct singles, wrong singles, and cases that stay unresolved. Review the split per family, OS and display state instead of hiding regressions in a pooled score. Evaluate availability, time and resource cost separately. Use the cheapest applicable signal that can actually change this result. Combine probes only when their joint outcomes add coverage that either alone cannot provide.
5. **Validate with counterexamples.** Deliberately swap a Mac display, mask the CPU count or GPU, replay throttled cadence, and include absent features, unknown specs and a model absent from a snapshot. Validate in at least one collision not used to design the signal. Distinguish structural potential from native evidence and actual browser observations; never promote an assumed hardware fact straight into a shipping rule. Prefer a correct product line and independent form factor when only those are defensible.

## First runnable baseline

Run `node tools/research/apple-coverage.mjs 27.2` (or use another catalog OS version, such as `26.0`). The script runs the local estimators with fixture-built signals and disables live probing. Each mobile row is one eligible model and one distinct catalog display mode, including optional zoom modes. Mobile inputs are trusted synthetic OS/display values; modeled capability values are injected as if they were accepted probe outcomes, including positive fast cadence for eligible devices. Even on old OS cohorts these columns are hypothetical, not claims about API availability. The named chip column is a counterfactual, **not** a stock Safari feature. No real-world accuracy, prevalence, or user-level coverage is implied. Mac rows are one per estimation profile (this catalog is Apple silicon, not all historical Macs).

| iOS/iPadOS 27.2 | Eligible models | Model/display cases | OS + display | With modeled capabilities | Also given exact chip |
| --- | ---: | ---: | ---: | ---: | ---: |
| iPhone | 34 | 68 | 6 | 14 | 42 |
| iPad | 24 | 49 | 2 | 4 | 31 |

Counts in the last three columns are correct exact-model outputs within the catalog; the other cases were unresolved. Removing positive fast cadence alone reduces the iPhone capability result from 14 to 8. Removing AV1 reduces the iPad result from 4 to 2. A zero marginal change here does not mean a probe is useless: it may be redundant in this particular bundle or only separate subgroups rather than whole models. For instance, losing a redundant signal matters when its alternative is unavailable. The report lists residual cases even given the chip: together they total 44 modes, including the iPhone 12/12 Pro and several iPad Air sizes using a shared chip.

Mac: an exact chip resolves **4 of 61** profiles. Providing each model's first catalog display mode *with explicit built-in provenance* raises the count to **39 of 61** in this favorable scenario. Before the provenance requirement, the same-chip substitution stress set produced **384 wrong model outputs in 396 cases**. One was a single-screen **Mac Studio (M1 Max)** labelled as a **14-inch MacBook Pro (M1 Max)**. After the change, **all 396 are unresolved**, with no wrong model output. The stress set deliberately selects matching impostor modes; this is not an estimate of how often real external monitors cause errors.

## iPhone 15 regression: match policy versus a hardware observation

Replaying the `77fad06` and `00fef74` estimators against the same `00fef74` catalog isolates the match policy from caching and catalog updates. For Safari 27.2, `393×852@3`, BC and AV1 negative, and no positive fast cadence, `77fad06` returned `iPhone 15` using `usage-prior`; the preview returns `ambiguous`. If the modeled observation is instead 120 fps, both return `iPhone 14 Pro`. This is a reconstruction, not a capture of the reporting phone. At 60 fps across all 68 eligible iPhone model/display cases with modeled capabilities, the old policy chose 21 correct and 47 wrong models; the preview chose 8 correct and left 60 unresolved. Every case is weighted equally; these are not population accuracy rates.

The audit also asks how much a *hypothetical trusted physical panel class* would add, independently of how quickly the page runs. In the 27.2 iPhone cohort, exact chip plus modeled capabilities resolves 33 of 68 cases with no fast cadence, 42 with positive fast cadence, and 48 with a trusted panel class in both directions. The last scenario resolves iPhone 15 versus iPhone 14 Pro, but still leaves 20 cases unresolved, including the standard modes of iPhone 12/12 Pro and iPhone 13/14. Chasing panel frequency alone cannot cover all models even if Safari exposes it reliably. The `unresolvedEvenWithChipAndPanelClass` list identifies which cases still need another observation.

- **Geometry check:** Apple lists the same A16 chip and 1179×2556 native resolution for [iPhone 15](https://support.apple.com/en-us/111831) and [iPhone 14 Pro](https://support.apple.com/en-us/111849). Published [15](https://useyourloaf.com/blog/iphone-15-screen-sizes/) and [14 Pro](https://useyourloaf.com/blog/iphone-14-screen-sizes/) UIKit measurements give the same four safe-area insets in portrait and landscape. Safari's `env(safe-area-inset-*)` reflects the viewport and browser UI, not an independent panel ID. The native measurements provide no basis for a rule distinguishing this pair.
- **Frame-clock check:** WebKit's [nominal display-rate property](https://github.com/WebKit/WebKit/blob/ebaa832eeb83b9ee65c6644036e45ec35737d0c0/Source/WebCore/animation/DocumentTimeline.cpp#L524) is gated by a [preference that defaults to off](https://github.com/WebKit/WebKit/blob/4b434fa2dbaa604f77da4cd23e5018782ac6e2ba/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml#L7284-L7290). A Worker is not an alternate monitor clock: [WebKit's Worker animation controller](https://github.com/WebKit/WebKit/blob/4d541ee463c91efb430ac662e09a7d4b5ff95be0/Source/WebCore/workers/WorkerAnimationController.cpp#L113-L123) schedules callbacks with a timer. In particular, a 60 fps observation cannot establish that the panel is 60 Hz.
- **Video check:** Apple lists ProRes recording on the 14 Pro but ProRes playback on both. WebKit's WebCodecs video compression configuration does not accept ProRes. A camera-app feature is not evidence that a web codec support query can distinguish the same phones.

No new automatic identification rule follows from these checks. If a human supplies an `Axxxx` model number from [Settings → General → About](https://support.apple.com/en-us/106343), the existing Apple identifier lookup uses a different, direct source of evidence. That is a manual confirmation route, not a workaround for silent detection.

### Physical Safari comparison (2026-12-01)

Ran the deployed hardware lab on one physical iPhone 15 and one iPhone 14 Pro in TestMu's public device pool. Both entries were listed as iOS 26, but the live Safari tokens were **26.6.1** and **26.5**, respectively. Both reported `393 × 852 @ 3`, the same WebGPU features and queried limits (including a 1 GiB maximum buffer), no AV1 in the tested configurations, and `probably` for ProRes 4444. The AVC and VP9 controls worked; `MediaSource` was absent in both runs. Idle cadence was about 60 fps for both. In one automatic-scroll run per phone, the lab observed 18 vs. 35 scroll-position changes (iPhone 15 vs. iPhone 14 Pro); these are counts over the probe window, not panel Hz. This difference is worth retesting with matching releases and repeated runs, but it does not yet justify a detector rule.

### Deployed demo checks on additional physical iPhones (2026-12-01)

Opened Devicor `3.4.0-preview.1` in stock Safari on five further TestMu devices. Every device displayed **Phone / iPhone** with no exact model; none was assigned a different model. The exact Safari version is from the browser, not the provider's major-version label. Numbers below are single observations, not panel rates or guaranteed hardware limits.

| Physical device | Safari | CSS screen | BC / AV1 | Observed frame cadence | WebGPU max buffer |
| --- | --- | --- | --- | --- | --- |
| iPhone 13 | 26.6 | 390 × 844 @ 3 | no / no | 64 fps | 715,827,880 B |
| iPhone 14 | 26.0 | 390 × 844 @ 3 | no / no | 66 fps | 322,122,544 B |
| iPhone 15 Pro | 26.5 | 393 × 852 @ 3 | yes / yes | 67 fps | 1,073,741,824 B |
| iPhone 17 | 27.2 | 402 × 874 @ 3 | not recorded | not recorded | not recorded |
| iPhone SE (2nd generation) | 17.x (provider major only) | not recorded | not recorded | not recorded | not recorded |

Replaying the captured iPhone 15 Pro inputs through the local pair-label change yields `iPhone 15 Pro / iPhone 16`. The iPhone 13 and 14 traces still yield only `iPhone`: five exact-display profiles remain (12, 12 Pro, 13, 13 Pro, 14). The different buffer limits do not establish a model cutoff: the Safari versions differ and the captured iPhone 15 Pro value is also shared by the previously tested iPhone 15 and 14 Pro. The iPhone 15 Pro Max slot was busy. This pass verified the visible demo output; it did not repeat the automatic-scroll experiment or establish a new runtime rule.

### Pages preview.2 verification (2026-12-01)

- **iPhone 15 Pro, Safari 26.5.2:** The deployed demo displayed `iPhone 15 Pro / iPhone 16`. The Signals panel showed `393 × 852 @ 3`, positive BC and AV1, and 67 fps observed. The model basis was display mode and BC; AV1 did not narrow the remaining pair.
- **iPhone 15, Safari 26.6.1:** In this session `screen` reported `414 × 896 @ 3` despite the demo viewport being 393 CSS pixels wide. The demo incorrectly displayed `iPhone 11 Pro Max` using display mode and OS compatibility alone, with no GPU, codec, or cadence result. Running detection again reproduced it; all five loaded modules were from preview.2. The earlier iPhone 15 lab session reported `393 × 852 @ 3` with the same Safari version. [WebKit can substitute screen dimensions](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/LocalFrame.cpp) for fingerprinting protection, but the reason this particular session reported substituted dimensions was not verified. Do not recover hidden dimensions from the viewport; investigate an uncertainty guard that leaves the model unset when screen observations disagree.

### Screen-bucket follow-up

The iPhone 15 reproduced the mismatch in a new TestMu session: top-level portrait, `width=device-width, initial-scale=1`, scale 1, and both inner and document layout widths 393 px. The legacy `device-width` media query agreed with the 414 px **screen** report, not the layout. [WebKit's iOS implementation](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm) maps portrait widths above 390 px to the same `414 × 896` result when that protection is applied. The observations are consistent with that code; they do not prove why it was applied. The physical adapter did not expose BC or subgroups; the AVC and VP9 controls worked but both AV1 results were negative. Neither AV1 nor measured 65 fps narrows the BC-compatible set further.

Ran the local patch and demo script in physical Safari using Web Inspector, without publishing it. On iPhone 15 the visible label was `iPhone 11–15 series`; Signals displayed raw `414 × 896 @ 3`, layout `393 × 695`, and the bucket/OS/BC basis. This is a set of compatible series, not a claim that the phone is from the iPhone 11 line. On the iPhone 15 Pro control (Safari 26.5.2, `393 × 852 @ 3`, BC and AV1 positive), the demo still displayed `iPhone 15 Pro / iPhone 16`. A genuine 414px profile and non-comparable layout contexts are covered by replay, not by a physical 11 Pro Max session.

### Corroborated layout-width shortlist

Replaced the broad series result with a rule that requires concordant widths at unit scale, a compatible catalog layout mode, and independent hardware evidence. The captured iPhone 15 trace now resolves to `iPhone 14 Pro / iPhone 15`. On physical Safari 26.6.1 an additional session naturally reported `393 × 852 @ 3` and the local demo showed that pair. Replaying only the previously captured `414 × 896` screen report in the same live Safari session kept the pair, with **Signals** showing the raw screen, `393 × 695` layout, and WebGPU BC evidence. Safari did not naturally substitute the dimensions in that additional session. The audit also caught a height-only substitution: Display Zoom on the iPhone 11 at `375 × 812 @ 2` can resemble the SE's `375 × 667 @ 2`, despite an agreeing width. This now stays unresolved without corroboration.

The audit counts a shortlist only if the expected model is the sole estimate or is included in a two-model result. With modeled native geometry and capabilities on iOS 27.2, 14 of 68 iPhone display modes produce one model and 11 produce a correct pair; 43 are unresolved. Even a hypothetical named chip still leaves 10 unresolved. For 55 simulated substituted reports, matching the raw size alone without viewport context produced 22 wrong shortlists; the corroborated rule produced 8 exact estimates, 8 correct pairs and 39 unresolved, with no wrong shortlist in that scenario. These are replay counts, not measured browser accuracy or proof that arbitrary page zoom cannot alias a different layout mode.

## Full iPhone catalog replay and additional TestMu checks

Run `node tools/research/iphone-audit.mjs` for a Markdown report of every model, with outcomes across iOS and display modes and the exact label or pair in the latest modeled iOS cohort at 60 fps. All 55 normalized iPhone names from the identifier catalog have display profiles. Catalog `1796113401` yields 2,392 synthetic scenarios: 231 correct single models, 435 correct pairs, 1,726 unresolved and no wrong shortlist. These are modeled observations from the catalog, not an independent hardware audit, and a successful historical replay does not claim that those early Safari versions run the JavaScript.

Additional physical sessions checked the rendered main label and **Signals**. Except for the patched iPhone 12 retest, these ran the deployed preview.2, not the working-tree build.

| Physical device | Actual Safari | Screen | Shown / diagnostic basis |
| --- | --- | --- | --- |
| iPhone 12 | 14.1.2 (iOS 14.8.1) | 390 × 844 @ 3 | Initially empty: the shipped inline module could not parse top-level `await`. Moving the import into an async function exposed a second failure, missing `Object.hasOwn`. The local patch, run on the same phone via Web Inspector, showed `iPhone 12 / iPhone 12 Pro`, with display and OS evidence and a current catalog. |
| iPhone 12 mini | 17.6 | 375 × 812 @ 3 | `iPhone`; display, OS and negative AV1, ~65 fps observed. More than two profiles remained; no wrong model was asserted. |
| iPhone 13 Pro | 26.2 | 390 × 844 @ 3 | `iPhone`; display, OS and negative BC, no AV1, ~63 fps. The hardware adapter exposed no subgroups and a 1 GiB buffer limit; these do not establish A15. |
| iPhone 14 Plus | 16.2 | 428 × 926 @ 3 | `iPhone`; display evidence, WebGPU and AV1 unknown, ~70 fps. Not enough to rule out the other compatible Max profiles. |
| iPhone 16 Pro | 18.1 | 402 × 874 @ 3 | `iPhone 16 Pro`; display and OS compatibility. |
| iPhone 17 Pro Max | 26.3 | 440 × 956 @ 3 | `iPhone 16 Pro Max / iPhone 17 Pro Max`; display and OS compatibility. |

The newer pool selections attempted at the beginning of the pass did not open a usable session. The table and earlier sections record measured results only; other models are not physically verified. No paid upgrade or custom tunnel was used.

## GitHub Pages retest: previews 3–5

Replayed all 55 profiles against a byte-for-byte match of the preview.5 estimator and published catalog. The 2,392 synthetic scenarios produced 231 correct singles, 435 correct pairs, 1,726 unresolved and zero wrong shortlists. With the latest modeled iOS and 60 fps, 23 of 56 standard display modes returned the expected model or pair (Duo counts twice); 33 were unresolved. This does not meet the one-or-two-model target across the catalog.

| Physical device | Preview | Safari | Screen | Visible result and Signals |
| --- | --- | --- | --- | --- |
| iPhone XR | 4 | 14.1.2 | 414 × 896 @ 2 | `iPhone 11 / iPhone XR`; display mode |
| iPhone 12 | 4 | 14.0.2 | 390 × 844 @ 3 | `iPhone 12 / iPhone 12 Pro`; display and OS compatibility. Safari 14 uses the unversioned module URLs because it does not support import maps. |
| iPhone 13 Pro | 4 | 26.2 | 390 × 844 @ 3 | `iPhone`; BC and AV1 negative; 65 fps does not rule out ProMotion |
| iPhone 15 | 4 | 26.6.1 and 17.6 | 393 × 852 @ 3 | `iPhone 14 Pro / iPhone 15`; negative BC in 26.6.1, negative AV1 in 17.6 |
| iPhone 15 Pro Max | 4 → 5 | 17.6 → 17.5 | 430 × 932 @ 3 | `iPhone` → `iPhone 15 Pro Max`. Both sessions reported power-efficient AV1 in MP4 and rejected WebM AV1. The iPhone 15 control on 17.6 did not report MP4 AV1 support. |
| iPhone 18 Pro | 5 | 27.2 | 402 × 874 @ 3 | `iPhone`; BC is present, but not distinguishing |
| iPhone Duo | 3 → 5 | 27.0 UA | 466 × 678 @ 3 | `iPhone` → `iPhone Duo`. The Safari token is now treated as major-only OS evidence. The 27.1 firmware bound was not changed. |

On physical Duo, the deployed preview.5 still read `iPhone Duo` after unfolding and running detection again. The open layout was 951 × 589 px, but Safari continued reporting `screen` as 466 × 678 @ 3. The separate 626 × 890 @ 3 inner-screen report was covered by replay, not observed live. Several other TestMu slots were busy or failed to start, and the pool does not cover the historical catalog. The physical checks above are not a claim of testing every model.

## Follow-up: 13 Pro, 18 Pro and legacy WebGL

- **iPhone 13 Pro (Safari 26.2) vs. iPhone 13 (26.6.1), physical:** Both exposed `390 × 844 @ 3`, the same queried WebGPU feature set and 44 storage buffers per stage, no `document.timeline.maximumFrameRate`, positive ProRes 422 HQ type claims in QuickTime and MP4, and no AV1 for the tested type. The max-buffer reports were 1 GiB and 715,827,880 B respectively, but the Safari builds differ. The Pro's smooth-scroll sample produced ten observed position changes, spaced roughly 30 ms apart; it does not corroborate a fast panel. These probes cannot narrow the detector's 13 Pro output to a defensible pair on the measured build.
- **iPhone 18 Pro vs. iPhone 17, physical:** Under the matched `Version/27.2` token, the same MP4 AV1 configuration at 4K60 Main 8, level 5.1 returned `probably`, supported, smooth and power-efficient on both. Both rejected the tested 8K30 and 8K60 configurations (indices 20/21, including the 10-bit 8K60 control). These are API reports, not playback tests. On additional sessions the captured WebGPU feature sets were identical, but the 18 Pro then exposed `Version/27.0`, so that comparison is not release-matched. That same session rounded the screen report to `414 × 896 @ 3` with a 402 px layout; width does not separate the 18 Pro from the other 402 px phones. No model-specific rule was added for either 18 Pro size.
- **Older renderer reports:** The [published WebGL observations](https://51degrees.com/blog/device-detection-for-apple-iphone-and-ipad) include exact `PowerVR SGX 535` and `PowerVR SGX 543` strings. Added these as iPhone-only GPU-family constraints, not chip IDs. Catalog replay now separates iPhone 4 from 4S when the renderer is named and returns `iPhone 5 / iPhone 5c` for the shared SGX 543 at 320 × 568 @ 2 on iOS 10. Approximate and redacted renderers do not narrow it. These cases are fixtures, not physical measurements; the oldest stock Safari versions cannot load the current module-based demo.
- **Diagnostic lab:** Now records the raw WebGL renderer and capabilities, layout and visual scale, nominal frame rate if exposed, and `ManagedMediaSource.isTypeSupported()` separately from `MediaSource`. This does not add probes to the live detector or upload results.

## GitHub Pages retest: previews 6–8

| Physical device | Preview | Safari | Visible result and Signals |
| --- | --- | --- | --- |
| iPhone Duo, folded | 7 → 8 | 27.0 UA | `iPhone` → `iPhone Duo` in the same session. Safari reported `414 × 896 @ 3` in both runs. The qualified viewport was `382 × 580`, with positive BC; preview.8 used the [documented cover viewport](https://webkit.org/blog/18486/webkit-features-for-safari-27-1/#viewport-sizes) without treating it as screen size. No equivalent live masked-screen capture was obtained while unfolded. |
| iPhone XR | 8 | 14.0 | `iPhone 11 / iPhone XR`; `414 × 896 @ 2`, display mode. |
| iPhone 15 | 8 | 17.6 | `iPhone 14 Pro / iPhone 15`; `393 × 852 @ 3`, AV1 rejected in both containers. |
| iPhone 13 Pro | 7 | 17.7 | `iPhone`; `390 × 844 @ 3`, no distinct hardware report, 63 fps observed. |
| iPhone 18 Pro | 8 | 27.0 UA | `iPhone`; `402 × 874 @ 3`, positive BC does not narrow the set. |
| iPhone 18 Pro Max | 6 | 27.2 | `iPhone`; `440 × 956 @ 3`, positive BC does not narrow the set. |
| iPad Pro 13-inch (M4) | 6 | 27.0.1 | `iPad`; `1032 × 1376 @ 2`, display mode also matches the M5. |

The preview.7 regression replays an inconclusive MP4 hardware query with a negative WebM response. Preview.6 falsely picked the iPad mini (6th generation) over an equally compatible A17 Pro on that input; preview.7 keeps the AV1 result unknown. This was reproduced in a browser fixture, not observed as a wrong label on a physical iPad. Some TestMu slots were unavailable or never provided a usable inspector. The physical checks are not a full catalog sweep.

With preview.8, `node tools/research/iphone-audit.mjs iPhone` and `node tools/research/iphone-audit.mjs iPad` cover all 55 iPhone and 46 iPad retail profiles. The iPhone replay had 259 correct singles, 451 correct pairs and 1,726 unresolved cases; the iPad replay had 199 correct singles and 2,447 unresolved cases. Neither run produced a wrong model within those scenarios. The iPhone figures include 44 additional legacy renderer scenarios; the iPad run covers both mobile and desktop-style Safari UA cases. The figures do not cover the separate no-layout stress set, which is not a reliable model match. All seven iPod touch machine IDs matched their catalog models when explicitly supplied; stock Safari still lacks a verified iPod model signal. None of these replays verifies historical browser startup.

## Targeted follow-up: native scroll and same-release Max comparison

- **iPhone 13 Pro:** At `390 × 844 @ 3`, current iOS can leave iPhone 12, 12 Pro, 13, 13 Pro and 14 after WebGPU excludes the later e models. Page animation callbacks are capped near 60 on the tested 13 Pro. Following the [native-scroll technique](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit), a programmatic smooth scroll in an accelerated layer with a concurrent opacity animation and an empty rAF loop yielded distinct positions about every 8–9 ms in two sessions on physical Safari 26.2. The same prototype on the iPhone 13 (26.6.1) reported about 16–17 ms, and the iPhone 14 (26.6) about 30 ms. The controls did not use the exact same Safari minor as the Pro.
- **Demo check:** With the working-tree code loaded through Web Inspector, physical Safari 26.2 showed `iPhone 13 Pro` at 62–64 fps and 110–120 scroll updates/s. The iPhone 13 control stayed at `iPhone`, at 67 fps and 60 scroll updates/s. The iPhone 14 control also stayed at `iPhone` with 60 fps and no sustained scroll burst. No gesture, permission, or settings change was used. This is a positive-only signal, not panel scanout; a missing burst under throttling leaves the older ambiguity intact. The change is limited to this standard display cohort and does not cover the zoomed display, Safari 17, or an unqualified layout.
- **iPhone 18 Pro Max vs. 17 Pro Max:** Matched `Version/27.0` Safari tokens and reported `440 × 956 @ 3`. Both returned `Apple GPU`, the same queried WebGL 2 limits, the same 21 WebGPU features, a 1 GiB buffer limit, a 32 KiB compute workgroup storage limit, and the same WebRTC H.265/AV1 types. Both reported power-efficient and smooth MP4 AV1 Main 10, level 5.2 at 4K120; the iPhone 16 Pro Max on Safari 18.5 also returned that result, so it is not sufficient to exclude the A18 Pro phone. The tested HEVC rows and negative Dolby Vision type results also matched on the 17/18 comparison. These are advertised capabilities, not playback benchmarks.
- **Remaining 18 Pro collisions:** `402 × 874 @ 3` still fits iPhone 16 Pro, 17, 17 Pro and 18 Pro; `440 × 956 @ 3` still fits 16 Pro Max, 17 Pro Max and 18 Pro Max. All support ProMotion, so even positive fast scroll cannot help. Apple's smaller Dynamic Island is a physical design difference; the safe-area rectangle does not describe the cutout width. No model rule was added for either size.

### Camera API check without permission

[Apple's camera specs](https://www.apple.com/iphone-18-pro/specs/) list a variable aperture on both 18 Pro sizes. On physical iPhone 18 Pro and iPhone 17 Pro Max (both `Version/27.0`), and iPhone 18 Pro Max (`Version/27.2`), the camera permission state was `prompt`. Without calling `getUserMedia()`, all three returned one anonymous `videoinput` from `enumerateDevices()`: no label, device or group ID, and no keys in its capabilities. The supported constraint names and the four ImageCapture methods were identical. The presence of `zoom` and `torch` among supported constraints did not report lens count or optical zoom range.

[WebKit masks camera enumeration when access is restricted](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/UserMediaPermissionRequestManagerProxy.cpp). Its [ImageCapture interface](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/mediastream/ImageCapture.idl) needs a video track, and its [photo capabilities](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/mediastream/PhotoCapabilities.idl) describe image dimensions, flash and red-eye settings, not aperture. No detector rule was added. Reading the EXIF model of an explicitly selected original photo could identify the device that took that photo, not necessarily the device running Safari; it would be a separate manual flow.

### A20 Pro experiment: memory traffic and additional video formats

[Apple reports 50% more unified memory bandwidth on A20 Pro](https://www.apple.com/newsroom/2026/09/apple-debuts-iphone-18-pro-and-iphone-18-pro-max/). Instead of querying the same WebGPU limits again, this experiment runs the same GPU kernel on each physical phone. It reads a `vec4<u32>` and writes it XORed with its vector index, using workgroups of 128 and two 48 MiB buffers. A batch warms up with three passes, then submits 16 passes and waits for queue completion. It alternates 4 and 48 MiB per buffer, with five batches of each size per run. A readback of the last vector verifies the large dispatch wrote the expected data. The timed interval includes the WebGPU submission and completion overhead; it is not raw memory bandwidth. The 4 MiB control was close to the browser clock's resolution and is not suitable as a divisor. An initial GPU timestamp experiment appeared to follow the preceding dispatch size on alternating runs, so those timestamp readings were not used.

| Physical model | Safari token | 48 MiB batch median | Observed 48 MiB range | Runs |
| --- | --- | ---: | ---: | ---: |
| iPhone 18 Pro | 27.0 | 16 ms | 15–21 ms | 2 |
| iPhone 18 Pro Max | 27.0 | 15 ms | 15–21 ms | 1 |
| iPhone 17 Pro Max | 27.0 | 25 ms | 24–29 ms | 2 |
| iPhone 17 Pro | 27.2 | 25 ms | 24–30 ms | 1 |
| iPhone 17 | 27.2 | 30 ms | 30–35 ms | 1 |
| iPhone 16 Pro | 27.0.1 | 32 ms | 32–33 ms | 1 |
| iPhone 16 Pro Max | 26.6.1 | 33 ms | 32–33 ms | 1 |

These were a single TestMu unit per model; repeat runs are samples from the same unit. The observed ranges do not overlap between A20 Pro and the controls in this trial. They do not establish a model threshold across units, battery modes, GPU contention or temperatures. The prototype allocates 96 MiB for the two main buffers alone, so it is a lab probe, not a page-load rule. A follow-up should compare a lighter memory workload to a measurable compute-bound control on the same phone, then test on additional units and Safari builds. An inconclusive or slow run must not count against A20 Pro.

The same seven phones returned identical MP4 capability rows: AV1 Main 10 PQ/HLG at the tested 4K120 settings and the 12-bit 4:2:0 configuration were reported supported, smooth and power-efficient. The tested AV1 4:4:4 and 4:2:2 configurations were rejected. The tested `dav1` type returned `probably` but negative Media Capabilities; no actual playback was measured. None exposed `navigator.ml`. No browser runtime change or deployment was made for this experiment.

### Reduced GPU timing probe

Reduced the main buffers from 96 to 64 MiB total. The probe discards one cold 16-pass batch and then measures three 16-pass batches sequentially on one queue, warming each with three untimed passes. On a physical 18 Pro Max (Safari 27.2) the 32 MiB pilot recorded `16, 11, 11, 10, 10, 11` ms; the 17 Pro Max (Safari 27.0) recorded `20, 15, 15, 16, 15, 15` ms. The candidate rule requires an arithmetic mean at most 12.5 ms, every sample in 8–13 ms, and a spread of at most 2 ms. It is low-confidence, positive-only evidence and is restricted to the known comparison cohorts on Safari 27.

Loaded the working-tree demo and module via Web Inspector on physical hardware. The 18 Pro (Safari 27.0, `402 × 874 @ 3`) showed `iPhone 18 Pro`, with `11 / 10 / 11 ms` and 202 ms total demo detection time in that run. The 18 Pro Max (Safari 27.2, `414 × 896 @ 3` bucket, qualified 440 px layout) showed `iPhone 18 Pro Max`, with `11 / 11 / 10 ms` and 359 ms total. The 17 Pro Max control (Safari 27.0, `440 × 956 @ 3`) stayed at `iPhone`, with `16 / 15 / 15 ms` and 170 ms total. The timings are examples, not latency guarantees or a measurement of every hardware state. No Pages build was changed for this test.

## First implementation pass

- **Mobile OS evidence:** For already identified iPhone/iPad candidates with an older desktop-style Safari UA and no OS token, use the Safari major only. Do not equate its pre-26 minor with the mobile OS minor. The audit reports that UA separately from a mobile UA. For iOS 16.6 it now yields 4 correct iPhone model/display outputs in 46 scenarios, the same as the full mobile UA in that cohort. The [iPhone Duo restore inventory](https://api.ipsw.me/v4/device/iPhone19,4?type=ipsw) also confirms its 27.1 launch lower bound, now in the catalog.
- **Mac provenance:** An ordinary browser result never assumes that `screen` refers to a built-in display. `identify({ builtInDisplay: true, … })` can use affirmative provenance from an existing integration. A chip-tier tie no longer picks the standard chip configuration; report only the line/generation when those are supported. The Mac monitor substitution above is an automated regression case.
- **Apple Vision family:** In stock Safari 18–27, positive [immersive VR support](https://webkit.org/blog/15865/webkit-features-in-safari-18-0/#webxr) in a desktop-style Apple UA can refine the family to `Apple Vision`. The implementation checks support only: no session, no permission prompt and no estimate of M2 vs M5. This is source-backed and exercised with a browser API fixture, not a physical headset measurement.
- **Rejected new GPU filters:** Current WebKit maps positive `primitive-index` to barycentric support, but Apple's hardware table starts it at Apple7, essentially the same known mobile boundary as Metal 3 `subgroups`. Earlier WebKit could also advertise it without that check. Reject a duplicate unless an audited browser cohort exposes it reliably when the existing signal is missing. `float32-filterable` likewise has iPadOS exceptions and no verified new cross-generation split for the target cohort.

## What to research next

- **iPhone and iPad, first:** look for verified hardware-generation boundaries that split many residual cases, not a byte signature for every chip. Audit catalog geometry concurrently: same-chip collisions cannot be fixed by better silicon identification, and accurate mode provenance matters before inventing new sensors. Run the same audit as the catalog changes. Use separate cohorts for trusted/frozen OS, standard/zoom and probe availability.
- **Mac, next:** look for additional positive *enclosure* or built-in-output evidence, not increasingly precise Apple silicon speed guesses. Audit an OS compatibility stage for Mac only where the client supplies a trustworthy OS value and the catalog includes supported generations, including Intel. Treat unplugged/external-only/clamshell-style observations as valid cases to preserve rather than assuming a notebook panel. Distinguish exact model from a useful line or physical form factor.
- **Apple Vision:** the ID table has two machine keys. Add a model-level cohort only after verifying a revision-specific observation; immersive VR currently identifies only the family. **Apple Watch, Apple TV and iPod:** the ID table has Watch, TV and iPod keys, but this audit has no stock-browser hardware profiles for them. Start by documenting which real browsing contexts exist and what they expose. Ready-to-lookup IDs are not unaided detection coverage. Historical Intel Macs similarly have identifier records but are outside the current Mac estimation profiles.

Keep the workload local and reproducible. Source-derived predictions decide where to look for evidence; they do not substitute for engine behavior. Only a verified, reusable observation should become a bounded browser probe. Isolated pair experiments belong in the research log and should not set the roadmap.
