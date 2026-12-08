# prettyPlasmaWEBGPU v0.2 — physical evaluator (Draft/HOLD)

This standalone corrected and instrumented PoC is an illustrative graphics/educational instrument, not a calibrated process simulator. Keep the original public PoC unchanged. The package does not require a build or external CDN.

## Windows first lap (10–15 minutes)

1. Extract the entire ZIP. Open `plasma-chamber-webgpu.html` in current Chromium or Firefox. Record the browser build, Windows 11 GPU driver, NVIDIA TITAN RTX, Ryzen 5 5600X, screen 1920×1080, zoom 100%, actual viewport and effective render size. Run `Get-FileHash .\plasma-chamber-webgpu.html -Algorithm SHA256` in PowerShell and compare to `source.applicationSHA256` in the extracted `manifest.json`. The companion `identity.json`, when downloaded, is beside the ZIP. If file permissions interfere, optional localhost: from this folder run `py -m http.server 8000` (Python only if already installed), then open http://localhost:8000/plasma-chamber-webgpu.html.
2. Confirm status WebGPU active · 3D · XenoField 4.4b. Canvas mode or base HDR alone is not full qualification. Open GPU PERFORMANCE and inspect adapter, timestamp feature and counters. Export JSON even after fallback: environment.gpuDiagnostics records bounded startup stages.
3. Ignite default discharge; observe monotonic density, stable glow and finite readouts. Compare Classic glow, Plasma aurora and Ion storm; their bloom, turbulence and LUT settings should differ.
4. Extinguish RF, then ignite with ICP power zero; density/rate and discharge emission must remain idle. Restore power; repeat with all flows zero, then restore gas. Idle neutral tracer markers/afterimage art are distinct from plasma emission.
5. Switch 2D/3D three times, change quality low→high→med and particle count 1k→50k; check status and effect warning. Use PNG capture; verify a download.
6. In default RF-on 3D, keep the tab foreground and controls fixed. Select detailed on, timestamps on if supported. Run BENCHMARK 3×10s (5s warm-up plus three 10s windows). Export profiling JSON; nonzero submitted/completed work required, timestamp samples required only if feature available and enabled. Queue completion is not physical presentation.
7. Export project JSON separately, change look/power, import exported project; check restoration. Invalid project must not alter settings. Restart renderer twice and repeat 2D/3D. Check status and new epoch; export profiling JSON again.
8. Report PASS/FAIL for every step, attach JSONs, screenshots, errors and hash. Stop on device loss or recurring validation error; record exact status, developer console and diagnostic trace. No merge until owner acceptance.

## Extended matrix

See PROFILING-EVALUATION.md for B0 base, P1–P3 particle, V1–V5 volume, C1–C4 cloud, T1–T2 history, O1–O2 bloom, F1 FFT, D0 default, S1 stress, I0/I1/I2 overhead and R1 lifecycle. Run matched detail OFF, detail ON timestamp OFF, detail ON timestamp ON separately. Only vary one control per comparison. Keep 5s warm-up + 3×10s; save exports and exact identity. OFF still retains fence and ledger work. Never infer physical GPU timing from fallback or software data.

Known limits: bounded admitted-time CPU integration ([clock semantics](PROCESS-CLOCK.md)); hidden and overload intervals are not replayed. Chemistry remains illustrative, GPU wafer impact history is nonauthoritative, resource accounting describes descriptor payload rather than driver VRAM, artistic optical pause is graph-wide, and physical-GPU presentation has not been qualified here. Physical-device and owner visual acceptance remain outstanding. Preserve separate evidence and project JSON formats.
