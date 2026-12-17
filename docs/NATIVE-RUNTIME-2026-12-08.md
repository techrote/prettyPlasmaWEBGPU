# Native runtime investigation — 8 December 2026

## Latest trial: the full native hour passed

The final frozen candidate **passed 3,600.003 seconds of software-WebGPU
measurement**, including final renderer teardown and the runtime-exception audit
after the awaited browser close. The runner exited with code 0. This is native
browser/API stability evidence at the stated workload; the admitted process
simulation time is smaller, as the clock accounting below shows.

The trial started at **05:07:54.590 UTC**; its measurement phase ended at
**06:08:01.696 UTC**, and the final post-close log was written at
**06:08:01.847 UTC**. Process completion was observed at 06:08:11 UTC before
releasing the coordinated quiet window. Browser startup precedes the steady-state
measurement timer. The browser was `HeadlessChrome/158.0.8127.0` with SwiftShader,
Linux x64 and Node v24.22.3.

| Final native witness | Observed result |
| --- | --- |
| Requested / measured duration | 3,600 s / 3600.002687 s |
| Retained samples / scheduled actions | 685 / 240; every action index 0–239 present |
| Complete control cycles / explicit owner restarts | 20 / 20 |
| Prior owner ledgers after teardown | All 20: zero live allocations and zero bytes |
| Final owner ledger | Zero live allocations and zero bytes; 120 created / 120 explicitly destroyed |
| Maximum sampled queue / binding cache | 1 / 49 entries, within the 128-entry cache limit |
| Reference playback observations | Last-sampled paint count 7,549; 76 distinct sampled phases; maximum one geometry-grid build |
| Reference actions preserving laboratory state | 80 checked actions |
| Runtime exceptions after close | None |
| Teardown, diagnostics or browser-close errors | None |
| Exposed `oom_kill` counter | 32 before launch and before close; delta 0 |

The complete earlier failed 45-minute request and passing 15-minute comparison
remain below and in their original archives. This later pass neither changes
those outcomes nor identifies the earlier termination's cause. Physical GPU
performance and owner visual acceptance remain separate gates.

### Workload and sampling scope

The frozen harness requested a 640×360 viewport in a 900×700 browser window.
Every retained chamber presentation-output size was **640×360**. That output
field reports the existing chamber target even during 2D actions; it is not an
independent size probe of every visible canvas. Controls cycled through 2D/3D,
low/medium quality, 1,000/4,000 requested particles, `Chamber spectrum` and
`Classic glow`, effects on/off, RF/process actions, twenty renderer restarts,
and actual 2D RF-reference playback. The source, action log and exact effective
measurements are preserved in full.

Detailed counters were enabled and timestamps were disabled throughout this
trial: zero timestamp ring slots were allocated. The hour does not qualify
sustained query readbacks, PNG capture, high-resolution/default hardware
throughput, or acceptance of the changed Canvas raster appearance. Separate
witnesses cover those features within their own documented environments.

### Native time and admitted process time

The last retained CPU snapshot was taken at **3597.765335 elapsed
seconds**, before the final wait and cleanup. The first snapshot was at
0.029930 seconds and already included startup CPU time.
The sampled interval between them was **3597.735405 seconds**.
Only the difference column subtracts that first snapshot. Final teardown records
allocation ledgers; it did not obtain a fresh CPU-state snapshot after close.

| Clock observation | First sampled total | Last sampled total | Sampled-interval difference |
| --- | ---: | ---: | ---: |
| Admitted model time (s) | 6.655100 | 2204.630500 | 2197.975400 |
| Discarded over-budget time (s) | 0.183300 | 1399.400400 | 1399.217100 |
| Suspended time (s) | 0.000000 | 0.000000 | 0.000000 |
| Pending fraction (s) | 0.000000 | 0.000200 | 0.000200 |
| Process time (s) | 0.000000 | 2197.973500 | 2197.973500 |
| Invalid timestamps | 0 | 0 | 0 |

