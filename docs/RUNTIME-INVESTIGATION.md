# Sustained rendering investigation — 8 December 2026

**Open qualification failure.** Two sustained software-WebGPU runs ended after
the Chromium GPU process exited with code 9. Short native renderer, recovery and
CI witnesses passed, but those results do not qualify sustained operation.
The application fell back to Canvas and its process state remained finite.
The cause of the native process termination has not been established.

The [machine-readable record](RUNTIME-INVESTIGATION.json) preserves both failed
trials, exact input hashes, harness hashes where recorded, control actions,
per-sample process/clock/native-memory/descriptor metrics and closed allocation
ledgers. It also records the exact hashes and sizes of the original reports.

## Failed continuous runs

Both trials used immutable offline HTML with SHA-256
`994890e582a3309ebad4a11213adc25a126e398b74b8f9b1e68c50eb1215a2c3`,
701,966 bytes, in HeadlessChrome 158.0.8127.0 on Linux x64 with SwiftShader.
The harness exercised the real animation loop and DOM controls, 2D/3D changes,
optical effects, RF/process changes and periodic renderer restarts.

| Trial | Requested duration | Observed result |
|---|---:|---|
| Initial | 600 s | Native GPU process exited at 02:21:44 UTC; restart readiness timed out; harness finished after about 618 s. Four earlier closed sessions had zero live tracked resources. |
| Device-free retained ledgers | 1,200 s | Native GPU process exited at 02:32:21 UTC during ordinary rendering; Canvas fallback caused the required-WebGPU assertion to fail after about 283 s. Two earlier closed sessions had zero live tracked resources. |

The first harness retained closed session objects. The second retained only
device-free allocation ledgers and reproduced native termination, so retaining
those session objects does not explain both failures. In the second trial the
GPU-process resident set grew from about 198 MiB to 1,179 MiB while the sampled
JavaScript heap remained a few MiB and application-tracked descriptor payloads
remained around 8–15 MiB. These are different measurements. Neither JavaScript
heap size nor the application ledger measures native browser or driver memory.

No JavaScript exceptions or invalid process timestamps were recorded. Hidden
and overloaded time remained separately accounted for. These process-state
observations are useful but do not make the renderer qualification pass.
Exit code 9 alone does not identify why the process was terminated.

## Isolation evidence

`tools/gpu-memory-isolation.mjs` uses fresh browsers, the same fixed low-quality
640 × 360 CSS viewport and 1,000 requested tracers, with no 3D initialization.
Each case runs for a bounded interval. The harness can suppress the Canvas
schematic or WebGPU overlay independently, and performs diagnostic JavaScript
garbage collection only after stopping both draw paths.

The initial 20-second comparisons on the failed input were:

| Visible work | Native GPU-process RSS | Animation callbacks |
|---|---:|---:|
| Full 2D schematic and overlay | 97.3 → 594.6 MiB | 971 |
| Canvas schematic; overlay suppressed | 100.2 → 259.1 MiB | 841 |
| WebGPU overlay; schematic suppressed | 108.4 → 128.5 MiB | 1,037 |

Forced JavaScript garbage collection did not substantially reduce the native
resident set. Every closed application allocation ledger returned to zero.
This narrows the investigation toward the Canvas drawing/composition path in
this software-browser environment. It does not establish a driver defect or
an application allocation leak by itself.

A subsequent same-input comparison reused the fixed coil and field paths via
`Path2D`. Its exact 18-case Canvas pixel comparisons passed, but native memory
still grew. That optimization is retained for avoiding repeated CPU geometry
work; it is explicitly not a native-memory correction. See
[the path-cache evidence](SCHEMATIC-PATH-CACHE.md).

## Independent reproduction and context candidate

The investigation subsequently reproduced native growth without any chamber,
process, profiler or XenoField code. The fixture contains two 540 × 360 canvases:
24 fixed ordinary polylines with 65 points each in Canvas2D, and a WebGPU clear
pass. A matched solid-fill control stays near its initial native memory level.
The fixture is `tests/fixtures/canvas-path-memory.html`; its runner is
`tools/canvas-path-memory.mjs`.

