# prettyPlasmaWEBGPU

**Plasma Chamber · interactive WebGPU ICP-RIE visualisation**

A hybrid semi-physical plasma chamber and computational visual instrument built around XenoField 4.4b. It combines a reduced-order discharge model, GPU-resident particle traces, wafer impact accumulation, procedural volumetric density, semantic scene masks and HDR optical composition.

[Open the preserved public proof of concept](https://techrote.github.io/plasma-chamber-webgpu.html) · [Development programme](docs/ROADMAP.md) · [Programme tracker](https://github.com/techrote/prettyPlasmaWEBGPU/issues/1)

## Status

**Integrated experimental workbench and teaching instrument.** The correctness, profiling, teaching-gallery and physical-reference programmes were merged in [the cumulative source integration](https://github.com/techrote/prettyPlasmaWEBGPU/pull/16). Continued work adds deterministic process timing, bounded GPU lifetimes, reliable session recovery and reproducible builds. Physical GPU acceptance and replacement of the public PoC remain separate decisions.

A [one-hour native Chromium/SwiftShader trial passed](docs/NATIVE-RUNTIME-2026-12-08.md) on the current application: 240 scheduled actions, 685 samples, all 21 renderer ledgers empty after teardown and no reported runtime exceptions. This qualifies the recorded 640 × 360 low/medium-quality workload. Earlier native failures remain preserved; broader sustained workloads, physical GPU performance and owner visual acceptance remain open.

The [continuation handover](docs/CONTINUATION-002-HANDOVER.md) maps implemented
contracts, exact checkpoint evidence and the remaining programme boundaries.

The original standalone HTML remains preserved in the first commit, `4f9b2a4e11aaf943f9c570f457cce4d3e22efe14`, blob `cd7823190e63912e6972465e9ad01e6f52a2a711` (384,564 bytes). The public workbench link above still identifies that separate proof of concept.

This is an illustrative educational and creative simulation, not a calibrated plasma reactor model, predictive etch tool or equipment controller. Do not use its current values as real equipment setpoints or process predictions.

## Run the application

Download [plasma-chamber-webgpu.html](plasma-chamber-webgpu.html) and open it in a browser with WebGPU enabled. It contains its own JavaScript, WGSL, CSS and vendor bundle; no external runtime CDN is intended. Browser/device permissions and WebGPU support determine which paths are available. A Canvas preview is included.

For local HTTP testing from the repository root, run `python -m http.server 8000` and open `http://localhost:8000/plasma-chamber-webgpu.html`. Browser-specific behavior, offline launch and GPU performance still require qualification. Avoid confusing the fallback preview with a successful WebGPU run.

Use **Laboratory** for RF, gas, wafer, process, optical and profiling controls.
Use **Teaching** for 22 editable lessons, independent scene layers, annotations,
lecture mode and the Physical Reference Lab. The reference instruments include
field sections and probes, quantitative surveys, Faraday and closed-surface
flux witnesses, population/energy curves, diffusion and sheath examples. The
optional probe study compares numerical integration/refinement at the selected
point without changing the default displayed field calculation.

**Export session backup** includes unfinished teaching drafts. Optional local
browser recovery is off by default and protects an existing copy until it is
explicitly restored or forgotten. Laboratory project export remains separate.
See [the evaluator quickstart](docs/EVALUATOR-QUICKSTART.md) and
[session recovery guide](docs/WORKFLOW-RECOVERY.md).

## Develop and verify

The standalone HTML is generated from 21 canonical source files using a small
dependency-free assembler. Edit the mapped sources, rebuild, and test:

```sh
node tools/build-standalone.mjs --write
node tools/build-standalone.mjs --check
node --test --test-concurrency=2 tests/*.test.mjs
REQUIRE_BROWSER=1 node tools/browser-smoke.mjs
python tools/package-evaluator.py
```

Commit the validated sources and generated HTML before creating the evaluator
ZIP. The package builder rejects an uncommitted tree unless `--allow-dirty` is
explicitly requested for a labelled development snapshot.

Node 22 or later runs the source/tests; Python 3.10 or later builds the verified
evaluator ZIP. The application itself requires only a browser. Set `CHROME_BIN`
when the browser executable is outside the usual locations. The package has a
Windows launcher, manifest, file hashes and an independent offline verifier.
See [source/build mapping](docs/SOURCE-BUILD.md), [process clock contract](docs/PROCESS-CLOCK.md)
and [physical evaluation protocol](docs/PHYSICAL-EVALUATOR.md).

## Direction

- Preserve the expressive reactor, classic glow, panel workbench and XenoField effects.
- Correct and test the process model and parameter semantics.
- Separate authoritative process state from rendering and artistic history.
- Instrument actual GPU work and allocation costs.
- Evolve a transparent reduced-order spatial and material model.
- Maintain reproducibly bundled source and qualify a polished standalone release.

## Source and provenance

The current HTML includes adapted XenoField 4.4b code pinned to `techrote/XenoField` at `e6bdf5e741a69976be81066329cecda4cd6e20f6`. The [host contract and provenance review](docs/XENOFIELD-HOST.md) verifies the origin, 24 imported module paths and preserved third-party notices, and provides an independent optical-host fixture. The upstream reference notices do not establish a licence for the whole codebase; no new project-wide licence is asserted. Recovering the original vendor bundling recipe and separating the remaining chamber-specific optical terms remain work under [#8](https://github.com/techrote/prettyPlasmaWEBGPU/issues/8).

See [ROADMAP](docs/ROADMAP.md), [historical baseline review](docs/BASELINE.md), and [AGENTS.md](AGENTS.md). Numerical witnesses, Canvas tests, software WebGPU evidence and physical hardware acceptance are distinct gates.
