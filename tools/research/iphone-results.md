# iPhone results by model — catalog 1796113401

## Physical Safari observations

The groups below describe retained device runs on the stated demo revisions, not guarantees across Safari versions or Display Zoom. A model is counted once by its best observed label; failures on other runs are kept separately.

- **Exact label at least once (12):** iPhone 11, iPhone 12 Pro Max, iPhone 13 Pro, iPhone 13 Pro Max, iPhone SE (3rd generation), iPhone 15 Pro Max, iPhone 16 Pro, iPhone 16 Pro Max, iPhone Air, iPhone 18 Pro, iPhone 18 Pro Max, iPhone Duo.
- **Correct pair, no exact label (18):** iPhone XR, iPhone SE (2nd generation), iPhone 12, iPhone 12 Pro, iPhone 13, iPhone 13 mini, iPhone 14, iPhone 14 Pro, iPhone 14 Pro Max, iPhone 14 Plus, iPhone 15, iPhone 15 Plus, iPhone 15 Pro, iPhone 16, iPhone 16 Plus, iPhone 17, iPhone 17 Pro, iPhone 17 Pro Max.
- **Tested, never resolved correctly (2):** iPhone XS, iPhone 12 mini.
- **No retained physical demo run (23):** iPhone (1st generation), iPhone 3G, iPhone 3GS, iPhone 4, iPhone 4S, iPhone 5, iPhone 5c, iPhone 5s, iPhone 6, iPhone 6 Plus, iPhone 6s, iPhone 6s Plus, iPhone SE (1st generation), iPhone 7, iPhone 7 Plus, iPhone 8, iPhone 8 Plus, iPhone X, iPhone XS Max, iPhone 11 Pro, iPhone 11 Pro Max, iPhone 16e, iPhone 17e.
- **Both success and failure across runs (19):** iPhone SE (2nd generation), iPhone 12 Pro, iPhone 12 Pro Max, iPhone 13, iPhone 13 mini, iPhone 13 Pro, iPhone 13 Pro Max, iPhone SE (3rd generation), iPhone 14, iPhone 14 Plus, iPhone 15, iPhone 15 Pro, iPhone 15 Pro Max, iPhone 16 Pro, iPhone 17, iPhone 17 Pro Max, iPhone 18 Pro, iPhone 18 Pro Max, iPhone Duo.
- **Wrong labels on any retained run (1):** iPhone 15.

The [physical ledger](iphone-live-labels.json) records browser tokens, demo revisions, labels and retained Signals excerpts.

## Synthetic replay

Synthetic test of the estimator, not physical measurements. Counts are model/display/iOS/signal scenarios.
Each eligible iOS major contributes two cohorts: the catalog minimum (or .0) and a later minor.
Each mode is tested with missing probes, modeled browser capabilities at 60 fps, and positive fast cadence if supported.
iOS 26+ also tests modeled successful render probes and WebKit fixed-size reports with a comparable portrait layout. Older cases include selective maintenance releases, modeled gamut and ASTC, and exact legacy WebGL renderers where applicable.
Historical browser JavaScript support is not modeled.

