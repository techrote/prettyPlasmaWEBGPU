# Renderer resource recovery and bounded descriptor reuse

This continuation preserves the existing chamber, shaders, looks, output dimensions and physical/illustrative model boundary. It closes resource ownership gaps and reuses immutable optical bindings. Physical Firefox/Windows/TITAN RTX performance and visual acceptance remain pending.

## Reproduced failure

On main `9c2e3ca`, injecting an allocation failure at `neutral kinetic white` during real embedded `ChamberRenderer3D.initEffects()` left **66 extra buffers/textures, 2,951,288 descriptor bytes**, on the still-live device. The base chamber started with 9 resources / 2,480,124 bytes; failure left 75 resources / 5,431,412 bytes. These are strict descriptor-mock measurements, not driver VRAM readings. The corrected path returns to exactly the original 9 resources / 2,480,124 bytes and retains the usable base scene.

Other reproduced boundaries include partial cache/history assignments, a failed resize after old targets were retired, and cancellation while asynchronous pipeline creation was pending. Simply waiting for another frame to release retired resources cannot work once the chamber has been demoted or stopped.

## Ownership and recovery

`PlasmaProfile.allocate()` accepts an optional owner. Chamber and optical allocations register as soon as the native allocation returns, before a larger object or array assignment can fail. Each chamber retains only its live owned resources. Optical resources also identify their compositor so an effects-only failure can release the whole partial graph without destroying the base scene.

Normal resize retirement remains deferred until the current encoder submits. Disposal cancels the affected ownership generation, drains retired resources, releases every remaining owned allocation, unconfigures the chamber context and rejects later draws. Calls are idempotent. FFT resources have their own complete allocation list and are disposed with the effects graph.

Asynchronous initialization checks cancellation between pipeline stages. A late adapter/device/pipeline result cannot publish into a replacement session. The session abort handler releases its own captured renderer/chamber/context before detaching the profiling session and destroying the device. A base-3D failure leaves the working WebGPU 2D overlay available; an effects-only failure leaves base HDR available; device loss reports Canvas fallback and permits a clean restart.

Captures register their readback handles with the active renderer. Disposal discards them before detaching the session, and a late map cannot read destroyed memory or destroy the buffer twice. A legacy late release still updates its original closed ledger without affecting the replacement session. The 2D particle buffer replacement is transactional: failed allocation or binding construction destroys only the unsuccessful replacement and preserves the previous valid buffer until teardown.

## Bounded binding reuse

The optical compositor reuses bind groups by the exact identities of their uniform buffer and all sixteen texture bindings. Uniform or texture contents can change without changing binding identity. Default texture views are reused independently. The FIFO holds at most **128 bind groups**. Target retirement, screen reallocation and disposal invalidate the relevant cached bindings; identity/view metadata uses weak maps.

An actual-host descriptor witness at active illustrative RF, default quality, 960×600 viewport, eight warm-up frames and sixteen measured frames records:

| Operation per frame | Before reuse | With reuse |
|---|---:|---:|
| Texture views created | 344.1875 | 40.1875 |
| Bind groups created | 23.375 | 4.375 |
| Buffer writes | 5.1875 | 5.1875 |
| Texture writes | 0 | 0 |
| Live buffers/textures | 118 | 118 |

This is an **88.3% reduction in view creation and 81.3% reduction in bind-group creation** for that workload. It is not an FPS or GPU-time claim. The comparison with initial main produces the same command-description SHA-256, `65da8d7817c1ef952aae04bcd628f135d901ef6a553414789544884d73eaee33`. The regression also compares the complete pass, pipeline, binding, draw and dispatch descriptions with forced invalidation on every group request and requires exact equivalence. It also drives more than 128 distinct binding combinations and checks the cap, retirement invalidation and unchanged allocation ledger.

Real Chromium **158.0.8127.0** / SwiftShader also produced identical decoded **892×627 RGBA pixels** for three fresh-renderer cases: uncached, independently repeated uncached, and cached. All three pixel payloads had SHA-256 `32255ec00203b8541f455b8f7086e0e965ed16813e10038dc2d984e5e535e2dc`, 558,012 nonblack pixels and at least 4,096 colours. Each case used frozen time, low quality, 1,000 particles, active illustrative RF, 16³ density caches and four ray steps. This bounded diagnostic configuration is declared in the JSON result; application defaults are unchanged.

Across six measured frames, the uncached compositor created 108 bind groups and 1,710 views. The cached compositor recorded 108 hits, zero new groups, zero new views, and retained 40 of the allowed 128 combinations. No effects-stage error or uncaught JavaScript exception occurred, and disposing each temporary renderer returned the resource ledger to its exact starting values. Host-encoding samples are retained as raw diagnostic data; their variance and short software-only run do not establish a throughput improvement.

