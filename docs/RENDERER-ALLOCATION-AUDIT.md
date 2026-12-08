# Renderer allocation failure audit

`tools/renderer-allocation-audit.mjs` is an optional exhaustive fault-injection
witness for a frozen standalone source. It executes the real host and optical
graph against the existing strict descriptor/command device fixture. It does
not launch a browser or execute WGSL. Allocation counts and byte totals describe
the fixture and the application's descriptor ledger; they are not measurements
of driver allocation, GPU memory, or physical GPU behavior.

## Reproduce

Provide both the input and output paths explicitly:

```sh
node tools/renderer-allocation-audit.mjs \
  plasma-chamber-webgpu.html allocation-audit.json
```

For a focused follow-up, select one or more stages without repeating the rest:

```sh
node tools/renderer-allocation-audit.mjs \
  plasma-chamber-webgpu.html reference-allocation-audit.json \
  --stages=reference
```

The HTML is read once before the cases start. Every fresh host receives that
same in-memory string, even if the input file subsequently changes. The report
records the original byte count and SHA-256, the tool and its helper identities,
Node/platform information, stages, each injected outcome, and final cleanup
counts. A completed stage is checkpointed through the shared atomic JSON writer.
Canonical path and file-identity checks reject an output that aliases the input,
including a symlinked directory or hard link, before any report write.
Every fixture is disposed before its result is serialized, including assertion
failures. A filesystem write failure cannot leave this tool's fixture running.

## What it exercises

For each stage, a baseline enumerates the actual calls to create buffers and
textures. A fresh host then repeats the stage once per observed allocation site,
throwing at that site. The injected failure must reach the caller. After each
case, disposal must leave no live mock resources or owner entries, zero tracked
bytes, and equal created/destroyed counts. A second disposal must be harmless.
Partial effects initialization must preserve the exact original base-scene
allocation set until final teardown.

| Stage | Situation |
| --- | --- |
| `base` | Initial camera, wafer and solid-scene resources |
| `effects` | Optical graph and FFT initialization |
| `frame` | First complete 3D frame and lazy effect resources |
| `resize` | Replacing render targets after a viewport change |
| `quality` | Replacing targets and histories after increasing quality |
| `capture` | Allocating the PNG readback buffer |
| `reference` | First visible calculated world fields and scalar sample surface |

The reference stage addresses a gap in the original six-stage scratch audit.
It enables the actual RF-cycle reference state and calls the actual application
geometry caches through the renderer. This reaches the lazy world-vertex,
scalar-sample and scalar-style buffers, which are absent in the ordinary lab
frame. Its baseline also changes phase, scalar kind, scale, section plane,
visibility and drive state through nine transitions. Those transitions must
reuse exactly the same live allocation set. World and scalar geometry must be
active, so a blank or disabled reference cannot satisfy the witness.

Uploads made during the observed stage are checked for a live destination,
four-byte alignment, finite four-byte typed-array values and a byte range within
the destination descriptor. The fixture currently supports the whole-array
`writeBuffer` calls used by the application. A future partial-write overload
fails with an explicit request to extend the audit, rather than silently
assuming its offset units.

## Qualification scope

The 2026-12-08 checked-in run passed **189 injected allocation failures** on
the 752,027-byte standalone with SHA-256
`c9dc3cfa8b69d971345aefe5755911cd34426fdcb902cf65bea7b23827ffe9f4`:
9 base, 69 effects, 40 first-frame, 34 resize, 33 quality, 1 capture and 3
reference cases. It ran on Node v24.22.3, Linux x64, from 04:57:54 to
04:59:06 UTC. The three reference allocations and all nine reuse transitions
passed. The maximum scalar sample upload reached its complete 29,640-byte
allocation, so the capacity assertion also exercised that boundary.

The input matches source commit `f054430e2554271c84148b7f07b6ac0e64c7c790`,
tree `f058df8d2228309f3e715c5e13982b89e7856682`. Independent read-only reviews
checked immutable source/path handling and the actual reference activation,
upload bounds, reuse and teardown assertions. The checked-in JSON contains
every site, exact tool/helper identities and result.
These are allocation-exception and descriptor-ownership checks. They do not
simulate asynchronous native validation errors, native device loss, out-of-memory
behavior, command execution, or pixels. The separate renderer lifecycle,
capture, software-WebGPU and sustained-runtime witnesses cover those different
questions where their environments permit. No production rendering behavior is
changed by this audit tool.