| Model | iOS major span | Modes | Exact | Correct pair | Unresolved | Wrong | Recorded physical demo labels (Safari; historical demo revision) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| iPhone (1st generation) | 1–3 | 1 | 4 | 4 | 4 | 0 | No retained live label |
| iPhone 3G | 2–4 | 1 | 0 | 8 | 4 | 0 | No retained live label |
| iPhone 3GS | 3–6 | 1 | 18 | 2 | 4 | 0 | No retained live label |
| iPhone 4 | 4–7 | 1 | 12 | 12 | 0 | 0 | No retained live label |
| iPhone 4S | 5–9 | 1 | 18 | 12 | 0 | 0 | No retained live label |
| iPhone 5 | 6–10 | 1 | 6 | 10 | 14 | 0 | No retained live label |
| iPhone 5c | 7–10 | 1 | 0 | 8 | 16 | 0 | No retained live label |
| iPhone 5s | 7–12 | 1 | 11 | 2 | 24 | 0 | No retained live label |
| iPhone 6 | 8–12 | 2 | 6 | 6 | 32 | 0 | No retained live label |
| iPhone 6 Plus | 8–12 | 2 | 12 | 8 | 24 | 0 | No retained live label |
| iPhone 6s | 9–15 | 2 | 8 | 13 | 53 | 0 | No retained live label |
| iPhone 6s Plus | 9–15 | 2 | 16 | 10 | 48 | 0 | No retained live label |
| iPhone SE (1st generation) | 9–15 | 1 | 0 | 8 | 29 | 0 | No retained live label |
| iPhone 7 | 10–15 | 2 | 6 | 9 | 37 | 0 | No retained live label |
| iPhone 7 Plus | 10–15 | 2 | 6 | 22 | 24 | 0 | No retained live label |
| iPhone 8 | 11–16 | 2 | 4 | 8 | 40 | 0 | No retained live label |
| iPhone 8 Plus | 11–16 | 2 | 12 | 20 | 20 | 0 | No retained live label |
| iPhone X | 11–16 | 2 | 12 | 4 | 36 | 0 | No retained live label |
| iPhone XS | 12–18 | 2 | 2 | 6 | 52 | 0 | iPhone (15.5; preview.10, physical sweep); iPhone (15.2; preview.10, capability comparison); iPhone (15.3; working tree, 8032221a); iPhone (15.2; working tree, 8032221a, XS retest) |
| iPhone XS Max | 12–18 | 2 | 6 | 26 | 28 | 0 | No retained live label |
| iPhone XR | 12–18 | 2 | 12 | 48 | 0 | 0 | iPhone 11 / iPhone XR (14.0; preview.8) |
| iPhone 11 | 13–27+ | 2 | 20 | 44 | 4 | 0 | iPhone 11 / iPhone XR (18.3.1; preview.10); iPhone 11 (18.0; working tree, 8032221a, A13 control) |
| iPhone 11 Pro | 13–27+ | 2 | 0 | 0 | 72 | 0 | No retained live label |
| iPhone 11 Pro Max | 13–27+ | 2 | 10 | 22 | 36 | 0 | No retained live label |
| iPhone SE (2nd generation) | 13–27+ | 2 | 0 | 26 | 38 | 0 | iPhone SE (2nd generation) / iPhone SE (3rd generation) (17.6; preview.10, physical sweep); iPhone (17.x (provider only); preview.1); iPhone (14.1; working tree, 8032221a) |
| iPhone 12 | 14–27+ | 2 | 0 | 4 | 56 | 0 | iPhone 12 / iPhone 12 Pro (14.0.2; preview.4) |
| iPhone 12 Pro | 14–27+ | 2 | 0 | 4 | 56 | 0 | iPhone (27.0.1; preview.10); iPhone 12 / iPhone 12 Pro (14.1.2; preview.10 and working tree 6d9e4de7); iPhone (27.0.1; working tree, 98fc7746, A14 control) |
| iPhone 12 mini | 14–27+ | 2 | 0 | 0 | 64 | 0 | iPhone (17.6; preview.10); iPhone (14.1.2; working tree, 6d9e4de7); iPhone (16.1; working tree, 6d9e4de7); iPhone (15.6.1; working tree, 6d9e4de7); iPhone (15.6; working tree, 8032221a); iPhone (14.1.2; working tree, 8032221a, firmware retest); iPhone (16.1; working tree, 8032221a, graphics retest); iPhone (17.6; working tree, 8032221a, matched-browser lab) |
| iPhone 12 Pro Max | 14–27+ | 2 | 4 | 4 | 56 | 0 | iPhone (18.4; working tree, physical sweep); iPhone 12 Pro Max (14.0.3; preview.10 and working tree 6d9e4de7); iPhone (27.2; user-confirmed physical capture, demo revision not shown) |
| iPhone 13 | 15–27+ | 2 | 0 | 0 | 52 | 0 | iPhone 13 / iPhone 13 Pro (26.6.1; working tree, joint workloads); iPhone (26.6.2; preview.10) |
| iPhone 13 mini | 15–27+ | 2 | 0 | 0 | 56 | 0 | iPhone (26.5; preview.10, masked screen); iPhone (27.0.1; preview.10); iPhone (15.6; preview.10, capability comparison); iPhone 13 Pro Max / iPhone 13 mini (15.6,2; working tree, 8032221a (before and after)) |
| iPhone 13 Pro | 15–27+ | 2 | 14 | 10 | 52 | 0 | iPhone 13 Pro (26.2; preview.10); iPhone (17.7; preview.7) |
| iPhone 13 Pro Max | 15–27+ | 2 | 14 | 14 | 52 | 0 | iPhone 13 Pro Max (17.6; working tree, native scroll); iPhone (27.0.1; preview.10); iPhone 13 Pro Max (17.6; working tree, 8032221a, A15 control); iPhone 13 Pro Max / iPhone 14 Plus (27.0.1; working tree, 98fc7746, A15 control) |
| iPhone SE (3rd generation) | 15–27+ | 2 | 8 | 22 | 18 | 0 | iPhone (15.6.1; preview.10, physical sweep); iPhone SE (2nd generation) / iPhone SE (3rd generation) (15.6.1; preview.10 and working tree 6d9e4de7); iPhone SE (3rd generation) (15.6.1; working tree, bddc074c) |
| iPhone 14 | 16–27+ | 2 | 0 | 0 | 44 | 0 | iPhone 13 Pro / iPhone 14 (26.5; working tree, joint workloads); iPhone (26.6.1; preview.10) |
| iPhone 14 Pro | 16–27+ | 2 | 14 | 22 | 32 | 0 | iPhone 14 Pro / iPhone 15 (26.5; preview.10, physical sweep) |
| iPhone 14 Pro Max | 16–27+ | 2 | 14 | 22 | 32 | 0 | iPhone 14 Pro Max / iPhone 15 Plus (27.0; preview.10) |
| iPhone 14 Plus | 16–27+ | 2 | 0 | 0 | 48 | 0 | iPhone 13 Pro Max / iPhone 14 Plus (26.5; working tree, executed workloads); iPhone (26.6.1; earlier working tree, coverage check); iPhone 13 Pro Max / iPhone 14 Plus (26.6.1; working tree, joint workloads) |
| iPhone 15 | 17–27+ | 2 | 0 | 12 | 28 | 0 | iPhone 14 Pro / iPhone 15 (17.6; preview.8); iPhone 11 Pro Max (26.6.1; preview.2, historical mislabel); iPhone 14 Pro / iPhone 15 (26.6.1; preview.4, native screen report); iPhone 14 Pro / iPhone 15 (17.6; working tree, f2876777, A16 control) |
| iPhone 15 Plus | 17–27+ | 2 | 0 | 12 | 28 | 0 | iPhone 14 Pro Max / iPhone 15 Plus (26.0; preview.10, physical sweep) |
| iPhone 15 Pro | 17–27+ | 2 | 14 | 11 | 31 | 0 | iPhone 15 Pro / iPhone 16 (18.4; preview.10, physical sweep); iPhone 15 Pro / iPhone 16 (26.5.2; preview.2); iPhone (26.5; preview.1) |
| iPhone 15 Pro Max | 17–27+ | 2 | 14 | 11 | 31 | 0 | iPhone 15 Pro Max (17.5; preview.5); iPhone (17.6; preview.4) |
| iPhone 16 | 18–27+ | 2 | 0 | 10 | 22 | 0 | iPhone 15 Pro / iPhone 16 (18.1; preview.10, physical sweep) |
| iPhone 16 Plus | 18–27+ | 2 | 0 | 10 | 22 | 0 | iPhone 15 Pro Max / iPhone 16 Plus (18.3.1; preview.10, physical sweep) |
| iPhone 16 Pro | 18–27+ | 2 | 3 | 1 | 40 | 0 | iPhone 16 Pro (18.1; physical smoke test); iPhone (26.0; preview.10) |
| iPhone 16 Pro Max | 18–27+ | 2 | 3 | 1 | 40 | 0 | iPhone 16 Pro Max (18.5; working tree, physical sweep) |
| iPhone 16e | 18–27+ | 2 | 1 | 5 | 22 | 0 | No retained live label |
| iPhone 17 | 26–27+ | 2 | 0 | 0 | 32 | 0 | iPhone 17 / iPhone 17 Pro (27.2; working tree, executed workloads); iPhone (27.2; preview.1) |
| iPhone 17 Pro | 26–27+ | 2 | 0 | 0 | 32 | 0 | iPhone 17 / iPhone 17 Pro (26.2; working tree, executed workloads) |
| iPhone 17 Pro Max | 26–27+ | 2 | 0 | 12 | 20 | 0 | iPhone 17 Pro Max / iPhone 18 Pro Max (27.0; working tree, executed workloads); iPhone (27.0; earlier working tree, memory timing control); iPhone 16 Pro Max / iPhone 17 Pro Max (26.3; preview.2) |
| iPhone Air | 26–27+ | 2 | 16 | 0 | 16 | 0 | iPhone Air (27.0; preview.10, physical sweep) |
| iPhone 17e | 26–27+ | 2 | 4 | 0 | 16 | 0 | No retained live label |
| iPhone 18 Pro | 27–27+ | 2 | 0 | 0 | 16 | 0 | iPhone 18 Pro (27.0; working tree, timing probe); iPhone (27.2; preview.5); iPhone (27.0; preview.8); iPhone 18 Pro (27.0; preview.10 deployed, TestMu retest); iPhone 18 Pro (27.0; working tree, f2876777, same session) |
| iPhone 18 Pro Max | 27–27+ | 2 | 0 | 6 | 10 | 0 | iPhone 18 Pro Max (27.2; working tree, executed workloads); iPhone (27.2; preview.6) |
| iPhone Duo | 27–27+ | 2 | 12 | 0 | 4 | 0 | iPhone Duo (27.0; preview.8 folded); iPhone Duo (27.0; preview.5 unfolded); iPhone (27.0; preview.7 folded) |
| **Total (55 models)** | | | 336 | 531 | 1667 | 0 | 32 models with retained labels |

