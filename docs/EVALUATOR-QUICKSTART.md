# prettyPlasmaWEBGPU evaluator

Open **plasma-chamber-webgpu.html** in your browser. On Windows, **000PLAY.bat**
opens the same file in the default browser. The application is self-contained;
there is no installation or runtime network dependency.

This is an experimental educational and creative instrument. Its process
values are illustrative proxies, and its independent physical references have
explicit reduced-model assumptions. Neither is a calibrated reactor predictor.

## Where to start

- **Laboratory:** use the panel buttons in the top toolbar to open RF, gas,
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

The Canvas view is available while WebGPU starts in the background. A slow-start
notice appears after five seconds; a startup that has not completed within
15 seconds returns to Canvas mode. You can keep using the process controls while
that attempt is pending. A later renderer restart does not reset the wafer.

The process uses 120 Hz regular steps and settles old inputs at control-event
boundaries. Hidden time is excluded. Long main-thread stalls have bounded
catch-up; discarded time is shown in the process panel and exported diagnostics.
The visual tracer/impact history remains a separate illustrative effect.

## Keep the right work

| What you want to keep | Action | What the file contains |
|---|---|---|
| Laboratory settings and the current wafer state | Export project | Validated laboratory configuration and process state. Import restores it stopped. |
| An edited lesson gallery ready to share | Save the intended drafts, then Export saved gallery | Saved lesson definitions. Unfinished drafts are excluded. |
| Work in progress, including an incomplete lesson title | Export session backup | Saved gallery, working lesson drafts and selected lesson. Laboratory state and undo history are separate. |
| Recorded process observations | Run history → Export CSV | The retained observation rows, input values, units and event markers. History is separate from project and session files. |
| A reference calculation | The instrument's CSV export | Calculated samples with units and parameters; see the instrument for its model assumptions. |

Downloads are requested through the browser. Check its downloads list before
closing the page: a browser may limit a rapid series of download requests. If a
file is missing, request that file again individually. The page cannot confirm
that a file reached your chosen folder.

Run history keeps the newest 2,048 observations and displays how many older rows
were replaced. Export before closing or reloading if those rows matter. Pausing
recording preserves existing rows and lets the process continue; clearing
history does not reset the wafer.

## Common questions

| What you see | Meaning and next action |
|---|---|
| The process timer advances more slowly than wall time | The process uses admitted simulation time. Hidden-tab time and discarded catch-up are excluded; inspect the process clock readout. |
| RF is visible but etch depth is unchanged | RF ignition and Start Process are separate controls. The illustrative rate also depends on gas, RF/bias inputs, remaining mask and the target endpoint. |
| A lesson has unsaved changes after export | Export saved gallery includes saved lessons. Use Save/Save all, or export a session backup to preserve unfinished drafts. |
| Slowed RF phase playback is unavailable | Check that the reference is in RF mode and whether reduced motion is enabled. Manual phase controls remain available; restoring the motion preference does not restart playback automatically. |
| A benchmark is taking too long | Cancel benchmark retains completed repeats and discards the unfinished measurement. The exported result identifies cancellation; the laboratory process continues. |
| Renderer startup or recovery fails | Continue with Canvas, or try Restart Renderer. Preserve the source identity and visible error when reporting the failure; a successful fallback does not establish WebGPU qualification. |

Keyboard navigation works in the panels and the lecture layout. Arrow keys
adjust focused range controls and selectable reference plots. Ctrl/Cmd+S saves
the current lesson; Ctrl/Cmd+Shift+S saves all drafts. Page Up/Down navigates
lessons when focus is outside an editing control.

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
node --test --test-concurrency=2 tests/*.test.mjs
python tools/package-evaluator.py
```

The package builder rejects uncommitted sources by default, extracts the archive
and independently verifies it before returning. Browser evidence and hardware
qualification are separate from packaging. See the documents in `docs/` for
model assumptions, instrument operation and qualification boundaries.
