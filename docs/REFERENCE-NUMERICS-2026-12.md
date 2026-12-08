# Reference numerical corrections — December 2026

These changes harden the independent teaching references. They do not couple
those references to the process renderer or assert calibrated reactor physics.
Existing lesson values, gallery schema, winding discretization and visual defaults
are retained.

## Reproduced defects and corrections

| Input or diagnostic | Observed before correction | Corrected behavior |
| --- | --- | --- |
| Slab with `cells=8`, `theta=.1`, `cfl=Number.MIN_VALUE` | Execution exceeded a 50 ms VM watchdog; the calculated step count was infinite. | Reject before allocation/integration when more than 100,000 steps are requested. Zero duration remains valid and does no work. |
| Population curve with zero duration and string seed | Returned a string-valued density without validation. | Validate finite numeric time and seed fields, even when no steps run. |
| Equilibrium with `k=NaN` | Returned `NaN` densities. | Validate finite coefficients consistently with the transient model. |
| Field point `[0,0]` | Returned six `NaN` field components. | Require exactly three finite coordinates. Segment endpoints use the same check. |
| Energy minimum diagnostic | Always reported zero although every computed state was positive. | Initialize from the actual initial populations/energy and track the internal accepted states. |
| Sheath with nonrepresentable length scales or boundary-field square | Published infinite thickness or degenerate numerical scales. | Reject the range before constructing a profile. |
| Unbounded trace and loop counts | Could request unlimited work. | Trace paths permit at most 4,096 steps; individual loops at most 16,384 chords. |

The slab work ceiling includes every existing UI setting: 128 cells at the
largest normalized time of 0.5 and default CFL 0.24 requires 34,134 steps.
This is a computation limit, not an additional physical approximation. No
silently shortened trajectory or reduced resolution is substituted.

## Reproduction

```sh
node --test tests/reference-numerics.test.mjs tests/plasma-reference.test.mjs
```

The targeted run passed 114 tests on Linux x86-64, Node 24.22.3. New regressions
exercise actual embedded application functions rather than duplicate model
implementations. The existing suite also requires byte-exact canonical/embedded
model parity, numerical conservation, convergence, old gallery migration, and
the original physical limits. Browser and hardware evidence belongs to the
integrated candidate; this targeted numerical result is not GPU qualification.

## Optional probe convergence instrument

The field laboratory now includes **Numerical fidelity at the selected probe**.
It computes only when **Compute probe study** is activated. Its four rows compare
the existing midpoint field, exact straight-chord integration on the same path,
and exact-chord integration after two refinements of the helical centreline
(96, 192 and 384 chords per turn). All paths retain the explicitly synthetic
return. The comparison never changes the live field method or process state.

The result distinguishes two numerical effects:

- **Chord integration difference:** midpoint versus analytic line integration
  on the identical 384-chord winding and its same return.
- **Curved-path refinement:** analytic line integration on 384, 768 and 1,536
  winding chords, each with the corresponding refined synthetic return.

No reference is called the true curved-wire solution. Vector-difference
magnitudes are displayed in tesla and V/m; relative gaps divide by the finer
result's vector magnitude and are explicitly undefined when that is zero.
Small gaps do not certify accuracy, and near-cancelling fields can have sensitive
relative gaps. A conductor-near sample remains excluded independently at every
resolution; excluded values are absent in the CSV, never invented zeros.

### Analytic straight-chord reference

For chord vector `d`, length `L`, midpoint displacement `r`, and endpoint distances
`r1` and `r2`, the geometry contributions are

```text
A_geometry = d / L * log((r1 + r2 + L) / (r1 + r2 - L))
B_geometry = (d × r) * 2(r1 + r2) /
             [r1 r2 (r1 + r2 - L) (r1 + r2 + L)].
```

