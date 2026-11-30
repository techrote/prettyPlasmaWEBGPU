# Development contract

Read README.md, docs/ROADMAP.md, docs/BASELINE.md and the relevant GitHub issue before changing code. Reconcile live main, open PRs and exact issue dependencies. Do not assume another agent, physical hardware, or an unavailable test has passed.

## Scope and branch ownership

- Work on one bounded mission in one branch; do not branch mid-mission. Coordinate overlapping file ownership before parallel work.
- Keep new implementation in Draft/HOLD until qualification and review; no automatic merges, public deployment, upstream modifications or recurring schedules without owner approval.
- Preserve the original PoC commit and public workbench snapshot. Do not overwrite the public HTML during development.
- Prioritise correction and measurement before broad restructuring or new visual features.
- Preserve characteristic looks and offline single-file distribution. Refactor source in STATE-001; do not make gratuitous framework migrations.
- Respect the existing embedded notices. Verify provenance before replacing or redistributing vendor components under new terms.

## Technical invariants

- Authoritative process state must not depend on display FPS, active camera/view, visual quality, particle count or creative feedback.
- Use explicit units and finite validated parameters, documented clocks, bounded allocation/catch-up and deterministic test seeds.
- Separate illustrative effects from physical/diagnostic quantities. Do not imply predictive validity or actual machine-control suitability.
- For any exposed control, implement its effect or clearly mark it unsupported. No fabricated measurements or silent successful degradation.
- GPU timestamps require actual feature support. Callback, submission, queue completion and presentation are distinct; software GPU testing is not hardware qualification.
- Version state schemas; validate imports atomically; preserve existing projects through documented migrations. Resource disposal and device-loss fallback must be tested.

## Qualification and handover

For every implementation PR provide exact source SHA/tree, generated artifact identity if applicable, test commands/results, environment, known failures, unresolved risks, and a concise next-action handover. Add regressions for reproduced defects; preserve prior fixtures. If independent reviewers are unavailable, perform and document a distinct adversarial pass rather than claiming independence.

Use deterministic unit tests, build checks, browser smoke and WebGPU validation where available. Separate software/fallback tests from real-device evidence. For owner evaluation record Windows 11, TITAN RTX, browser/version (Firefox and Chromium where available), adapter/backend, driver, resolution, quality/preset, warm-up, sample interval, artifacts and errors. Owner visual acceptance is required for changed defaults. Keep physical qualification pending if no actual hardware is available.

No issue is complete solely because documentation was written, a PR was opened, a fallback rendered or CI was green for a different commit. No release until the integrated candidate passes its explicit gate.
