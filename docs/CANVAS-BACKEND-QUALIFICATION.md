# Canvas context preference: native browser qualification

**The readback preference substantially reduced the observed native-memory growth in this software browser, but it did not preserve byte-identical Canvas pixels.** The change therefore remains subject to visual acceptance in Draft/HOLD. These observations do not establish physical-GPU performance, a universal browser fix, or the cause of the earlier native GPU-process exits.

The machine-readable measurements, hashes and original-image provenance are in [CANVAS-BACKEND-QUALIFICATION.json](CANVAS-BACKEND-QUALIFICATION.json). The broader investigation and independent standard-API reproduction are recorded in [RUNTIME-INVESTIGATION.md](RUNTIME-INVESTIGATION.md).

## Fixed source and interpretation

These runs use the same frozen 733,821-byte standalone candidate, SHA-256 `46955bfe0328dc1cf014158497aa686a40bc95606b3475b0fbdda4d13662b08e`, in Chromium `158.0.8127.0` with the explicitly selected SwiftShader backend. The candidate requests `{willReadFrequently:true}` when acquiring its repeatedly redrawn 2D contexts. The WebGPU renderer, shaders and animation scheduling code are unchanged by this preference. Actual display rate was not measured.

The [HTML Standard](https://html.spec.whatwg.org/multipage/canvas.html#concept-canvas-will-read-frequently) describes this setting as a readback-optimization preference. The browser chooses how to implement it. Reading `getContextAttributes().willReadFrequently` verifies the accepted preference; it does not independently identify every internal storage or rendering path. We report observed process RSS and pixels, without equating RSS with driver VRAM.

## Pixel comparison

`tools/canvas-backend-browser.mjs` uses actual application drawing functions and fresh contexts. Each case draws once with an explicit `false` preference, repeats on another fresh `false` context, and draws on a fresh `true` context. It asserts the accepted context attributes. The application animation callback is disabled for deterministic paint; the normal 2D WebGPU host still starts and submits its first frame. No 3D host is initialized.

All **44 same-preference fresh repeats were byte-identical**. Across preferences, **41 of 44 cases differed**; the only exact cases were the three empty schematic layer masks. The 44 cases comprise 18 schematic renders at three resolutions and six laboratory/teaching masks, 20 B/E/phase/scalar reference renders at five phases, and six field-study renders at valid 0°, 45° and 90° sections with both polarities.

| Representative comparison | Raw RGBA mean squared error | RGB error after compositing over `#08131b` | Maximum composited channel difference |
| --- | ---: | ---: | ---: |
| Laboratory schematic, 720 × 480 | 24.68 | 10.70 | 132 |
| Laboratory schematic, 320 × 240 | 129.47 | 22.33 | 97 |
| Electric reference map, 45° phase | 27.94 | 37.25 | 94 |
| Signed phase plot, 45° cursor | 10.24 | 13.66 | 84 |

Values are squared 8-bit channel units. Composited metrics keep nearly transparent edge RGB values from dominating the interpretation. They are descriptive measurements, with **no acceptance tolerance** attached. Both the primary author and a separate reviewer inspected representative original images: scene and glyph structure remained recognizable, while small curve edges, gradients and glyph rasterization visibly differed.

| Image | Explicit `false` | Explicit `true` |
| --- | --- | --- |
| Laboratory schematic | [Original PNG](canvas-context-lab-720-off.png) | [Original PNG](canvas-context-lab-720-on.png) |
| Electric map at 45° | [Original PNG](canvas-context-electric-45-off.png) | [Original PNG](canvas-context-electric-45-on.png) |
| Signed phase plot | [Original PNG](canvas-context-phase-45-off.png) | [Original PNG](canvas-context-phase-45-on.png) |

These six PNGs total 640,685 bytes and retain the original browser encoding. They have not been resized or visually transformed. The reference paint fixture replaces canvases to acquire fresh first contexts; replacement intentionally excludes pointer and keyboard listener qualification. The scalar draw cache is explicitly invalidated, and the geometry-grid build count remains unchanged.

## Repeated reference phase memory

`tools/reference-phase-memory.mjs` opens the actual `rf-cycle` lesson and starts its **Play slowed RF phase** button. The production 80 ms interval updates B/E maps, the signed phase plot and scalar B map while the normal 2D Canvas preview and WebGPU overlay continue. The isolation fixture selects a 2D lesson dimension, low quality and 1,000 particles, closes the Faraday details, and checks that no 3D host is initialized. It asserts changing phase, continuing main callbacks and a stable geometry-grid build count.

The control overrides only the four reference canvases' first-context preference to `false`; the main preview keeps the candidate's `true` preference. No Canvas pixel readback or forced JavaScript collection occurs during either measured interval. Collection is performed only after both graphics paths and reference playback stop, as a separate diagnostic observation.

The first requested 60-second policy run **failed**: the last successful sample was at 47.36 seconds, with 582 reference paints and native GPU-process RSS of 168.82 MiB. The next CDP evaluation and the teardown evaluation timed out. There was no recorded JavaScript exception or GPU-process exit in stderr, but the initial driver did not yet record target-crash events. This remains an unexplained failed run; subsequent passes do not erase it. The revised driver records bounded crash/detach/connection events, and failure paths sample native process state without extending any application or CDP deadline.

The matched control reached the diagnostic 800 MiB sampling threshold after 10.30 seconds: GPU-process RSS rose from 127.41 MiB to 832.38 MiB after 108 reference paints. It stopped and destroyed all tracked WebGPU allocations cleanly. Post-stop JavaScript collection did not remove that native-memory growth. This is a stopped-at-budget diagnostic, not a passed 60-second test.

The fresh 60-second policy retry completed with 746 reference paints and 3,545 main callbacks. GPU-process RSS was 135.97 MiB initially and 158.45 MiB at the final sample; the geometry grid was built once. It reported no target-crash/detach event or JavaScript exception, and the final allocation ledger was empty.

A further **120-second policy run passed** with 1,497 reference paints and 7,139 main callbacks. GPU-process RSS moved from 140.00 MiB to 156.84 MiB, then 156.16 MiB after drawing stopped and JavaScript collection ran. The renderer process was 215.95 MiB at the final active sample and 143.56 MiB after collection. The grid remained at one build, the final tracked ledger was empty, and no exception or crash/detach event was recorded. This outlasts the earlier stall but does not explain it. All four runs, including the failure and budget stop, retain their status and compact sample series in the JSON evidence.

## Reproduce

Use a working Chromium executable and preserve the input HTML identity. The tools copy the input before navigation and record the source, harness and helper hashes in their JSON reports.

```sh
CHROME_BIN=/path/to/chromium node tools/canvas-backend-browser.mjs input.html pixel-report.json

CHROME_BIN=/path/to/chromium MEMORY_SECONDS=60 MEMORY_REFERENCE_READ_FREQUENTLY=off \
  node tools/reference-phase-memory.mjs input.html reference-control.json

CHROME_BIN=/path/to/chromium MEMORY_SECONDS=120 MEMORY_REFERENCE_READ_FREQUENTLY=default \
  node tools/reference-phase-memory.mjs input.html reference-policy.json

CHROME_BIN=/path/to/chromium node tools/browser-diagnostics-smoke.mjs
```

`MEMORY_REFERENCE_READ_FREQUENTLY=default` preserves the source's request; `on` and `off` explicitly override only the reference contexts. Each memory invocation owns one fresh browser and samples at two-second intervals. It stops when the sampled GPU-process RSS exceeds 800 MiB, so that threshold is a sampling trigger rather than an instantaneous hard cap. The pixel tool reports nonidentity as a measured outcome; `REQUIRE_EXACT_CANVAS_PIXELS=1` additionally makes any nonidentity a failing assertion. The crash smoke intentionally crashes only its disposable Canvas renderer and verifies that the owned browser exits during cleanup.

Physical Windows/TITAN RTX qualification, Firefox comparison of the context preference, display-rate effects and owner visual acceptance remain pending. Native memory plateaus in these bounded runs do not prove indefinite stability or identify the cause of an unrelated process kill. The original failed reports remain part of the evidence.