The software workload reached the bounded catch-up policy repeatedly: overload
count increased from 1 to 3396. The clock uses 1/120-second fixed steps,
at most 30 catch-up steps per callback, plus the separately bounded control
boundary step. It deliberately discards excess elapsed time. Thus the native
hour is **not an admitted hour of process simulation**, nor a throughput result.
External timer samples and the latest browser callback occur at different
instants; their totals are not an exact shared-clock conservation measurement.
See [the clock contract](PROCESS-CLOCK.md) for that policy.

### Memory observations

| Observation (MiB) | First retained sample | Last retained sample | Sampled maximum |
| --- | ---: | ---: | ---: |
| GPU-process RSS | 213.04 | 172.41 | 775.05 |
| Renderer-process RSS | 168.12 | 105.17 | 183.79 |
| JavaScript heap used | 24.49 | 5.05 | 30.48 |
| Tracked descriptor payload | 8.24 | 15.44 | 15.48 |

The exposed GPU-process `VmHWM` reached **795.14 MiB**, above the
775.05 MiB sampling peak. Renderer-process `VmHWM` reached
186.14 MiB. Each role retained one observed native PID across the twenty
application-device restarts. The maximum recorded session descriptor peak was
**19.78 MiB**, including transition overlap; maximum recorded retirement peak
was 10.21 MiB. These are distinct measurements: descriptor payload and process
RSS/high water are not driver VRAM, and adding process RSS repeats some shared
pages. The observer's PID namespace cannot inventory the whole host.

Exposed available memory ranged from 2.13 to
3.66 GiB despite the declared project quiet window. The unchanged OOM counter
and successful trial do not identify a kernel victim or diagnose the earlier
crash. No target-crash event or native `exit_code=9` text was recorded in this
trial. Native diagnostics intentionally retain the last 12,000 stderr characters
and 32 lifecycle events; runtime exceptions are separately audited after close.

### Comparison across the three retained trials

![GPU-process resident memory and exposed host available memory across the failed 45-minute request, passing 15-minute comparison and passing final hour](NATIVE-RUNTIME-MEMORY-2026-12-08.png)

The figure uses common time and memory axes, ends each trace at its last retained
sample and does not extrapolate missing coverage. The first two trials use the
same earlier HTML; the final hour uses the separately identified final HTML and
revised diagnostic harness. These observations do not establish the prior crash
cause. All plotted observations are available in the three archived raw reports.

### Comparison at matching control phases

The table compares medians from the first three complete cycles (0–2) with the
last three (17–19), classifying each sample by its latest recorded control action.
The complete JSON also retains sample counts, minima/maxima and every cycle.
These are observations within one trial, not a controlled throughput experiment
or a statistical proof of general stability.

| Control phase | Early GPU RSS median (MiB) | Late GPU RSS median (MiB) | Early renderer RSS median (MiB) | Late renderer RSS median (MiB) |
| --- | ---: | ---: | ---: | ---: |
| 0 · Lab 2D, low | 201.16 | 181.44 | 139.87 | 103.11 |
| 1 · Lab 3D, low | 205.23 | 180.59 | 139.69 | 103.17 |
| 2 · Chamber spectrum effects | 200.96 | 178.64 | 136.16 | 102.25 |
| 3 · Classic glow effects | 205.41 | 180.71 | 137.56 | 102.11 |
| 4 · Lab 2D, medium | 209.07 | 189.81 | 138.00 | 102.38 |
| 5 · Lab 3D, medium | 214.33 | 189.69 | 134.98 | 101.87 |
| 6 · Abort and restart | 181.81 | 159.24 | 154.50 | 145.46 |
| 7 · Effects after restart | 195.09 | 174.41 | 121.09 | 90.92 |
| 8 · Enter reference playback | 203.95 | 183.83 | 127.95 | 104.74 |
| 9 · Continue reference playback | 204.34 | 184.69 | 132.82 | 108.58 |
| 10 · Return to laboratory | 200.00 | 180.52 | 127.31 | 105.42 |
| 11 · Laboratory continuation | 187.30 | 172.19 | 124.37 | 102.84 |

