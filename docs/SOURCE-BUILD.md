# Canonical sources and offline build

The root `plasma-chamber-webgpu.html` is now a generated, self-contained
distribution. Edit canonical files, then run:

```
node tools/build-standalone.mjs --write
node tools/build-standalone.mjs --check
node --test tests/*.test.mjs
python tools/package-evaluator.py
```

There are no npm build dependencies, transpilation, runtime imports or network
loaders. The builder expands explicit source comments into the original five
classic scripts, preserving their lexical scopes and the original shader text.
The initial extraction was verified byte-for-byte against the preceding
application: 699,421 bytes, SHA-256
`233ae9e5c847924045b3b3ac4aaa0c6d96c105b8cab657572ede875a768e604d`.
That identity describes the mechanical extraction checkpoint, not later edits.

## Source map

| File or directory | Responsibility |
| --- | --- |
| `src/standalone.html` | Document structure and control markup |
| `src/workbench.css` | Workbench and teaching styles |
| `src/vendor/xenofield.js` | Preserved optical host/vendor implementation and notices |
| `src/scene.js` | Chamber geometry, shaders and 3D renderer |
| `src/render/capture.js` | Explicit GPU readback and capture lifetime |
| `src/application.js` | Laboratory controls, process integration, persistence and render loop |
| `src/presets.js` | Existing chamber look presets |
| `src/teaching/` | Pure gallery/UX helpers and teaching UI |
| `src/reference/` | Reference display geometry, surveys and instruments |
| `models/` | Pure process and independent physical reference kernels |
| `src/process-clock.js` | Bounded process clock and event-time settlement |
| `models/process-history.js`, `src/process-history-ui.js` | Optional bounded process observations, chart and dimensional CSV |
| `src/profiling.js`, `src/profile-panel.js` | Measurement core and application bridge |

`/* @include src/path.js */` is a build directive. It is expanded exactly once,
without an extra newline or wrapper. Module markers remain in the generated
application for existing tests and portable source inspection. The older
`tools/sync-embedded.mjs --check/--write` command is a compatibility entry point
to the full build.

## Reproducibility and validation

`--output PATH` assembles an additional copy without replacing the distribution.
`--manifest PATH` writes a deterministic SHA-256 inventory of all 21 canonical
source files and the resulting application. Source graph cycles, duplicate
inclusion, path traversal, invalid UTF-8, inconsistent line endings and excessive
input/expanded sizes are rejected. JavaScript and CSS cannot introduce HTML
closing-tag openers, including attributed or self-closing forms.

The test suite requires byte-for-byte source/distribution parity and parses all
five generated scripts. Packaging requires a committed clean source tree by
default, preserves deterministic ZIP metadata/order, verifies extraction, and
records exact source and application identity. Development snapshots are only
allowed through the explicit `--allow-dirty` flag and remain labeled as such.
The evaluator includes the canonical sources, their inventory and both builder
entry points. Its verifier cross-checks each source record against the package
manifest. The extracted archive rebuilds the identical application without Git,
npm or network access; CI checks this on Linux and Windows.

Source extraction does not itself validate WebGPU behavior or physical models.
Run the browser and numerical suites for changes to those paths. Preserve
embedded attribution and the original PoC commit; the build does not assert new
licensing terms or alter the separately published public workbench.