Identifier names after grouping variants: 55; lookup-only: none; profile-only: none.

Replaying with Chrome and Firefox iOS user agents produced 0 model or label differences in the synthetic scenarios.

## Partial codec observations (expected to abstain)

- iPhone 12 Pro Max, Safari 18.5: iPhone
- iPhone 13 Pro Max, Safari 27.0.1: iPhone
- iPhone 14 Plus, Safari 26.5: iPhone

## Captured joint codec and GPU observations replayed separately

The iPhone 12 Pro replays supply a qualified layout at the recorded 390 px width.

- iPhone 14 Plus, Safari 26.6.1: iPhone 13 Pro Max / iPhone 14 Plus
- iPhone 12 Pro, Safari 26.6.1: iPhone 12 / iPhone 12 Pro
- iPhone 13, Safari 26.6.1: iPhone 13 / iPhone 13 Pro
- iPhone 14, Safari 26.5: iPhone 13 Pro / iPhone 14
- iPhone 14, Safari 26.6.1: iPhone 13 Pro / iPhone 14
- iPhone 12 Pro, Safari 27.0.1: iPhone 12 / iPhone 12 Pro

## Follow-up on the nine models without a synthetic shortlist

The 13, 14 and 14 Plus already have successful recorded joint replays above. The following cases do not count toward the fixed synthetic matrix.

