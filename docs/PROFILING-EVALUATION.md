# PLASMA-PROFILING-001 — physical evaluation

**HOLD**. No physical GPU performance is implied by deterministic tests, Canvas fallback, or a software adapter. This is the unchanged-offline-delivery development candidate, not a public deployment.

## Provenance and startup

Download the HTML and identity manifest from the exact PR head (or check out the pinned application commit). Run
`node tools/profile-identity.mjs` in the checkout; verify the manifest byte hash with PowerShell
`Get-FileHash .\plasma-chamber-webgpu.html -Algorithm SHA256`. Browser JSON reports SHA-256 of parsed inline scripts, not the full HTML byte hash; compare it with the manifest and archive both. A null digest means no verified script identity and must be recorded. Do not substitute the public PoC.

Target: Windows 11, NVIDIA TITAN RTX, Ryzen 5 5600X, 1920×1080 display. Test Firefox and Chromium separately; record exact browser, GPU driver, adapter info, backend, browser zoom (100%), device pixel ratio and viewport. Browser viewport and render target are **not** necessarily 1920×1080. Start by opening the standalone file; also try localhost via Python http.server if file permission differs. Keep one foreground tab, no concurrent GPU workloads, consistent power mode, and no devtools during measurement. Do not treat fallback as WebGPU.

Open GPU PERFORMANCE from the panel menu; turn RF on for active plasma workload; keep RUN/process state and all other controls identical between cases. Wait until 3D and XenoField are ready (check Diagnostics/status); if an effect warning appears, record it and do not claim that effect was measured. Use case labels, then BENCHMARK 3×10s. The application warms for 5s and records three approximately 10s windows. For comparable measurements, leave the page in the foreground with its configuration and viewport unchanged. Detected configuration, renderer, visibility or viewport changes abort the run; retry after warming up. Export JSON after each group. The last 32 benchmark entries and 60 live windows are bounded. Keep each browser's JSON separate.

Use **CANCEL BENCHMARK** to stop during warm-up or sampling. Cancellation keeps
only repeats that already completed; the unfinished sample is discarded. The
exported entry has `status: "cancelled"`, never `"complete"`. Starting another
run begins a new warm-up and sample; it does not resume the cancelled window.
Cancelling a benchmark does not pause the application process or renderer.
The cancel control is enabled and focused when a run starts. Tab/Shift+Tab
navigation leaves the run active, and holding Space or a pointer on Cancel
does not turn that interaction into an unrelated configuration abort. Keyboard
cancellation returns focus to the start control when it finishes. Ordinary
configuration/visibility changes retain their distinct `"aborted"` status.

`node --test tests/profile-controls.test.mjs` exercises early cancellation,
partial-window retention, clean restart and ordinary invalidation against the
actual collector with a controlled clock. Run
`CHROME_BIN=/path/to/chromium REQUIRE_BROWSER=1 node tools/profile-controls-browser-smoke.mjs`
for real warm-up and sampling, native Tab/Shift+Tab navigation and held-Space
cancellation, continued
process time, an actual profile JSON download and narrow-layout focus checks.
This Canvas witness does not qualify hardware performance.

## Bounded benchmark matrix

Use a fixed camera and RF/gas settings. Record requested and effective graph settings in JSON. Start with detailed counters ON, timestamps OFF; repeat matched default with timestamps ON if supported, then detailed counters OFF. Use the same configuration, viewport and warmed state for matched comparisons. For an optional separate baseline comparison run the preserved PoC at identical settings, but its rAF-only number is not GPU throughput; do not compare it to queue completion. The host always retains basic telemetry, so detailed OFF is a partial overhead control rather than the untouched PoC.

| Case | Controlled change relative to matched reference | Evidence sought |
|---|---|---|
| B0 base | Visualization compositor disabled; 3D, RF on, medium quality, 50k particles | Reactor, particle transport, wafer, final display |
| P1–P3 transport | B0 at 1k, 50k, 250k particles; optional 500k only if stable | Update/draw counts, transport and scene scaling |
| V1/V2 cache | Compositor on, volume only; volume resolution 16 then 32 or 48; density Hz 5 then 15 in separate runs | Actual generations/s, density/lighting pass timing, allocated bytes |
| V3/V4 rays | Same volume/cache; render divider 4 then 2; ray steps 8 then 16; one variable at a time | Raymarch cost and effective target |
| V5 lighting | Same V1; volume light samples 2 then 8, cached-march; light Hz 5 then 15 independently | Lighting generation cadence and duration |
| C1/C2 cloud | Volume off; cloud on; turbulence cache 16 then 32 or 64; update rate .5 then 2 | Cloud generations and cache bytes |
| C3/C4 nested | C1; turbulence ray steps 8 then 32; light samples 1 then 4 separately; cloud render divider 4 then 2 | Cloud raymarch vs theoretical nested product |
| T1/T2 history | Matched effect set, temporal off/on; feedback off/on separately | History reset counts, history allocation and cost |
| O1/O2 bloom | Base plus positive only, then dark only, then both; keep bloom divider constant | Repeated bloom pass sum and compositor allocations |
| F1 FFT | Volume only; generator/source spectral vs non-spectral while keeping other settings stable | Spectral FFT activity and pass time; actual source in JSON |
| D0 default | Reload; turn RF on; retain default look/settings | Combined real workload |
| S1 stress | D0 high quality and 250k particles; then increment ONE cache/ray setting if stable | Planner limitation, transition peak, skips |
| I0/I1/I2 overhead | Repeat D0 with detail OFF, detail ON timestamps OFF, then detail ON timestamps ON | Matched median frame-completion rate and CPU encode/draw p95 |
| R1 lifecycle | Default → low/high/medium quality five times; resize twice; toggle volume/cloud/history five times; restart renderer twice | Current/peak/retired bytes, reset counts, device epoch, no sustained growth after stabilisation |

