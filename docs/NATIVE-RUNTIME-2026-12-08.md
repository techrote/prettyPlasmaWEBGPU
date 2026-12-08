# Native runtime investigation — 8 December 2026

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

## Observed failure and bounds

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

## Concurrent work and remaining attribution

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

## Matched 15-minute quiet comparison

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

## Preserved evidence and reproduction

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
