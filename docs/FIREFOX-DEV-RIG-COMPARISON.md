# Separate the Firefox slowdown from the queue gate

## Status

The source candidate from #17 merged as `d4f1baf6ba774304ae642b09166fcd4c453b8621`.
The stand-alone HTML SHA-256 is
`c9dc3cfa8b69d971345aefe5755911cd34426fdcb902cf65bea7b23827ffe9f4`.
The public proof of concept is unchanged. This branch changes no rendering.
The exact HTML and installed Firefox 162.0.1 and Chrome 159.0.8154.59 were
confirmed on the 2600X / GTX 1650 Super DevRig, but the desktop connection had
read-only execution. No same-device paired benchmark was collected.
The separate TITAN RTX Chromium startup smoke is not a substitute.
The existing Firefox repository smoke explicitly forces Canvas/software.

## First run: about three minutes of active benchmark time

1. Open the same standalone file in isolated Firefox and Chrome sessions on the
   DevRig. Run one browser at a time, at 100% zoom, with identical inner viewport,
   display refresh, DPR and window geometry. Record browser versions, GTX 1650
   Super driver from the OS, and graphics backend from Firefox `about:support`
   and Chrome `chrome://gpu`. A backend difference is worth reporting even
   if the performance pair cannot be admitted.
2. Use the stock default 3D camera, medium quality, 50k particles, same gas,
   turn RF on, and do not start recipe playback. In **GPU PERFORMANCE**, keep
   detailed counters **on** and GPU timestamps **off**. Do not move the camera
   or touch the window while benchmarking.
3. Record **D0**, with the stock **Chamber spectrum** preset and default effects enabled.
   After toggling effects, wait for the status to settle before clicking BENCHMARK. Name the case starting with `D0`,
   run BENCHMARK and wait for 5 s warm-up and all three 10 s repeats. Then turn
   the **Visualization / compositor** switch off, keep all other settings and
   take a **B0** benchmark (case name starts with `B0`). The B0 status says
   **3D · FX bypassed**. It should still be native WebGPU 3D, not Canvas.
   Export PROFILE JSON with both entries. Use the same order in both browsers.
4. Repeat with browser order reversed to check warm-up/host effects. Keep the
   raw files, and compare each pair separately:

   ```sh
   node tools/compare-browser-profiles.mjs firefox.json chrome.json > matched.json
   ```

The comparator refuses mismatched script identities, effective render geometry
and graph settings, fallback or hidden windows, changed epochs, and incomplete
or failed GPU samples. Its script hash is not the standalone HTML byte hash;
verify both. It cannot prove the machines or drivers match. Output rates
and p50/p95/p99 are medians across the three windows, not monitor scanout or
a single fastest frame.

## Interpret before changing anything

- Similar callbacks but fewer submissions, more backpressure skips and repeated
  multi-refresh gaps are compatible with the one-queue-completion gate. The
  render loop skips while a completion promise is outstanding in both views.
  At 60 Hz, 15 ms versus 18 ms to observed completion is a small delay that
  can move submission from every callback to every second callback. This is
  a timing example, not a measurement of this device.
- Low callback rates in both B0 and D0 point first toward the CPU/browser
  scheduler or compositor. A D0-only gap points toward effect passes. Where
  reported as supported, separately repeat each matching case with actual pass
  timestamps and examine repeat sample counts and prior case timing.
- Before changing the queue limit, use a diagnostic-only bounded ring to record
  frame submit, existing fence delivery, and the first following rAF. Do not
  add a second fence; neither observed fence time nor pass sums prove physical
  presentation. Only test a different queue depth if the evidence implicates
  the gate; check resource bounds, resize/capture, epoch/teardown, process
  independence and pixel parity.