The implementation uses `log1p` and a rationalized expression for `r1+r2-L`
to avoid cancellation near a long segment. These are analytic integrals of the
same vector-potential and Biot–Savart integrands already documented for the
model. They remain vacuum prescribed-current filament references, with the same
exclusion distance and physical scaling. No conductor cross-section, plasma
loading, electrostatic field or reactor calibration has been added.

Primary background: [Oregon State University, magnetic field of a straight
wire](https://books.physics.oregonstate.edu/GSF/wire.html) and [University of Texas,
Biot–Savart–Laplace law, finite straight-segment
derivation](https://web2.ph.utexas.edu/~vadim/Classes/2017f/BSL.pdf).
The implemented logarithmic expression follows by directly integrating
`dl / |r-r'|` along a finite segment; it is independently checked with composite
Simpson quadrature in the regression suite.

### Performance and state boundaries

The midpoint field remains the normal display path. A native Node experiment on
the unchanged 2,223-point atlas and 409-segment reference path measured a simple
analytic prototype at roughly 2.7 times the midpoint computation cost, so it was
not substituted globally. That experiment is a CPU comparison of the prototype,
not a frame-rate claim or measurement of the later stabilized instrument.

The instrument retains at most three fixed segment arrays and one selected-point
result. Phase, polarity, drive and length mapping do not recompute geometry.
Changing the point marks the cached report stale and disables its export until
the new point is computed; returning to the previous point can reuse the result.
Displayed magnitudes use 1 A peak and 1 MHz independent of animation. Length
mapping changes magnetic field units consistently while the inductive electric
amplitude retains its existing scale law. Results, execution timing and the open
details panel are session data; gallery schema 11 remains unchanged.

The numerical witnesses cover finite-wire analytic limits, off-axis vector
quadrature, subdivision invariance, reversed current, finite-difference curl of
the vector potential, the rationalized near-wire limit, curve refinement,
conductor exclusion, units and unchanged midpoint output. An extracted actual-UI
test additionally verifies explicit compute, phase/scale caching, unchanged
lesson settings, stale-result protection and CSV units.

Run the actual browser witness with:

```sh
REQUIRE_BROWSER=1 node tools/reference-browser-smoke.mjs
```

It exercises the buttons and range controls, captures an ordinary Canvas
fallback screenshot, checks excluded CSV cells and narrow-panel table overflow,
and writes `plasma-probe-browser.json` plus a PNG. This is separate from GPU
qualification and owner hardware acceptance.

At the complete scientific-lane checkpoint, `node --test tests/*.test.mjs`
passed **179/179** tests, including the original 2,048-mask reference-renderer
witness and all inherited suites. The initial browser attempt correctly failed
before launch with `No browser executable`. A Chromium binary was subsequently
made available from the `@sparticuz/chromium` package, and the exact scientific
checkpoint `31e819784f3b0f1eaa0bcad9f38db220fed9a289` was tested successfully:

- Linux x86-64 HeadlessChrome 158.0.8127.0, explicitly forced Canvas fallback.
- HTML SHA-256 `fb516bf64ea3f3c4d7a4f5018d15fe0bc543b07c487291733dd28289f9c4da80`.
- Actual buttons, phase/scale controls, cache reuse and stale-report guard passed.
- Four valid and four excluded exported rows retained the intended units/status.
- The four-row table fit a 352 px teaching panel without horizontal overflow.
- No JavaScript exceptions were observed; the screenshot was visually inspected.
- First explicit study took 4.9 ms of browser CPU time in that run. This single
  observation is neither a performance distribution nor a GPU timing.

The integrated candidate must retain separate exact-source browser and CI
evidence after other lane changes; this source result is not relabelled as
qualification of an untested later application.

## Imported numeric roundoff and exact grid coordinates

An adversarial import pass found an inconsistency between the existing tolerant
gallery validator and the strict numerical kernels. Values such as
`rate=-1e-10`, `collision=-1e-10`, `slabTheta=-1e-10` and `energySeed=-1e-10`
passed the documented control bounds because they were within the floating-point
tolerance, then threw when their model executed. Likewise,
`probeU=30.0000000001` passed validation but did not match the exact 15-unit sample
grid, causing the probe to be falsely reported as conductor-excluded.

Accepted reference numbers now return the canonical value on their already
declared control grid. Values genuinely outside the range or off the grid remain
rejected. The input object is never changed, gallery schema 11 is preserved, and
all unperturbed built-in values still round-trip exactly. Session recovery uses
the same physical-reference validator and receives the same correction.

Regression coverage exercises every numerical control at both tolerated bounds,
rejects actual out-of-range and off-grid values atomically, imports all 22 lessons
with small arithmetic noise, and renders the four previously failing models.
The actual Chromium Canvas witness additionally imports that gallery through the
real file input, navigates those lesson routes, confirms canonical zero values
and a valid selected probe, and observes no JavaScript exceptions. This is import
and reference-rendering evidence, separate from physical GPU acceptance.

## Relative Gauss arrows at zero current

The world-overlay dependency review reproduced a mismatch between its
scale-independent cache key and an absolute arrow threshold. With an RF phase
of 90 degrees and box half widths of 15 scene units, changing the length mapping
from 0.5 to 1 mm/unit changed a freshly built overlay from no face arrows to six
full-size arrows. The retained GPU geometry did not update because its key was
unchanged. The tiny floating-point remainder of `cos(π/2)` was being normalized
into a prominent direction indicator at a nominal zero of the field.

Relative Gauss arrows now use the existing field-glyph near-zero convention:
they are suppressed when the prescribed current amplitude is within `1e-8` of
its peak. For visible arrows, the normalized face weights are computed directly
from the geometry integrals and the current sign. Physical length mapping thus
cannot change their relative lengths, directions or visibility. The numerical
fluxes, exported values, face-integral witnesses and process state are unchanged.

Regression coverage compares RF, DC and off modes at five cardinal phases and
three physical scales, checks identical geometry across scale changes, and checks
that reversing current reverses each face arrow while preserving the box. An
actual Chromium control-event witness executes the real renderer cache method
with a recording CPU upload fixture: both cached and fresh quarter-cycle states
have zero arrows, while the current extremum has six. This is host/cache and
browser evidence, not a shader or physical-GPU measurement.

## Sheath output and first-integral resolution guards

A subsequent pure-kernel audit reproduced failures outside the permitted
UI/import controls. These are numerical range limits, not new restrictions on
the physical sheath assumptions:

| Accepted API input | Prior result | Current result |
| --- | --- | --- |
| `M=1, edgeField=1e-12, drop=1e-6` | A cancellation error in the first integral contaminated the width with NaN from the second nonzero sample. | Explicitly reports that the first-integral scale is numerically unresolved. |
| `ns=1e308, Te=1` | Debye length and sound speed remained finite, but both wall fluxes overflowed. | Rejects the nonrepresentable wall flux before building a profile. |
| `ns=1e-200, Te=1e-300` | Finite Debye length and sound speed but underflow to zero for strictly positive wall fluxes. | Reports the wall-flux numerical range limit. |
| `ns=1e-300, edgeField=1e-160, drop=1` | Normalized width and Debye length were individually finite; their product was infinite. | Rejects the nonrepresentable dimensional width. |
| A positive potential interval or width too small to represent | Returned a degenerate zero-width profile. | Reports integration-range exhaustion. |

For the sonic case, the independent small-potential expansion is
`E² = edgeField² + (2/3)ψ³ − (7/6)ψ⁴ + O(ψ⁵)`.
At `ψ = 2e-6/256`, 70-digit Decimal evaluation gives
`E² = 1.317891434455911368907739122530789e-24`, strictly positive and between
the retained asymptotic bounds. The failure therefore must not be described as
an invalid physical state. The guard compares the computed first integral
against a conservative floating-point cancellation scale; it does not clamp a
negative root, replace NaN with zero, or claim a resolved profile in this regime.
It is a rejection criterion, not a new accuracy certificate for accepted cases.

The permitted UI edge field is at least 0.025, so its square alone is many
orders of magnitude above this cancellation threshold. The existing expression
and arithmetic order are retained for resolved cases. A 216-case matrix spanning
Mach number, electron temperature, density, edge field, floating wall and imposed
wall-drop settings produced byte-identical complete serialized results relative
to `9cd091e`: 257 profile rows per case, combined SHA-256
`c4a653ce10b17bf234d1bec9596d7aed008f23ede8db6875783dec09cd78a37c`.
No UI bound, default, persisted schema or physical equation changed.

The targeted numerical run passed 126 tests, including the independent Poisson
initial-value integration, dimensional relations and the new cancellation,
overflow and underflow regressions. The generated artifact for this check is
736,807 bytes, SHA-256
`77a3a258c9eb3ffa14bc774222e06e866c3af4bf07dad617490b6ad49661df41`.

## Public reference APIs beyond the UI domain

Finite JavaScript inputs do not guarantee that intermediate products, inverse
powers or dimensional outputs are representable. A separate audit found cases
that silently returned a zero, NaN or infinity outside the displayed controls.
The corrections preserve ordinary arithmetic and use explicit numerical-range
failures where the existing formula cannot resolve a result.

| API / reproduced input | Correction and numerical contract |
| --- | --- |
| Segment endpoints `[1e308,0,0]`, `[1e308,1,0]` | The midpoint used to overflow. Only overflowing coordinate sums use `a/2+b/2`; ordinary midpoint values are unchanged. Translated local fields and axial symmetry zeros match the unshifted fixture. |
| Midpoint field at distance `1e110` or `1e200`; exact chord at `1e100` | Exclusion squares must be positive and finite; inverse-distance coefficients must remain representable. A vanished coefficient cannot silently erase a representable field contribution. Nonfinite sums are rejected. |
| Dimensional field or integral at an extreme length mapping | Published components, face areas and integral values must be finite. Underflow of nonzero field/induction products is reported as numerical range exhaustion. Exact off/DC and zero geometry factors retain their zero values in resolved outputs. |
| Heating of a finite `1e200` field at zero collision frequency | The collisionless result is exactly zero before squaring the field. A truly zero field likewise has zero absorption at every finite collision frequency. |
| Heating with collision `1e308` or field `1e-150` | Nonzero unresolved prefactors, squares and final powers are rejected. These cases have independently calculable positive small results; the old zero was not a valid collisionless state. |
| Probe-derived heating outside numerical representation | Retains the existing `outside` status, with empty heating/raw-power values, instead of publishing NaN or infinity or running the energy model. Ordinary finite over-domain power still retains its raw value. The one-way input depends on the vector potential and RF derivative amplitude; an unrelated dimensional B range cannot change its length-scale independence. Invalid parameter types/signs still raise input errors. |
| Axial-loop helper with degenerate geometry or overflowing radius powers | Validates radius, position and current. Zero current is exactly zero; unresolved nonzero fields raise a numerical-range error. |
| Population total above the representable sum | Fails explicitly. A zero-time update remains the exact finite input state without evaluating unnecessary products. |
| Neutral relaxation `dt=tauG=1e308`, or equilibrium `k=2e110, loss=1e110, tauG=1e200` | Compact reordered arithmetic avoids overflowing `2*tauG` and the equilibrium denominator. The independent results are `1−exp(−1)` neutral fill and `5e-311` charged equilibrium. No changed integration method. |
| Slab loss `D=1e300, L=1e200` | If the original square cannot represent the rate, the equivalent `(π*sqrt(D)/L)²` is tried. It recovers `π²*1e-100`; an unrepresentable final rate still fails explicitly. |

These are implementation range conditions, not plasma validity boundaries or a
claim that every finite input has a resolved solution. The existing UI bounds,
model constants, physical assumptions and schemas are unchanged. The guards do
not constitute a general rounding-error estimate for accepted API inputs.
The finite-wire witness independently expects `B=2e-200` and `A=2e-100` at its
large-distance test point, so a spurious zero cannot satisfy the regression.
Conductor exclusion remains a distinct null result.

The rare coefficient-range path preserves a provable axis-aligned magnetic
zero if its vector potential remains resolved. It does not infer exact zero
from an already-underflowed cross product. A regression uses a transverse
coordinate of `Number.MIN_VALUE` with a microscopic finite chord: its scaled
analytic magnetic field is approximately `1e-26`, so returning zero would be
wrong even though the direct cross product underflows. That case reports the
unresolved numerical range. Other ambiguous near-axis cases likewise fail
explicitly instead of selecting an arbitrary precision or substitute model.

`tests/reference-api-ranges.test.mjs` adds eleven focused numerical witnesses.
The developer comparison tool runs complete results against an explicit Git
baseline, including signed zeros, and records only the count and hash:

```
node --test tests/reference-api-ranges.test.mjs
node tools/reference-api-qualification.mjs a99c5e4 /tmp/plasma-reference-api-qualification.json
```

At the final checkpoint, all 23,005 ordinary UI/model comparisons matched
`a99c5e4` exactly. The combined result hash is
`0d2199fde00099f285850a46d021d0a02dac91195317963e24b3d0a4db58a738`.
The matrix includes 36 real section caches, both polarities, cardinal phases,
RF/DC/off, physical length mappings, collisions, population curves/equilibria,
box/disk outputs and slab loss rates. No generated matrix is committed.

Hot-path qualification uses the application's actual 247-point
`referenceSamples` cache-miss function. After 80 warm-up builds per version,
180 interleaved builds on Node 24.22.3 / Linux x64 had median times of 1.450 ms
before and 1.522 ms after, a 0.071 ms / 4.9% difference on this shared host.
An initial per-segment throwing check was replaced with one accumulated
zero-coefficient flag; output validation occurs after the sum. No per-segment
allocation was added. These are CPU cache-build timings, not display FPS or
hardware GPU measurements.

The complete deterministic suite passed 309/309. Chromium 158.0.8127.0 in
forced Canvas mode also passed twelve native reference CSV downloads, including
current parameters/units, excluded probe handling, cache reuse and unchanged
process state. This is offline browser evidence, not WebGPU or hardware
qualification.

Qualified artifact: 742,035 bytes, SHA-256
`143400202b634d12cbd989b070d1990825500a225b6cb0e00f09153b69a8319a`.


## Known magnetic zeros at an unrepresentable length coefficient

A follow-up isolates an exact zero from an unused scaling coefficient. For an
axial filament sample with `g.B=[0,0,0]`, a positive length mapping as small as
`Number.MIN_VALUE` overflows the coefficient `μ₀I/(4πs)`, although the magnetic
field remains exactly zero and the electric field remains independent of `s`.
The dimensional mapping now substitutes only the sign of that coefficient when
the entire supplied magnetic vector is exactly zero. This computes the signed
zero limit before multiplication; it does not replace an arbitrary NaN result.
Any nonzero magnetic component still uses the existing numerical-range guard.

The regression covers both signed-zero vectors, RF/DC/off, both polarities and
four phases (48 exact full-output comparisons), plus actual midpoint and exact
chord axial samples. A microscopic transverse geometry whose intermediate cross
product underflows still fails explicitly before dimensional conversion. The
ordinary finite path is unchanged, with all 23,005 complete comparison results
identical to `b71bee5` and the same combined hash
`0d2199fde00099f285850a46d021d0a02dac91195317963e24b3d0a4db58a738`.

The targeted numerical suite passed 138/138; the complete deterministic suite
passed 323/323. Source parity and diff checks passed.

This follow-up artifact is 749,345 bytes, SHA-256
`e7ed88a6cbb86f803e0f91b0ed29e54954e1c9c39265d1c9e8ec9ba1de363adc`.
The prior native browser checkpoint remains separately identified above.

## Reference diagnostic output preflight

The optional API comparison and the probe, cache, phase and CSV-export browser
witnesses validate their report destinations before Git lookup, numerical work
or browser discovery. Each protects its actual HTML input, running tool and
local helper modules. Screenshot destinations are checked at the same time;
the export witness also enumerates and checks all twelve retained CSV paths
and its artifact-directory destination before launching a browser.

The shared path guard rejects direct equality, aliases through a symlinked
parent, file symlinks and hard links to those inputs. Distinct new output
directories remain valid. This preflight prevents accidental overwriting of
loaded diagnostic inputs; it is not an operating-system lock against another
process changing paths during a run.

Nine lightweight entrypoint regressions passed using only disposable copies,
including all sixteen derived screenshot/CSV destinations. Browser/Git
discovery is deliberately unavailable in these fixtures, proving rejection
occurs before either can execute. A valid nested destination reaches that
discovery boundary without creating files. No application or numerical source
was changed, and the earlier numerical and native-browser evidence retains its
original harness identities.

```bash
node --test tests/reference-diagnostic-preflight.test.mjs
```

## Population feed cancellation at short normalized intervals

A further public-API check reproduced a lost neutral feed increment. Starting
from `g=0, p=0`, the exact feed-only solution is
`g(dt)=1-exp(-dt/tauG)`. With `dt=1e-9` and `tauG=1e9`, that result is `1e-18`,
which binary64 can represent. The former pair of half-step expressions
`1-exp(-dt/(2*tauG))` each rounded to zero. Neighboring small nonzero increments
were also affected: at `dt/tauG=3e-16`, the complete step returned
`2.220446049250313e-16`, about 26% below the analytic value.

The feed subflow now obtains its increment from `-expm1(-dt/(2*tauG))` when
the ordinary subtraction is smaller than `sqrt(Number.EPSILON)`. This handles
the surrounding cancellation regime, including the exact rounded-zero case.
Above that numerical threshold, the existing operations and their order remain
unchanged. The multiplication by the feed survival factor, paired-particle
loss and conservative ionization subflow are unchanged. The threshold selects
floating-point arithmetic; it does not define a new physical regime.

The independent oracle expands the complete-interval feed response as
`x*(1-x*(1/2-x*(1/6-x/24)))`, where `x=dt/tauG`, rather than repeating the
kernel's exponential half steps. Its omitted absolute term is below `6.5e-39`
for the tested `x<=6e-8`. Thirteen cancellation-scale cases from `1e-300` to
`2.5e-8` had a maximum complete-step relative error of
`2.220446049250313e-16`; the former maximum was 1 (complete loss). Dividing
each of those intervals into 1, 2, 4, 16 and 64 calls gave 65 comparisons, with
maximum relative error `7.993605777301127e-15`. Additional tests cover the
transition to ordinary arithmetic, existing neutrals, independent particle
wall loss, exact zero seed and unchanged zero-duration state.

```bash
node --test tests/reference-population-cancellation.test.mjs tests/reference-api-ranges.test.mjs tests/reference-numerics.test.mjs tests/plasma-reference.test.mjs
node tools/reference-api-qualification.mjs 1713a36 /tmp/plasma-population-cancellation-parity.json
```

The targeted suite passed 140 tests. All 23,005 ordinary-domain comparison
results remain exactly equal to baseline `1713a36`, including signed zeros;
the combined result hash remains
`0d2199fde00099f285850a46d021d0a02dac91195317963e24b3d0a4db58a738`.
The generated artifact is 751,757 bytes, SHA-256
`6f86db9edcf503efdaaf5cd17a239f4fd78355eb1154d0ff87f1be3ebe5e13c0`.
These arithmetic checks do not extend the model's physical validity or qualify
subnormal half-step resolution. Earlier native browser evidence remains tied
to its original HTML; this source correction requires its own integrated gate.

## Remaining pure-API limits outside qualified controls

A read-only audit after the feed correction identified two additional numerical
regimes that are not reached by the application's controls or validated saved
lessons. They remain limitations of direct pure-kernel calls, rather than
resolved cases or evidence of additional supported range. The model source is
unchanged by this note.

**Extreme population ratios.** The conservative ionization subflow uses
`rem=g*exp(-k*(g+p)*dt)` and ratios to distribute the total population. A very
large finite neutral density can make an intermediate ratio or exponential
underflow even when its eventual population is representable:

| Direct `populationStep` call | Observed result | Independent finite-scale expectation |
| --- | --- | --- |
| `{g:1e308,p:1e-300}`, `dt=.1`, `{k:1e-308,loss:1,tauG:2}` | `p=0` | Approximately `9.9753e-301`; the intermediate `p/(p+rem)` underflows. |
| `{g:1e308,p:1}`, `dt=7.5e-306`, `{k:1,loss:1,tauG:2}` | `g=1.875e-306` | Approximately `1.9017e290`; `exp(-750)` underflows before multiplication by the large neutral density. |

For an independent check, apply the feed/wall half steps first, then write the
ionization ratio as `r=log(g)-log(p)-k*(g+p)*dt`. Evaluate
`logDen=max(0,r)+log1p(exp(-abs(r)))`; the exact ionization subflow has
`p_next=exp(log(g+p)-logDen)` and
`g_next=exp(log(g+p)+r-logDen)`. Finish the remaining feed/wall half steps.
This log-domain calculation is an audit oracle only; it has not been substituted
for the production solver or qualified as a general alternate solver. The
rounded values above establish that the erased populations can be finite,
without claiming the last printed digits are exact.

The UI population trajectory starts with `g=1` and a charged seed in `[0,.2]`,
uses `k` in `[0,4]`, paired loss in `[.25,2]`, fixed `tauG=2`, and default
`dt=.025` over normalized duration 20. Validated imports enforce those same
control domains. None permits the extreme starting density or coefficients in
the table. The existing conservation, positivity, refinement and ordinary-case
parity evidence concerns those qualified ranges and the specifically listed
additional API witnesses; it does not guarantee all finite density ratios.

**Durations below the trajectory loop tolerances.** The public curve functions
accept some positive durations smaller than their existing loop termination
tolerances. For example, `populationCurve({k:1,loss:1,tauG:2},
{duration:1e-13,dt:1e-15})` and `energyCurve({}, {duration:1e-11})` each return
only the initial `t=0` row. They do not return a row at the requested positive
endpoint. This is separate from the valid exact-zero-duration case.

The UI computes full duration-20 trajectories; its selected population and
energy times use .1-wide control steps. Neither those controls nor imports
request the tiny durations above. Direct callers should not interpret a
returned initial-only curve as a resolved positive interval. Extending this
range would require an explicit minimum-duration rejection or a separately
verified endpoint rule, rather than treating these results as complete.

Minimal reproduction uses the actual canonical model and does no browser work:

```js
import fs from 'node:fs';
const source=fs.readFileSync('models/plasma-reference.js','utf8');
const P=new Function(source+'\nreturn createPlasmaReference({tube:1},()=>{});')();
console.log(P.populationStep({g:1e308,p:1e-300},.1,{k:1e-308,loss:1,tauG:2}));
console.log(P.populationStep({g:1e308,p:1},7.5e-306,{k:1,loss:1,tauG:2}));
console.log(P.populationCurve({k:1,loss:1,tauG:2},{duration:1e-13,dt:1e-15}).map(row=>row.t));
console.log(P.energyCurve({}, {duration:1e-11}).rows.map(row=>row.t));
```

These observations apply to canonical model SHA-256
`c17797aff6ffa5c4884e79c26c7c86c9d7667f3efbf4bed68751403b56c69f9a`,
included in integrated source `110006f5ebab4e781e93bdcb0a7eaf7741756607`.
They are not a rerun of any historical numerical, browser or hardware gate.
