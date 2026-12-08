# Reference display cache audit — December 2026

The reference instruments separate numerical solutions from their display
parameters. This pass checks those dependencies against actual browser controls,
corrects a Gauss-overlay inconsistency, and avoids repainting independent charts
when only RF phase or a field-view setting changes. Numerical kernels, schema 11,
the process state and all default chart content remain unchanged.

## Reproduction and bounded correction

An actual Chromium Canvas run enabled all reference instruments and moved the RF
phase slider 120 times after warm-up. Every numerical cache was reused, but each
event still redrew the population, slab, sheath potential, sheath density, ion
impact and Gauss-convergence charts. Those 720 chart draws did not depend on the
changed phase. They also reconstructed unchanged plotting arrays.

Each of these six charts now retains one display key and its existing Canvas
bitmap. Its key includes the plotted dependencies and intrinsic Canvas width and
height. A key is recorded only after painting completes. No additional numerical
sample arrays or canvases are retained. CSS resizing and hiding a panel preserve
its bitmap; a change to its intrinsic dimensions causes one repaint without
rerunning the numerical model.

| Chart | Numerical dependencies | Additional display dependencies |
| --- | --- | --- |
| Global population | Ionization rate, paired loss, initial seed | Selected time, visible populations/source, individual opacities |
| Absorbing slab | Normalized diffusion time | Physical width on the horizontal axis |
| Sheath potential | Wall drop, temperature, density, entry Mach number, edge field | Debye-length/mm axis and potential opacity |
| Sheath density | Same sheath solution | Debye-length/mm axis and density opacity |
| Ion impact energy | Same sheath solution | Debye-length/mm axis and impact opacity |
| Gauss convergence | Box center and half widths, fixed 16/32/64 resolutions | Intrinsic Canvas size; the residuals are dimensionless |

Physical slab diffusivity changes the conversion from normalized time to seconds
and the reported decay rate; it does not change the already-solved normalized
profile. Those readouts still update. Gauss face fluxes and their physical scales
also update independently of its dimensionless convergence plot.

The world Gauss arrows previously used an absolute physical-flux threshold while
their geometry cache intentionally excluded physical scale. The separate
correction is described in
[Reference numerical corrections](REFERENCE-NUMERICS-2026-12.md#relative-gauss-arrows-at-zero-current).
It prevents the tiny cosine remainder at a nominal RF-current zero from being
normalized into full-size arrows.

## Dependency and restoration witnesses

`tests/reference-cache.test.mjs` executes the actual generated scene and reference
UI. It checks numerical object reuse, compares every retained plot against a
fresh renderer after coefficient/opacity/layer edits, and exercises restored
snapshots, hidden panels and intrinsic Canvas resizing. The existing 2,048-mask
witness continues to require finite drawing and correct visibility for every
original reference-layer combination.

`tools/reference-cache-browser-smoke.mjs` uses the actual offline application,
native browser input events and Canvas pixel bytes. It checks:

- RF phase changes leave every numerical object and build counter unchanged.
- The six independent charts perform no redraws during the 48-event phase
  sequence; all 288 previously redundant chart draws are avoided.
- 27 individual control edits and their restoration produce 54 retained-versus-
  freshly-painted pixel comparisons, including coefficients, seeds, time cursors,
  layer visibility, opacity, physical slab dimensions and sheath axis units.
- Camera keyboard controls, global map opacity, SI/relative field units and
  physical length mapping preserve the independent charts.
- CSS viewport resizing, individual intrinsic Canvas resizing, reference
  disable/enable, full teaching-mode exit/reentry and teaching-session restoration
  retain the correct pixels.
- Probe-derived energy reuses its trajectory across phase and length mapping,
  changes it when collision frequency changes, suppresses an excluded probe,
  and restores the correct trajectory when a valid probe is selected again.
- Actual Gauss control events and the real renderer cache method agree with a
  fresh world-geometry build at both RF quarter cycles and current extrema.
- The display-key map remains bounded to six entries, and the illustrative
  process configuration and processing state do not change.

The renderer-cache witness uses a recording CPU upload fixture. It does not run
shaders or establish physical-GPU correctness.

## Measured checkpoint

The pre-change offline application had SHA-256
`233ae9e5c847924045b3b3ac4aaa0c6d96c105b8cab657572ede875a768e604d`.
The completed display-cache candidate has SHA-256
`8fb9df155b24e806903fa1fcf1fdd771fc172a463368c901954bef2099bb8549`.
All six initial chart bitmaps were byte-identical between those two applications
in the same Chromium environment. This compares the scientific charts; the
intended Gauss zero-current world-arrow correction is separately qualified.

On Linux x86-64, Node 24.22.3 and HeadlessChrome 158.0.8127.0:

```
node tools/build-standalone.mjs --check
node --test tests/*.test.mjs
CHROME_BIN=/tmp/chromium REQUIRE_BROWSER=1 node tools/reference-cache-browser-smoke.mjs
```

The complete deterministic suite passed 235/235 tests. The browser witness passed
with no JavaScript exceptions and writes an exact-HTML-identity JSON report.
Two 48-event candidate observations had CPU-side event-time medians of 5.0 and
8.7 ms, with 95th percentiles of 25.5 and 52.6 ms. These elapsed observations
include unrelated active reference displays and browser/host scheduling. They do
not support a general frame-rate improvement claim. The reliable improvement is
the measured removal of redundant chart draws and plotting-array construction,
with unchanged numerical work and retained-versus-fresh pixel agreement.

Later integrated sources must have their own exact-source browser and CI reports.