- iPhone 11 Pro — shared 375 px mode without a distinctive signal (modeled baseline): iPhone
- iPhone 12 mini — separate A14 control projected to 375 px with modeled Apple7 corroboration: iPhone 12 Pro Max / iPhone 12 mini
- iPhone 13 mini — rounded 375 px codec/timing capture combined with separate 4× RG32F control and AV1 absent: iPhone 13 Pro Max / iPhone 13 mini
- iPhone 13 mini — same physical Safari 27.0.1 session: native geometry, full codecs, step 17 and verified 4× RG32F: iPhone 13 Pro Max / iPhone 13 mini
- iPhone 17 — verified 8× and a modeled explicit iOS 26.4 token: iPhone 17 / iPhone 17 Pro
- iPhone 17 — same GPU operation and frozen iOS token: iPhone
- iPhone 17 Pro — verified 8× and a modeled explicit iOS 26.4 token: iPhone 17 / iPhone 17 Pro
- iPhone 17 Pro — same GPU operation and frozen iOS token: iPhone
- iPhone 18 Pro — recorded 11/10/11 ms workload with qualified layout and positive BC: iPhone 18 Pro

## Captured 402 px GPU pressure replays

- iPhone 16 Pro, Safari 27.0.1, observed step 32: iPhone 16 Pro
- iPhone 17, Safari 27.2, observed step 36: iPhone 17
- iPhone 17 Pro, Safari 26.0, observed step 44: iPhone 17 Pro
- iPhone 18 Pro, Safari 27.0, observed step 56: iPhone 18 Pro

## Latest modeled iOS, standard mode and 60 fps