All twelve late phase medians were below their corresponding early medians.
Large transient tails remained: late phase 7 reached **758.43 MiB** of sampled GPU
RSS after restart. Reporting the medians does not remove that peak or imply
that native allocation is limited to the descriptor ledger. Phase 6 contained
six early and three late retained samples because startup occupied part of its
15-second control interval; the other comparison groups contain eight or nine
samples as listed in JSON.

### Quiet-window activity and exact evidence

The other project agents held browsers, full suites and long model/allocation
VM sweeps until process completion. Root performed light Git/blob publication
and evaluator package/hash/rebuild verification. One explicitly authorized,
serial no-browser portability check ran **05:16:21–05:16:27 UTC**: eleven cases,
Node-reported 5.324 seconds, with process discovery/creation intercepted in the
fixture. Source review, small metadata reads and monitoring continued. These
exceptions are preserved in `observed-workload-notes.json`; this was a
coordinated project-workload window, not whole-host isolation.

The original clean frozen tree was
`afe3aef8c9266ec22de003f67a6911f5859e7d78`, published byte-for-byte as
`6106a1205bfec30cfc960fc7349d04e64755ef27`. The later
`da1f37c50e241329fa3ea4633a85e139bd38bb39` tree changes two platform fixtures
and a CI upload pattern. Its HTML and five runtime files are identical; the
whole trees are explicitly different. Both relationships are preserved as
separate records alongside the unchanged original manifest. All six frozen
source files and the raw report's helper hashes were verified again after the
run.

| Frozen input | Bytes | SHA-256 |
| --- | ---: | --- |
| `plasma-chamber-webgpu.html` | 752,027 | `c9dc3cfa8b69d971345aefe5755911cd34426fdcb902cf65bea7b23827ffe9f4` |
| `tools/runtime-soak.mjs` | 14,456 | `f780db22cbb6abd2b3f6fafd939c66cdc4cf0135391e201465436469ca356dae` |
| `tools/browser-session.mjs` | 6,452 | `6d9222858616a8c619e862c63eb7b1fa08a187c8062741e49fc2947d7d2759a3` |
| `tools/process-memory.mjs` | 3,460 | `c5c59e7ae399849b796d0e5f90e8ba864c60058e3c223988cd093cb8a8b82d3e` |
| `tools/diagnostic-output.mjs` | 724 | `c19cd26a654ba0ccb67dbc9c4415c2f9557734df8f368d4310af478b9322172b` |
| `tools/diagnostic-paths.mjs` | 1,470 | `3c7966f84daf8add0fead31e1d0140f72b74a08e32c0b55372371dbda3b6102d` |

The exact raw report is **13,234,185 bytes**, SHA-256
`4ccd14fb1e3bb3fc4128ab55a33c865b22985c9ea36b73d0870dc659affa28f2`. Its complete self-contained bundle is
`native-runtime-final-3600s-2026-12-08.json.gz`: **697,159 bytes**,
SHA-256 `14e45e7aa8f62b33b5c27807adece2a8365f010c15aef16d5fb569cecfc1282d`,
with gzip `mtime=0`. All fifteen bundled UTF-8 files were decoded and checked
against their stored lengths and hashes. They include the HTML, five runtime
modules, frozen/publication/equivalence records, launch and completion
observations, declared activity, full raw report, stdout log and derived
analysis. The adjacent JSON records compressed and uncompressed hashes.

For compatibility, that JSON's original top-level `status: "failed"` and archive
still describe the first failed request. `recordScope` explains this explicitly;
`latestTrialProperty` points to **`finalQuietTrial`**, which holds this passing
result. `matchedQuietTrial` retains the earlier 900-second comparison.

Use the standard-library extraction/hash check below with the new archive name
and a separate `native-runtime-final-replay` directory. Then write a new report:

```sh
CHROME_BIN=/absolute/path/to/chromium \
SOAK_BACKEND=swiftshader SOAK_REFERENCE=1 SOAK_SECONDS=3600 SOAK_INTERVAL=5 \
node native-runtime-final-replay/tools/runtime-soak.mjs \
  native-runtime-final-replay/plasma-chamber-webgpu.html \
  native-runtime-final-replay/new-software-runtime.json
```