Volume, lighting and ray settings are in the Visualization effect banks. Procedural cloud cache/ray/light/update controls are in Plasma Turbulence. Confirm effective values in exported JSON; the planner may clamp. For isolation, turn all other effect switches off and verify encoded pass list (temporal samples, masks, source defaults may independently activate work). If a particular control is inaccessible or clamped, record actual configuration, do not fabricate a case. For a short first pass run B0, P2, V1, C1, D0, I0/I1/I2 and R1; the full matrix is follow-up. Stop a stress case on repeated validation errors, device loss or unacceptable UI latency. Do not deliberately crash the owner's GPU; a genuine device loss is a failed physical case, then restart separately.

## Interpretation

- Callback, process-call, frame-submitted and queue-completed rates are distinct. Completion is **not** presentation or scanout. All-submission counters include control, startup and capture; frame counters isolate normal animation draws. Work counts refer to encoded/submitted commands, not shader completion or useful particle motion.
- In a stable epoch, pending-start + submitted − completed − failed = pending-end. A pending boundary may make rates differ. One outstanding queue fence; normal 2D/3D animation submits only when all tracked submissions are complete. Startup operations may add work; repeated wafer clear requests are coalesced into the next 3D submission before transport, and capture returns a busy notification rather than piling onto the queue.
- GPU timestamps are optional, actual pass timestamps, sampled every eighth normal frame with a three-slot ring (128 pass pairs/slot, 12 KiB total resolve/readback buffer capacity; query backing excluded). Repeated labels sum within each sampled frame. GPU summed pass ms is not full elapsed frame GPU time; copies, gaps, timestamp resolution and presentation are excluded. Timestamp samples only enter a benchmark repeat when submitted and read back within it; pending boundary results excluded. Null means unavailable, never CPU fallback. Timestamp quantisation may yield zero. Look at sample counts and dropped/error counts.
- Ledger counts descriptor payload bytes from successful API returns and explicit destruction, nominal depth24plus=4 bytes. Includes mip chains (3D mip depth reduces), multisample count, histories, FFT and caches; excludes canvas swapchain, query backing, driver alignment, pools, transient staging, shader/pipeline memory, external/implicit releases. Not a driver VRAM measurement. Invalid GPU allocation can be returned before validation; errors invalidate the physical run. Track current, session peak, per-window peak and retirement peak. Planner is an independent heuristic and is not expected to equal tracked bytes.
- Theoretical sample products are not measured invocations; shaders branch/terminate, cache cadence and mip levels vary, raster overdraw unknown. Compare one variable at a time and report medians across the three repeats, not a single fastest result. Compute instrumentation overhead as matched (detailed/queries ON vs OFF) change in CPU encode/draw p95 and queue-completed frame rate. Record unavailable measurements explicitly.
- On loss/restart, epoch increments and prior GPU callbacks cannot populate the new session; in-progress benchmark aborts. Device loss must not be claimed tested physically merely because fake-device tests passed.

## Owner return

Return JSON files plus identity manifest, Windows/browser/driver versions, any GPU validation errors or screenshots of failed states, and qualitative visual acceptance. Label software adapters and Canvas separately. Only then rank actual bottlenecks and propose optimisation. No merge/publication before integration and owner acceptance.

### Audit amendment
The planner metadata is refreshed on every plan even when target allocation dimensions are unchanged. The requested render dimensions are the pre-clamp internal target computed from the effective output. Detailed-disabled draw/vertex/dispatch/workgroup/pass fields are JSON null, not measured zero. The benchmark aborts on configuration-related input/visibility/resize events even if settings revert between polls; focus-only Tab navigation and the Cancel action are exempt. Wafer clears are deferred until the next 3D frame (including after returning from 2D); repeated requests collapse to one clear before transport. Device loss reports the browser reason/message where provided.
