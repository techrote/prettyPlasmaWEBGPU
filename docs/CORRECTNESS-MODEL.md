# PLASMA-CORRECTNESS-001 — bounded illustrative process model

## Scope and limitations

The original PoC's explicit-Euler electron balance combines illustrative coefficients and a frame-rate multiplier (dt × 60), which has no defensible physical units. The replacement is a **phenomenological equilibrium-relaxation model**, not an ICP/RIE prediction. No reaction rates, physical transport coefficients, etch yields, or calibrated diagnostics are inferred. Values are scaled for visual continuity only.

- Electron density follows `n(t+dt) = n_eq + (n(t)-n_eq) exp(-dt/tau)` for finite nonnegative `dt`; `tau=0.25 s` is an explicitly chosen *visual response time*, not a measured confinement time.
- `n_eq` is a bounded heuristic derived from ICP power, gas flow, pressure and SF6/Ar admixture. O2 alone may sustain an illustrative glow, but produces **zero supported silicon-etch rate**.
- Ignition requires RF enabled, positive ICP power, positive flow and pressure. RF-off, power-off, or flow-off takes an immediate idle transition (no afterglow). Inactive derived values and species are zeroed, rather than left stale.
- Species fields are bounded illustrative density proxies in `cm^-3`; **no multiplication by 10^11** is performed before UI normalization. They are not a mass-conserving reaction network.
- Etch rate is an illustrative nonnegative silicon/SF6 proxy in nm/min. The model does not support calibrated oxide, nitride, chlorine, CHF3 or oxygen-only chemistry; incompatible recipe selections must not report fabricated rates.
- `etchDepth` and `maskRemain` are micrometres. Rate integration uses the exact integral of the exponential activity over each constant-input step, divided by 60000 to convert nm/min to µm/s. Mask loss is depth gain divided by selectivity and starts at the configured initial thickness. Processing stops at the first target-depth or mask-exhaustion boundary; a bounded bisection locates its time within the final step.
- Uniformity is a bounded *indicative percentage*, not a measurement of across-wafer uniformity or a ± percentage deviation.
- Process progression uses a separate 120 Hz accumulator, with at most 30 ticks (0.25 seconds) admitted per callback. Hidden-tab time and excess backlog are excluded and reported; rendering, view choice and quality do not enter the kernel. The artistic timeline and GPU tracer/impact history remain visual state. See [process clock contract](PROCESS-CLOCK.md) for the implemented scope and remaining state work.

## Control contract and deferred scientific work

**Operational:** ICP power, gas flow, pressure, target depth, selectivity, mask thickness, RF enable, start/stop, visual effects, camera, mask type, temperature, back-He proxy, turbulence and graphical options. **Artistic:** XenoField presets, optical overrides, cloud/gas visuals, LUT and glow. **Derived/read-only:** density, species and wafer/status readouts (all illustrative), displayed bias/ion-energy estimates. **Unsupported/reserved:** impedance matching/tune/load, pump/throttle mass balance, calibrated bias-frequency and pulse plasma kinetics, target-rate control, measured uniformity target, edge ring/center-fast/facet controls, endpoint mode beyond reaching a fixed depth, physical multi-step recipes, GPU timings without timing support and scientific yield fields. These must be explicitly labelled or disabled in the current application.

KINETICS-001 owns material-specific reaction networks and physical validation. PROFILING-001 owns GPU timing and resource accounting. STATE-001 owns deterministic authoritative time and modularisation.

## Safety and provenance

This is a graphics/educational model only; not a fabrication process-design tool or real equipment controller. Embedded third-party notices remain governed by the original bundle and must be preserved.
