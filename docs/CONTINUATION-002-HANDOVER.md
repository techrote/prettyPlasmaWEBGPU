# CONTINUATION-002 — integrated development handover

**Draft/HOLD.** This mission continues the integrated workbench from main
`9c2e3ca43f96616b7e0e2cb62d673db553cd662f` on the single branch
`development/plasma-continuation-002`, reviewed in
[PR #17](https://github.com/techrote/prettyPlasmaWEBGPU/pull/17).
The separate public PoC and its original commit remain preserved. No merge,
public deployment, physical-device acceptance or project-wide licence change
is implied by this work.

The three coordinated lanes cover renderer ownership/performance, scientific
instruments, and teaching/workflow reliability. Integration also covers the
process clock/history, reproducible distribution and exact-source CI evidence.
This file describes the current contracts and remaining work. The PR body and
each evaluator ZIP's `manifest.json` identify the exact published candidate;
the companion `identity.json` is published beside the ZIP. A previous
checkpoint's passing results do not qualify later bytes.

## Implemented contracts

| Area | Result | Detailed evidence and limits |
|---|---|---|
| Canonical source | A dependency-free assembler produces the standalone HTML from 21 inputs and preserves five classic script scopes. Strict path, source-order and parity checks protect the offline build. | [Source/build mapping](SOURCE-BUILD.md) |
| Process time | A bounded 120 Hz clock settles old inputs at control events, accounts separately for hidden/discarded time, and uses exact integrated wear with substep endpoints. | [Clock contract](PROCESS-CLOCK.md); independent seeded event replay |
| Observation history | Optional bounded recording observes the admitted process state, preserves event/reset boundaries and exports 28 typed columns with units and proxy labels. Recording actions do not mutate or advance the process. | [History contract](PROCESS-HISTORY.md); actual browser CSV downloads |
| Scientific instruments | Numerical/work guards, independent dimensional checks, opt-in exact-segment refinement, static chart caching, proportional near-zero Gauss/Faraday plots and four trajectory/profile CSV exports. | [Numerics](REFERENCE-NUMERICS-2026-12.md), [physics audit](REFERENCE-PHYSICS-AUDIT-2026-12.md), [phase plots](REFERENCE-PHASE-PLOTS-2026-12.md), [exports](REFERENCE-EXPORTS.md) |
| Teaching persistence | Distinct versioned session backups preserve unfinished drafts. Optional local recovery protects existing copies, coalesces writes and handles cross-tab opt-out, deletion, quotas and stale asynchronous imports. | [Workflow/recovery](WORKFLOW-RECOVERY.md); maximum-content 64-lesson cases and real downloads |
| Keyboard operation | Stable lesson identities preserve focus through card replacement, asynchronous thumbnails, import/undo and lecture navigation. Validation/recovery failures remain visible during lecture. | [Cross-browser Canvas qualification](CROSS-BROWSER-CANVAS.md); Chromium and Firefox native-key witnesses |
| Profiler operation | Explicit cancellation retains completed repeats, discards the unfinished sample and exports a distinct cancelled status. Focus navigation and a held Cancel press no longer cause unrelated aborts. | [Profiling protocol](PROFILING-EVALUATION.md); genuine 5 s warm-up / 10 s sample windows |
| Renderer ownership | Partial construction, cancellation, overlapping restart, capture, resize and device loss release their own allocations without contaminating replacement sessions. Bind-group reuse is capped and invalidated by actual resource identity. | [Recovery/binding evidence](RENDERER-RECOVERY-002.md); native software API and decoded-pixel witnesses |
| Independent optical host | A planar fixture exercises real optical passes, masks, captures, formats, resizing and disposal without the chamber/process. The previously inactive mask-only route is corrected. | [Host contract/provenance](XENOFIELD-HOST.md) |
| Offline evaluator | Deterministic packaging includes canonical sources, the builder, manifest, hashes, Windows launcher and an independent verifier. Extracted sources rebuild without Git or network access. | [Evaluator quickstart](EVALUATOR-QUICKSTART.md) |

The authoritative process remains an illustrative reduced-order model. The
renderer-owned tracer/wafer impact map is not authoritative CPU etch depth or a
calibrated incident-flux model. Configuration exports and teaching-session
backups retain their distinct scopes; neither promises a full scientific
checkpoint/replay of all spatial and optical histories.

## Recorded software qualification

The final application is **752,027 bytes**, with SHA-256
`c9dc3cfa8b69d971345aefe5755911cd34426fdcb902cf65bea7b23827ffe9f4`.
The recorded qualification checkpoint is
`da1f37c50e241329fa3ea4633a85e139bd38bb39`, tree
`6eaf912a776318e3f93d0bff4a458d69626dac8d`. Its 82-file evaluator ZIP has
SHA-256 `4325228abac79f1a623a1884ca6c0fdaa829763a56fd49bee1f3fbe751009832`.
Later evidence-only packages identify their own exact source in `manifest.json`
and the PR; this record continues to identify the checkpoint actually checked.

All seven jobs passed across [correctness](https://github.com/techrote/prettyPlasmaWEBGPU/actions/runs/47993368252),
[profiling](https://github.com/techrote/prettyPlasmaWEBGPU/actions/runs/47993368273)
and [convergence](https://github.com/techrote/prettyPlasmaWEBGPU/actions/runs/47993368328).
Linux passed **364/364 deterministic tests with no skips**. Windows passed
**363 tests with no failures and one intentional skip** for separately qualified
symlink-creation privileges. The 17-test profiling and 13-test correctness
subsets overlap the combined suite and must not be added to it. Original main
`9c2e3ca` passed 168 tests. The [qualification record](INTEGRATION-QUALIFICATION-2026-12.json)
retains exact job IDs, commands, environments, log hashes and artifact checks.

The Linux and Windows evaluator artifacts were independently downloaded. Their
inner ZIPs matched each other and the local package byte for byte. Both complete
inventories verified, and both extracted source sets rebuilt the exact HTML
offline. A demonstrated phase-report upload-name mismatch was corrected; the
passing phase JSON and both original Gauss/Faraday PNGs are now retained in CI.

Native Chromium 158 Canvas witnesses on the exact application cover the full
Teaching traversal, narrow-panel focus, reduced motion, delayed imports,
maximum-content sessions, actual CSV/JSON/PNG downloads, all eight keyboard
reference selections and guarded recovery, history controls and benchmark
cancellation. Rapid downloads remain subject to browser policy; UI feedback
accurately says a download was requested. The independent Firefox 137 workflow
witness retains its earlier `813a5326…` HTML identity. Native OS file-picker
cancellation and spoken screen-reader behavior remain unqualified.

The same-source software WebGPU witness passes calculated Teaching geometry,
cached/control pixel identity, renderer demotion/restart/overlap/device-loss
recovery, independent optical-host operation and empty reported exceptions.
Injected delayed and never-settling adapter requests finish after approximately
6.09 and 15.00 seconds while application callbacks and the process clock remain responsive. These are
SwiftShader observations, not physical-device throughput or display-rate results.
The [allocation audit](RENDERER-ALLOCATION-AUDIT.md) separately passes all **189**
allocation-site injections on this HTML, with complete tracked cleanup, finite
bounded uploads and reference-buffer reuse. That audit uses strict device mocks;
it does not execute WGSL or measure native driver memory.

The [six-hour numerical audit](PROCESS-LONG-NUMERICS-2026-12.md) exercises the
unchanged final process-kernel, process-clock and process-history module bytes,
with their original initial state. It covers irregular cadence, event boundaries,
hidden/overload time, imports, bounded retention and CSV round trips. Observed
process-timer accumulation error is below 0.87 microseconds over six admitted
hours. This is fast-forward numerical evidence; native execution duration and
admitted process time are reported separately. The independent reference model
has its own numerical tests and documented direct-API limits.

## Preserved failures and corrections

The preceding `a697578` checkpoint passed 322 tests and all its CI jobs; its
Linux/Windows evaluator ZIPs also matched and rebuilt that earlier HTML. The
[original checkpoint record](INTEGRATION-CHECKPOINT-2026-12.json) preserves its
identity. Earlier `b4c7489` CI exposed both a usable post-loss adapter arriving
after the old five-second deadline and a focused control hidden after a narrow
toolbar wrapped. The bounded 15-second startup policy and focus-reveal behavior
correct those cases; their original failed outcomes remain recorded.

Checkpoint `6106a12` passed Linux and software WebGPU qualification on the final
HTML, but its Windows tests recorded three fixture failures. Two preload paths
needed file URLs; a permitted-output preflight child also reached its unchanged
five-second timeout, whose exact cause was not established. The test-only
`54d72e6` correction intercepts executable discovery explicitly and passed all
seven CI jobs, including Windows. Checkpoint `da1f37c` then changes only the
phase-artifact upload pattern. The application and five frozen runtime files
remain byte-identical across these three checkpoints; their complete Git trees
differ. The qualification JSON keeps these boundaries explicit.

## Sustained native evidence

The final **3,600-second native Chromium/SwiftShader trial passed** on the
752,027-byte `c9dc3cfa…` application. The runner measured **3,600.002687462 seconds**,
retained **685 samples**, executed all **240 scheduled actions** and completed
browser close successfully. All **20 retired renderer ledgers** and the final
current ledger were empty, with matching allocation/destruction counts. Runtime
exceptions, teardown errors and final diagnostic errors were absent. The
exposed `oom_kill` counter remained 32 throughout the recorded samples.

This is a bounded **640 × 360**, low/medium-quality software-rendering workload
with 1,000/4,000 particles, mixed 2D/3D and effects, RF/process changes, renderer
restarts and actual Canvas reference playback. The last retained reference
sample reported 7,549 paints; 76 distinct playing phases were sampled and the
geometry grid was built once. The run does not qualify physical-GPU throughput,
high/default-resolution sustained operation, continuous timestamp readback,
capture, or an indefinite runtime.

| Time measurement | Recorded result | Scope |
|---|---|---|
| Native loop duration | 3,600.002687 s | Completed requested execution interval; final cleanup also completed |
| First-to-last sample interval | 3,597.735405 s | Runner timestamps around separate measurement operations |
| Admitted clock increase | 2,197.975400 s | Difference between first and last retained clock snapshots |
| Discarded overload-time increase | 1,399.217100 s | Explicit bounded-catch-up accounting over the sampled interval |
| Last sampled process time | 2,197.973500 s | Final teardown contains ledgers, not another CPU-state sample |

The first clock sample already includes startup time. Clock/state and runner
elapsed readings occur at different instants, so their difference is not a
clock-drift measurement. Hidden time, resets and invalid timestamps remained
zero. All sampled process values were finite and nonnegative; final sampled
depth was 1.556275223 µm of a 2 µm target and mask remained 1.468874496 µm of
1.5 µm. This run stayed within those bounds without reaching an endpoint; the
separate numerical audit provides endpoint evidence.

GPU-process sampled RSS was 213.0 MiB initially and 172.4 MiB at the last sample,
with a 775.0 MiB sampled peak and a 795.1 MiB recorded kernel high-water mark.
These resident-memory observations are not driver VRAM. The [comparison
figure](NATIVE-RUNTIME-MEMORY-2026-12-08.png) shows the complete sampled coverage
of the failed 45-minute request, quiet 15-minute comparison and final hour on
common axes without extrapolating unobserved intervals.

The frozen input tree is exactly the tree published as `6106a12`; the final
application and all five frozen runtime/tool files also match checkpoint
`da1f37c`. Later test/upload/evidence files differ explicitly. The native archive
retains those equivalence records, original inputs, report, process logs and
derived analysis. During measurement, the project paused other native browsers,
full regression suites and allocation sweeps. Light source/package/remote-CI
work and one small browser-free fixture check continued. This was a coordinated
project quiet window on a shared host, not an isolated performance lab.

The earlier requested 45-minute trial on `2c08cca0…` HTML failed, with its last
successful sample at 800.6 seconds, a target crash and GPU-process exit code 9.
Four retired allocation ledgers were empty; the final active owner could not be
inspected. A separate parallel deterministic suite overlapped that crash. Host
memory and process observations do not establish its cause or exonerate the
application. The matched 900-second quiet comparison on the same HTML passed,
including all five retired owners and its final current ledger. Its host-memory
helper added observations without changing the application or action sequence.
Both complete input/report/log bundles remain preserved byte for byte.

The [native runtime record](NATIVE-RUNTIME-2026-12-08.md) preserves all outcomes
and their exact source/harness identities. Its JSON retains the original failed
trial at the top level for historical compatibility and names the final trial
explicitly; a later success does not reclassify an earlier failure. The earlier
[shorter runtime investigation](RUNTIME-INVESTIGATION.md) and phase-play stall
also remain part of the evidence.

A minimal Canvas2D/WebGPU pair reproduced native memory growth without the
application, profiler or vendor code. The application now requests a context preference for frequent CPU readback
on repeatedly redrawn diagrams/charts. That hint
can change rasterization and drawing cost: native policy/control pixels were
not identical. The [original comparison images and findings](CANVAS-BACKEND-QUALIFICATION.md)
remain available for owner review. A bounded software run does not establish
physical GPU performance or remove that visual acceptance requirement.

Diagnostic tools use isolated profiles and attempt bounded cleanup of their own
process groups. Reports measure application descriptor payload, JavaScript
heap and native resident memory. Driver VRAM remains a separate measurement. Atomic report
replacement preserves the last complete checkpoint after a write failure.
The continuous runner verifies current and prior owner teardown and checks
runtime exceptions after awaited browser close before reporting a pass.

## Programme boundaries and next decisions

| Programme item | Advanced here | Still open |
|---|---|---|
| #4 State | Modular source, independent process clock, robust configuration/session boundaries | Shared spatial authority, full checkpoint semantics, independent artistic/transport history contracts |
| #5 Kinetics | Better numerical guards and explicitly scoped illustrative references | Calibrated reaction/material/bias model and independently justified process coefficients |
| #6 Field | Independent reference probes, convergence and integral/flux witnesses | Authoritative shared transport/wafer dose, tracer weights and CPU/GPU spatial reconciliation |
| #7 Instrument | Recording/export, keyboard operation, recoverable drafts and truthful errors | Remaining recipe/modulation and model-dependent controls |
| #8 Host | Independent fixture, bounded ownership, pinned module provenance and notices | Original bundling recipe, remaining chamber-specific optical terms and project-wide licensing disposition |
| #9 Release | Exact-source CI, deterministic evaluator and broader actual-browser tests | Broader sustained workloads, attribution of prior native failures, owner visual acceptance and physical Windows/TITAN RTX evaluation |

Run `node tools/build-standalone.mjs --check` and
`node --test --test-concurrency=2 tests/*.test.mjs` for the deterministic gate. The extracted-browser
matrix is recorded in `.github/workflows/convergence.yml`; the optional Firefox
tool requires an existing compatible driver and executable. Use
`python tools/package-evaluator.py` only from a clean committed candidate for an
unqualified source identity. Explicit dirty packages remain labelled as such.
Hardware evaluation follows [the physical protocol](PHYSICAL-EVALUATOR.md),
including actual adapter, browser, driver, resolution, quality, errors and
owner comparison. Do not merge, deploy or close the whole programme on the
strength of fallback screenshots, a different commit's CI, or these documents.
