# Canonical sources and offline build

The root `plasma-chamber-webgpu.html` is now a generated, self-contained
distribution. Edit canonical files, then run:

```
node tools/build-standalone.mjs --write
node tools/build-standalone.mjs --check
node --test --test-concurrency=2 tests/*.test.mjs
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

Native investigation bundles ending in `.json.gz` are included byte for byte,
alongside their readable summaries and hashes. They preserve the original
failed inputs and full diagnostic records without duplicating large repeated
ledgers in plain text. PNG and gzip files are explicitly binary in Git.

Packaging prepares the complete verified archive and its metadata in a private
directory on the destination filesystem before publishing. A partial archive
copy or metadata preparation failure leaves an existing distribution intact.
Each final file replacement is atomic, so the ZIP is never exposed as a partly
copied file. The three final filenames are not one filesystem transaction; the
manifest inside the ZIP is the authoritative identity if publication is
interrupted between final replacements. Tests inject partial writes and check
that earlier bytes survive and staging files are removed.

The previous package function was independently exercised with an injected
`ENOSPC` during its final archive copy, using a disposable output directory. It
returned an error after replacing the previous complete ZIP with partial bytes,
while its old checksum and identity files remained. That baseline tool has
SHA-256 `8d89776eed2570e93db66259ce01ac203c13056660d42ed8c8ab295548c10efb`.
The corrected publication helper passes partial-copy and partial-metadata
regressions, preserves earlier output on those preparation failures, and
replaces output symlinks without writing through them. These are controlled
filesystem failure tests, not a claim of multi-file or power-loss durability.

Keep full deterministic suites and optional allocation-failure sweeps separate
from sustained native-browser runs. The recommended two-file test concurrency
limits local worker pressure; it does not change the application or prove the
cause of any earlier native crash. Record concurrent work when comparing
runtime results.

Source extraction does not itself validate WebGPU behavior or physical models.
Run the browser and numerical suites for changes to those paths. Preserve
embedded attribution and the original PoC commit; the build does not assert new
licensing terms or alter the separately published public workbench.
