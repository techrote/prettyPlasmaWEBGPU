# PLASMA-CORRECTNESS-001 — regression evidence and acceptance handover

**Disposition:** Draft/HOLD. No merge or Pages publication authorised. This checkpoint is a self-contained PoC correctness change, not scientific validation.

## Reproduced baseline defect

Source: frozen PoC `4f9b2a4e11aaf943f9c570f457cce4d3e22efe14`, blob `cd7823190e63912e6972465e9ad01e6f52a2a711`. The original electron update is explicit Euler with `dt*60`, nonlinear density losses and a hard `[1e8,5e12]` clamp.

A deterministic direct execution of the original and corrected `updatePhysics` functions (default gas/power/pressure, initial density `1e8 cm^-3`, 3 simulated seconds) produced:

| Model | 30 Hz first eight density values (cm^-3) | 60 Hz first eight | Density at 3 s |
|---|---|---|---|
| Frozen | `5e12, 1e8, 5e12, 1e8, …` | same alternating saturation | `1e8` at 30/60 Hz |
| Corrected | `1.499e10, 2.803e10, 3.943e10, …` | `7.795e9, 1.499e10, 2.173e10, …` | `1.19411031629e11` at 30/60/144 Hz |

The corrected trajectory converges monotonically, without floor/ceiling oscillation, because `-expm1(-dt / 0.25)` implements bounded relaxation by elapsed seconds. These observations are executable source-level tests, **not** calibrated measurements.

Other reproduced defects: look resolution excluded `lookPresets`; import used `selectedStack()` from the previous live state, duplicated stale preset assignments and partially tolerated unconstrained numbers; mask thickness input was inert; recipe application retained unspecified gas flows; uniformity was labelled ±% despite returning values near 100%; unsupported rate/yield/match values were displayed as fabricated numbers; inactive derived state was not fully cleared.

## Actual executable checks

- GitHub Actions workflow: `.github/workflows/correctness.yml`
- Local/CI numerical and syntax command: `node --test tests/correctness.test.mjs`
- Optional offline Chromium command: `node tools/browser-smoke.mjs` (with `REQUIRE_BROWSER=1` to fail if browser missing)
- Fixture targets: all embedded JS blocks parse, monotone discharge convergence, 30/60/144 Hz agreement, zero RF/power/flow, extinction/ignition, finite nonnegative state, supported/unsupported gas regimes, target/mask bounds, look resolution, schema round-trip, invalid imports and disabled controls.
- The browser smoke launches the HTML through `file://` with WebGPU explicitly disabled; a Canvas fallback success **does not qualify WebGPU**.
- The numerical test uses the actual `updatePhysics` function extracted from the root HTML rather than a separately maintained imitation.

At run [46334266664](https://github.com/techrote/prettyPlasmaWEBGPU/actions/runs/46334266664), both CI jobs passed on a prior source head: Node regression and offline Chromium Canvas smoke. It produced downloadable `plasma-correctness-standalone` HTML artifact. Exact final-head CI must be rechecked after the last change; **previous green is not final qualification**.

## Adversarial second pass

A separate source and adversarial-fixture pass examined extreme input, invalid arrays/enums/prototype keys, gas-composition carry-over, legacy import, stale derived values, GPU allocations and unsupported controls.

**P1 found and corrected:** numeric import validation initially admitted `turbCache=10000` and excessive ray/step budgets because these values were finite but not explicitly bounded. Strict turbulence UI bounds, trail limits and optical string whitelisting were subsequently added. Regression cases now cover oversized cache, ray and particle/trail budgets.

**Remaining limitations:** no actual Windows/TITAN RTX WebGPU qualification, no measured GPU timings, no simulation clock independent of rendering cadence, no scientifically meaningful reaction network/endpoint, no authoritative GPU wafer dose/process clock match. Browser smoke covers fallback only. Native owner checks must include exact HTML hash, browser/backend/device, default + Classic glow + Plasma aurora + Ion storm + inherited Kinetic look, quality and resolution, RF transitions, import/reopen, process endpoints and console errors.

## Integration boundary to PROFILING-001 (#3)

The branch changes only process control and visual configuration inside `plasma-chamber-webgpu.html`, plus tests, CI and documentation. It deliberately leaves `gpuTimestampWrites()`, benchmark capture, performance instrumentation and GPU resource accounting untouched. It **does** change the renderer's discharge-power guard from RF toggle alone to nonzero model electron density; the profiling branch must account for that during comparison.

Merge strategy: first inspect #3's exact head, resolve shared-HTML hunks in a dedicated integration lane, preserve #3's metrics and resource semantics, rerun both test suites and exact-head browser/real-adapter validation. Keep #2 and #3 Draft/HOLD until owner acceptance. Do not merge #2 merely because one source-level suite is green.

## Owner physical evaluation outstanding

On Windows 11 / NVIDIA TITAN RTX record: browser and build, device/adapter/backend, driver, viewport 1920×1080, test HTML/commit SHA, look and FX settings, RF and flow sequences, endpoint depths, numeric readouts, console errors and visual screenshots. Confirm standalone file execution and WebGPU hardware path, distinguish browser rAF from GPU execution. Public PoC remains untouched.
