# Process timing and deterministic kernel

The illustrative process now has canonical source in `models/process-kernel.js`
and a bounded fixed-step clock in `src/process-clock.js`. Both are embedded in
the offline HTML. `node tools/build-standalone.mjs --check` verifies the complete
canonical source graph; `--write` refreshes the generated application.

## Clock contract

- Ordinary process ticks are exactly 1/120 second. An animation callback may
  execute zero, one or several ticks. The profiler counts actual process steps,
  not calls to requestAnimationFrame.
- The first callback establishes an origin and does not create elapsed time.
- At most 30 ticks, or 0.25 seconds, are admitted per callback. If the main
  thread stalls beyond this budget, the excess is recorded as discarded time.
  There is no accumulating catch-up queue. The process panel and profile JSON
  expose this difference instead of presenting it as simulated time.
- A process control event first settles the old configuration up to the event's
  monotonic timestamp, including at most one residual step shorter than 1/120
  second. Only then are new inputs applied. This prevents a slow display
  callback from backdating Start, RF or recipe changes. Such an event admits
  at most 30 regular steps plus one boundary step. `fixedSteps`,
  `boundarySteps` and actual `simulatedSeconds` are reported separately.
- `visibilitychange` and page lifecycle events suspend the clock. Hidden time
  is excluded, with no catch-up on return. The application settles the final
  visible interval before suspension. The lower-level pause API also records
  an unsettled fraction as discarded if a caller suspends without settling.
- A valid project import or **RESET WAFER** discards the previous timing
  fraction. RESET WAFER stops processing, clears elapsed process time and depth,
  restores the selected initial mask thickness, and requests visual impact
  history clearing. RF and the selected configuration remain under their
  existing controls.
- Invalid, non-finite or backwards timestamps cannot advance the clock.
  Cumulative counters are diagnostic history for the current page session;
  they are separate from the process's start/stop elapsed-time readout.

## Wear integration

For a constant configuration, the activity approaches unity as
`a(t) = 1 + (a0 - 1) exp(-t/0.25)`, capped at unity. Its integrated exposure is
`dt - (1 - a0) 0.25 (1 - exp(-dt/0.25))`.

The full illustrative etch rate multiplies this exposure before the nm/min to
µm conversion. This removes the former right-endpoint quadrature bias. A
48-iteration monotone bisection locates a target or exhausted-mask endpoint
within the last tick, so the elapsed process time stops at the same point at
different step sizes. Discharge relaxation can continue after etching stops.
The physical assumptions and lack of calibration are unchanged.

## Executable evidence

Run `node --test tests/process-clock.test.mjs` along with the existing suites.
The new fixtures execute the canonical modules and verify their exact embedded
parity. They cover identical 1,200-tick histories at 5, 30, 60, 144 and 240 Hz
and a deterministic irregular schedule; presentation-setting independence;
hidden/resume timing; a 30-second stall with a 0.25-second bounded admission;
malformed timestamps; reset fractions; analytic wear integration; and target
and mask stopping-time agreement. Independently authored timestamped-control
replays cover Start/Stop, RF, recipe/gas changes and import/reset boundaries
across different callback schedules, and close the elapsed-time ledger through
suspension and overload. Browser witnesses additionally invoke the real UI
handlers under a controlled monotonic timeline.

`tests/process-control-property.test.mjs` extends this comparison to 64 seeded
input histories at four callback schedules: 256 replays, 12,544 control/lifecycle
transitions and more than 100,000 callbacks. A separate event-only timeline
advances the same pure kernel once per constant-input interval. Every replay compares the
complete derived process state both before and after each event, and closes the
visible/suspended time ledger. The histories include chemistry changes, target
and mask endpoints, imported density above the new equilibrium, hidden periods
and resets. Inputs, timestamps and random seeds remain explicit and reproducible.

`CHROME_BIN=/path/to/chromium node tools/process-browser-smoke.mjs` exercises
the offline application's actual handlers and emits `plasma-process-browser.json`.
Alongside the callback-cadence cases, it covers duplicate visibility events,
pagehide before visibility notification, pageshow while hidden, callbacks during
suspension, a sixty-second page absence, and wafer reset/start while hidden.
Visibility state and lifecycle events are controlled by the witness; this does
not claim a real operating-system suspension test. Both lifecycle cases admit
exactly 0.418 seconds and exclude 60.814 seconds, with no overload or unreported
discard. The hidden wafer reset correctly changes the process elapsed-time
readout to 0.281 seconds without changing the clock's cumulative diagnostics.

These are deterministic software witnesses. They do not establish hardware
rendering performance or physical plasma accuracy. The GPU impact map and
tracer paths remain illustrative and renderer-owned; this change does not
claim the complete spatial-authority or session-checkpoint programme in #4/#6.
