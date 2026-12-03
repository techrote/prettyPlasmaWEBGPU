# PLASMA-TEACHING-GALLERY-001

Stacked on #13 at `1e1a4407996e26f5c076d08e65c9a3c6681134a2`. Draft/HOLD; no merge or public deployment before foundations and physical visual acceptance.

## Delivery

Select **Teaching** in the new Mode menu. The teaching panel presents eleven lessons, schematic layer thumbnails, previous/next, Page Up/Page Down (outside input and camera controls), independent twenty-layer registry, All/None/Solo, restore step, explicit RF switch, gallery title, step title/explanation/teacher notes, capture working view, save, duplicate, reorder, delete, and separate JSON import/export. Leaving Teaching drops only its working presentation; laboratory orbit, 2D/3D selection, display configuration and process state remain owned by the original application. Creative mode focuses the existing visualization/turbulence panels; Laboratory restores access to the existing console. Original startup is Laboratory.

Gallery state is held separately, does not alter process recipe or project schema, and is not persisted automatically. Export the gallery explicitly; only saved steps are exported. Navigation and Restore discard unsaved working changes. The two optional named optical overrides select compositor defaults only, not laboratory host exposure/turbulence/LUT settings. Steps include a saved 2D/3D view selection in addition to camera and layer map. The gallery is presentation-only: RF must be switched explicitly and no step can import executable code, process settings, or recipe commands. The user can set process parameters in Laboratory. Gallery import is bounded at 512 KiB, 64 steps, strict schema, IDs, finite poses and full boolean layer maps. Imported text is rendered as textContent. Asynchronous imports are fenced against later imports/mode changes.

## Rendering contract

Body aggregate geometry remains for Laboratory/Creative. Teaching partitions it into base, chuck, top/fasteners, showerhead and supports, without changing copper clearance. The same opaque draw method drives visible HDR and SceneAux. Glass, coil, wafer, etch relief, gas, magnetic guides, sheath and potential controls route to actual render decisions. Species visibility is applied only at the tracer draw stage, not transport or wafer dispatch. The 2D teaching view uses a bounded typed schematic instead of the legacy untyped GPU overlay; it does not claim trajectories, 3D depth or camera fidelity. Potential contours, relief, cloud and optical effects are labelled 3D only. The RF guide loops may be viewed with RF off in Teaching and are explicitly schematic, not solved fields. Plasma/charged tracers still require discharge. The optical switch is independent of the volume/cloud display switches; base HDR and exposure remain display infrastructure.

## Qualification

Run `node --test tests/*.test.mjs` and the existing integrated evaluator workflow (extended Canvas browser smoke). Inspect actual real-device WebGPU on the owner machine from multiple angles, all layer toggles, clear history after step changes, static guide display with RF off, ion-only vs electron-only display, and camera/renderer transitions. The existing physical acceptance blockers of #12/#13 remain. This is not a calibrated plasma model or equipment controller. No performance claim; gallery may add a few draw calls and V8 checks do not execute WGSL.

## Deliberate boundaries

No automatic RF scenario playback, full physical process snapshots, actual rendered image thumbnails, teacher narration audio, new process clock, new GPU solver or changes to the public PoC. Step thumbnails indicate saved layer masks. More advanced physical scenario sequencing belongs with #4/#5/#6. Existing project JSON and historical lesson-independent behavior are preserved.

## Executed preliminary source evidence

The exact implementation was evaluated in an isolated JavaScript engine using actual embedded functions with a lightweight document/Canvas/pass command mock: all five inline scripts parsed; 11 seed steps and 20 layer flags round-tripped; 14 malformed variants rejected; hide-all produced no Canvas stroke/fill/text calls and coil-only produced one stroke and one label; capture, reorder, duplication, deletion and title editing worked; matching two-range HDR/SceneAux command selections; 180 physics calls per trajectory produced byte-identical serialized simulation state and positive etch depth. These are source/command checks, not a browser or WGSL/device execution. Local git access was unavailable (DNS resolution); the exact-head Node and browser suites are left to GitHub Actions. The workflow packages both teaching handovers in the extracted evaluator.

## CI retry — regression-contract correction

Initial exact-head Actions runs: correctness 47203214508 (12/13 numerical, Canvas startup PASS); convergence 47203214426 (44/46 deterministic, software diagnostics PASS); profiling 47203214502 (PASS). Two test failures were source spelling assertions: selectedStack now takes an explicit preset parameter, and the 2D particle gate includes whitespace. Replace both with executable tests against actual embedded functions: named preset resolution including the vendor demo and teaching/laboratory independence; actual 2D renderer command selection through lab → teaching → lab → particles off, with compute dispatch and particle counts invariant. Both replacement checks passed in the isolated JS runtime before committing; real Node and browser CI must still qualify the new head. HTML remains byte-identical to the initial gallery candidate.
