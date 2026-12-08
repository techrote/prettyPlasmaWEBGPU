# Fixed schematic path reuse

The Canvas chamber projects the same immutable ICP winding into its 720 × 480
coordinate space for each laboratory or teaching view. Rebuilding the coil and
24 field guides previously repeated 1,945 projected move/line commands and their
geometry calculations on every draw. The lazy cache retains 25 `Path2D` objects
for that fixed geometry. Each destination still applies its own transform,
styles, layer selection and draw order. Browsers without `Path2D` retain the
original direct path implementation.

The cache has a fixed bound independent of canvas dimensions, laboratory state,
teaching slide count and rendered frame count. The frozen winding is its entire
geometry dependency. Animated gas, particles, gradients and readouts are not
part of this cache.

## Qualification

```sh
node --test tests/schematic-paths.test.mjs tests/teaching-geometry.test.mjs
REQUIRE_BROWSER=1 node tools/schematic-browser-smoke.mjs
MEASURE_SCHEMATIC_CPU=1 node tools/schematic-browser-smoke.mjs
```

The deterministic fixture compares every cached move/line command against the
original projection, confirms the same draw order and verifies that 1,000 cache
requests construct only 25 paths. The actual browser witness compares decoded
RGBA pixels for six laboratory/teaching layer combinations at 720 × 480,
320 × 240 and 1440 × 960. Chromium 158.0.8127.0 produced identical pixels in all
18 cases for the initial candidate, HTML SHA-256
`e74a308ef72029bc1cfe9c27585f2b44a9f9e401e3c508837c76193b1bfd767a`.
Every report includes the exact HTML and harness hashes; CI reruns the witness
on the extracted evaluator.

The optional paired timing records CPU command submission to an offscreen
Canvas context, with alternating cached/direct batches and no timing threshold.
It measures the geometry work avoided on the JavaScript thread. It does not
flush the canvas or measure completed rasterization, presentation, frame rate
or GPU throughput.

## Native memory investigation

This change is **not a native-memory fix**. In separate 20-second software-GPU
experiments on the same initial candidate, native GPU-process RSS grew from
107.93 to 628.96 MiB with the cache (1,043 callbacks), and from 106.09 to
577.70 MiB with direct paths (972 callbacks). Both retained approximately the
same native memory after forced JavaScript garbage collection. Those short
runs do not establish a meaningful difference between the growth rates.
Application resource ledgers returned to zero on close; that accounting does
not measure driver allocations. The remaining Canvas/native growth requires
its own diagnosis and qualification.
