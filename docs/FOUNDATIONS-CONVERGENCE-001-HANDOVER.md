# FOUNDATIONS-CONVERGENCE-001 — definitive STATE-001 boundary (Draft/HOLD)

Historical predecessor handover. Its descriptions of the unextracted source
and pre-fixed-step clock apply to that earlier mission. Current continuation
contracts and evidence are recorded in
[CONTINUATION-002](CONTINUATION-002-HANDOVER.md); preserve the distinctions between
the two candidates when interpreting results below.

## Provenance and reconciliation

Main base 4c364f00f83aed2972d9979a7de43561174bbe21; preserved PoC commit 4f9b2a4e11aaf943f9c570f457cce4d3e22efe14 / blob cd7823190e63912e6972465e9ad01e6f52a2a711. CORRECTNESS #10 ac55cc4a1a64f7f51c7800a81a6d9c2a74d8e680; audited PROFILING #11 82ec00fe9564031d275cab537a646797d1a2c793 (supersedes specified 469e8395). Two-parent merge 44c62f0820d165670022335568ca4cf0a4e759ea; patches independently reconstructed and compared byte-for-byte against each predecessor, 32 and 91 changed regions, no overlapping changed lines. Semantic correction commit 598bf769e5cac4873fc5e24f4a186535e3817d84. Qualification attaches to the exact subsequent PR head, not these predecessor results.

| Region | Resolution | Witness |
|---|---|---|
| settings / selectedStack / tracer and Canvas | Corrected physical density and RF/flow/power/pressure gate; neutral idle marks allowed; profiling graph wrappers unchanged | correctness and real host fixtures |
| renderLoop / updatePhysics / updateUI | Profiling wrappers around the actual corrected process kernel, independent of queue pressure; no extra rAF loop | convergence trajectory, profile fixture |
| clearImpacts / resize / startup | Audited coalesced clear, planner metadata and epoch retained; bounded diagnostic trace | host mock and browser restart; physical pending |
| preset / link / import | Host values reset to explicit defaults or selected preset; collision-safe IDs preserving first legacy slug; explicit bounds, integer budgets, actual dedicated switches, legacy derived migration; retain remaining mask history | real embedded vendor and browser round-trip |
| benchmark / export / capture | Separate project and profile schemas; inherited mode/revision invalidation and bounded fence retained | predecessor profiler smoke and integrated UI |
| embedded script | Retain both exact profiler source markers, original vendor notices; SHA256 of inline scripts and bytes separately | identity and parity tests |

## State contract and extraction map

- Authoritative illustrative model currently resides in the HTML app's `sim`, `initialSim`, `updatePhysics(dt)`, `totalFlow()` and configuration/UI handlers. RF, pressure, power, flows, recipe classification, target and mask history are process inputs. Derived density/species/rate are not calibrated observations. Time-step guard in renderLoop is 0.1 s, not a fixed-step authority. Current 30/60/144 Hz depth tolerance is 1%, not exact trajectory independence. Selectivity affects future wear; remaining mask history is preserved on import.
- Creative state includes view/orbit, visual quality, look stack, fxOverrides, LUT, turbulence, optical feedback/history, volume/cache cadence, particle count. The optical pause is graph-wide; time, animation, FFT and history are not fully separated. Keep artistic clocks distinct from process authority in STATE-001, without silently changing looks.
- Renderer: drawChamber/resizeView (Canvas); makeParticleRenderer (2D GPU); ChamberRenderer3D.init, settings, draw, refreshStack, initEffects (3D); XenoField embedded vendor (SceneAux, OceanSimulation, KineticCompositorGPU). Render planning and GPU map/transport are visual; wafer atomic hit/dose map is not CPU etch-depth authority. View changes and queued clears reset/reconcile visuals, not process history.
- Lifecycle: startGPU aborts preceding session, detaches profile epoch, unconfigures contexts/destroys device; prepare3D stages base and effects. Partial init resources and validation scopes during real device loss are remaining risks. Diagnostics are bounded, retained across fallback for the current attempt, exported with profile environment. Keep device-scoped asynchronous results isolated.
- Profiling interfaces: src/profiling.js and src/profile-panel.js are embedded exactly. PlasmaProfile attach/detach, encoder, beginPass, writes, submit, event/cpu/flush, sample lifecycle, ring, ledger, mode and epoch must survive extraction; three readback slots, 128 pairs, sampled every eight normal frames, overflow/drop handling. Descriptor ledger is not VRAM. profileConfig/profileStableKey and input revision guard benchmark compatibility. Distinct callbacks, submissions, completions and presentation unavailable; profile schema plasma-profile/1; inline digest and full byte digest differ.
- Persistence: prettyplasma.project/1 validation is atomic before Object.assign; preserve existing schema and legacy migration. Reject unknown enum/control, prototype properties and over-budget values. Preserve visual configuration and actual accumulated mask wear; derived old species ignored for legacy imports. No scientific state replay promised.
- Extraction/test mechanism: Node tests extract actual script regions, real vendor bundle and actual host graph under mock; browser tools load exact standalone via file://; profile identity uses git head/tree plus byte/blob/inline hashes.

## Staged STATE-001 sequence (not executed)

1. Freeze current fixtures and exact evaluated HTML; extract model and validation as pure modules using a reproducible offline bundler with parity checks. Keep script ordering and named interfaces.
2. Extract config/registry and UI adapter; version any intentional migration, test every actual UI-produced setting and legacy project.
3. Extract Canvas and GPU host interfaces, preserving stage diagnostics, profiling and renderer session/epoch contracts; separate vendor provenance review under #8.
4. Introduce an authoritative fixed-step process clock with bounded catch-up and replay fixtures; demonstrate invariance across renderer/view, pause, resize, GPU loss and profiling mode.
5. Specify CPU/GPU wafer reconciliation and independent artistic clocks before replacing current visual proxies. Keep visual parity witnesses and standalone package at every stage.

Do not start this migration until integrated CI, exact package and owner physical disposition are reconciled. Scientific calibration, vendor licensing decisions, optimisation and Pages deployment are explicitly out of scope.

## Adversarial review and outstanding limitations

Separate source review checked exact patch reconstruction, common ancestry, semantic gates, stale preset settings, migration/budget boundaries, mask history and startup trace lifetime. Existing profiler tests retain synthetic ring/epoch/ledger coverage; these are not independent review or WebGPU validation. New combined tests and CI must actually execute before calling them PASS. Canvas benchmarks cannot establish GPU overhead. Software diagnostics compare original and candidate against an independent minimal compute probe; device loss reason is an observation, not driver attribution. Full real-device validation of shader/pipeline compatibility, resource disposal, restart, capture and visual continuity remains a physical gate. No release or merge authorization.