## Earlier failed trial and matched quiet comparison

The first requested **45-minute integrated software-WebGPU trial failed**.
Its last successful sample was at 800.6 seconds; the measurement/failure phase
ended at 830.7 seconds after a target crash and bounded diagnostic timeouts.
Final teardown of the active application's allocation ledger could not be
verified. This record preserves the failed trial in full.

The input was the 748,768-byte standalone with SHA-256
`2c08cca02be387a005e77dcdd7609c51a9c7aee33f791a82ea9b400ad11eb773`,
source tree `cfa53131b33c76bef24fbf3b9e8a6c7c40284465`. That tree was
published as `a6975786fd6532ba4fe1de89b58411e1dd26da48`. The browser was
Headless Chromium 158.0.8127.0 with SwiftShader on Linux x64 and Node v24.22.3.
The trial exercised the production animation loop, actual controls, 2D/3D,
quality and effects changes, RF/process start/stop, abort/restart, and real
reference phase playback. It is software-browser evidence; physical GPU
qualification remains separate.

### Observed failure and bounds

There were 154 samples and 54 configuration actions. Four explicit GPU-owner
abort/restarts completed, at approximately 90, 275, 453 and 632 seconds. Every
sample of their closed ledgers showed zero live allocations and zero bytes.
The maximum sampled queue depth was one, and the binding cache reached 49
entries within its 128-entry bound. Reference playback painted 1,518 times,
while its geometry grid was built once. No JavaScript exception was reported.

The browser reported `Inspector.targetCrashed` at **04:20:00.507 UTC**,
then a native GPU-process `exit_code=9` at **04:20:01.187 UTC**, followed by
further GPU-process restart failures. The renderer stopped answering CDP, so
both the failure-state read and final active-owner teardown timed out. A
SIGKILL-style native exit does not identify its cause by itself.

| Observation | First sample | Last successful sample | Sampled maximum |
| --- | ---: | ---: | ---: |
| GPU-process RSS | 190.2 MiB | 227.2 MiB | 773.4 MiB |
| Renderer-process RSS | 156.2 MiB | 145.4 MiB | 193.4 MiB |
| JavaScript heap used | 2.94 MiB | 4.97 MiB | 29.32 MiB |
| Tracked descriptor payload | 8.24 MiB | 9.57 MiB | 15.48 MiB |

The native GPU process had transient peaks near 771–773 MiB around early
optical use, including after owner restarts, and returned near 200–230 MiB.
During the final 100 seconds its sampled RSS ranged from 200.8 to 228.6 MiB.
There was no sampled sustained native-memory rise immediately before the
crash. Sampling cannot exclude a shorter transient between observations.
Descriptor payload, process RSS and driver VRAM measure different things;
adding process RSS also counts some shared pages more than once.

### Concurrent work and remaining attribution

A separate full Node test suite ran from **04:19:41.913 to 04:20:12.135 UTC**,
with 37 executable test-entry files and 324 passing tests under Node's default parallel
scheduling. That interval overlaps the native target crash. The renderer's
189-case descriptor audit ran from 04:18:02.884 to 04:19:35.255 UTC. Short
forced-Canvas Chromium/Firefox checks ran approximately 04:18:10–04:18:19 UTC.
These intervals are retained in the analysis inside the archive. Its original
file count was 42 because it included five fixture/helper files. A recount of
commit `9264e14` establishes 37 executable `.test.mjs` entry files. The adjacent
JSON record annotates that correction while preserving the archived inputs and
raw browser report byte-for-byte; the 324 test results and overlap interval are
unchanged.

The host's exposed available-memory reading was about 1.22 GB at the last
successful sample and 4.36 GB after the crash, while the last sum of the
owned browser processes' RSS was about 0.60 GB. Shared-host memory pressure
is a plausible hypothesis. No pre-crash `oom_kill` counter, accessible cgroup
memory limit/event record, or identified kernel victim was captured, so this
trial does **not** establish an OOM diagnosis or exonerate the application.
A matched quiet-window trial is the appropriate next discriminating check.

