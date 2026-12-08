# Scientific reference CSV exports

Each independent population, diffusion, sheath and electron-energy instrument now has an explicit CSV export button below its numerical readout. Open the instrument from the Teaching navigator, choose its parameters, and export its computed data. The files contain the full cached trajectory or current spatial profile, together with model identifiers, limitations, input coefficients and units in the column names.

These exports describe the independent teaching equations documented in [the reference physics audit](REFERENCE-PHYSICS-AUDIT-2026-12.md). They are separate from [illustrative laboratory process history](PROCESS-HISTORY.md). Exporting does not run a process, advance its clock, rebuild a numerical model or change the lesson. The CSV files are analysis tables rather than project or gallery import formats.

## What each file contains

| File | Samples | Quantities and meaning |
| --- | --- | --- |
| `plasma-reference-population.csv` | 801 time samples | Neutral, electron and ion densities divided by arbitrary `n_ref`; paired production/loss and neutral feed per normalized time. Includes the rate, loss, reservoir relaxation and seed settings. |
| `plasma-reference-slab.csv` | 48 finite-volume cells | Initial, numerical and analytical cell-average densities divided by `n_ref`; normalized cell bounds and centres, physical centre coordinates, current diffusion time, width, prescribed D and inventory ledger. |
| `plasma-reference-sheath.csv` | 257 profile samples | Distance in Debye lengths and metres; normalized potential, potential relative to the edge in V; normalized and physical ion/electron densities; charge density, velocity, electric field and ion kinetic energy. Includes independent edge parameters and floating/prescribed wall conditions. |
| `plasma-reference-energy.csv` | 201 time samples | Neutral/pair density, electron energy and temperature, effective rate coefficient, production/loss, instantaneous energy rates, integrated particle/energy transfers and both balance residuals. Includes all energy coefficients and the actual manual or probe heating input. |

Population and energy exports retain the entire displayed 0–20 normalized-time curve. `selected_time_tau` identifies the current readout cursor; it does not truncate the exported curve. Diffusion exports the current profile, not a new time sweep. It exports actual cell averages with their intervals, without adding the plot's illustrative zero-density boundary vertices. Sheath samples follow the existing potential-increment quadrature, so physical distance is not uniformly spaced.

The rectangular tables repeat model parameters on every sample row. This allows ordinary CSV readers to filter or concatenate results while retaining the inputs for each row. `reference_model` identifies the teaching equation and table generation (`/1`); it does not claim a measurement standard or physical calibration. `limitations` states the applicable model boundary in the file itself.

## Normalized quantities and physical units

`n_over_nref` values are dimensionless density ratios. No physical value of `n_ref` is supplied by the population, slab or energy model, so those columns must not be interpreted as cm⁻³ or m⁻³. A pair density means equal electron and ion density within the imposed quasineutral closure. Energy columns expressed as `eV_per_reference_particle` are the electron energy per reference-density particle: `U = 1.5 p Te`. They are not total reactor energies.

Manual energy mode leaves `illustrative_seconds_per_tau`, `illustrative_time_s` and all probe-only fields empty. It supplies normalized time and the explicitly chosen heating coefficient. Probe mode records the one-way field sample, collision frequency, drive mode, reference current/frequency and length mapping. It also records the existing illustrative conversion of 100 μs per normalized time unit. For example, τ=10 maps to 0.001 illustrative seconds. This conversion does not calibrate the loss, cooling or idealized ionization coefficients.

The probe is a prescribed-current, unmagnetized Drude reference. Its cycle-average input is independent of RF phase and polarity. DC/off and zero collision frequency give zero induction heating in the existing model. An excluded or out-of-domain probe disables energy export, even if a previous valid energy trajectory remains cached for reuse.

An undefined electron temperature, including every sample of a zero-seed energy trajectory, is an empty cell. It is never changed to a numeric zero or emitted as `NaN`. Empty manual-time cells likewise mean that no physical time scale was assigned. Numeric samples use the model's full JavaScript numeric representation; additional printed digits are not additional physical accuracy.

Sheath density columns explicitly use `per_m3`; the separate laboratory process uses cm⁻³. Sheath potential is relative to its edge, with positive distance toward the wall. The reported electric field is positive in that direction for a negative wall. Diffusion's `illustrative_time_s` is the conversion `θ L²/D` of the current prescribed width and diffusivity; its density remains normalized.

## Current data and export feedback

Each export checks the current numerical cache key before writing a file. Coefficient changes cannot relabel an old trajectory. Physical width or density-scale conversions use the current controls where the normalized solution is reusable. Energy export independently checks current probe geometry, exclusion status and heating before accepting its cached curve. A disabled instrument cannot export a retained hidden result.

The button's confirmation reports the number of reference samples prepared and that a CSV download was requested. It does not claim that the browser saved the file. The confirmation remains visible during phase playback and unrelated presentation changes. Changing the relevant exported parameters or disabling the instrument clears that confirmation. CSV generation is performed only for an explicit export; ordinary animation does not construct or retain CSV strings.

## Qualification checkpoint — 8 December 2026

The candidate generated HTML is 727,993 bytes with SHA-256 `dd4fc6910d07d2efca183c24e5503d644f1d3b63e64079f456b3fb1d2332f694`. At this exact source:

- `node --test tests/*.test.mjs` passed **268/268** tests, including nine dedicated export tests in `tests/reference-exports.test.mjs`.
- `node tools/build-standalone.mjs --check` passed for all 21 canonical source files.
- `CHROME_BIN=/tmp/chromium REQUIRE_BROWSER=1 node tools/reference-exports-browser-smoke.mjs /tmp/plasma-reference-exports-browser.json` passed in Chromium 158.0.8127.0 with forced Canvas fallback.

The browser witness activates each focused export button with native Enter events, permits normal browser downloads into an isolated temporary directory, then reads and parses the actual files. It does not substitute the generated Blob text for download evidence. Twelve downloads cover changed population coefficients, zero population seed, rescaled diffusion, prescribed/floating sheath, manual/zero-seed/probe energy, changed phase/scale, drive off and restored probe validity. The checked files contain 48–801 samples and range from 19,798 to 208,311 bytes.

The witness compares downloaded values with current controls and plotted cache values, verifies that the handler leaves process/lesson state and numerical cache identities unchanged, and checks that an excluded probe cannot create a download through either the disabled button or its handler. It also verifies that confirmation survives actual phase playback and that export controls fit at 1440- and 720-pixel browser widths. No JavaScript exceptions were observed. The JSON report records source identity, browser version, file hashes, byte counts and sample counts; downloaded evidence tables are retained in its `.files` directory and a screenshot is written alongside it.

The pure tests additionally inject an out-of-range probe result, reject nonfinite cached data, check CSV quoting and nullable cells with an independent reader, and verify stale-key refusal before a new render. No renderer, shader, default, numerical equation, state schema or process-authority change is part of this feature. Browser file handling was tested in the stated Chromium environment; GPU/hardware and other-browser qualification are separate gates for integrated candidates.
