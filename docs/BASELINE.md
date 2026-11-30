# Frozen PoC — review and regression targets

## Identity

- Source: `plasma-chamber-webgpu.html` at initial commit `4f9b2a4e11aaf943f9c570f457cce4d3e22efe14`
- Git blob: `cd7823190e63912e6972465e9ad01e6f52a2a711`; 384,564 bytes
- Public copy: https://techrote.github.io/plasma-chamber-webgpu.html
- Original publication commit: https://github.com/techrote/techrote.github.io/commit/e6f064ce6b12ae450e7be3ff63ed44d36a9d2a59

This identity has been verified by matching the source blob in both repositories. The application is unchanged. Review observations below are starting hypotheses/targets for implementation agents to reproduce; this import session does not constitute a fresh browser or GPU test campaign.

## Retain

GPU-resident tracer compute and atomic wafer map; chamber geometry and visible layer masks; HDR scene and depth/normal auxiliary passes; cached procedural volume and cloud density; conservative temporal reprojection distinct from creative feedback; resolution and texture budgeting; staged fallback; rich optical presets and offline package.

## Review targets (baseline line references)

| Area | Observation | Mission |
|---|---|---|
| Process model | Explicit Euler density update with dt × 60 and hard clamps, L4309–4390; possible alternating floor/ceiling, dimensional inconsistencies | #2 |
| RF and process | Check zero RF power, RF-off stale quantities, target-depth termination, mask thickness, pure-O₂ etch semantics and uniformity label | #2/#5 |
| Look resolution | selectedStack (L3441) and pickLook/lookPresets (L3784–3796) appear disconnected; test every listed preset | #2 |
| State validation | Import path around L5098–5162; verify ranges, enum/type validation, LUT/preset resolution and transactional round-trip | #2/#4 |
| Active controls | Audit RF modes, gas throttle/pumping, recipe/endpoint, preset locks, UI settings and profiler wiring | #2/#7 |
| Profiling | gpuTimestampWrites returns null (L3486); benchmark waits for rAF callbacks (L5204); distinguish callback cadence from scene throughput | #3 |
| Clock/wafer | CPU process model and GPU map are distinct; test view switch, pause, resize, renderer restart and particle count | #4/#6 |
| Volumes | Cached 4D Voronoi workload, nested lighting, full-resolution postprocess, particle overdraw and inherited FFT are candidate costs; not measured bottlenecks | #3 |
| Vendor boundary | Embedded bundle and scene delimiters L674–3074 / L3075–3781; extract host contract and verify upstream notices | #8 |

## Evidence boundary

The earlier engineering review identified numerical/preset test cases and syntax-check results; regenerate executable fixtures from the frozen baseline rather than relying on those reports alone. No independent physical rendering, browser validation, throughput or device-loss acceptance is recorded here. The repository does not yet contain a test harness or CI result. No license assertion beyond the original embedded notices is made.

Treat the public snapshot as a successful visual PoC, not a release that must be retroactively requalified before it can remain public.