### Matched 15-minute quiet comparison

A subsequent **900-second trial passed**, including final owner teardown. It
used the same `2c08cca0…` HTML, the same runtime and browser-session modules,
and the same 15-second action/reference sequence. Its process-memory helper
added observational kernel counters, pressure-file availability and a bounded
summary of processes visible in the runner's PID namespace. The requested
duration was shortened to 900 seconds. Other project agents held browsers,
full test suites and long VM sweeps from 04:24:50 until 04:40:16 UTC. This was
a declared project-workload quiet window, rather than an isolated host.

The measured interval completed in 900.008 seconds with 173 samples and all
60 scheduled action indices. Five closed owner ledgers and the final current
ledger each had zero live allocations and zero bytes. There were no reported
JavaScript exceptions, target-crash events or native GPU exits. The exposed
`oom_kill` counter remained at 30 from the prelaunch observation through final
teardown. The kernel pressure file was unavailable in this environment.

Reference phase playback painted 1,896 times and included 27 distinct sampled
phases, while geometry was built once. Queue depth remained at most one and
the binding cache reached at most 49 entries. GPU-process RSS ranged from
161.0 to 772.0 MiB, with transient peaks around optical use and a final sampled
value of 173.4 MiB. The renderer's final sampled RSS was 101.2 MiB. Available
host memory varied during the window; neither that reading nor a flat OOM
counter establishes which process caused the earlier termination.

This passing 15-minute comparison supports continuing with a longer quiet
trial. It does not fulfil the earlier 45-minute request, identify that failure's
cause, establish physical-device behavior, or change the preserved failed
outcome. Its complete inputs/report/log/analysis are independently archived as
`native-runtime-quiet-900s-2026-12-08.json.gz`; exact hashes are in the adjacent
JSON record's `matchedQuietTrial` property. The extraction procedure below
also works with that archive name and a separate destination directory.

### Preserved evidence and reproduction

`NATIVE-RUNTIME-2026-12-08.json` records the exact archive, raw-input and raw
result hashes. `native-runtime-failed-2026-12-08.json.gz` is a deterministic
gzip archive with `mtime=0`. Its JSON bundle contains nine exact UTF-8 files:
the frozen HTML, all four harness/helper modules, frozen-input manifest, full
raw report, stdout log and derived analysis. The raw report includes native
stderr, crash events, per-sample process measurements, every resource ledger,
all actions, and the unverified final-teardown error.

Extract and verify every preserved file with the Python standard library:

```sh
python - <<'PY'
from pathlib import Path
import gzip, hashlib, json
bundle = json.loads(gzip.decompress(Path(
    'docs/native-runtime-failed-2026-12-08.json.gz').read_bytes()))
destination = Path('native-runtime-failed-replay')
for item in bundle['files']:
    relative = Path(item['path'])
    assert not relative.is_absolute() and '..' not in relative.parts
    payload = item['text'].encode('utf-8')
    assert len(payload) == item['bytes']
    assert hashlib.sha256(payload).hexdigest() == item['sha256']
    target = destination / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(payload)
print('Verified and extracted', len(bundle['files']), 'files')
PY
```

To inspect the original outcome after extraction:

```sh
node -e 'const r=require("./native-runtime-failed-replay/software-runtime.json"); console.log({status:r.status,failure:r.failure,finalTeardownError:r.finalTeardownError})'
```

To request the same duration and control sequence on an explicitly chosen
Chromium executable, write a **new** result file:

```sh
CHROME_BIN=/absolute/path/to/chromium \
SOAK_BACKEND=swiftshader SOAK_REFERENCE=1 SOAK_SECONDS=2700 SOAK_INTERVAL=5 \
node native-runtime-failed-replay/tools/runtime-soak.mjs \
  native-runtime-failed-replay/plasma-chamber-webgpu.html \
  native-runtime-failed-replay/new-software-runtime.json
```

The archive preserves the observed failure and its exact software input. It
does not promise that a native crash will reproduce under different host
pressure, browser builds or drivers. A later passing trial must retain its
own source, harness and environment identity alongside this failed record.
