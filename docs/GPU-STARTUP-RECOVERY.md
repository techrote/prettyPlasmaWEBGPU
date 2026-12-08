# Bounded WebGPU startup after device loss

The original five-second watchdog could abandon a **usable replacement adapter** before the browser returned it. The application now keeps its Canvas simulation available, shows a slow-start notice after five seconds, and allows a single **fifteen-second total budget for 2D WebGPU startup**. Timeout or replacement also releases the `startGPU()` caller, even if a native promise never settles. This is a bounded recovery change; no diagnostic readiness timeout was increased.

## Observed failure and independent trace

At integrated source `2e26ab31`, Chrome `158.0.8127.88` / SwiftShader passed earlier presentation, binding and teardown steps but failed recovery after deliberate device loss. The only startup stages were adapter acquisition beginning and the five-second timeout. The awaited request returned after about 5.81 seconds, but the original application discarded its result after cancellation, so that first trace could not establish whether an adapter was available.

A separate **trace-only** checkpoint, `b4c748968243f687cbe6f2f4acda51dc77d67a5e`, left the production five-second policy unchanged. Its diagnostic observes the original native promise without replacing it. In [CI run 47981909956, software job 147192984298](https://github.com/techrote/prettyPlasmaWEBGPU/actions/runs/47981909956/job/147192984298), the replacement request **fulfilled with an available adapter after 7,122.5 ms**. Its original session was already aborted. The initial adapter had taken 312.5 ms and the deliberately overlapping requests about 82 ms each.

That result distinguishes premature application cancellation from an unavailable adapter. Both obsolete allocation ledgers were empty. The failure was not accompanied by a native GPU-process exit. It is separate from the earlier sustained native-memory investigation.

The compact [machine-readable evidence](GPU-STARTUP-RECOVERY.json) preserves the two distinct source/harness identities, startup events, actual request results, closed ledgers and qualification reports. The trace-control HTML SHA-256 is `b28329a147c31e5eb9f64ce6c83bbf085fd1fa3609e2418464ac2e9acf0531a9`; the earlier failed candidate was `367f5c4ed0a273e85490bf71a2d1a498b760a374f034acaf80aa176421618d15`.

## Current behavior

The five-second event is a status update: the preview and process remain usable while WebGPU is still starting. A separate fifteen-second timer bounds the entire adapter/device/pipeline/first-submission attempt. A timestamp-feature retry consumes the same original budget. Diagnostics record the pending stage and elapsed time at the notice and deadline; a missing or rejected adapter still causes immediate truthful Canvas fallback.

`startGPU()` races the initialization attempt against its own abort signal. Its temporary wait listener is removed when either branch settles. The existing lifetime-abort handler clears both startup timers, disposes that attempt's renderers, unconfigures its own context, detaches its own profiling device and destroys its device. An adapter arriving after cancellation cannot request a device. A device arriving late is destroyed before profiling; a late pipeline or queue completion cannot publish into a newer session or alter its ledger.

This releases application waiting; it does **not** cancel native browser promises. The late-result guards remain necessary. The fifteen-second budget covers the first usable 2D WebGPU submission. Heavier 3D/effects initialization follows on the already usable renderer and keeps its existing independent error handling.

The fifteen-second limit gives bounded headroom beyond the observed 7.12-second recovery acquisition. It is a policy choice for responsiveness and recovery, not a claim that every device must become available within that interval. A longer or stuck attempt reports Canvas fallback and cleans accessible owned resources.

## Qualification

Thirteen actual-host session tests use an independent deterministic clock. They cover the six-second adapter, a promise that never settles, fulfillment or rejection after timeout, late device destruction, replacement-session isolation, pipeline and queue stalls, immediate unavailable/rejected fallback, and retry sharing the original deadline. The old source fails the delayed-adapter and still-pending-caller regressions. The candidate passes all thirteen. An independent reviewer also inspected cancellation, listener/timer lifetime and ledger ownership and ran the thirteen tests successfully.

The related renderer, capture and profiler suite passed **44/44 tests**. These descriptor/command mocks do not execute shaders.

The separate native browser fixture runs the normal animation loop and actual process controls while delaying adapter invocation by six seconds or returning a deliberately never-settling promise:

| Injected condition | Observed outcome in Chromium 158.0.8127.0 / SwiftShader |
| --- | --- |
| Six-second delay before invoking the native API | WebGPU 2D startup completed after 6,152.3 ms; Canvas remained visible and the process reached 6.15 s over 366 callbacks; acquired allocations closed to zero. |
| Promise that never settles | `startGPU()` returned after 15,001.6 ms with truthful Canvas fallback; Canvas remained visible and the process reached 14.98 s over 896 callbacks; no GPU resources were acquired. |

Both cases had no uncaught browser exception. The injected delay is explicitly a control, not a measurement of native adapter speed. Those observations use candidate HTML SHA-256 `4017b475f9076c1018401e470fc8f0f74d2bd0af0f46ed2fb153922283a0a6fc`.

The same candidate also passed the full native presentation, teaching, binding-pixel and lifecycle witness with the trace-control harness unchanged. After deliberate loss, the local native adapter became available in 3,657.7 ms, and recovery produced nonblank pixels. The closed capture/session ledger had 109 allocations created and 109 destroyed, with no live allocations. No uncaught JavaScript exception occurred. This local timing is distinct from CI's 7,122.5 ms control result; both are preserved rather than presented as one interchangeable environment.

An exploratory browser fixture initially attached its completion observer after the original function had already been queued. Its failure is retained separately and is not attributed to the application. The corrected fixture schedules exactly one normal loop/startup call and observes that call directly.

## Diagnostic process ownership

The diagnostic runner also has to release the browser processes that it starts. A separate Linux witness deliberately withholds the CDP endpoint and starts a mock executable and child that both ignore `SIGTERM`. The previous runner returned its expected connection-timeout error after 15.72 seconds but left both owned processes alive; the outer witness then cleaned them up. This is a reproduced harness ownership defect, independent of application resource ledgers.

The corrected runner first requests normal browser closure when CDP is available. On POSIX it owns a separate process group, signals that group, allows a bounded one-second grace interval, and force-stops any remaining group members. The same failure witness completed after 16.51 seconds with neither owned process alive. The diagnostic still returned exit code 1 for its intended connection failure; cleanup did not turn that failure into a pass. The compact JSON preserves both observations and tool hashes. The witness itself always performs outer cleanup before writing its result, including when its assertions fail.

```sh
node tools/browser-process-cleanup-smoke.mjs browser-process-cleanup.json
```

This witness executes mock Node processes and observes Linux process liveness. It does not execute a browser, a graphics API or an application frame. Normal native qualification remains a separate check.

## Reproduce

```sh
node tools/build-standalone.mjs --check
node --test tests/renderer-session.test.mjs tests/renderer-lifecycle.test.mjs \
  tests/capture-lifecycle.test.mjs tests/profiling.test.mjs tests/profiling-host.test.mjs
CHROME_BIN=/path/to/chromium node tools/startup-browser-smoke.mjs \
  plasma-chamber-webgpu.html startup-browser.json
CHROME_BIN=/path/to/chromium REQUIRE_BROWSER=1 REQUIRE_PRESENTATION=1 \
  REQUIRE_TEACHING_GPU=1 REQUIRE_LIFECYCLE=1 REQUIRE_BINDINGS=1 \
  PLASMA_WEBGPU_BACKEND=swiftshader node tools/gpu-diagnose.mjs \
  plasma-chamber-webgpu.html candidate-software.json
```

The lifecycle diagnostic now retains only device-free allocation ledgers from obsolete sessions. A separate focused native run on the same candidate passed presentation, overlapping restart, loss/capture cancellation and recovered nonblank rendering with this corrected retention policy. Its post-loss adapter acquisition was 3,581.2 ms; old ledgers closed to zero and no uncaught exception occurred. Its harness SHA-256 is `0f03db22bb393eb4cc23576592a91e22acaa558235f1e44b91d97b3979ab3056`.

The older trace-control reports explicitly identify their legacy Session retention, so that instrumentation change is not hidden. New source or browser versions require their own qualification. Software WebGPU does not establish physical-GPU performance, Firefox behavior or indefinite stability.
