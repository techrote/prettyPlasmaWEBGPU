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
each evaluator's `identity.json` identify the exact published candidate; a
previous checkpoint's passing results do not qualify later bytes.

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

Checkpoint `2e26ab31c003f5d57e5cfc95eea31d029877ab00` has tree
`95b775465b8558acc21f5a96afaa91e70545e332`. Its standalone HTML is 737,830
bytes with SHA-256
`367f5c4ed0a273e85490bf71a2d1a498b760a374f034acaf80aa176421618d15`.
Its locally verified 63-file evaluator ZIP has SHA-256
`ce2c9c89dac835945e688accfbf56f470cd9eb164d8861513f1288334390de42`.

That clean checkpoint passed all **299 deterministic tests** and canonical
source parity locally, including newly reproduced numerical, workflow and
lifecycle failures. The original main baseline passed 168 tests. Native Canvas
witnesses also passed for genuine two-tab storage events, 27 delayed import and
recovery cases, and benchmark Tab/Shift+Tab, held-Space cancellation, completed
window retention and a real JSON download. Each browser report records the
actual input hash and version; intermediate-source results remain labelled as
such.

The preceding `873bd5a` CI passed Windows portability but failed Linux at a
test's script-only popup assumption and software WebGPU at post-loss readiness.
The first defect has a real native-activation correction under ordinary popup
policy. The second now records its exact lifecycle stage and terminal startup
state instead of losing that evidence behind a generic timeout. Neither test
deadline nor application startup deadline was raised merely to hide a failure.
[The exact checkpoint run](https://github.com/techrote/prettyPlasmaWEBGPU/actions/runs/47980344355)
passed both Linux and Windows/evaluator jobs. Its software lifecycle diagnostic
identified the production five-second watchdog expiring while post-loss adapter
acquisition was pending. Both old allocation ledgers were empty and no native
process exit was recorded. The late adapter result and a bounded recovery policy
are under investigation; this is still a failed exact-head software gate.

An earlier exact checkpoint, `411f724`, passed Linux/Windows portability and
software-WebGPU CI. Independently downloaded Linux and Windows inner evaluator
ZIPs were byte-identical and their extracted sources rebuilt the recorded
HTML. That is a reproducibility witness for those bytes, not a blanket claim
for every future package.

## Sustained rendering remains a separate gate

Two immutable-input Chromium/SwiftShader long runs failed after native GPU
process termination. A second run retaining only device-free ledgers reproduced
the failure; a zero application descriptor ledger does not measure native
browser/driver memory. Exact failed inputs, actions, memory samples and evidence
limits remain in [the runtime investigation](RUNTIME-INVESTIGATION.md).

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
`node --test tests/*.test.mjs` for the deterministic gate. The extracted-browser
matrix is recorded in `.github/workflows/convergence.yml`; the optional Firefox
tool requires an existing compatible driver and executable. Use
`python tools/package-evaluator.py` only from a clean committed candidate for an
unqualified source identity. Explicit dirty packages remain labelled as such.
Hardware evaluation follows [the physical protocol](PHYSICAL-EVALUATOR.md),
including actual adapter, browser, driver, resolution, quality, errors and
owner comparison. Do not merge, deploy or close the whole programme on the
strength of fallback screenshots, a different commit's CI, or these documents.
