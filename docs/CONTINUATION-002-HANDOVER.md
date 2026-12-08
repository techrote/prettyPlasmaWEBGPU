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

## Recorded integration checkpoint

Checkpoint `a6975786fd6532ba4fe1de89b58411e1dd26da48` has tree
`cfa53131b33c76bef24fbf3b9e8a6c7c40284465`. Its standalone HTML is 748,768
bytes with SHA-256
`2c08cca02be387a005e77dcdd7609c51a9c7aee33f791a82ea9b400ad11eb773`.
Its verified 74-file evaluator ZIP has SHA-256
`0d12c99a7d113ce66733138d4b0385255473b7db83e2e0c7d8ba49d4154dd2b2`.

That checkpoint passed **322 deterministic tests** and canonical source parity.
The original main baseline passed 168 tests. [Correctness](https://github.com/techrote/prettyPlasmaWEBGPU/actions/runs/47984900619),
[profiling](https://github.com/techrote/prettyPlasmaWEBGPU/actions/runs/47984900651)
and all three [convergence jobs](https://github.com/techrote/prettyPlasmaWEBGPU/actions/runs/47984900639)
passed on those exact bytes: Linux evaluator, Windows evaluator and native
software WebGPU. The Linux and Windows artifacts were independently downloaded;
their inner ZIPs matched the local package byte for byte, and each extracted
source set rebuilt the exact standalone HTML offline. The
[compact checkpoint record](INTEGRATION-CHECKPOINT-2026-12.json) retains source,
archive, CI artifact and native diagnostic identities.

The preceding `b4c7489` CI exposed a usable post-loss adapter arriving after
7,122.5 ms, after the old five-second watchdog had aborted its session. The
current bounded policy keeps Canvas and process controls usable, reports a slow
start after five seconds and waits at most 15 seconds for base GPU startup.
The successful checkpoint's native CI observed a post-loss adapter after
7,190.5 ms with its original session still active. Injected six-second and
never-settling adapter cases independently verify slow startup and bounded
fallback while main callbacks and process time continue. See
[GPU startup and recovery](GPU-STARTUP-RECOVERY.md).

The same preceding CI also exposed a narrow panel's toolbar wrapping after
native focus, reducing the scroll body and leaving the focused Start control
below its viewport. The application now reveals focused descendants after
panel-size changes. The original profiler hit assertion was retained and passes
in the new Linux job. Earlier failed lifecycle and narrow-layout results remain
failures for their recorded inputs.

Native Canvas witnesses cover genuine two-tab storage events, delayed import
and recovery order, maximum-content lesson/session files, actual CSV downloads,
benchmark Tab/Shift+Tab and held-Space cancellation. Each browser report records
its actual input hash and version; intermediate-source observations remain
labelled as such. Accessibility-tree and native-key checks do not imply a
spoken screen-reader qualification.

Earlier `411f724` and `2e26ab3` Linux/Windows inner evaluator ZIPs also matched
their respective local packages and rebuilt their recorded HTML. Those are
reproducibility witnesses for those bytes, not blanket qualification for a
future package. In particular, the `2e26ab3` and `b4c7489` software lifecycle
failures were not converted into passes by later success.

## Sustained rendering remains a separate gate

The sustained gate remains open despite the short CI pass. Two early
immutable-input Chromium/SwiftShader trials failed after native GPU-process
termination. A second run retaining only device-free ledgers reproduced the
failure; a zero application descriptor ledger does not measure native
browser/driver memory. Exact failed inputs, actions, memory samples and evidence
limits remain in [the runtime investigation](RUNTIME-INVESTIGATION.md).

A requested 45-minute mixed 2D/3D/restart/reference-playback trial on the exact
`a697578` HTML also failed: the last successful sample was at 800.6 seconds,
followed by a page crash and GPU-process exit code 9. Four earlier closed
allocation ledgers were empty; the final active owner could not be inspected
because both sampling and teardown timed out. The last GPU-process RSS sample
was 227.2 MiB, below an earlier 773.4 MiB peak. The crash overlapped a separate
parallel deterministic suite (04:19:41.913–04:20:12.135 UTC). That overlap and
host-memory observations motivate a controlled quiet-window comparison; they
do not establish the cause of termination or exonerate the candidate. The
[full native record](NATIVE-RUNTIME-2026-12-08.md) includes a compressed,
self-contained copy of the exact input, helpers, complete samples and crash
log, with hashes for every payload.

A minimal pair of Canvas2D/WebGPU canvases reproduces rapid native memory growth
without application, profiler or vendor code. A readback-oriented context
preference substantially reduces observed growth in that environment. The
candidate requests it for repeatedly redrawn diagrams and charts. This is a
browser hint, and it can trade drawing throughput and rasterization behavior
against the observed memory problem. Native policy/control pixels are not
identical; visual acceptance and physical-device performance remain pending.
The [context evidence](CANVAS-CONTEXT-2026-12.json) does not replace the failed
long-run gate. Preserve later negative results as well as successful controls.

The native diagnostic tools use isolated browser profiles and clean up their
own process group. Reports distinguish descriptor payload, JavaScript heap and
native resident memory. Atomic report replacement preserves the last complete
checkpoint on a write failure. The continuous runner records failure stages
and verifies final as well as prior closed resource ledgers before reporting a
pass. Software execution does not establish physical GPU throughput or display
presentation rate.

## Programme boundaries and next decisions

| Programme item | Advanced here | Still open |
|---|---|---|
| #4 State | Modular source, independent process clock, robust configuration/session boundaries | Shared spatial authority, full checkpoint semantics, independent artistic/transport history contracts |
| #5 Kinetics | Better numerical guards and explicitly scoped illustrative references | Calibrated reaction/material/bias model and independently justified process coefficients |
| #6 Field | Independent reference probes, convergence and integral/flux witnesses | Authoritative shared transport/wafer dose, tracer weights and CPU/GPU spatial reconciliation |
| #7 Instrument | Recording/export, keyboard operation, recoverable drafts and truthful errors | Remaining recipe/modulation and model-dependent controls |
| #8 Host | Independent fixture, bounded ownership, pinned module provenance and notices | Original bundling recipe, remaining chamber-specific optical terms and project-wide licensing disposition |
| #9 Release | Exact-source CI, deterministic evaluator and broader actual-browser tests | Sustained native stability, owner visual acceptance and physical Windows/TITAN RTX evaluation |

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
