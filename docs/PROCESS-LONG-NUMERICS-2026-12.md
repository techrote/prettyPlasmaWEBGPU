# Long-session process and history arithmetic — 8 December 2026

The optional audit fast-forwards the unchanged process kernel, admitted-time
clock and bounded history observer through six simulated hours per case. Its
expectations come from integer tick counts, prescribed control intervals and an
independent steady-rate endpoint calculation. It is a numerical check executed
on Node 24.22.3, not a six-hour browser run, performance benchmark or physical
plasma qualification.

## Cases and measured differences

| Case | Callback schedules | Independent expectation and result |
| --- | --- | --- |
| RF off, process timer running | 5, 60 and 240 Hz; deterministic irregular intervals of 3–209 ms | Exactly 2,592,000 fixed ticks and 21,600 admitted seconds. No etching, density or mask change. |
| Non-etching argon mixture | 5 and 240 Hz | The same admitted time and zero wear. Density approaches the documented equilibrium with a relative difference of 2.04×10⁻¹⁵. This state can be reached by changing the gas mixture while a process is running. |
| Reset, stop/start, RF, visibility, project import, recording pause/resume, clear and callback gap | All four schedules | Independently counted 21,393.194 admitted seconds: 200.034 hidden seconds and 6.772 discarded seconds are excluded. The imported 37.25-second process offset and later stop/start intervals give a final process timer of 8,830.291 seconds, within 8.65×10⁻⁸ seconds at every event checkpoint. |
| Target and mask endpoints after a six-hour steady warm-up | 60 Hz warm-up; fractional control boundaries | The steady rate is 35.58823529411765 nm/min. Target and mask stop times agree with amount/rate expectations within 1.13×10⁻¹⁷ seconds. The history marker retains the completed kernel interval's timestamp; its process timer retains the earlier sub-tick endpoint. |

Across the continuously running cases, ordinary sequential additions to
`processTime` differ from integer-count time by at most +8.66294×10⁻⁷ seconds
and −1.96346×10⁻⁷ seconds. This is less than one microsecond over six hours.
The final result is identical across the four callback schedules. It does not
warrant changing the production timer or interpreting the discrepancy as a
different physical trajectory.

The compensated history clock is exact at the constant cases' integer-second
checkpoints. Its largest difference from the process clock in the event cases
is 3.63798×10⁻¹² seconds. The event-case callback gap admits only 0.25 seconds
and reports the remaining 6.772 seconds as discarded. It creates no invented
observations for the omitted interval.

The ring retains exactly 2,048 observations. The constant cases replace 41,153
older rows. The event cases generate 14,191 rows after their explicit clear and
replace 12,143 of them. Exported tables are approximately 223–387 kB; every
numeric cell is finite and round-trips to the retained observation, and admitted
timestamps remain monotonic. An off-grid start boundary makes the retained
ordinary observations arrive about 2 ms after their scheduled half-second
thresholds. The CSV retains these actual observation times; it does not relabel
them as interpolated exact half-second states.

## Interpreting arithmetic tolerances

With no initial time offset, `processTime <= admittedTime + 1e-8` is an overly
tight general assertion for a multi-hour run. A continuously active timer first
exceeds that 10 ns margin at 1,869.6 simulated seconds because it adds each
interval sequentially, whereas the clock multiplies an integer tick count.
This says nothing about the much larger uncertainty of the illustrative model.

A conservative allowance for future diagnostic scripts in this bounded regime
is:

```js
const roundoffAllowance = Math.max(
  1e-8,
  2 * Number.EPSILON * Math.max(1, clock.steps) *
    Math.max(1, clock.simulatedSeconds, processTime)
);
```

It scales with the number and magnitude of nonnegative additions. For the
six-hour fixed-step case it is 24.9 µs, about 0.3% of one 120 Hz step, versus the
observed error below 0.87 µs. It is an arithmetic allowance for the audited
regime, not a model-accuracy estimate or an unlimited-lifetime guarantee. The
production process and clock are unchanged.

The comparison also needs the correct initial conditions. Starting after some
admitted time or resetting the wafer creates real headroom. Importing an
already elapsed process timer can legitimately make it larger than admitted
time since this page loaded. A general imported-session assertion must account
for that initial offset; increasing a rounding tolerance cannot repair a wrong
time-origin assumption.

## RF links and history markers

A separate native Canvas reproduction found that URL hash links could change
RF false→true→false while recording only `recording-start`. The actual handler
settled 0.217 admitted seconds correctly; its omission was the control marker,
not a missing process interval.

`readLinkedLook()` now records `rf-on` or `rf-off` only when the link changes the
RF flag, after settling the old controls. Marker outputs remain the latest
completed kernel values, consistent with other input markers. A link that
changes only the look/view with unchanged RF adds no RF marker. Unknown looks
remain ignored, and omitting the RF parameter retains the existing off-link
behavior. Reading a startup link does not enable recording.

Four focused tests execute the actual registered hash handler with the real
clock, process kernel and observer. They cover both transitions, unchanged RF,
optical changes, unknown links, hidden time, overload admission and an initially
disabled recorder. The marker adds no integration call. The existing native
process-history browser witness also includes asynchronous hash changes; its
post-fix native run is a separate qualification gate, recorded below for its
exact integrated HTML.