An earlier comparison that reset only optical histories produced different images and was rejected. Fresh renderer owners reset particle storage and prior chamber-layer inputs as well. Repeating the uncached case independently establishes deterministic control output before comparing cache reuse.

## Executed qualification

```bash
node tools/build-standalone.mjs --write
node tools/build-standalone.mjs --check
node --test tests/*.test.mjs
git show 9c2e3ca:plasma-chamber-webgpu.html > /tmp/plasma-main-baseline.html
node tools/renderer-resource-witness.mjs /tmp/plasma-main-baseline.html \
  plasma-chamber-webgpu.html > descriptor-comparison.json
CHROME_BIN=/path/to/chromium REQUIRE_BROWSER=1 REQUIRE_PRESENTATION=1 \
  REQUIRE_TEACHING_GPU=1 REQUIRE_LIFECYCLE=1 REQUIRE_BINDINGS=1 \
  PLASMA_WEBGPU_BACKEND=swiftshader \
  node tools/gpu-diagnose.mjs plasma-chamber-webgpu.html candidate-software.json
```

For the focused binding result above, the actual command omitted the two independent teaching/lifecycle flags:

```bash
CHROME_BIN=/tmp/chromium REQUIRE_BROWSER=1 REQUIRE_PRESENTATION=1 \
  REQUIRE_BINDINGS=1 PLASMA_WEBGPU_BACKEND=swiftshader \
  node tools/gpu-diagnose.mjs plasma-chamber-webgpu.html bindings-fresh.json
```

The diagnostic writes its source hash, browser version, device metadata, complete configuration, decoded pixel hashes, descriptor counts and raw encoding samples to JSON, plus uncached/control/cached PNGs. `tools/renderer-resource-witness.mjs` emits the separate strict-mock descriptor and failure record. No screenshots or timing numbers are substituted for missing hardware acceptance.

The canonical-source checkpoint based on `699a987` passed **231/231** deterministic tests, including 21 ownership, session, capture and binding regressions. Its generated HTML SHA-256 is `215dfea81d3fbc3ea6dd409ddfbb7c70bd9277d01ed98087f9e3486b1e68df14`. Later integrated branch checkpoints may contain additional tests from other lanes. The canonical sources for these renderer changes are `src/vendor/xenofield.js`, `src/scene.js`, `src/render/capture.js`, `src/profiling.js` and `src/application.js`; the root HTML is generated.

A real local Chromium **158.0.8127.0** / SwiftShader execution of the lifecycle checkpoint (`b4ae9ff`, HTML SHA-256 `de205a44bd1e6dd5694a26eb1d79b9d9a36341f384f731a9d93c290c698bfb08`) passed the independent WebGPU API probe, actual canvas readback, compositor screenshot and full teaching-geometry route, with no JavaScript exceptions. The lifecycle test observed:

| Transition | Tracked descriptor bytes |
|---|---:|
| Live 3D teaching aftermath | 16,221,216 |
| Effects disposed, base HDR still rendered | 9,258,372 |
| 3D disposed, 2D overlay still rendered | 12,848 |
| Previous session after overlapping restart | 0 |
| Previous session after injected device loss | 0 |

The 12,848-byte remaining allocation exactly matched the two live 2D buffers. Restart and post-loss recovery produced nonblank real GPU readbacks; process time, etch depth, mask and RF state were unchanged. These values belong to that recorded workload, not a universal budget.

A second real Chromium/SwiftShader run exercised capture cancellation at `d0c9c79` (HTML SHA-256 `451204d32bc61eed5345ec2df230542519286e25722fa7141a1df46a547e780e`). Device destruction occurred while an actual canvas readback was mapping. The old session ended with 109 allocations created and 109 explicitly destroyed, zero live allocations and zero tracked bytes. Mapping rejected because its buffer had been unmapped, Canvas fallback was reported, and a subsequent restart returned nonblank 3D pixels. No JavaScript exception escaped the application.

`REQUIRE_LIFECYCLE=1` makes those teardown, overlapping restart, loss and recovery observations mandatory. `REQUIRE_BINDINGS=1` additionally compares decoded active-discharge GPU pixels with reuse enabled/disabled. It creates a fresh renderer owner for each case on the same software device, checks a second uncached case for deterministic output, and verifies that each diagnostic owner returns the resource ledger to its starting values. Six host-encoding samples follow two warm-up frames in a bounded active-discharge configuration. Queue wait is excluded from encoding time. These flags are for the candidate; the frozen public PoC predates the required lifecycle/capture interfaces.

## Limits

The ledger reports explicitly tracked buffer/texture descriptor payload, not implicit driver memory, query backing, swapchains or physical display presentation. Mock failure injection verifies ownership and command behavior but does not emulate driver allocation failures. SwiftShader exercises real browser API validation and shader execution on software; it does not qualify physical hardware throughput. No default look or quality setting was changed and no physical GPU improvement is claimed.