A matched pair on fixture SHA-256
`a74957c1418078e7aa4ed1ca1f75cdd1bd5c0d9ee1ab80b7aa4f292a53832fae`
requested `willReadFrequently: false` and `true` when first creating the 2D
context. Over 20 seconds the former grew to roughly 770 MiB GPU-process RSS;
the latter stayed near 96 MiB. The latter's renderer process was about 109 MiB,
so the hundreds of MiB did not simply move into that process. The
[compact record](CANVAS-CONTEXT-2026-12.json) retains endpoint/sample values,
actual context attributes, source/harness hashes and raw-report identities.

The same option was then injected only into the main schematic's first context
acquisition on immutable application HTML
`e74a308ef72029bc1cfe9c27585f2b44a9f9e401e3c508837c76193b1bfd767a`.
Over 60 seconds, native GPU-process RSS moved from about 100 MiB to 144 MiB at
20 seconds and 147 MiB at 60 seconds. The application completed over 3,500
animation callbacks with no reported JavaScript/WebGPU error. Its live tracked
payload was 16,048 bytes; the closed ledger returned to zero. No readback was
performed during the memory interval. This is promising bounded-duration
evidence, not a replacement for the failed sustained gate.

The candidate requests the same option for repeatedly redrawn schematic,
teaching, reference, history and profiler canvases. Capture-only canvases are
separate. The [HTML canvas settings specification](https://html.spec.whatwg.org/multipage/canvas.html#concept-canvas-will-read-frequently)
defines this as a hint favoring readback-oriented implementation choices; it
does not guarantee a particular backend. It may trade drawing throughput for
readback performance on other devices. The WebGPU scene, queue policy, particle
count, process clock and physical calculations are unchanged by this option.
Native image comparison, longer integrated runs and physical-device performance
remain separate qualification steps. The original public PoC is unchanged.

To repeat the matched independent case:

```sh
MEMORY_READ_FREQUENTLY=off CHROME_BIN=/path/to/chromium \
  node tools/canvas-path-memory.mjs canvas-default.json
MEMORY_READ_FREQUENTLY=on CHROME_BIN=/path/to/chromium \
  node tools/canvas-path-memory.mjs canvas-readback-oriented.json
```

## Reproduction and evidence limits

```sh
SOAK_BACKEND=swiftshader SOAK_SECONDS=600 CHROME_BIN=/path/to/chromium \
  node tools/runtime-soak.mjs plasma-chamber-webgpu.html runtime.json
CHROME_BIN=/path/to/chromium \
  node tools/gpu-memory-isolation.mjs plasma-chamber-webgpu.html isolation.json
```

Set `SOAK_REFERENCE=1` to extend the continuous cycle with the real RF-cycle
lesson, 2D view and slowed-phase Play control. It samples reference painting and
phase progression while the normal main animation and process continue, then
returns to Laboratory and checks that playback stops. Each presentation action
checks that laboratory/process-clock state is unchanged synchronously. This
optional cycle has twelve 15-second phases; use at least 165 seconds to exercise
its entry, repeated painting and return. It does not alter the saved gallery or
replace the independent no-3D-initialization reference-memory fixture.

The 165-second Canvas-only integration witness on standalone SHA-256
`b28329a147c31e5eb9f64ce6c83bbf085fd1fa3609e2418464ac2e9acf0531a9`
completed 33 samples, six active reference samples, 313 additional reference
paints between those samples and six distinct sampled phases. Entering and
leaving the instrument preserved the synchronous laboratory/clock snapshot,
and returning to Laboratory stopped phase playback. This qualifies the new
control sequence only; its software-WebGPU sustained run is a separate result.

The reports identify the actual browser, input and harness. Results from a
later generated HTML must be treated as a new candidate. Software-GPU testing
does not establish physical GPU throughput, VRAM behavior, Firefox behavior or
owner visual acceptance. The sustained gate remains open until a qualified
candidate and environment complete it.

The current continuous runner records its control/sample stage and captures a
bounded startup-state snapshot if a browser witness fails. Before closing its
own browser, it explicitly aborts the final renderer and checks both that
device-free allocation ledger and every earlier closed ledger. Final teardown
failure prevents a passing result. Diagnostic JSON is replaced atomically;
the temporary input is removed even if writing the final report fails. These
are test-harness safeguards, not changes to application timing or acceptance
of an earlier failed run.

The first memory diagnostic used the misleading name `availableBytes` for
`os.freemem()`. Those values are excluded from the compact record. Updated
tools distinguish free bytes from Linux `MemAvailable`; the earlier field
must not be used to infer an out-of-memory cause.
