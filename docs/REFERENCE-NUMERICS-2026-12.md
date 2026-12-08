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
