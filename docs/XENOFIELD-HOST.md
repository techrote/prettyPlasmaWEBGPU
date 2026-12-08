# XenoField origin and the current optical host contract

This document advances [XENOFIELD-HOST-001 / issue #8](https://github.com/techrote/prettyPlasmaWEBGPU/issues/8). It records the existing adapted graph, gives it a second executable host, and corrects a reproduced semantic-mask activation defect. It does not declare the graph fully separated from chamber semantics or close the issue's physical-device and appearance gates.

## Pinned origin and attribution

The embedded notice names **XenoField 4.4b** at [`e6bdf5e741a69976be81066329cecda4cd6e20f6`](https://github.com/techrote/XenoField/commit/e6bdf5e741a69976be81066329cecda4cd6e20f6). Read-only inspection on 2026-12-08 verified that commit and all 24 imported source paths against the complete, non-truncated, 152-entry upstream tree. Its README identifies V4.4b; its [`package.json`](https://github.com/techrote/XenoField/blob/e6bdf5e741a69976be81066329cecda4cd6e20f6/package.json) identifies `4.4.1-alpha.0`. These are the labels actually recorded upstream.

[`XENOFIELD-PROVENANCE.json`](XENOFIELD-PROVENANCE.json) lists each bundled source marker, upstream Git blob ID, pinned URL and role. The local `chamber-library.js` marker is an entry point introduced for this bundle; it is absent from the pinned upstream tree. The original one-off bundling command and bundler version are unrecorded. The local vendor is therefore an adapted, tree-shaken bundle whose exact reconstruction from upstream has **not** been established. The current canonical-source-to-offline-HTML build is reproducible as described in [SOURCE-BUILD.md](SOURCE-BUILD.md).

The embedded third-party notice matches the pinned [`THIRD_PARTY_NOTICES.md`](https://github.com/techrote/XenoField/blob/e6bdf5e741a69976be81066329cecda4cd6e20f6/THIRD_PARTY_NOTICES.md), after trimming outer whitespace, with SHA-256 `6ce1ee8e62c96c6a988a2bd39c6ddf86f1d1bcfee2fcd73ed7b9d592f2dd06f5`. It preserves the two reference-project notices for `jeantimex/procedural-clouds` and `joshbrew/webgpu_realtime_clouds`.

The complete pinned tree contains no `LICENSE` or `COPYING` file, and the package has no `license` field. More directly, upstream [`V4.4a-PROVENANCE.md`](https://github.com/techrote/XenoField/blob/e6bdf5e741a69976be81066329cecda4cd6e20f6/docs/V4.4a-PROVENANCE.md) explicitly says its reference-project MIT notice does not relicense the entire existing XenoField/ABYSSAL codebase. [`REFERENCE-NOTES.md`](https://github.com/techrote/XenoField/blob/e6bdf5e741a69976be81066329cecda4cd6e20f6/docs/REFERENCE-NOTES.md) and [`ABYSSAL-UPSTREAM.md`](https://github.com/techrote/XenoField/blob/e6bdf5e741a69976be81066329cecda4cd6e20f6/docs/ABYSSAL-UPSTREAM.md) preserve older reference and spectral-source history. This repository retains the existing notices and makes no new repository-wide licensing assertion. Changing licensing terms or replacing the vendor requires resolving that scope with its owner.

The provenance test protects the embedded pin, complete notice text and imported-module inventory. It intentionally does not assert that the adapted vendor is byte-identical to upstream. The manifest's reviewed local hash records this checkpoint rather than prohibiting later documented changes.

## Adaptation inventory

The current interfaces are visible in [the canonical vendor](../src/vendor/xenofield.js), [the chamber host](../src/scene.js), [profiling](../src/profiling.js) and [capture](../src/render/capture.js). Upstream's pinned [architecture document](https://github.com/techrote/XenoField/blob/e6bdf5e741a69976be81066329cecda4cd6e20f6/docs/V4.4a-ARCHITECTURE.md) supplies the original graph terminology; the table describes this repository's adaptations.

| Area | Current adaptation |
| --- | --- |
| `scene-aux` | Calls the host's shared opaque-geometry routine, so the chamber's HDR and auxiliary passes use the same reactor meshes and teaching visibility ranges. |
| Parameters, common bindings and effects | Adds wall, wafer, bulk-plasma, ion, gas and RF mask sources. The former HDRI texture slot can carry chamber semantic channels. Material masks are routed before the host HDR scene; current-frame optical composition follows it. |
| `volume-shaders`, `xenovolume` | Retains cached density/light transport, with vessel confinement and illustrative chamber field terms. The raymarch layout binds only the scene inputs actually used, avoiding unused read/write texture aliasing. |
| Procedural cloud shaders and host | Adds chamber confinement, rotation and noise-shape inputs. The cache and raymarch remain independently scheduled optical work. |
| Quality planning | Accounts for the semantic attachment, output allocation bounds and transition reserve. Scene and output dimensions are separately reported. |
| GPU utilities, compositor, temporal, ocean | Registers allocation ownership immediately, validates pipelines, cancels late initialization, exposes pass measurements and performs complete retirement. Compositor descriptors are reused with a bounded identity cache. |
| Camera, pattern and renderer helpers | Retains camera matrices, half-float/mip generation and the detail atlas. The `renderer.js` section contains a detail-atlas helper rather than an imported second upstream renderer class. |
| Spectrum and FFT | Retains the seeded spectral substrate used by volume inputs; it is visual synthesis and is separate from the process kernel. |

The vessel radius/height, coil and sheath-like optical terms remain embedded in the volume shaders. The new fixture fits inside those coordinates. Moving those terms into a production chamber adapter, proving reachability before deleting inherited paths, and recovering the original vendor-bundle recipe remain explicit work. No shader or characteristic default look is changed in this checkpoint.

## Host object and frame order

Construct `new XenoField.KineticCompositorGPU(host)`, then await `init(signal)`. `signal.aborted` and owner disposal fence asynchronous initialization. A host must release a partially initialized graph on cancellation or failure. The graph never takes ownership of `GPUDevice.destroy()` or the presentation context.

| Host member | Required meaning |
| --- | --- |
| `device` | The live WebGPU device used by every graph resource and command. |
| `uniforms` | A `Float32Array` containing the camera slots below, including lighting slots 136–138; the chamber and fixture allocate 176 floats. |
| `width`, `height` | Positive integer HDR/auxiliary scene dimensions. |
| `outputWidth`, `outputHeight`, `sampleCount` | Presentation dimensions and geometry sample count; changes invalidate screen resources/history. |
| `frames`, `camera.orbit`, optional `frameJitter` | Visual frame index, orbit scale and current projection jitter. These are separate from process time. |
| `hdr`, `detail`, `plasmaEnvironment`, `lutTexture` | Valid textures with the formats/usages required by their graph bindings. |
| `chamberLayers` or `hdriEnvironment` | Optional semantic/environment texture for binding 17. The graph supplies black when neither exists. |
| `ocean.cascades[0].state` | Valid storage buffer consumed by volume density generation, including when the selected density source is non-spectral. |
| `drawOpaque(pass, true)` | Encode the actual host opaque geometry into the graph's distance and normal/energy attachments, with the matching auxiliary pipeline. |
| `rebuildSceneGroup()` | Rebind host material resources after the graph's routed mask changes identity. |
| `own(resource, ownerTag)`, `retire(resources)`, `releaseOwner(ownerTag)` | Register allocations immediately, defer resources until their encoding use is submitted, and release every resource of a partial graph. |
| `gpuTimestampWrites(label)` | Return a valid timestamp descriptor only when measurement and the device feature are enabled; otherwise return no descriptor. |
| `onError(message)` | Report a disabled stage and retained fallback. Failure is also retained in graph metrics. |

The current vendor calls `PlasmaProfile` for allocation and command instrumentation even with detailed measurement disabled. A host therefore loads the canonical profiling bridge; it must not substitute a silent partial stub in production. Optional inherited features also inspect `hdriAvailable`, `customMesh` and settings such as `sceneMode`.

For each frame, the host first plans/replaces its HDR, semantic and depth targets and writes the current camera buffer. It then calls `prepare(settings, dt)` and `beforeScene(encoder, settings)`, draws its HDR scene, and calls `afterScene(encoder, settings)`. The returned texture feeds the host's presentation pass. The host submits the encoder and only then destroys resources retired during that frame. Resize can retire a texture already referenced earlier in the same encoder, so immediate destruction inside `retire()` is invalid.

The host uses the complete validated settings domain, normally based on `XenoField.DEFAULTS`. It must not pass sparse undefined controls to the graph. `planRenderSize()` accepts CSS size, DPR and device limits and returns scene/output dimensions, estimates and a transition reserve; its estimate is descriptor payload, not driver memory.

## Camera, textures and masks

Camera matrices use the existing column-major WGSL convention. Slots 0–15 contain view-projection; 16–19 are eye XYZ and host visual time; 20–23 are camera right XYZ and aspect; 24–27 are up XYZ and the tangent of half the vertical field of view; 28–31 are forward XYZ and host mode. Slots 136–138 provide lighting direction. `cameraMatrix()` supplies the same basis as the graph's world reconstruction.

| Resource | Contract |
| --- | --- |
| HDR and optical radiance | `rgba16float`, sampled and renderable, with copy usages where graph histories need them. |
| SceneAux distance | `r32float`, **Euclidean camera-to-surface ray distance**, not hardware depth or view-space Z. Uncovered pixels use the graph's far-distance sentinel. |
| SceneAux surface | `rgba16float`, world normal XYZ plus surface energy in alpha. |
| SceneAux occlusion | Separate single-sample `depth24plus`; the host must supply a compatible auxiliary pipeline. |
| Chamber semantic channels | `rgba8unorm`: R encodes surface coverage/material (wall around 0.25, wafer 1); G carries ion emission; B gas emission; A RF cues. These are visual masks, not calibrated physical fields. |
| Volume density/light caches | 3D textures; pipeline validation tries `rgba8unorm`, then `rgba16float`. Raymarch and signal outputs are separate. |
| Procedural cloud cache | 3D `rgba16float` density generations, with separate screen radiance. |
| Presentation/capture | Host-selected `rgba8unorm` or `bgra8unorm` in this fixture. Capture aligns rows to 256 bytes, bounds the readback to 64 MiB/device limits, and owns the pending handle. |

The common graph layout has 18 entries: uniform buffer at 0, filtering sampler at 1, and 16 textures at 2–17. Their order is `image`, `depth`, `aux`, `volume`, `signals`, `history`, `historyDepth`, `feedback`, `atlas`, `environment`, `lut`, `noise`, `pyramid`, `extra`, `router`, `hdri/semantic`. Texture slots **3, 8, 14 and 15** use `unfilterable-float`; the others use `float`. The optical uniform block is **1,280 bytes**, 80 `vec4f` values. Reusing the older smaller block is invalid.

The current pre-scene material router has current distance/normal data, but prior-frame semantic texture contents, volume and history inputs. Compositor stages after the HDR scene can use the current semantic and volume outputs. Hosts must preserve this ordering instead of introducing a same-pass texture read/write cycle. The first semantic frame has no prior layer contents; the fixture deliberately renders a warm-up frame before checking material-mask pixels.

The minimal independent host supplies a 32-byte zero-initialized spectral storage buffer to satisfy the currently unconditional volume binding. It does not instantiate an ocean simulation. That buffer proves the interface can be fulfilled without the chamber; it does not establish spectral-source equivalence.

## Time, errors and teardown

The compositor's visual time accepts a nonnegative step capped at 0.1 seconds while unpaused. Uniform effect cadence also has its own bounds. Neither is the authoritative process clock. Frame indices drive visual jitter/cache scheduling. Separate scene, volume and feedback histories are reset on size, camera, geometry or sampling discontinuities; a host can explicitly call `graph.temporal.reset(null, reason)` on a camera cut.

The profiling bridge uses at most three timestamp readback slots, 128 pass pairs per sample and one sampled frame in eight. Timestamp support is requested from an actual supporting adapter. Encoding time, GPU timestamps and queue-completion observations remain distinct; the fixture never converts one into an FPS claim. Bind-group reuse retains at most 128 exact uniform-buffer/texture identity combinations. Retirement invalidates affected bindings, and weak maps avoid a second unbounded strong texture registry.

At shutdown the host prevents further draws and late publication, discards pending captures, disposes the graph, releases all remaining owned resources and unconfigures its context. The outer session then detaches profiling and destroys the device. Disposal is idempotent. An unsupported individual stage reports its failure and preserves base presentation where that fallback is valid; a partial allocation failure must still release resources assigned before the failing operation.

## Independent fixture and observed correction

[`tests/fixtures/optical-host.js`](../tests/fixtures/optical-host.js) is a planar host with its own camera, HDR/auxiliary shaders, semantic channels, presentation shader, resource owner and context. It loads only the canonical profiling, vendor and capture sources. `ChamberRenderer3D`, `PlasmaProcess`, application UI and `sim` are absent. Its single-sample geometry and 16³/four-ray-step optical settings are explicitly bounded diagnostic inputs. The fixture adds no second vendor copy or runtime dependency.

This exposed a real activation mismatch: `prepare()` recognized six chamber semantic mask families, while `hasKineticWork()` recognized only the older mask families. With all other optical effects disabled, a semantic material mask could allocate a routed texture without executing its routing pass. The material then sampled black and darkened the selected region as well. The correction adds those same six prefixes to the work predicate. A mock regression covers wall, wafer, bulk plasma, ions, gas and RF independently.

A native Chromium **158.0.8127.0**, Google **SwiftShader** software Vulkan run at **128×96** reproduced the failure before the correction and passed after it. The selected left-wall pixel changed from the incorrect `[115,112,129,255]` back to its unmasked `[157,153,172,255]`; the unselected right pixel remained attenuated at `[158,112,101,255]`. Exactly one Mask Router pass was then scheduled. This is real browser API validation and shader execution, not physical-GPU qualification.

The same native fixture exercised density, cloud, temporal, feedback, depth and bloom passes over 17 sequential frames and obtained three timestamp samples without errors. Resizing to 160×80 and back returned to exactly **48 tracked allocations / 1,357,172 bytes**. Disposal returned both counters to zero. A new host used the other RGBA/BGRA presentation format; an injected unavailable distortion pipeline reported degradation and produced exactly the original base pixels. Disposing during a real capture mapping rejected that mapping and left the closed ledger empty. There were no uncaught JavaScript or GPU validation errors.

Both the full optical fixture image and the neutral base image were byte-identical before/after this fix. The neutral RGBA payload SHA-256 is `0a69206697db72066115be5ac8acb2e781583c657cf7632a513e4d57d54922f6`; the full optical image is `011b55423d194409b2936b91da49f63fa2cee96bb3149d9ca22b965cee3cc1e0`. The intentional corrected mask image has SHA-256 `87eff61d2a547587e612d244a32542d8b145bab393d261c3ddaeb2d84cd742b4`.

The separate actual-chamber descriptor witness against parent `1d3538d` retains exact pass/binding/draw/dispatch SHA-256 `65da8d7817c1ef952aae04bcd628f135d901ef6a553414789544884d73eaee33`, 118 live resources and the same descriptor creation rates. This checks the unchanged normal chamber command path; it is not new physical-device pixel evidence. The candidate vendor SHA-256 is `4ad8e7fef03cb1ac08af92683e0cb1b134b7082e51712a36e39b0f9962f9873a`; generated application SHA-256 is `a5a4c99e9ccff7b9c3c4dbfd62a0b319055e6da5617a0448b5c46e63bd4f9fbe`. These hashes describe this checkpoint, not later integrated edits.

## Reproduction and remaining gates

```bash
node tools/build-standalone.mjs --check
node --test tests/*.test.mjs
CHROME_BIN=/path/to/chromium node tools/optical-host-smoke.mjs optical-host.json
node tools/renderer-resource-witness.mjs prior.html plasma-chamber-webgpu.html \
  > optical-host-chamber-parity.json
```

The native tool constructs a temporary offline HTML page directly from the canonical sources, records every source hash, browser and adapter identity, raw counts/timing, image hashes, resource ledgers, validation errors and cancellation outcome, and writes four PNGs. The strict mock additionally injects partial allocation failure and cancellation at a deferred compilation boundary. It does not execute WGSL, so it complements the native run.

Remaining issue #8 work includes extracting the hardcoded chamber optical terms into an explicit adapter, recovering or replacing the original upstream bundling recipe with a reviewed reproducible one, and owner visual acceptance on the requested physical hardware/browser combinations. The current independent fixture covers one planar, single-sample host within existing vessel coordinates; it does not prove arbitrary-world, arbitrary-format, MSAA, backend or long-duration portability. Sustained application qualification is tracked separately from this short fixture. Existing notices and the offline single-file distribution remain intact.
