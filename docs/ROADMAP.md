# prettyPlasmaWEBGPU — development roadmap

## Objective

Turn the successful PoC into a polished, internally consistent hybrid plasma instrument without sacrificing its visual character. The desired product is exploratory and educational, not a calibrated semiconductor process engineering package.

Frozen starting point: `4f9b2a4e11aaf943f9c570f457cce4d3e22efe14`; [public PoC](https://techrote.github.io/plasma-chamber-webgpu.html) remains unchanged until explicitly superseded. [Programme tracker #1](https://github.com/techrote/prettyPlasmaWEBGPU/issues/1).

## Mission portfolio

| Stage | Mission | Dependency | Delivery |
|---|---|---|---|
| A | [#2 PLASMA-CORRECTNESS-001](https://github.com/techrote/prettyPlasmaWEBGPU/issues/2) | Baseline | Stable numerical model, complete preset lookup, truthful controls/import, regression tests |
| A | [#3 PLASMA-PROFILING-001](https://github.com/techrote/prettyPlasmaWEBGPU/issues/3) | Baseline; coordinate shared code with #2 | Genuine GPU timing, workload/queue/allocations, benchmark protocol |
| B | [#4 PLASMA-STATE-001](https://github.com/techrote/prettyPlasmaWEBGPU/issues/4) | #2; coordinate #3 | Modular source, reproducible offline bundle, independent fixed clocks, authoritative state |
| C | [#5 PLASMA-KINETICS-001](https://github.com/techrote/prettyPlasmaWEBGPU/issues/5) | #4 | Documented reduced-order pressure, reaction, bias, material and endpoint model |
| C | [#6 PLASMA-FIELD-001](https://github.com/techrote/prettyPlasmaWEBGPU/issues/6) | #4 and stable #5 model interface | Shared spatial field, weighted tracer/wafer coupling, numerical convergence |
| D | [#7 PLASMA-INSTRUMENT-001](https://github.com/techrote/prettyPlasmaWEBGPU/issues/7) | #2/#4, final controls #5/#6 | Polished console, recipes, modulation, recording and honest diagnostics |
| D | [#8 XENOFIELD-HOST-001](https://github.com/techrote/prettyPlasmaWEBGPU/issues/8) | #4, coordinate #3/#6 | Reusable GPU host contract, provenance, minimal independent host fixture |
| E | [#9 PLASMA-RELEASE-001](https://github.com/techrote/prettyPlasmaWEBGPU/issues/9) | #2–#8 | Integration, CI, physical evaluation and packaged standalone release |

### Execution order

Start #2 immediately. #3 can investigate in parallel from the exact baseline, but overlapping renderer changes must be integrated explicitly, not raced. Research for #5/#6/#8 may proceed read-only or in isolated experiments; do not integrate against an invented state contract. #7 can begin control inventory and UX specification while model work advances. Maintain one active integration path.

## Proposed architecture (subject to #4 review)

```text
versioned configuration + control registry
                 |
        fixed-step process kernel
                 |
        shared spatial/dose state
         /          |          \
  2D preview   GPU transport   XenoField host adapter
                               | 
                        HDR optical graph
                               |
                       display/capture

separate artistic clock -> modulation + optical graph
diagnostics <- process, transport, cache, queue and GPU passes
```

Candidate development layout (not yet implemented):

```text
src/model/          units, kinetics, gas, material and spatial fields
src/state/          clocks, authority, recipe sequencing and checkpoints
src/render/         2D preview, reactor scene, GPU transport
src/xenofield/      pinned vendor adapter and host contract
src/ui/             parameter registry, controls, presets and diagnostics
src/persistence/    configuration and snapshot schema/migrations
tests/              deterministic, browser and regression fixtures
tools/              build, benchmark, qualification scripts
dist/               generated single-file release
```

Maintain the existing root HTML as the baseline until a deliberate migration. A generated release should remain self-contained; no runtime server or CDN dependency. Prefer minimal native JS/WGSL and pinned tools over unnecessary framework churn.

## Qualification gates

**A — Corrected PoC:** numerical edge cases and preset/control semantics regressions; no false GPU metrics; fallback and browser smoke.

**B — Foundations:** source/build reproducibility, deterministic fixed-step replay, render-independent process history, robust imports and restarts.

**C — Model and field:** dimensional consistency, documented coefficients and assumptions, finite/nonnegative states, convergence and conservation or bounded residuals, flux and dose coherence. Scientific validity stays limited to qualified regimes.

**D — Instrument and portability:** complete active UI semantics, artistic replay, screenshot/visual comparisons, independent host fixture, vendor licensing/provenance, bounded resource management.

**E — Release:** exact-head CI, reproducible downloadable HTML, sustained runtime tests, real hardware comparison in Firefox/Chromium where supported, owner acceptance, explicit disposition of all remaining blockers. A green software-adapter run does not substitute for physical GPU evaluation.

## Performance protocol

Baseline first; record browser and OS, adapter/backend, driver, resolution, preset, quality, particle budget and exact artifact. Measure warm-up and repeated fixed-length runs across low/default/high workloads, including cloud-only, volume-only, transport-heavy and compositor-heavy configurations. Report UI callbacks, simulation steps, submitted and completed work, skips, cache generations, per-pass GPU timings where supported and p50/p95/p99 intervals. Record resource estimates separately from driver VRAM. Compare changes against matched baseline conditions. Do not choose absolute throughput thresholds until the baseline is measured.

## Non-goals for first release

Full 3D PIC-MCC, predictive fabrication recipes, actual hardware control, a new rendering engine, obligatory network services, or a rewrite of upstream XenoField. More ambitious kinetic research can be proposed independently after the reduced-order instrument is stable.

## Current state

The merged source includes the corrected illustrative process, profiler, teaching
gallery and independent physical reference instruments. CONTINUATION-002 adds a
canonical reproducible source build, bounded 120 Hz process time with control-event
settlement, resource-lifetime corrections and teaching recovery. See
[source/build mapping](SOURCE-BUILD.md) and [clock contract](PROCESS-CLOCK.md).

This advances parts of Stage B/D/E; it does not close the entire programme.
The renderer-owned tracer/impact map remains illustrative, configuration and
teaching-session backups have distinct scopes, and physical GPU acceptance is
still separate. The issue dependencies above remain the programme structure;
live implementation/qualification evidence belongs to its exact candidate.
Follow [AGENTS.md](../AGENTS.md) for execution and evidence requirements.
