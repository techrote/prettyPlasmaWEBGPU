# Illustrative process history

Open **Process control → Run history → Record history** to observe a run. The
chart shows electron-density and etch-depth proxies on separate, labeled scales.
CSV export includes the recorded inputs, gas flows, process state and units in
the column names. Computed quantities are explicitly labeled `proxy` in the CSV.

Recording is off initially. It stores the latest 2,048 observations in this tab,
with a visible count of older rows replaced by the bounded ring. Ordinary
observations occur every 0.5 admitted simulation seconds; control and endpoint
markers can add rows between them. A long admitted step records its actual end
state once, without interpolating or inventing intermediate observations.

## Time and event semantics

`admitted_simulation_s` is the sum of actual kernel intervals since page load.
Hidden time, discarded backlog and intervals discarded by clock reset are not
recorded as simulated time. `process_elapsed_s` is the existing process timer;
it advances only while processing and resets with the wafer or an imported
project. It is therefore a separate quantity, not the history's time axis.

Start, stop, RF, recipe/input/preset changes, reset, import, endpoints and page
visibility have explicit event names. Marker rows observe state at the control
boundary. Computed outputs in an input-change marker remain the latest completed
kernel outputs; the following kernel step applies the new inputs. This avoids
changing the simulation merely to obtain a diagnostic observation. Capturing,
pausing, exporting or clearing history never advances the kernel or mutates the
wafer. The chart starts a new line after reset/import and across a recording gap.
An endpoint marker is timestamped at the end of the kernel observation. Its
`process_elapsed_s` retains the independently located sub-tick stop time; these
two time columns need not be equal at an endpoint.

Hash-linked looks that change RF also record the settled `rf-on` or `rf-off`
boundary. A look/view change with the same RF state adds no RF marker. Startup
links leave the recorder off until it is explicitly enabled.

Clearing history preserves the process and recording choice. Pausing history
preserves its rows and lets the process continue. If recording resumes, its time
axis includes the intervening admitted process time, with explicit stop/start
markers. Invalid observations are rejected and reported rather than exported as
finite-looking values.

## Persistence and scope

Export before closing or reloading the page. History is separate from laboratory
project files and teaching-session recovery; it is not a complete replay or
checkpoint format. The CSV contains observations and control markers, not every
120 Hz kernel state. Imported projects can restore a process state without its
prior history, and the import marker makes that discontinuity explicit.

These are the existing illustrative process quantities documented in
[CORRECTNESS-MODEL.md](CORRECTNESS-MODEL.md). The observer adds no reaction rates,
physical calibration, wafer-map authority or inferred measurement. Plasma
density is in cm⁻³, temperature/ion energy in eV, bias in V, etch rate in nm/min,
depth/mask in µm, gas flow in sccm, power in W and pressure in mTorr.
Electrode temperature is in °C and backside helium pressure in Torr; both are
recorded because they affect the existing illustrative etch-rate expression.

The pure implementation lives in `models/process-history.js`, with an independent
UI bridge. Tests exercise ring wrap, pauses, resets, invalid data, CSV units and
field detachment. Browser witnesses exercise actual control events, plotting,
downloads, hidden time and the non-mutating observation contract.

Run the actual-browser witness with:

```bash
CHROME_BIN=/path/to/chromium REQUIRE_BROWSER=1 node tools/process-history-browser-smoke.mjs
```

It uses controlled animation callbacks and event timestamps to compare the
observer with the actual process clock. It exercises recording gaps, reset and
real project-file import, input/recipe/preset changes, endpoints, synthetic page
visibility and bounded overload admission. Export is activated by native Enter
input; the completed browser download is compared with the real CSV Blob and
checked for units, finite numeric columns and boolean values. Recording,
pausing, clearing and exporting are checked against unchanged process and
clock snapshots. Chart descriptions, empty-history cleanup and a 320-pixel
layout are also covered. Evidence is written to
`plasma-process-history-browser.json` and a chart PNG. This is a deterministic
Canvas workflow witness, not a performance or physical-GPU benchmark.

An optional [six-hour arithmetic audit](PROCESS-LONG-NUMERICS-2026-12.md) checks
integer-count time, event intervals, bounded history/CSV output and analytical
endpoint times with the actual kernel. It is a fast-forward numerical check,
separate from a continuous native browser stability run:

```bash
node tools/process-history-long-check.mjs /tmp/plasma-process-long-check.json
```
