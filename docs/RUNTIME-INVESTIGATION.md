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

## Reproduction and evidence limits

```sh
SOAK_BACKEND=swiftshader SOAK_SECONDS=600 CHROME_BIN=/path/to/chromium \
  node tools/runtime-soak.mjs plasma-chamber-webgpu.html runtime.json
CHROME_BIN=/path/to/chromium \
  node tools/gpu-memory-isolation.mjs plasma-chamber-webgpu.html isolation.json
```

The reports identify the actual browser, input and harness. Results from a
later generated HTML must be treated as a new candidate. Software-GPU testing
does not establish physical GPU throughput, VRAM behavior, Firefox behavior or
owner visual acceptance. The sustained gate remains open until a qualified
candidate and environment complete it.

The first memory diagnostic used the misleading name `availableBytes` for
`os.freemem()`. Those values are excluded from the compact record. Updated
tools distinguish free bytes from Linux `MemAvailable`; the earlier field
must not be used to infer an out-of-memory cause.