| Device | Modeled iOS | Screen | Estimated model or pair |
| --- | --- | --- | --- |
| iPhone (1st generation) | 3.1.3 | 320×480@1 | iPhone |
| iPhone 3G | 4.2.1 | 320×480@1 | iPhone 3G / iPhone 3GS |
| iPhone 3GS | 6.1.6 | 320×480@1 | iPhone 3GS |
| iPhone 4 | 7.1.2 | 320×480@2 | iPhone 4 / iPhone 4S |
| iPhone 4S | 9.3.6 | 320×480@2 | iPhone 4S |
| iPhone 5 | 10.3.4 | 320×568@2 | iPhone 5 / iPhone 5c |
| iPhone 5c | 10.3.3 | 320×568@2 | iPhone |
| iPhone 5s | 12.5.8 | 320×568@2 | iPhone 5s / iPhone 6 |
| iPhone 6 | 12.5.8 | 375×667@2 | iPhone 6 |
| iPhone 6 Plus | 12.5.8 | 414×736@3 | iPhone 6 Plus |
| iPhone 6s | 15.8.8 | 375×667@2 | iPhone 6s |
| iPhone 6s Plus | 15.8.8 | 414×736@3 | iPhone 6s Plus |
| iPhone SE (1st generation) | 15.8.8 | 320×568@2 | iPhone 6s / iPhone SE (1st generation) |
| iPhone 7 | 15.8.8 | 375×667@2 | iPhone 7 |
| iPhone 7 Plus | 15.8.8 | 414×736@3 | iPhone 7 Plus |
| iPhone 8 | 16.7.16 | 375×667@2 | iPhone 8 |
| iPhone 8 Plus | 16.7.16 | 414×736@3 | iPhone 8 Plus |
| iPhone X | 16.7.16 | 375×812@3 | iPhone X |
| iPhone XS | 18.7.3 | 375×812@3 | iPhone XS / iPhone XS Max |
| iPhone XS Max | 18.7.3 | 414×896@3 | iPhone XS Max |
| iPhone XR | 18.7.3 | 414×896@2 | iPhone XR |
| iPhone 11 | 27.2 | 414×896@2 | iPhone 11 |
| iPhone 11 Pro | 27.2 | 375×812@3 | iPhone |
| iPhone 11 Pro Max | 27.2 | 414×896@3 | iPhone 11 Pro Max |
| iPhone SE (2nd generation) | 27.2 | 375×667@2 | iPhone |
| iPhone 12 | 27.2 | 390×844@3 | iPhone |
| iPhone 12 Pro | 27.2 | 390×844@3 | iPhone |
| iPhone 12 mini | 27.2 | 375×812@3 | iPhone |
| iPhone 12 Pro Max | 27.2 | 428×926@3 | iPhone |
| iPhone 13 | 27.2 | 390×844@3 | iPhone |
| iPhone 13 mini | 27.2 | 375×812@3 | iPhone |
| iPhone 13 Pro | 27.2 | 390×844@3 | iPhone |
| iPhone 13 Pro Max | 27.2 | 428×926@3 | iPhone |
| iPhone SE (3rd generation) | 27.2 | 375×667@2 | iPhone SE (3rd generation) |
| iPhone 14 | 27.2 | 390×844@3 | iPhone |
| iPhone 14 Pro | 27.2 | 393×852@3 | iPhone 14 Pro / iPhone 15 |
| iPhone 14 Pro Max | 27.2 | 430×932@3 | iPhone 14 Pro Max / iPhone 15 Plus |
| iPhone 14 Plus | 27.2 | 428×926@3 | iPhone |
| iPhone 15 | 27.2 | 393×852@3 | iPhone 14 Pro / iPhone 15 |
| iPhone 15 Plus | 27.2 | 430×932@3 | iPhone 14 Pro Max / iPhone 15 Plus |
| iPhone 15 Pro | 27.2 | 393×852@3 | iPhone 15 Pro / iPhone 16 |
| iPhone 15 Pro Max | 27.2 | 430×932@3 | iPhone 15 Pro Max / iPhone 16 Plus |
| iPhone 16 | 27.2 | 393×852@3 | iPhone 15 Pro / iPhone 16 |
| iPhone 16 Plus | 27.2 | 430×932@3 | iPhone 15 Pro Max / iPhone 16 Plus |
| iPhone 16 Pro | 27.2 | 402×874@3 | iPhone |
| iPhone 16 Pro Max | 27.2 | 440×956@3 | iPhone |
| iPhone 16e | 27.2 | 390×844@3 | iPhone 16e / iPhone 17e |
| iPhone 17 | 27.2 | 402×874@3 | iPhone |
| iPhone 17 Pro | 27.2 | 402×874@3 | iPhone |
| iPhone 17 Pro Max | 27.2 | 440×956@3 | iPhone 17 Pro Max / iPhone 18 Pro Max |
| iPhone Air | 27.2 | 420×912@3 | iPhone Air |
| iPhone 17e | 27.2 | 390×844@3 | iPhone 17e |
| iPhone 18 Pro | 27.2 | 402×874@3 | iPhone |
| iPhone 18 Pro Max | 27.2 | 440×956@3 | iPhone 17 Pro Max / iPhone 18 Pro Max |
| iPhone Duo | 27.2 | 466×678@3 | iPhone Duo |
| iPhone Duo | 27.2 | 626×890@3 | iPhone Duo |

No correct single or pair in the synthetic scenarios: iPhone 11 Pro, iPhone 12 mini, iPhone 13, iPhone 13 mini, iPhone 14, iPhone 14 Plus, iPhone 17, iPhone 17 Pro, iPhone 18 Pro.
