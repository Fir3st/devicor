# Apple model estimation: optimize across the catalog

The physical runs below are historical. The current iPhone estimator no longer gates probes on browser versions or treats those versions as firmware. It accepts both complete A14 codec signatures with the corresponding GPU timing, independent of browser brand. The older partial codec and FP32 experiments are retained here as research, not used as model evidence. See [the current policy](../../README.md#how-iphone-estimation-works).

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

## Thirteen-model follow-up: maintenance releases, gamut and ASTC

Apple's device lists for [iOS 12.5](https://support.apple.com/en-us/103049), [15.8](https://support.apple.com/en-us/109032), and [16.7.3](https://support.apple.com/en-us/120301) exclude devices that could get newer iOS versions. In particular, [iOS 16.7.2](https://support.apple.com/en-us/109053) was still available to those newer devices, so the two-component `16_7` token and earlier patch releases cannot narrow the set. [Apple's display table](https://developer.apple.com/library/archive/documentation/DeviceInformation/Reference/iOSDeviceCompatibility/Displays/Displays.html) documents P3 on the iPhone 7/8 and sRGB on the first SE and 6s. The [legacy WebKit implementation](https://github.com/WebKit/WebKit/blob/ea0448dfc61f/Source/WebCore/platform/ios/PlatformScreenIOS.mm) uses the primary screen. Modern iOS is not inferred from a missing P3 result.

[ANGLE's Metal backend](https://github.com/WebKit/WebKit/blob/main/Source/ThirdParty/ANGLE/src/libANGLE/renderer/metal/DisplayMtl.mm) gates ASTC HDR on Apple6 (A13). In physical Safari **15.1 on iPhone 13**, WebGL 2 nonetheless returned `['ldr']`; physical **iPhone 12 mini** returned `['hdr','ldr']` on Safari 16.5.2, and **iPhone 13 mini** (27.0.1) and **14 Plus** (26.6.1) also reported both. This is a GPU texture format, not a display or video HDR measurement. The 12 mini (17.6) and 13 mini (27.0.1) also shared `375 × 812 @ 3`; a portrait inset probe with `viewport-fit=cover` returned zero in both browser tabs. Those measurements did not establish a mini-specific viewport signal.

| Target | Current-working-tree standard-mode replay |
| --- | --- |
| iPhone 5s | `iPhone 5s / iPhone 6` on reported iOS 12.5; named G6430 resolves to 5s when supplied. No physical 5s or historic demo startup verification. |
| iPhone SE (1st generation) | `iPhone 6s / iPhone SE (1st generation)` on iOS 15.8 with a working sRGB report and no P3. A zoomed 6s is compatible. |
| iPhone 7 / iPhone 7 Plus | Each resolves to its own model on iOS 15.8 with positive P3 and standard display geometry. |
| iPhone 8 | `iPhone 8` on iOS 16.7.3+ with standard display geometry. |
| iPhone 11 Pro, 12 mini, 13 mini | Still unresolved. The 375 px cohort includes zoomed Max phones; ASTC HDR can remove older phones but cannot remove the same-capability alternatives. |
| iPhone 13, 14 | Still unresolved. On the physical iPhone 14, Safari 26.6 reported `390 × 844 @ 3`, both ASTC profiles, 4x WebGL multisampling, three positive ProRes type reports and a 1 GiB WebGPU limit; the page showed `iPhone`. The 390 px cohort includes A14 and A15 phones, and the original 60 Hz render cadence does not exclude the 13 Pro. |
| iPhone 14 Plus | Capability-only run remained unresolved on Safari 26.6.1. See the controlled encode split below. |
| iPhone 17, 17 Pro | Capability-only runs remained unresolved. Both had a 402 px layout, the same queried WebGPU feature set and 1 GiB limit, 8× WebGL multisampling, both ASTC profiles and the same three ProRes type reports. See the render-result split below. |

The legacy outcomes are source-backed regressions and catalog replay, not device-cloud measurements. Before the executed workloads, the bounded catalog replay included 2,522 iPhone scenarios: 342 singles, 523 correct pairs, 1,657 unresolved and no wrong labels.

## Executed workloads

The probes below execute valid WebGL and WebCodecs operations against generated inputs. Both use a top-level, unit-scale layout and run locally without camera access or settings changes. A browser restriction or failed control leaves the signal unknown. The working-tree demo was loaded through Web Inspector to check the actual label and **Signals**. No public-site update was used for these tests.

### Render and read back, instead of asking for a feature list

[Apple's Metal tables](https://developer.apple.com/metal/Metal-Feature-Set-Tables.pdf) list 8× MSAA starting with Apple10 (A19). [ANGLE's Metal backend](https://github.com/WebKit/WebKit/blob/main/Source/ThirdParty/ANGLE/src/libANGLE/renderer/metal/mtl_format_utils.mm) uses `supportsTextureSampleCount` to populate per-format counts. The probe checks the actual sample count on a 2×2 RGBA8 framebuffer, clears to a known color, resolves to a single-sample target, and checks its pixel. Only 8× is positive hardware evidence. In the 402/440 px standard modes, a second shader tests subnormal input, subnormal result, and addition of subnormals, with a working normal-number control. Apple documents FP32 denormalized numbers for Apple11. GLSL implementations are allowed to flush, so this second test is matched to the observed `Version/27.2` token, not inferred from a missing result or applied to untested patches.

**Browser-gate control:** A Firefox iOS `FxiOS/155 … Version/26.4` user agent with `440 × 956 @ 3` and positive BC left all three Pro Max profiles eligible in preview.11. The compatibility token is neither the Safari version nor the phone's OS version. On a physical 18 Pro Max running Safari 27.0, substitute only that Firefox UA at the detector's input; leave the real 1× layout, GPU and renderer intact. In this control preview.11 returned `iPhone`, while the working tree verified 8× and returned `iPhone 17 Pro Max / iPhone 18 Pro Max`. This exercises live GPU readback but is **not** a Firefox device run; TestMu's browser picker did not offer Firefox on iOS. The new MSAA gate does not reuse Safari-calibrated shader or timing results in other browsers.

**SE on non-Safari WebKit:** A user-confirmed iPhone SE (generation unspecified) reported `375 × 667 @ 2`, `FxiOS/155 … Version/26.4`, no WebGPU evidence, and `iPhone` on the deployed demo. Treat those dimensions as possibly shared; a zoomed iPhone 11 otherwise disappears from the candidate set. Apple's Metal table lists multisample `RG32Float` storage starting at Apple7. On a physical iPhone 14 Plus (Apple8/A15), Safari 26.6.1 advertised `[4,2]`, allocated 4 samples in a complete 2×2 buffer and completed the clear without an error. On a second 14 Plus Safari 26.5 session, replaying the Firefox UA and SE geometry while retaining the real GPU and requiring the WebGL path produced `iPhone SE (3rd generation)` in 134 ms including the catalog fetch. This is a hardware-path control, not a physical SE or Firefox identification. An actual SE (3rd generation) on Safari 15.6.1 advertised `[4,2]` for ordinary RGBA8 but no `RG32F` samples, so this fallback is positive-only. Its standard Safari demo label was `iPhone SE (3rd generation)` with ASTC HDR and ProRes type support, not with float rendering. No modern SE slot or Firefox iOS slot was available for this comparison.

| Physical device | Actual Safari | Observed operation | Demo outcome |
| --- | --- | --- | --- |
| iPhone 16 Pro | 26.0 | 4× reported, including `[4,2]` for RGBA8; no evidence against 8× on other phones | Published baseline: `iPhone` |
| iPhone 17 | 26.4 / 27.2 | 8× RGBA8; exact shader control passed and all three operations flushed on 27.2 | Working tree on 27.2: `iPhone 17 / iPhone 17 Pro` |
| iPhone 17 Pro | 26.2 / 27.2 | 8× verified; same controlled flush as iPhone 17 on 27.2 | Working tree on 26.2: `iPhone 17 / iPhone 17 Pro`; on 27.2 the shader was measured directly |
| iPhone 17 Pro Max | 27.0 | 8× verified; FP32 comparison not enabled for that token, timing `31 / 31 / 31 ms` | `iPhone 17 Pro Max / iPhone 18 Pro Max` |
| iPhone 18 Pro | 27.2 | 8× reported; all three subnormal operations preserved with the same control | Working-tree identification by shader is covered by replay; physical 27.0 demo used the older timing fallback |
| iPhone 18 Pro Max | 27.2 | 8× and subnormal preservation in the working-tree demo | `iPhone 18 Pro Max`, without timing |

The bucketed 402 px pair is covered by replay. The 17e standard mode also narrows to 17e given a successful 8× observation; this was not physically checked on 17e. The 17/17 Pro pair does not identify which of those two is present. The 27.2 working-tree demo examples took 125 ms (18 Pro Max) and 273 ms (17), including imports, catalog access and other probes under Inspector; these are not isolated probe timings or latency bounds.

### Encode the same synthetic pixels, instead of querying codec support

The lab's [WebCodecs challenge](iphone-lab.html) generates eight 128×96 I420 frames with a changing luma pattern and constant chroma, requesting AVC and HEVC at 30 fps and 350 kb/s. It checks the codec configuration record and the length-prefixed NAL units, omitting supplemental metadata. The realtime AVC baseline profile bytes were `42 C0 0C` on all listed units. An exact series of AVC slice lengths plus the HEVC IDR length distinguished the two groups across observed builds. This is an encoder behavior, not a hardware presence test: WebCodecs' acceleration option is a preference, and HEVC level metadata varied across observed builds.

| Physical units | Safari versions | Realtime AVC slice lengths (bytes) | HEVC IDR (bytes) |
| --- | --- | --- | --- |
| iPhone 12 Pro, 12 Pro Max | 18.1, 18.5 | `5855/311/286/339/265/190/254/290` | `4097` |
| iPhone 14, 14 Plus, 13 mini, 13 Pro Max | 18.5, 26.5, 27.0.1 | `5855/268/316/359/254/186/269/318` | `4110` |

The exact `428 × 926 @ 3` catalog cohort contains only the 12 Pro Max, 13 Pro Max and 14 Plus. On the physical **14 Plus / Safari 26.5**, the working-tree demo changed from `iPhone` to `iPhone 13 Pro Max / iPhone 14 Plus`. **Signals** showed both slice observations. The whole Inspector-based run took 296 ms (not just encoding). The 12 Pro Max and 13 Pro Max were physically measured in the lab; their final labels are also replayed, not asserted as live-demo checks. Only the recorded Safari version tokens `18.5`, `26.5`, and `27.0.1` enter the rule. Cross-build behavior on an unmeasured model/build combination is not established by these checks. Neither a different length nor an encoder that fails, times out, or is blocked can establish another model. The probe has a 180 ms JS deadline and runs at most two short encodes. No media or measurements are sent anywhere.

### Other outcomes from this pass

- **Float render targets:** `RG32F` at 4× worked on the 12 Pro (27.0.1), 12 Pro Max (18.5), 13 mini (27.0.1) and 14 Plus (26.5), but the A14 in the 12 Pro (18.1) and 12 mini (17.6) reported a working single-sample target with no multisampling, like the iPhone 11 (18.4, A13). A missing 4× result cannot exclude A14. No classifier uses this check.
- **Compare operations on the same GPU:** FP32 vs unsigned-int WebGL workload times overlap across A14 and A15. A second lab test uses [same-workload FP16/FP32 GPU timestamps](https://developer.apple.com/videos/play/tech-talks/10876/) to reduce clock-frequency and dispatch overhead confounds. On 13 mini and 13 Pro Max (both 27.0.1), the verified steady samples for each test had an FP32/FP16 ratio around 1.03 even as absolute times differed. The 14 Plus (26.5) also showed approximately 1.03 in its first four pairs. No comparable modern A14 sample was obtained for this test; the ratio is not a detection rule.
- **Remaining original targets:** 11 Pro, 12 mini, 13 mini, 13 and 14 still lack a defensible one-or-two-model result in their latest modeled standard modes. In particular, even a verified A15 encoder result leaves three compatible 390 px models: 13, 13 Pro and 14. A missing fast scroll result is not proof against 13 Pro. The 375 px mode still aliases zoomed Max models, and 11 Pro did not have an accessible physical slot. Do not rank candidates by popularity to hide any of these gaps.

The 55-profile replay with render observations now has 361 correct singles, 557 correct pairs, 1,604 unresolved and no wrong shortlist in 2,522 modeled cases. Three captured encoder observations are replayed separately, all correct singles or pairs; the simulation does not fabricate encoder output for untested browser releases.

## Resolving the two remaining display collisions

Work backwards from the catalog. At `375 × 812 @ 3`, independently establishing A13 leaves **11 Pro / 11 Pro Max** and A14 leaves **12 mini / 12 Pro Max**. At the same geometry A15 leaves **13 mini / 13 Pro Max / 14 Plus**. At `390 × 844 @ 3`, A15 leaves **13 / 13 Pro / 14**. These projections include scaled modes; they are not browser observations. Do not use them if the chip is merely one of several possibilities. For a bucketed screen the qualified-layout and independent-evidence checks still apply.

### GPU parallelism: a second axis within A15

Apple specifies a [four-core GPU in the 13 and 13 mini](https://www.apple.com/newsroom/2021/09/apple-introduces-iphone-13-and-iphone-13-mini/), and five GPU cores in the [13 Pro and Pro Max](https://www.apple.com/newsroom/2021/09/apple-unveils-iphone-13-pro-and-iphone-13-pro-max-more-pro-than-ever-before/) and [14 and 14 Plus](https://www.apple.com/newsroom/2022/09/apple-introduces-iphone-14-and-iphone-14-plus/). An independent distinction between those variants would resolve both A15 triples: at 375 px the four-core variant would give **13 mini**; at 390 px it would give **13**. The five-core variant would give **13 Pro Max / 14 Plus** and **13 Pro / 14**, respectively.

The **Measure GPU parallelism** lab action measures where GPU time jumps as more independent workgroups run the same shader. Each has 64 lanes, 16 KiB of workgroup memory and 1,024 dependent integer operations per lane. It warms the pipeline, sweeps counts upwards, downwards and upwards again, uses GPU timestamps, checks the first and last lanes against a CPU recurrence and checks an unwritten lane. Less than 0.4 MiB of explicit buffers; 1.2 s deadline after adapter acquisition; no user media, network or retained device. The shape can change with scheduling and frequency. The count at the jump is **not** a reported core count.

On the discovery devices, the 13 (Safari 26.6.2) first jumped at **17** groups, while the 14 (26.6.1) jumped at **21**. For scale: a steady pass on the 13 took 293 µs at 16 groups and 555 µs at 17; the 14 took 292 µs at 20 and 555 µs at 21. Use ratios *within* a pass: one boundary must jump 1.6–2.3× and the other stay within 0.85–1.2×. Require two agreeing passes out of three and no pass supporting the other boundary. These are exploratory bands picked on the discovery models; a new Safari build is not implicitly validated. [Recorded timestamps, including noisy and unavailable results](iphone-workgroups.json) can be replayed with `node tools/research/iphone-workgroups.mjs`.

| Physical control after the discovery comparison | Result and implication |
| --- | --- |
| 13 mini, Safari 27.0.1 | Jump at 17 as predicted for the other four-core A15 product. |
| 14 Plus, Safari 26.5 | Jump at 21 as predicted for the other five-core A15 product. The screen report in this run was bucketed, with a qualified 428 px layout, not Display Zoom. |
| 13 Pro and 13 mini, Safari 26.2 | Unusable timestamps on both. The 13 Pro's **existing** demo label was correct through positive native scroll. No GPU-bin result for either device on this release. |
| 12 Pro, Safari 27.0.1 | Jump at 17 **on A14**, on the same Safari build as the 13 mini. Timing alone would admit a wrong model. Its FP32/FP16 ratios in the middle three pairs were also about 1.03, overlapping the earlier A15 results. |
| 14 Pro Max, Safari 27.0 | On A16 the jump in this run came from **19 to 20**, with neither of the A15 boundaries reproducing it. |

**Cross-check the encoder over the whole sequence.** The 14 Pro Max/A16 matched both the complete A15 AVC vector and its 4,110-byte HEVC IDR, but the last three HEVC slices were `228/435/1076` instead of `231/448/1049` on the observed A15 phones. Likewise, the 11/A13 on Safari 18.3.1 matched the earlier A14 AVC vector and 4,097-byte IDR. The 12 mini (17.6) had a different AVC tail; the 12 Pro (27.0.1) had a 4,245-byte IDR. This falsifies using either historical pattern as a universal chip ID. It does not invalidate the earlier exact 428 px rule, where neither A13 nor A16 is eligible and other vectors stay unknown.

**Gate for a live rule:** collect joint full AVC/HEVC, render-format and group-count observations at the *same* Safari token for every surviving alternative. Hold out a second unit or model from each proposed group, include actually zoomed Max controls for 375 px, then run the automatic demo with a deadline on those controls. Dropout must abstain; one wrong shortlist rejects that rule. Prioritize a timed 13 Pro / 13 Pro Max against the 13 mini, then A13 11 Pro / Max vs A14 12 mini / Max on the same token. A successful hardware RG32F multisample operation is worth testing for the older split; the earlier negative on A14 forbids its inverse. Neither this lab experiment nor its offline replay contributes to runtime model labels or to synthetic coverage counts.

### Differential shared-memory pressure on four 402 px phones

TestMu physical-device runs, one unit per model. The deployed preview.13 label came from the live demo. The paired lab workload keeps the same 64 lanes and 1,024 dependent updates per lane but changes the searchable workgroup array from 8 to 16 KiB. At each size it warms the GPU, then sweeps the same ten counts up, down, and up again. Each dispatch has GPU timestamps, first/last-lane correctness checks, and an unwritten-lane control when the buffer has room. The sizes are ordered 16, 8, 8, 16 KiB; the smaller workload tests whether the apparent step follows shared-memory pressure instead of being a general clock jump. The test needs a hardware Apple adapter with `timestamp-query`; it doesn't use the browser version.

| Physical device | Actual Safari | Preview.13 | First sampled jump at 16 KiB | Ratio at that boundary, 16 / 8 KiB |
| --- | --- | --- | --- | --- |
| iPhone 16 Pro | 27.0.1 | `iPhone` | 28 → 32 groups | 1.90–1.98× / 1.00–1.01× |
| iPhone 17 | 27.2 | `iPhone` | 32 → 36 groups | 1.86–1.90× / 1.00–1.02× |
| iPhone 17 Pro | 26.0 | `iPhone` | 40 → 44 groups | 1.72–1.75× / 1.01–1.04× |
| iPhone 18 Pro | 27.0 | `iPhone 18 Pro` | 48 → 56 groups | 1.80–1.81× / 1.11–1.12× |

The breakpoint is the first **sampled** large transition, not a reported GPU core count or an exact occupancy limit. Ratios compare adjacent counts within each sweep; each interval spans six observations across the two trials at that array size. This separated all four tested units, but each ran a different Safari build. The current [lab source](iphone-lab.html) packages the experiment as **Compare GPU shared-memory pressure**. An initial 32 KiB trial produced `GPUPipelineError` with the default WebGPU device limits and was discarded. The trials use about 0.49 MiB of explicit buffers each. The automated rule shares one hardware device across the trials, with at most 350 ms for the workload, and only accepts a known screen cohort, agreement between both heavy trials, and stable light controls. The original [raw timing observations](iphone-gpu-pressure.json) replay separately from the fixed synthetic matrix.

**Automatic probe retest:** The local estimator was run through `detectDevice()` on physical iPhone 17 (Safari 27.2) and iPhone 17 Pro (Safari 26.0) via Web Inspector. It returned the exact product name in both sessions; the deployed preview.13 result was just `iPhone`. The 17 used the standard screen report; the 17 Pro reported `414 × 896 @ 3` with a qualified `402 × 714` layout. Both had positive BC and an 8× render result, with steps at 36 and 44 respectively. The two measured calls took 152 and 294 ms, not including module injection; these are spot measurements, not guaranteed latency. The low-confidence rule still needs a multi-unit retest, throttled conditions, and another browser on the same hardware.

**Final working-tree check:** Verified the estimator source SHA-256 (`559242edc2fe129828264d39d7e12b4ebd0bdaf9eef46679af272e3a371a47d7`) after reconstructing it in Web Inspector, then called `detectDevice()` three times per physical device without injecting a model ID or captured signals. All four sessions used the standard `402 × 874` screen report. Provider selection established the expected model independently of the detector.

| Physical device | Actual Safari | Public preview.13 label | Local estimator, correct runs | GPU step |
| --- | --- | --- | --- | --- |
| iPhone 16 Pro | 27.0.1 | `iPhone` | 3/3 | 32 |
| iPhone 17 | 27.2 | `iPhone` | 3/3 | 36 |
| iPhone 17 Pro | 26.0 | `iPhone` | 3/3 | 44 |
| iPhone 18 Pro | 27.0 | `iPhone 18 Pro` | 3/3 | 56 |

Each local run returned an exact model name as a low-confidence estimate using the pressure probe. The repeated calls were on the same unit within each session; they do not establish between-unit accuracy or support in Chrome or Firefox on iOS. The local estimator was not deployed.

### Joint 390 px result

The live detector now checks two observations together after the positive-only scroll check. The input must be an exact, qualified `390 × 844 @ 3` mode, with an Apple hardware adapter without BC and exactly the five candidate models 12, 12 Pro, 13, 13 Pro and 14. It requires the complete AVC vector `5855/268/316/359/254/186/269/318` and HEVC vector `4110/268/415/423/1940/231/448/1049`. In particular, comparing only the IDR would accept the A16 control. Then it dispatches the same lab shader at 16, 17, 20 and 21 workgroups in three sweeps. It checks the first and last active lanes and one unwritten lane for every dispatch. The encoder and GPU steps each have a 180 ms deadline; the latter allocates under 72 KiB in explicit buffers. The full demo includes imports, catalog access, frame and scroll observations. No device ID or TestMu model name enters either probe.

| Ground truth | Actual Safari token | Working-tree demo label | Signals |
| --- | --- | --- | --- |
| 13 | 26.6.1 | `iPhone 13 / iPhone 13 Pro` | All codec slices matched; 17-workgroup step; page 61 fps, scroll 60/s. Demo run 781 ms. |
| 14 | 26.5 | `iPhone 13 Pro / iPhone 14` | All codec slices matched; 21-workgroup step; page 62 fps, scroll 60/s. Demo run 775 ms. |
| 13 Pro | 26.2 | `iPhone 13 Pro` (existing positive native-scroll rule on Pages) | 121 scroll updates/s; lab returned matching codecs but no usable timestamps. |

The 13 and 14 also produced opposite GPU steps in the lab on the same `26.6.1` Safari token. Only that token accepts both steps; `26.5` accepts only the 21-step pattern. The 13 Pro is retained in both pairs: its missing timings cannot settle it in either direction. On the 13 Pro Max (27.0.1, standard display, **not** zoomed) the lab measured the predicted 21-step result and both codec vectors. On the 12 Pro / 18.1.1 and 12 mini / 17.6 the full codec vectors differed; the previous 12 Pro / 27.0.1 capture has a 17-step result but a different bitstream. These are other-build A14 controls; no same-token 12-series unit was available for this comparison. The signal remains an experimental estimate, not a per-chip guarantee. The new rule does not apply to a 375 px or bucketed display. The audit replays three complete 390 px captures separately; synthetic coverage counts do not assume future browsers will return particular timings.

**390 px A14 follow-up:** The later iPhone 12 Pro observations on `26.6.1` and `27.0.1` both had BC absent and a verified 17-workgroup step, but different complete HEVC sequences. The detector now accepts the build-specific A14 sequences at the 12 Pro's original `390 × 844 @ 3` screen geometry as well, with the same qualified-layout and five-model checks. Both observations are replayed with a qualified layout and give `iPhone 12 / iPhone 12 Pro`, not a single model. This change uses no new workload, does not interpret A15 output on `27.0.1` at 390 px, and does not extend to another release or display mode. The pair is a replay result, not a new physical demo run.

### Follow-up on 428 px and 375 px

The follow-up to preview.13 adds a narrow 375 px codec/GPU path with positive Apple7+ corroboration, and lets the audit replay the existing A20 Pro memory workload. The projected 12 mini result uses the 12 Pro encoder/timing control plus a modeled positive subgroup observation; it is not a successful physical 12 mini run. The rounded 13 mini case combines separate captures (full codec vectors/timestamps on 26.5, 4× RG32F on 27.0.1) plus negative AV1. The 13 Pro Max stays eligible in both A15 outcomes because the timestamp control did not use Display Zoom. The physical 12 mini on iOS 17.6.1 still has too few signals, and 11 Pro remains ambiguous without a named chip or other distinguishing signal. At 402 px, 8× alone leaves both 17 models and the 18 Pro when iOS is frozen. See the [separate replay results](iphone-results.md#follow-up-on-the-nine-models-without-a-synthetic-shortlist); the fixed baseline matrix is unchanged.

**New physical runs:** The 13 mini on Safari 27.0.1 showed `iPhone` on preview.13. In that same session the standard `375 × 812 @ 3` screen had a qualified `375 × 664` layout. The lab confirmed no BC or AV1, a successful 4× `RG32F` target, the complete A15 codec vectors, and the 16→17 GPU step in all three sweeps. Replaying these [same-session values](iphone-workgroups.json) through the local estimator returns `iPhone 13 Pro Max / iPhone 13 mini`. The local estimator itself was not run live on that phone.

**Non-GPU lead for the 12 mini:** Preview.13 on physical iOS 17.6.1 still showed `iPhone`, with no WebGPU. Rotating that unit to landscape produced `50 px` safe areas on both sides and `21 px` at the bottom. With a temporary `viewport-fit=cover` the viewport grew from 712 to 762 px wide while the reported hardware screen stayed `375 × 812 @ 3` (still portrait-ordered). The added 50 px is a candidate control for the cutout-related layout effect, not a measured 11 Pro/mini classifier. Native [12 mini simulator measurements](https://bestlatestapps.com/tools/apple-device-screen-sizes/iphone-12-mini/) corroborate the side inset, but both mini models may share it. This route needs physical landscape and the same page in standard and Display Zoom modes; it cannot yet replace the portrait detector or distinguish 12 mini from 13 mini. The 11 Pro was not offered in this real-device inventory.

### Reversible viewport experiment (2026-12-03)

The [lab](iphone-lab.html) now has a manually started **Measure reversible viewport change** action. It changes one page setting (`viewport-fit=auto → cover → auto`) and reads both layout and visual viewport geometry. A result qualifies only in landscape with the same orientation, screen report and 1× scale throughout, and with an unchanged baseline afterward. It restores the original meta tag on success, interruption or error. This measures a response of the browser and display together, not a physical notch dimension. The operation reads no device identifier and its logic does not read the UA.

Ran the local lab function through Web Inspector on the public demo page on three physical devices, once each at the +90° orientation. No browser settings or Display Zoom setting were changed. The original viewport meta tag was restored on all three devices.

| Model | Actual Safari | Reported portrait screen | Landscape widths A → B → A | Visual scale A → B → A | Interpretation |
| --- | --- | --- | --- | --- | --- |
| iPhone 12 mini | 17.6 (iOS 17.6.1) | 375 × 812 @ 3 | 712 → 762 → 712 | 1 → 1 → 1 | Qualifying +50 px |
| iPhone 12 Pro Max | 18.5 | 428 × 926 @ 3 | 832 → 879 → 832 | 1 → 1 → 1 | Qualifying +47 px, **not** a zoomed Max control |
| iPhone 13 mini | 27.0.1 | 375 × 812 @ 3 | 712 → 762 → 712 | 1 → 1.140449 → 1 | Rejected: the same nominal delta as 12 mini came with a change in visual scale |

The 13 mini is a counterexample to taking the width difference alone as model evidence. Do not normalize its different scale after inspecting these outcomes: first repeat the same A/B/A experiment in both landscape directions and multiple browsers on the same handset. Admission into the detector would also require testing a 12 Pro Max **in Display Zoom**, a 13 Pro Max, and an 11 Pro in the same CSS-width collision. No model rule was added.

### Next experiments without release gates

1. **Intervene on encoder structure rather than match byte lengths.** For the A13/A14/A15 cohort, try controlled pairs of synthetic precision/chroma inputs (e.g. 8-bit 4:2:0 control and 10-bit 4:2:0 test). Accept a positive outcome only if the parsed output really preserves the requested format and an actual decode/readback verifies distinguishable fine steps, not just if configuration succeeded. Cameras and timings are unnecessary. This is a feasibility study: optional WebCodecs could be missing, a software path could pass, or all three chips might behave alike. Test a software control and hold out at least one device/browser combination before drawing a chip conclusion.
2. **Ask one useful physical question when browser evidence ties.** Choose the smallest verified hardware distinction among the *remaining* candidates (e.g. two rear cameras vs. three on a mini/Pro Max pair); leave “not sure” as a valid outcome. Record the answer as user-confirmed evidence, separate from automatic estimates. If the remaining devices have the same externally visible traits, use the existing Settings model-number lookup instead of a misleading question or more probes. This is an opt-in fallback, not a change to `detectDevice()`.

For all three approaches make the observed operation, its control, and its repeatability the acceptance conditions. Collect operating-system version and browser build as test metadata only. Hold out a browser build and an entire physical unit when evaluating a proposed signal; score wrong model, correct shortlist and abstention separately so an update that hides the capability cannot silently turn into a different model.

### HEVC bit-depth round trip (2026-12-03)

**Verify video bit depth** in the [lab](iphone-lab.html) encodes one synthetic 256×64 key frame per trial, reads chroma format and bit depth from the HEVC configuration record, then decodes and reads the luma plane. The 8-bit Main control checks four coarse bars; the 8-bit input with Main10 requested checks for silent format fallback. Only a verified 10-bit input and matching 10-bit decoded output can demonstrate preservation of the two fine luma pairs inside 8-bit bins. Full-range output is checked against the converted coarse bars, but is not accepted as fine-bit proof. Both acceleration preferences are tested; the hint does not prove which implementation ran. No camera, browser version gate, or automatic detector probe is involved.

On physical phones, **both preferences** gave the following results. Codec configuration claimed support for both Main and Main10 on all four phones, even though no browser accepted the raw `I420P10` frame.

| Model | Safari | 8-bit control | 8-bit input, Main10 requested | 10-bit input |
| --- | --- | --- | --- | --- |
| iPhone 11 (A13 control, not 11 Pro) | 18.0 | Main 8-bit; limited-range samples marked full range, so coarse check rejected | Main 8-bit | Constructor `TypeError` |
| iPhone 12 mini (A14) | 17.6 | Main 8-bit; coarse bars verified | Main 8-bit | Constructor `TypeError` |
| iPhone 13 Pro Max (A15) | 17.6 | Main 8-bit; coarse bars verified | Main 8-bit | Constructor `TypeError` |
| iPhone 13 mini (A15) | 27.0.1 | Main 8-bit; coarse bars verified after expected range conversion | Main 8-bit | Constructor `TypeError` |

Independent **offline software control**: lossless FFmpeg/libx265 Main 10, verified as `yuv420p10le` by ffprobe, preserved `256/259` and `576/579`. A second Main 10 encode fed the same bars after erasing their low bits returned `256/256` and `576/576`, and correctly failed fine verification despite its 10-bit format. This proves the readback criterion distinguishes the cases, not that WebCodecs exposes the same path. The identical 17.6 results on the 12 mini and 13 Pro Max rule out this direct WebCodecs route for that pair; do not treat a constructor rejection as evidence about hardware.

**Decoded-frame control.** The new **Transcode known 8-bit and 10-bit clips** lab action passes the decoded `VideoFrame` directly to the encoder, bypassing the raw frame constructor. The embedded Annex B fixtures were made from the same luma bars using FFmpeg/libx265 at QP 1, with BT.709 limited range, neutral chroma, and SEI removed. Independent FFmpeg readback verified both Main 10 fine pairs in the supplied clip. It is not a claim that the entire clip is lossless. The lab records the input frame's exposed readback depth independently of the depth of the source file and the re-encoded bitstream.

| Physical device | Safari | 8-bit clip control | Main 10 clip: exposed decoded frame → re-encoded depth |
| --- | --- | --- | --- |
| iPhone 12 mini | 17.6 | Verified coarse bars | `I420` (8-bit) → 8-bit |
| iPhone 13 Pro Max | 17.6 | Verified coarse bars | `I420` (8-bit) → 8-bit |
| iPhone 13 mini | 27.0.1 | Verified coarse bars | `NV12` (8-bit) → 8-bit |

Both acceleration preferences gave the same result on each device. The newer browser's fractional bar averages (e.g. 149 and 149.75) come from averaging 8-bit pixels, not evidence of 10-bit pixels. The two same-build phones also returned identical 8-bit transcode samples. The native-frame route recovered an executable workload, not a model discriminator. These results establish what WebCodecs exposed and wrote, not the native decoder's internal bit depth. Desktop Chromium also passed the 8-bit control with the hardware preference but did not complete the Main 10 transcode; that is a browser-path control, not an iPhone observation.

**Geometry controls:** The 12 mini again gave `712 → 762 → 712` at +90° and 1×. The 13 Pro Max on the same Safari version gave `832 → 879 → 832` at +90° and 1× in standard mode, matching the prior standard 12 Pro Max. The 13 mini sample again failed, this time because the layout was still 762 px after the two-frame wait in the final `auto` phase; a later read showed 712 px at 1× with the original meta tag restored. The remote rotate control alternated between portrait and +90° in the positions tested. There was still no 11 Pro, opposite landscape sample, matched second browser, or verified Display Zoom control.

**Live 13 mini check, not a replay:** On Safari 27.0.1 at `375 × 812 @ 3`, the initial public preview.14 demo reported `iPhone`. Three subsequent calls to the published `detectDevice()` returned `iPhone 13 Pro Max / iPhone 13 mini` in 277, 258, and 254 ms. They observed 4× `RG32F`, the complete A15 codec vectors, and workgroup boundary 17. This confirms the existing pair on a physical run but does not establish first-load reliability; leave the production thresholds unchanged. The physical 12 mini still showed generic `iPhone`.

The next 13 mini session reproduced the initial generic label. The first run already reported negative BC and AV1 plus verified 4× `RG32F`, but lacked both the codec result and workgroup step. **Run again** on the same demo then reported both and returned the pair. Those diagnostics do not distinguish a failed codec probe from a failed subsequent workgroup probe, so changing a particular deadline would be premature.

**First-load failure isolated.** Web Inspector startup instrumentation on the physical 13 mini (Safari 27.0.1) observed both encoders flushing successfully on a generic-label reload, followed by device setup, pipeline compilation and GPU readback in 39 ms. Reaching the GPU sweep also requires a known full codec signature. A later generic-label reload captured these paired timing ratios (`17/16`, `21/20`): `1.905/1.002`, `1.566/1.224`, `1.332/1.000`. Only the first round met the existing ranges, so the detector correctly abstained. The raw sample dispersion, not an expired deadline or a codec rejection, accounts for that failure. It also occurred on a repeat navigation, so it is not exclusive to the first page load.

The local detector now runs five alternating workgroup rounds and requires three consistent rounds, still rejecting any clear opposite step or incomplete readback. The ratio ranges, 180 ms deadline, codec and layout controls, and the separate shared-memory pressure experiment are unchanged. Older three-round captures still replay with their original two-of-three rule. This adds eight small GPU dispatches when the codec corroboration qualifies, not to all detection runs.

On that physical 13 mini, the working-tree code returned the correct pair in 10 of 12 live API calls, with two abstentions and no incorrect labels. Measured end-to-end time was 265–291 ms, with 27–38 ms for the GPU probe. In one of the correct calls only one of the first three rounds met the ranges, but both added rounds agreed. The regression test replays those captured GPU values together with the previously captured codec/layout evidence. These are one-handset API results after the page loaded; an instrumented automatic reload also returned the pair once, but local override MIME errors prevented a reliable repeated first-load comparison. No Chrome/Firefox or second physical model measurement was done for this change.

**Fresh-document comparison.** On physical iPhone 13 mini (Safari 27.0.1) and 14 Plus (Safari 26.5), an alternating test started live detection automatically in a new secure, same-origin `blob:` document for each trial, with the original screen and unit-scale portrait layout. Each device ran the published three-round detector and the local five-round detector six times each in the same Safari session. This tests startup per document, not a fresh browser process or a clean cache. Counts below are correct pairs versus total trials; all other trials returned generic `iPhone`, with no wrong pair.

| Physical device | Three rounds | Five rounds | Detector time (ms), three → five |
| --- | ---: | ---: | --- |
| iPhone 13 mini | 4/6 | 3/6 | 198–424 → 224–247 |
| iPhone 14 Plus | 2/6 | 3/6 | 240–701 → 232–960 |
| Combined | 6/12 | 6/12 | — |

In a separate instrumented 14 Plus run, both encoders flushed and GPU readback finished by 214 ms, but the result still abstained: native scroll started at 216 ms and detection finished at 682 ms. The scroll fallback, not the GPU deadline, accounted for most of that run's delay. The five-round candidate also returned the correct 14 Plus pair in 12 subsequent fresh documents in a warmed session (213–253 ms); this separate run had no concurrent three-round comparison. The controlled sample does not show a net startup gain for unconditional five-round sampling. Keep it unpublished as an experiment; the next comparison should test more samples only after the initial three fail to agree, without changing the existing vetoes or the total GPU time budget.

### ProRes functional challenge without WebGPU

The [lab](iphone-lab.html) **Verify ProRes playback pixels** action loads two silent 128×64 single-frame QuickTime clips from local blob URLs and reads the pixel at the center of each quadrant from a paused video. Both clips show the same asymmetric pattern: input limited-range BT.709 luma `40/200/100/230` with neutral chroma. The H.264 control is constrained baseline (`libx264`, `yuv420p`); the other clip is ProRes 422 standard (`prores_ks` profile 2, `yuv422p10le`). FFmpeg generates the fixtures and independently confirms their pixel values. The test uses neither WebGPU nor WebCodecs, does not call `play()`, and requires four opaque pixels in the right positions. MIME type hints are recorded but do not determine the result. On iPhone 12 mini / Safari 17.6, immediate H.264 readback after `loadeddata` could still be transparent; waiting through a paint separated real pixels from that transient condition in three repeats.

| Physical device | Actual Safari | H.264 pixels | ProRes 422 pixels |
| --- | --- | ---: | ---: |
| iPhone 11 (A13 control, not 11 Pro) | 15.4 | 3/3 | 0/3 |
| iPhone 12 mini | 15.6.1 | 3/3 | 0/3 |
| iPhone 13 mini | 15.6.1 | 3/3 | 3/3 |
| iPhone 12 Pro | 26.6.1 | 3/3 | 0/3 |
| iPhone 14 Plus | 26.6.1 | 3/3 | 3/3 |
| iPhone 13 mini | 27.0.1 | 2/2 | 2/2 |

These are live reads on physical phones, including two same-Safari A14/A15 comparisons. The results show a functional A14/A15 difference in the measured combinations, not a general hardware decoder guarantee. Desktop Chromium passed H.264 despite an empty QuickTime type hint and rejected the ProRes 422 file. An exploratory 4444 XQ clip was discarded after offline validation found a malformed embedded copy; its trials do not establish anything about Safari's XQ playback.

At `375 × 812 @ 3`, even a confirmed A15 leaves `iPhone 13 mini`, `iPhone 13 Pro Max`, and `iPhone 14 Plus` in the catalog. A negative result leaves the A13/A14 overlap intact and is not evidence for the 12 mini. Do not feed either result into automatic matching until there is an independent way to resolve the remaining collision. Measure the H.264/422 pair on the 13 Pro Max in the actual zoomed 375 px mode and on the same phones in another browser to test portability without treating the UA as evidence.

### WebAssembly serial vs. independent floating-point additions

[AnandTech's A14 investigation](https://anandtech.lostweb.net/show/16226/2/) reports four FP/vector execution pipelines for Firestorm versus three for A13 Lightning. [`fpIssueProbe()`](../../iphone-fp.js) tests whether the difference is observable in browsers. Its small Wasm module runs the same 48 scalar `f64.add` operations per iteration in one dependent chain and in 12 independent chains. The parallel case runs eight times as many iterations to make the faster operation measurable with a coarse clock. The probe verifies exact sums, warms both paths with a negative input, alternates the order of four measured pairs with a yield between pairs, and reports `8 × total serial time / total parallel time`. It returns no observation on a failed arithmetic control, hidden page, unmeasurable sample or elapsed budget of 180 ms. The ratio is not a count of physical pipelines; it includes Wasm code generation and scheduling.

Inspector executed the local module on physical phones, repeating six calls in one foreground document per session. Elapsed time includes Wasm instantiation, warm-up, checks and yields; this is not first-page-load timing. No settings or Display Zoom modes were changed.

| Physical iPhone | iOS / reported Safari | Completed | Ratio range | Elapsed range |
| --- | --- | ---: | ---: | ---: |
| XS (A12) | 15.2.1 / 15.2 | 5/6 | 8.46–10.35 | 95–100 ms |
| SE 2 (A13) | 17.6.1 / 17.6 | 6/6 | 8.25–9.33 | 100–143 ms |
| 11 (A13) | 18.4 / 18.4 | 6/6 | 8.25–9.60 | 97–146 ms |
| 11 (A13) | 14.5.1 / 14.1 | 6/6 | 9.45–10.40 | 93–143 ms |
| 12 mini (A14) | 17.6.1 / 17.6 | 6/6 | 10.55–12.80 | 80–126 ms |
| 12 mini (A14) | 16.6.1 / 16.6 | 6/6 | 10.67–12.80 | 70–118 ms |
| 12 mini (A14) | 14.8.1 / 14.1.2 | 6/6 | 11.83–13.12 | 74–121 ms |
| 12 Pro Max (A14) | 18.4.1 / 18.4 | 6/6 | 10.55–13.20 | 78–126 ms |
| 13 Pro Max (A15) | 17.6.1 / 17.6 | 6/6 | 10.91–12.00 | 82–123 ms |
| 15 (A16) | 17.6.1 / 17.6 | 6/6 | 10.80–12.00 | 71–113 ms |

The A13 and A14 samples did not overlap (including the matched Safari 17.6 comparison), but the cross-version gap was only 0.15. A12 overlaps A13, and A15 and A16 overlap A14, including on the same iOS release. The iOS 14 mini completed without `VideoEncoder`. The Wasm probe is a corroborator independent of the codec and GPU workloads, **not** a model selector or a reason to interpret a low or missing value as an old chip. A repeat with 11 Pro, actual zoomed Max controls, and Chrome/Firefox on the same phone is needed before extending the rule.

**Joint launch A/B, Inspector-only.** On physical 12 mini and SE 2 with the same iOS 17.6.1 / Safari 17.6 build, reused the published five-frame HEVC-only operation and the local Wasm probe without changing either workload. Six trials per arm used new same-origin `srcdoc` documents in the foreground demo. The serial arm awaited HEVC before starting Wasm; the concurrent arm started HEVC then immediately started Wasm, both on the document's main thread. Alternated order and put the first concurrent trial first on 12 mini, and the first serial trial first on SE 2. Timing started inside the child, excluding parent setup, loading the demo and networking. These were not new browser processes.

| Physical iPhone | Schedule | Both results within 180 ms total | Total range | HEVC range | Wasm ratio range |
| --- | --- | ---: | ---: | ---: | ---: |
| 12 mini | Serial | 6/6 | 106–110 ms | 25–29 ms | 10.67–12.80 |
| 12 mini | Concurrent | 6/6 | 93–142 ms | 80–141 ms | 11.43–12.80 |
| SE 2 | Serial | 5/6 | 129–220 ms | 28–101 ms | 8.25–10.29 |
| SE 2 | Concurrent | 6/6 | 115–120 ms | 82–86 ms | 8.50–9.00 |

Every trial preserved all five HEVC lengths for its handset; even the 220 ms serial run completed both probes within their individual budgets, but not the proposed combined budget. Concurrent launch generally reduced the total after the first trial, while increasing observed HEVC latency: the CPU work competes for the document's main thread. The two arms' first trials are not matched cold-start measurements.

A second SE 2 comparison alternated main-thread and dedicated blob-worker Wasm, always concurrent with HEVC and still using new child documents. The worker arm finished HEVC in 28–64 ms instead of 82–99 ms, but took 173–201 ms end to end versus 115–118 ms for the main-thread arm. Only 4/6 worker runs had both results within 180 ms (one late result and one worker timeout), versus 6/6 for the main-thread arm. Worker setup is included in the parent wall time; the Wasm timings inside the worker exclude that setup. Do not equate this timeout with hardware evidence or claim a guaranteed main-thread-bound time limit from the best measured runs. No worker or selector was added to the detector.

**Automatic 375 px fallback in `preview.19`.** An unresolved, qualified portrait `375 × 812 @ 3` mode can run the *paired* five-frame AVC and HEVC operations in parallel with Wasm. It requires an exact match of both vectors, a verified serial/parallel ratio in `11.0–13.5`, and completion of the combined workload in under 180 ms. The CPU band is a preview acceptance band, not a hardware limit. No browser version is consulted by the fallback. Rounded screens, contradictions and stronger existing paths do not use it. It keeps both iPhone 12 mini and iPhone 12 Pro Max rather than inferring Display Zoom. Incomplete or nonmatching evidence cannot produce the pair.

On physical 12 mini (iOS 17.6.1/Safari 17.6), alternated the published `preview.18` API and the local working-tree code loaded as same-origin blob modules, keeping the real screen, layout and Safari APIs. The new fallback returned the correct pair in 4/5 `detectDevice()` calls (249–326 ms total, 126–160 ms for the four accepted joint workloads). The first call abstained; the public version abstained in 5/5 (125–155 ms). On physical 13 mini (Safari 27.0.1, actual `375 × 812 @ 3`), the working tree kept the existing correct A15 pair in 5/5 vs. 3/5 on the published API, with no calls using the new Wasm evidence. The two tree versions also differed in GPU sampling, so this control does not measure an improvement attributable to the new fallback. These were same-document API calls, not first-paint or clean-process tests. Nothing was deployed. The exact 11 Pro, real Display Zoom controls, and alternate iOS browsers remain unverified.

**Miss diagnosis and rejected scheduling change.** On physical 12 mini (Safari 17.6), Inspector ran the working-tree media/CPU functions in 10 new same-origin child documents, bypassing only the top-level gate for this diagnostic. The first call passed in 172 ms. One later call returned both expected codec vectors in 117 ms, but its Wasm ratio was 10.909, below the 11.0 acceptance boundary. All other calls passed. This reproduces a reason to abstain even with a complete media result; it does not identify which condition caused the earlier first-call miss in `detectDevice()`.

In a 12-per-arm alternating comparison in fresh child documents, yielding once between Wasm warm-up and the timed pairs moved the median AVC flush from 79 to 66 ms measured from joint launch. It passed the unchanged joint rule in 11/12 against 10/12 without the yield. On a physical SE 2 (Safari 17.5, standard 375 × 667 @ 2), both schedules rejected all 12 attempts when running the same isolated workload. Completed runs retained the A13 HEVC pattern; ratios stayed below 10.0. That is a hardware control, not an 11 Pro or a full-detector result at 375 × 812.

The analogous top-level A/B on physical 12 mini kept the real layout and alternated two local `detectDevice()` builds differing only by the yield. The original schedule returned the pair in 5/6 (244–273 ms); the yield variant did so in 2/6 (241–344 ms). A second, instrumented same-page comparison returned the pair in 6/6 in both arms. These samples do not establish that the yield reliably harms every run, but it does not improve the complete detection path. Removed it and kept the existing 180 ms joint limit, CPU band and both codec checks. No change was deployed.

**Codec scheduling, two further A/B comparisons.** On physical 12 mini / iOS 17.6.1, used the same five inputs per codec, Wasm workload and 180 ms joint limit in new same-origin child documents. Starting AVC and HEVC together preserved the expected HEVC vector, but both schedules passed 11/12: accepted joint calls took 117–123 ms with serial codecs and 118–128 ms with overlapping codecs. The initial serial attempt reached AVC flush at 183 ms and did not start HEVC. The overlapping arm's only rejection was a complete encode with a Wasm ratio of 10.909. The arms did not have equally cold first trials; do not infer a cold-start improvement or retain the second concurrent encoder.

In a separate 12-per-arm run on 12 mini / iOS 17.6.1, started Wasm only after the AVC vector matched, overlapping it with HEVC. The deferred version accepted 11/12 in the child documents, versus 8/12 for the immediate version. The first immediate trial reached AVC flush at 185 ms, missing the deadline. The other rejected trials in both arms completed the codec checks but measured below the 11.0 Wasm boundary. In an instrumented top-level `detectDevice()` A/B on the same handset, the deferred variant returned the correct pair in 3/6 while immediate start returned it in 4/6. All 12 API calls completed both codecs with the expected vectors in 125–158 ms for the joint operation; every abstention was due to a Wasm ratio below 11.0. Neither scheduling variant improved end-to-end identification in these trials. Both were removed; no additional browser rule or changed threshold was retained.

### Automatic 428 px detection without WebGPU

Retested the existing eight-frame AVC/HEVC challenge on phones without WebGPU. The 13 Pro Max on iOS 17.6.1 emitted a valid but different AVC sequence from the newer samples, so the existing allowlist stopped before trying HEVC. With that early check bypassed for the diagnostic, both full signatures were stable. The 12 mini on the same build produced different sequences from the 13 Pro Max. The 12 Pro Max on iOS 18.5 also yielded an additional full HEVC sequence for its already-observed AVC sequence. The durations of warmed operations were 63–106 ms; earlier cold diagnostics sometimes completed after 180 ms.

The working detector accepts the added physical signatures via the existing exact comparison. A new automatic fallback is confined to the **three known standard-mode candidates** at `428 × 926 @ 3` with a qualified matching layout and no GPU observation or conflict: 12 Pro Max (A14), 13 Pro Max (A15), 14 Plus (A15). It requires both complete AVC and HEVC sequences, never infers a model from failure, and does not consult the browser version. It runs in parallel with native scroll detection; positive ProMotion still wins. The encoder has a 180 ms acceptance window, including a monotonic-clock check in case a busy event loop delays the timer. Masked/zoomed screens and the wider 375 px cohort are not eligible for this codec-only branch.

- **Live API on physical 12 Pro Max, iOS 18.4.1/Safari 18.4:** Alternating `detectDevice()` calls in the same foreground document returned generic `iPhone` in 5/5 published `preview.15` calls and `iPhone 12 Pro Max` in 5/5 calls with the final local parallel implementation. End-to-end times were 601–611 ms and 608–625 ms respectively, including existing cadence checks. The handset exposed no WebGPU. These were same-document calls, not cold page-load samples.
- **Live API on physical 13 Pro Max, iOS 17.6.1/Safari 17.6:** The earlier sequential version preserved the exact ProMotion result in 5/5 normal calls. With only the reduced-motion query forced true (to disable scroll detection, not a change to the phone's setting), it returned the correct `iPhone 13 Pro Max / iPhone 14 Plus` pair in 4/5 calls; the remaining call and the published control abstained. The codec operations and screen were live. This is a controlled fallback test, not out-of-the-box coverage.
- **Capture replay:** Both measured signatures yield the same labels when substituting Chrome and Firefox iOS browser tokens. This does not establish that either browser actually produces those signatures. Missing, truncated, mixed or contradictory evidence still abstains. The 12 mini's new output is not used to exclude the other chips at 375 px; no exact label or pair for the 11 Pro/12 mini follows from this work.

**Deployed `preview.16`:** Five same-document calls to the public `detectDevice()` API correctly returned `iPhone 12 Pro Max` with `video-encode` evidence on a physical 12 Pro Max running iOS/Safari 18.5 without WebGPU. End-to-end times were 607–645 ms. This is a separate run against Pages, not a replay of the local iOS 18.4.1 test or five cold loads.

### Five-frame codec challenge for the 375 px collision

In `preview.17`, use **Run five-frame H.264 / HEVC test** in the [hardware lab](https://fir3st.github.io/devicor/iphone-lab.html). The `shortVideo` report contains the realtime coded units, elapsed time when a stage completes, and incomplete or failed stages. The two operations share a 180 ms budget. The main demo does not run this experiment or use its output for model selection.

Ran the same realtime AVC/HEVC operation with five generated frames per codec instead of eight, retaining the header, timestamp, NAL and 180 ms deadline checks. The research run bypassed the production AVC allowlist so unrecognized hardware could reach the HEVC stage. These are five consecutive live Web Inspector calls per device, not fresh documents. Every call returned the sequence shown.

| Physical iPhone (chip) | Actual iOS | AVC slice bytes | HEVC slice bytes | First / subsequent calls, ms |
| --- | --- | --- | --- | --- |
| SE (2nd generation, A13) | 17.6.1 | `5855/311/261/291/227` | `4097/407/527/650/2185` | 115 / 67–88 |
| 12 mini (A14) | 17.6.1 | `5855/311/261/291/227` | `4097/352/483/615/2139` | 167 / 55–59 |
| 13 Pro Max (A15) | 17.6.1 | `5855/268/260/316/254` | `4110/272/419/427/2098` | 101 / 61–71 |
| 15 (A16) | 17.6.1 | `5855/268/260/316/254` | `4110/272/419/425/2095` | 140 / 45–48 |
| 15 Pro Max (A17 Pro) | 17.5.1 | `5855/268/260/329/266` | `4110/272/419/444/2095` | 130 / 42–44 |

The A13 and A14 controls share their full AVC sequence and HEVC IDR; the A15 and A16 controls also share their first three HEVC slices. The shorter challenge still separates these measured combinations, but the samples are not a controlled test of cold-start speed. In a separate eight-frame run, the physical iPhone 11 on iOS 18.4 shared the production A14 AVC vector and HEVC IDR, and its HEVC vector was `4097/407/527/650/2185/266/370/836` (four complete repeats; first call timed out). The physical iPhone 15 on iOS 17.6.1 shared the production A15 AVC vector and HEVC IDR, and its HEVC vector was `4110/272/419/425/2095/224/283/414` (five repeats). The regression tests replay those real outputs against substituted 428 px geometry to ensure neither partial collision passes the deployed rule. No new rule is enabled for 375 px: an SE is not an 11 Pro, an iPhone 15 is not a zoomed 15 Plus, and no newer or alternate-browser controls were measured in this experiment.

**Deployed `preview.17` follow-up:** The published button, run five times in the same foreground document per phone, returned these results on TestMu physical devices:

| iPhone | Actual iOS / Safari | Complete pairs | Valid HEVC slice bytes | Incomplete runs |
| --- | --- | ---: | --- | --- |
| 11 (A13 control, not 11 Pro) | 18.4 / 18.4 | 2/5 | `4097/407/527/650/2185` | two AVC timeouts and one HEVC timeout |
| 12 Pro Max (A14, standard `428 × 926 @ 3`) | 18.4.1 / 18.4 | 5/5 | `4097/352/483/615/2139` | none; first pair 157 ms, later pairs 55–60 ms |
| 12 mini (A14) | 16.2 / 16.2 | 0/5 | not measured | WebCodecs encoder and frame APIs absent |

The HEVC sequence on each iOS 18 phone matched the earlier five-frame HEVC sequence from the corresponding A13 or A14 control on iOS 17.6.1. Both iOS 18 phones produced identical AVC output (`5855/311/286/339/265`). This is cross-version evidence for the sampled chip families, not proof for every model. On the iOS 16.2 mini, the `MediaRecorder` constructor accepted AVC for a synthetic canvas stream but rejected `hvc1` and `hev1` MIME requests with `NotSupportedError`; no HEVC was produced. Those outcomes are not evidence about the phone model.

#### H.264 payload control and HEVC-only timing

On physical SE 2 (A13) and 12 mini (A14), both at iOS 17.6.1 / Safari 17.6, hashed the coded slice payloads after removing NAL length prefixes and ignoring supplemental data. Two synthetic luma patterns were tested: the original, and `16 + ((((3*x+5*i) ^ (5*y+i)) * 13) % 220)` for frame `i`. The diagnostic used a 300 ms budget, not the lab's normal 180 ms. In three repeats of each input on each device, the reported first 64 bits of every H.264 SHA-256 digest matched between devices. The first HEVC frame matched too, but all four following HEVC slices differed in length and digest. This rejects H.264 payload digests for these inputs, not for every possible H.264 operation or capture path.

Then alternated HEVC-only and H.264+HEVC requests on the same Safari build, running each trial in a new same-origin `srcdoc` iframe of the foreground demo. The five-frame stimulus, output checks and 180 ms acceptance budget stayed fixed. These were fresh documents in already-used sessions, **not** fresh browser processes or full page-load timings.

| Physical iPhone | HEVC only, completed / attempted | H.264 + HEVC, completed / attempted |
| --- | --- | --- |
| 12 mini (A14) | 6/6 in 27–44 ms | 6/6 in 56–69 ms |
| SE 2 (A13) | 6/6 in 30–46 ms | 5/6 in 67–77 ms; one H.264 timeout |

All accepted HEVC runs preserved the full five-slice result listed above for each phone. The `preview.18` lab's **Run five-frame HEVC-only test** makes the shorter operation repeatable without running H.264. Do not treat its speed, missing APIs, or timeouts as model evidence. Do not drop the production detector's H.264 check on these results: the A13 and A14 output is not validated on an 11 Pro and the 375 px Max alternatives have not been tested under Display Zoom.

- **14 Plus on Safari `26.6.1`:** Stock Safari reported `428 × 926 @ 3`, a `428 × 781` viewport and an Apple adapter with BC absent and timestamps available. The lab recorded the full A15 vectors from the 390 px method and a verified 21-workgroup step. The working-tree demo then changed from `iPhone` to `iPhone 13 Pro Max / iPhone 14 Plus`; its **Signals** showed BC absent, the codec evidence and the step at 21. The demo run took 318 ms including catalog and other checks. This build requires the complete vectors **and** step 21 in the exact standard 428 px cohort. It does not interpret the older A14 vectors on this token, or use this result on a bucketed screen. The 12 Pro Max reference is Safari 18.5, not a same-build control.
- **13 Pro Max on Safari `17.6` (iOS `17.6.1`):** The detector's native-scroll workload measured 120 updates/s in the lab at `428 × 926 @ 3`. The working-tree demo changed from `iPhone` to `iPhone 13 Pro Max` and its **Signals** showed 60 page fps but 124 scroll updates/s. The full demo took 776 ms. A 60 Hz iPhone 12 mini on the same Safari token measured 61 scroll updates/s; it is a timing control, not a 428 px display control. The rule requires the exact 428 px standard cohort and positive fast scroll; slow or unobserved scroll does not exclude it. The fast and slow outcomes have separate `detect()` regression cases.

**User-confirmed 12 Pro Max on Safari `27.2`:** The Pages screenshot shows `428 × 926 @ 3`, 61 fps, WebGPU BC unknown, no codec observation, and `iPhone`. The catalog revision is `1796113401`; the screenshot does not establish a demo revision or a qualified layout. The estimator reproduces the generic result with the displayed inputs and even with a hypothetical qualified 428 px layout, because the 428 px codec rule does not run on this token. The stock Safari cohort includes the 12 Pro Max, 13 Pro Max and 14 Plus; the frame rate does not distinguish them.

The available TestMu 12 Pro Max slot was listed for iOS 14. On Safari `27.0.1`, the physical **12 Pro** (A14, not a Max) and **13 Pro Max** (A15) returned different complete realtime sequences under the same lab workload. The A14 AVC vector matched the older 12 Pro Max capture, but its HEVC vector was `4245/520/451/606/2216/334/450/894`, starting at **4245 B**, not the earlier **4097 B**. The A15 retained the complete known `hevcA15` vector and the demo gave the correct pair. The two controls prove a separation on those units and that an older A14 keyframe length cannot simply be assumed. No result here justifies using the older signature on `27.2`. The missing evidence is the **Compare synthetic video encodes** report on the user’s actual `27.2` 12 Pro Max, followed by a same-build A15 control.

**New same-build control on `26.6.1`:** A physical 12 Pro returned the known A14 AVC vector and HEVC `4097/411/406/582/2165/300/416/803`, with negative WebGPU BC and a 17-workgroup step in all three sweeps. The 14 Plus on the same Safari token returned different vectors and a 21-workgroup step. The 428 px rule now accepts the measured A14 combination as well as A15, but only with the exact standard display mode and qualified layout. The [fixture](iphone-workgroups.json) records the real 390 px screen; substituting the 428 px geometry in the regression test is a model-cohort replay, not device validation. The underlying operations and budgets have not changed. Neither the old HEVC IDR alone nor the new joint result is used on `27.2`.
- **13 mini on Safari `26.5`:** The deployed demo displayed `iPhone`, with a `375 × 667 @ 3` bucket, `375 × 664` layout and negative BC in **Signals**. The lab recorded the full A15 vectors and step 17. This is a captured control, not a model rule. A standard-mode Max result is not a measured Display Zoom control.

### Firmware distribution

The legacy checker also uses the iPhone product lists for [6.1.6](https://api.ipsw.me/v4/ipsw/6.1.6) and [9.3.6](https://api.ipsw.me/v4/ipsw/9.3.6). For [10.3.4](https://github.com/littlebyteorg/appledb/blob/main/osFiles/iOS/14x%20-%2010.x/14G61.json) the restore image lists 5 and 5c identifiers while the OTA list is narrower; the code retains the pair. For [3.1.3](https://api.ipsw.me/v4/ipsw/3.1.3) the same `7E18` build lists `iPhone1,1`, `iPhone1,2` and `iPhone2,1`. Their catalog mode is identical. The `three-way collision` test exercises this single input against both the classic code and the public API; neither can name a valid pair covering three products on that input. This is a counterexample for the signals used here, not a proof about every conceivable browser API.

Other exact firmware cohorts cover the [4.3 through 4.3.5 iPhone branch](https://api.ipsw.me/v4/ipsw/4.3.5), which excludes the 3G, [7.0.1 and 7.0.5](https://support.apple.com/en-us/102996), which retain 5c and 5s, and [12.3.2](https://web.archive.org/web/20190723025449/https://support.apple.com/en-us/HT201222), which was exclusive to 8 Plus. Safari was branded Version/5 on iOS 4.3, and [Version/12.1.1 was reported on iOS 12.3.2](https://useragents.io/uas/mozilla-5-0-iphone-cpu-iphone-os-12-3-2-like-mac-os-x-applewebkit-605-1-15-khtml-like-gecko-version-12-1-1-mobile-15e148-safari-604-1_74ede0519d6f79ffa8153f783288a3a2); the OS token, not the browser minor, selects the cohort. These checks are regression replays in both APIs, not physical legacy runs.

The masked 14 Plus / Safari 26.5 capture can now use its measured encoder result when negative WebGPU BC already narrowed the bucket and the qualified 428 px width matches precisely the tested cohort. No height is reconstructed. The correction was tested by replay. The full catalog coverage gate remains red.

Some historical patches shipped to one product line. Both IPSW and OTA product lists for [14.2.1 / 18B121](https://github.com/littlebyteorg/appledb/blob/main/osFiles/iOS/18x%20-%2014.x/18B121.json) list only `iPhone13,1`–`13,4`; [16.0.1 / 20A371](https://github.com/littlebyteorg/appledb/blob/main/osFiles/iOS/20x%20-%2016.x/20A371.json) lists only `iPhone14,7`, `14,8`, `15,2` and `15,3`. The [14.2.1](https://api.ipsw.me/v4/ipsw/14.2.1) and [16.0.1](https://api.ipsw.me/v4/ipsw/16.0.1) restore inventories agree after filtering to iPhones. The detector intersects those exact lists with all matching display modes. It requires the complete `CPU iPhone OS` patch token in mobile Safari of the corresponding major. The `Version/` token alone is insufficient.

Replay: 14.2.1 at `375 × 812 @ 3` → **12 Pro Max / 12 mini**; 16.0.1 at `390 × 844 @ 3` → **14**; 16.0.1 at `375 × 812 @ 3` → **14 Plus / 14 Pro Max**. Adjacent, partial and extra-component release strings were tested. These are firmware-backed regression results, not physical observations on those two patches. The physical iOS 14 mini slot actually ran 14.7.1 with Safari 14.1.2 and correctly falls outside this rule.

## Physical device sweep (2026-12-02)

Tested 11 more catalog models in stock Safari on TestMu physical devices. The [ledger](iphone-live-labels.json) records the hardware selected in TestMu separately from the rendered label, actual Safari version, demo revision and Signals; no model hint was supplied to the page. Nine ran deployed preview.10. The iPhone 12 Pro Max and 16 Pro Max ran working-tree modules loaded into the demo via Safari Web Inspector, against the same published catalog. These two runs do not verify deployment. The 12 Pro Max slot advertised iOS 18 but actually gave Safari 18.4; its `iPhone` label is not a retest of the separate Safari 18.5 codec capture.

The newer sweep and earlier retained demo runs cover 32 of 55 catalog models. The available TestMu inventory snapshots did not expose the remaining 23 models. The [physical summary](iphone-results.md#physical-safari-observations) classifies every model and keeps failures on earlier revisions visible even when a later run works. A lab observation without a rendered detector label, an injected signal, or a synthetic replay is not a physical identification result.

### Follow-up: measure an advertised format against its controls

The signed-in **Real Device → Browser** picker exposed 70 iPhone model/OS entries representing 32 distinct models in one snapshot. They are the 32 models with retained labels in the ledger. The [public TestMu device list](https://www.testmuai.com/list-of-real-devices/) includes additional models such as the 11 Pro, 11 Pro Max, X, XS Max, 7, 8 and 8 Plus; they were not selectable on this account in the browser picker. Allocating a listed OS major repeatedly can return different Safari tokens, even for the same model. Report actual version tokens, never infer them from the picker.

For `375 × 812 @ 3`, published [native safe areas](https://hacknicity.medium.com/how-ios-apps-adapt-to-the-various-iphone-12-screen-sizes-e45c021e1b8b) differ across the mini and Max profiles, but the tested Safari portrait tabs returned `0px` on all four sides, before and after the page applied [`viewport-fit=cover`](https://webkit.org/blog/7929/designing-websites-for-iphone-x/). This rules out the tested portrait-inset shortcut, not all possible layout observations. Neither repeated Safari chrome heights nor the absence of an inset established the screen's model.

Apple lists ProRes playback on the [13 mini](https://support.apple.com/en-us/111873) and [SE3](https://support.apple.com/en-us/111866), but not on the [12 mini](https://support.apple.com/en-us/111877) or [SE2](https://support.apple.com/en-us/111882). The browser check is `canPlayType()` with working AVC as the control, requiring `probably` for `ap4x` in both MP4 and QuickTime. On 13 mini / Safari `15.6` and `15.6,2`, both responses were positive, while `MediaCapabilities.decodingInfo()` returned `supported: false` for those ProRes configurations. The former are type advertisements, **not** verified decode, playback, or recording. On 12 mini / Safari `15.6` (matching the 13 mini), `15.6.1` and `16.1` both ProRes types were empty. XS / `15.2` also had no MP4 list entry. SE2 / `14.1` was a negative on a different build, not a same-token SE control. The `15.7` iOS release embeds a [real punctuation typo in Safari's UA](https://github.com/faisalman/ua-parser-js/issues/599); Devicor recognizes the literal `15.6,2` and preserves the raw UA.

The runtime uses positive type support only, joined to an already positive ASTC HDR result, an exact affected display mode, and the measured browser/OS combinations. It removes A13 and A14 from just those cohorts; it does not rank the surviving devices. A missing type signal cannot identify the 12 mini or SE2. The two positive live outcomes below exercised the browser probe automatically; TestMu's selected model was never passed to the detector.

| Physical device | Safari token (iOS UA) | Rendered label after the change | Signals |
| --- | --- | --- | --- |
| 13 mini | `15.6,2` (15.7) | `iPhone 13 Pro Max / iPhone 13 mini` (was `iPhone` on the same Safari session) | `375 × 812 @ 3`, ASTC HDR, ProRes type support, 61 fps |
| SE3 | `15.6.1` (15.6.1) | `iPhone SE (3rd generation)` (was a pair on a run with ASTC HDR and no ProRes rule) | `375 × 667 @ 2`, Display P3, ASTC HDR, ProRes type support |
| 12 Pro Max | `14.0.3` (14.4) | `iPhone 12 Pro Max` (existing rule) | `428 × 926 @ 3`, OS compatibility |
| 12 Pro | `14.1.2` (14.7.1) | `iPhone 12 / iPhone 12 Pro` (existing rule) | `390 × 844 @ 3`, OS compatibility |

Reproduce the live check using [`iphone-testmu-capture.js`](iphone-testmu-capture.js) with Playwright running the signed-in TestMu dashboard. Start `python3 -B tools/preview.py` on port 48832 and open the Pages demo on the physical slot. The runner reads the local demo sources from the controlling machine, runs them inside the phone's Safari Web Inspector, and captures the rendered name and Signals against published catalog `1796113401`. The ledger gives the start of the SHA-256 of the UTF-8 JSON array of sources in runner order. The 13 mini capture used `8032221abedf407981bdd49dad34dd7eac66d8e14afb09ffcb5eb53a37988b90`; the earlier SE3 capture used `bddc074c43fb94b4d525ab8811c46e911c31a3f0c2fd451b08f0b344beed2e99`. These are working-tree captures, not verification of deployed bytes. No media or measurements are uploaded by the demo.

**AVC challenge on the remaining two models.** [WebCodecs AVC is available from Safari 16.4](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/). For older iOS, the capture runner's `?cap=avc-challenge` option uses [WebKit's MediaRecorder](https://webkit.org/blog/11353/mediarecorder-api/) on a 128×96 synthetic canvas, requesting 350 kb/s and no audio. These are research runs only. The first AVC IDR and `avcC` configuration bytes were **identical** on iPhone XS / Safari `15.3` and 12 mini / `15.6`: 5,200 bytes and `42 00 0C` when the encode completed. Both phones also returned empty recordings on some repeats. On 13 mini / `15.0`, two completed probes returned 5,185 bytes with the same configuration. This shows an observable difference worth controlling, but neither a reproducible A12/A14 split nor evidence that a 5,185-byte result identifies A15 on another build. Do not use empty recordings or total blob size as evidence.

**Next discriminator:** target an A12-positive observable with X (A11) and 11 Pro/Max (A13) as controls; keep `XS / XS Max` as a pair. For 12 mini, isolate A14 against A13 and A15 with a varied sequence via WebCodecs, or a verified Apple7 render-format operation; keep `12 mini / 12 Pro Max` as a pair. The fixed-frame AVC result is a counterexample to identifying either model by a single IDR on older Safari. Compare controlled outputs on the same Safari build; do not infer a chip from unavailable features or which model TestMu provisioned.

### XS maintenance firmware and matching Safari 17.6 controls

**Firmware evidence, separate from physical runs.** [Apple's release index](https://support.apple.com/en-us/100100) and [AppleDB's iOS 18 build records](https://github.com/littlebyteorg/appledb/tree/main/osFiles/iOS/22x%20-%2018.x) agree that 18.7.3–18.7.6 and 18.7.9–18.7.12 were distributed only to XR, XS and XS Max among iPhones. The corresponding build IDs are `22H217`, `22H218`, `22H311`, `22H320`, `22H355`, `22H374`, `22H384` and `22H390`. Apple expanded 18.7.7 to newer phones (`22H340`); 18.7.8 also has a broad distribution. `Mobile/15E148` is not a usable build number. The runtime rule accepts only the listed complete CPU OS tokens in stock iPhone Safari 18; it ignores a patchless or frozen token and does not infer a patch from `Version/`. Replay of a [published 18.7.3 user agent](https://useragents.io/uas/mozilla-5-0-iphone-cpu-iphone-os-18-7-3-like-mac-os-x-applewebkit-605-1-15-khtml-like-gecko-version-18-7-3-mobile-15e148-safari-604-1_9d00a26c09149fb699f513a99f102db7) with the catalog's `375 × 812 @ 3` mode gives `iPhone XS / iPhone XS Max`. This is a source-backed estimate, not a physical 18.7.3 capture. The signed-in TestMu picker offered XS on iOS 14/15 only; the physical retest was iOS 15.2.1 / Safari 15.2 and still exposed the shared display, LDR-only ASTC and the generic label.

**12 mini physical lab comparison.** The same eight synthetic frames were passed through the existing WebCodecs workload. All realtime rows used four-byte NAL lengths. Three devices actually ran iOS 17.6.1 / Safari 17.6. No Display Zoom or Safari settings were changed.

| Physical device | Safari | AVC slices (bytes) | HEVC slices (bytes) | RG32F multisampling |
| --- | --- | --- | --- | --- |
| 12 mini (A14) | 17.6 | `5855/311/261/291/227/247/286/294` | `4097/352/483/615/2139/255/316/601` | Not advertised |
| 13 Pro Max (A15) | 17.6 | `5855/268/260/316/254/232/275/345` | `4110/272/419/427/2098/231/294/553` | Not advertised |
| 15 (A16) | 17.6 | `5855/268/260/316/254/232/275/345` | `4110/272/419/425/2095/224/283/414` | Not advertised |
| 11 (A13, other-build control) | 18.0 | `5855/311/286/339/265/190/254/290` | `4097/407/527/650/2185/266/370/836` | Not advertised |

The A15 and A16 controls have **identical AVC vectors** and share the first three HEVC lengths, yet differ in the HEVC tail. The A13 control shares the A14's first two AVC lengths and HEVC IDR length. Those prefixes cannot be treated as chip identification. All four passed the ordinary RGBA8 allocation/clear control at 4×. The separate 12 mini / Safari 16.1 run also lacked RG32F multisampling and had no WebCodecs encoder. The 12 mini / Safari 14.1.2 slot reported iOS 14.7.1, outside the existing 14.2.1 distribution rule. All three live 12 mini results remained `iPhone`. Repeat the comparisons with `?trial=375-graphics` added to the Pages demo URL, using the capture runner and the local lab on port 48834. The missing A13 control on Safari 17.6, a repeat 12 mini unit and a zoomed Max control prevent promoting the full vectors to a runtime rule.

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
