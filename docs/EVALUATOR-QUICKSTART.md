# prettyPlasmaWEBGPU evaluator

Open **plasma-chamber-webgpu.html** in your browser. On Windows, **000PLAY.bat**
opens the same file in the default browser. The application is self-contained;
there is no installation or runtime network dependency.

This is an experimental educational and creative instrument. Its process
values are illustrative proxies, and its independent physical references have
explicit reduced-model assumptions. Neither is a calibrated reactor predictor.

## Where to start

- **Laboratory:** use the panel buttons along the bottom to open RF, gas,
  wafer, process, visual, performance and turbulence controls. Ignite RF to
  see the discharge. Start/stop processing and RESET WAFER are separate actions.
- **Run history:** Process control → Run history records bounded observations of
  the illustrative process, with density/depth plots and a CSV export containing
  units and control markers. Recording is off initially; export before closing.
- **Teaching:** choose Teaching in the top-left selector, choose a lesson, and
  use Lesson, Lab, Layers or Edit to reach the corresponding controls. Present
  lesson opens the lecture layout. The full laboratory remains available by
  switching the mode selector back.
- **Physical Reference Lab:** the instruments show calculated reference
  fields, particle/energy balances, diffusion and sheath examples. The optional
  probe convergence study compares numerical integration and winding refinement
  at the selected point; it does not alter the displayed field algorithm.
- **Session backup:** Edit → Session backup and recovery exports both the saved
  gallery and unfinished lesson drafts. Optional browser recovery is off by
  default and never silently replaces a recovery copy found at startup.
- **Performance:** the profiler distinguishes callbacks, process steps, GPU
  submissions and queue completion. GPU timestamps require actual feature
  support. Tracked allocations are descriptor payload estimates, not driver VRAM.

## Rendering and timing

WebGPU support depends on the browser and device. Read the status bar: Canvas
fallback remains usable, but it is a different rendering path. Restart Renderer
retries initialization. A software-adapter test is not physical GPU acceptance.

The process uses 120 Hz regular steps and settles old inputs at control-event
boundaries. Hidden time is excluded. Long main-thread stalls have bounded
catch-up; discarded time is shown in the process panel and exported diagnostics.
The visual tracer/impact history remains a separate illustrative effect.

## Verify the download

The package includes `manifest.json`, `SHA256SUMS`, and an offline verifier.
With Python 3 installed, run `python verify-evaluator.py` in the extracted
directory. It verifies every declared file and the application hash. The source
commit/tree and application SHA-256 are in the manifest. `package.SHA256`, beside
the ZIP artifact, records the complete archive hash.

The archive also includes its canonical `src/` and `models/` files, their
`source-bundle.json` inventory and the dependency-free assembler. With Node 22
or later, verify or rebuild the extracted application offline:

```
node tools/build-standalone.mjs --check
node tools/build-standalone.mjs --output rebuilt.html
```

For the complete tests and package creation, use a repository checkout:

```
node tools/build-standalone.mjs --check
node --test tests/*.test.mjs
python tools/package-evaluator.py
```

The package builder rejects uncommitted sources by default, extracts the archive
and independently verifies it before returning. Browser evidence and hardware
qualification are separate from packaging. See the documents in `docs/` for
model assumptions, instrument operation and qualification boundaries.