## Reproduction and exact checkpoint

The longer audit is intentionally optional and is not included in the normal
`node --test tests/*.test.mjs` command or default CI:

```bash
node tools/build-standalone.mjs --check
node tools/process-history-long-check.mjs /tmp/plasma-process-long-check.json
node --test tests/process-hash-history.test.mjs tests/process-history.test.mjs tests/process-control-timeline.test.mjs
```

The tool verifies canonical-source parity before running, retains bounded
summary evidence rather than millions of kernel states, and records partial
results and the error if a numerical assertion fails. Its JSON includes source
and artifact hashes, the callback schedules, clock ledgers, event checkpoints,
CSV counts/hashes and measured errors. The canonical modules are read directly;
no alternate production model is introduced.

At this checkpoint, the optional audit passed all six constant cases, four
event cases and both endpoint cases. The targeted deterministic suite passed
15/15 tests. The generated artifact is 749,447 bytes, SHA-256
`089b7dd7e627ac4459bb945150b941a5cc362450a71c3b445568c1f4cbb7cb9e`.
Native post-fix browser confirmation had not yet run at this numerical
checkpoint. The later integrated result below retains its distinct artifact
identity; it does not relabel prior browser or numerical runs.

| Exact numerical source | SHA-256 |
| --- | --- |
| `models/process-kernel.js` | `c789bbfb3d05791fd82d85ddb8b42eb5c7b295ddfc12607ad27fd65f68875835` |
| `models/process-history.js` | `bc27be7e7b94f0d2eec49471077d4640cba595d8ef152d57e26c56952b880d26` |
| `src/process-clock.js` | `82226fdc38364339a9aab5af5e8a27a9d47beb4429c5daaad84fd51d21f3857c` |
| `src/application.js` | `1c7002c650afb54257315ccbfdb8fa230e05e27aa6413a3570dfe125c928985a` |
| `tools/process-history-long-check.mjs` | `d94450bfc1c60b85d981e424c0132dd008cd1df5d0d8ac66646a71aaf02b57d7` |

## Protecting numerical audit inputs

A subsequent harness correction validates the report path before executing any
numerical module. It protects every canonical file in the source-bundle
inventory, the explicitly loaded model/application files, the generated HTML,
the running checker and its build/report/path helpers. An output that resolves
to a protected input through a directory symlink, file symlink or hard link is
rejected. A distinct new output directory is permitted and is not created by
the preflight check.

Four lightweight regressions use a disposable miniature checkout whose numeric
modules contain a deliberate stop sentinel. They verify direct destinations,
a symlinked parent, a hard-linked helper and a distinct allowed target, without
running the six-hour loops or writing over live inputs. Together with the shared
path helper's tests, 6/6 checks passed:

```bash
node --test tests/process-history-long-preflight.test.mjs tests/diagnostic-paths.test.mjs
```

The numerical kernel, clock and observer are unchanged. The completed numerical
run above retains its original tool hash; it is not relabeled as a rerun of the
guarded harness. The guarded checker has SHA-256
`d2b04d8ab30db3ccd651161ea14b9157db7388caa872f1757ca7a00a19680f44`,
and its shared `tools/diagnostic-paths.mjs` helper has SHA-256
`3c7966f84daf8add0fead31e1d0140f72b74a08e32c0b55372371dbda3b6102d`.

## Integrated native hash/history confirmation

The actual process-history browser witness passed on 2026-12-08 between
04:40:51 and 04:40:58 UTC in HeadlessChrome 158.0.8127.0 on Linux, using forced
Canvas mode. The input was integrated source `69b9bcc04e81ad0a69bcb198c29a0c2bf7fe73e1`,
whose generated HTML was unchanged from `f4e8bb4`: 751,383 bytes, SHA-256
`bd7241d97ab77ad436fed5437e5b5f62873289517414a822c7ed6489ea042d74`.
The same HTML identity was checked before and after the run.

Native asynchronous hash changes produced `recording-start`, `rf-on` and
`rf-off` at admitted times 2.525, 2.555 and 2.667 seconds, within floating-point
roundoff. The subsequent optical-only link changed the look and 2D/3D view
without adding a marker. Across the three links after recording began, the
clock admitted 0.177 seconds through 20 fixed steps and three actual boundary
steps. Reading the preceding off link while recording was disabled left the
history empty. Marker values retained the documented latest-completed-output
semantics.

The same run passed the existing recording, pause, reset, project import,
endpoint, hidden-time, overload, native CSV download, observer nonmutation,
chart-summary and narrow-layout assertions. No JavaScript exceptions were
reported. These are deterministic UI and observation checks with controlled
timestamps; they do not constitute wall-time, WebGPU or hardware stability
evidence.

| Native witness or evidence | SHA-256 |
| --- | --- |
| `tools/process-history-browser-smoke.mjs` | `ee11ed7b313dbe14eaa6b5bbef89d513a0ae948390791106d574a3204b0ab538` |
| `plasma-process-history-browser.json` (46,357 bytes) | `2b5f229dd7f1b5f03ff8482823570fb465ca3f9aa687bc78d8085f6fdff6157d` |
| `plasma-process-history-browser.png` (21,795 bytes) | `b827977acd8940ceb61ae8776928998058f32fc5558b5b1af46fad2974d42155` |
