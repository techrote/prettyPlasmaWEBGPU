# prettyPlasmaWEBGPU

**Plasma Chamber · interactive WebGPU ICP-RIE visualisation**

A hybrid semi-physical plasma chamber and computational visual instrument built around XenoField 4.4b. It combines a reduced-order discharge model, GPU-resident particle traces, wafer impact accumulation, procedural volumetric density, semantic scene masks and HDR optical composition.

[Open the preserved public proof of concept](https://techrote.github.io/plasma-chamber-webgpu.html) · [Development programme](docs/ROADMAP.md) · [Programme tracker](https://github.com/techrote/prettyPlasmaWEBGPU/issues/1)

## Status

**PoC baseline imported; hardening planned.** The original standalone HTML is preserved unchanged in the first commit, `4f9b2a4e11aaf943f9c570f457cce4d3e22efe14`. Its Git blob is `cd7823190e63912e6972465e9ad01e6f52a2a711` (384,564 bytes), identical to the version published on the public workbench. No runtime/GPU qualification is implied by import.

This is an illustrative educational and creative simulation, not a calibrated plasma reactor model, predictive etch tool or equipment controller. Do not use its current values as real equipment setpoints or process predictions.

## Run the PoC

Download [plasma-chamber-webgpu.html](plasma-chamber-webgpu.html) and open it in a browser with WebGPU enabled. It contains its own JavaScript, WGSL, CSS and vendor bundle; no external runtime CDN is intended. Browser/device permissions and WebGPU support determine which paths are available. A Canvas preview is included.

For local HTTP testing from the repository root, run `python -m http.server 8000` and open `http://localhost:8000/plasma-chamber-webgpu.html`. Browser-specific behavior, offline launch and GPU performance still require qualification. Avoid confusing the fallback preview with a successful WebGPU run.

## Direction

- Preserve the expressive reactor, classic glow, panel workbench and XenoField effects.
- Correct and test the process model and parameter semantics.
- Separate authoritative process state from rendering and artistic history.
- Instrument actual GPU work and allocation costs.
- Evolve a transparent reduced-order spatial and material model.
- Produce modular, reproducibly bundled source and a polished standalone release.

## Source and provenance

The current HTML includes embedded XenoField 4.4b code and third-party notices. The embedded vendor comment names `techrote/XenoField` at `e6bdf5e741a69976be81066329cecda4cd6e20f6`. Upstream identity, licensing scope and exact adaptations will be reconciled in [#8](https://github.com/techrote/prettyPlasmaWEBGPU/issues/8). Preserve all existing notices. No new project-wide licence is asserted by this import.

See [ROADMAP](docs/ROADMAP.md), [baseline review](docs/BASELINE.md), and [AGENTS.md](AGENTS.md). Implementation work has not yet begun.
