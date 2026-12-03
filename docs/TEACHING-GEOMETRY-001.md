# PLASMA-TEACHING-GEOMETRY-001 — geometry-first candidate

Base: #12, `28ca0160ef940a950b3db43a5dbb82d6eb6e5995`. Draft/HOLD. Do not merge or publish. This is a successor experiment; do not bypass foundations physical acceptance or #4.

## Geometry

Replace independent copper tori and overlapping vertical connector with one capped four-turn helical tube. In scene units: radius 105, tube radius 1.65, pitch 5.1, axial start 32, end 52.4. The maximum body radius is approximately 101.08; winding inner radial bound 103.35, leaving approximately 2.27 units beyond all existing body geometry. Support bars are at radius 97 with radius 2. No claim of dimensional correspondence to real hardware.

Use the same winding constants for 16 local magnetic guide loops in the conductor-normal plane and 8 larger loops enclosing the winding bundle. These are **illustrative paths**, not a numerical field solution. Existing discharge-visibility gating is intentionally unchanged; RF fields need not require an ionised gas in reality. A future field lesson should distinguish RF excitation from plasma extinction and from induced electric field and use honest schematic or computed field terminology. Canvas is a shared-geometry schematic projection, not a depth-correct GPU renderer. Preserve gas, sheath, particle, material, mask routing, and existing process/state contracts.

## Teaching gallery successor (not implemented by this geometry patch)

- Provide Teaching / Laboratory / Creative presentation modes without changing authoritative simulation state.
- Build a registry of independent visibility controls for shell, top/bottom flanges, supports, showerhead, wafer/chuck, coil, magnetic guide paths, gas flow, neutral/ion/electron tracers, plasma volume, sheath, etch and post-FX. Distinguish unsupported controls, and route visible opaque parts consistently through HDR and SceneAux.
- Provide a large simple layer bar, All / None / Solo, and per-component labels; field lines, gas and other overlays must be independently selectable. Turning off a view must never stop process evolution.
- Build a versioned gallery of steps, distinct from process recipe sequencing. Step data: stable id, title, short explanation, layer visibility map, camera pose, optional approved illustrative parameter overrides, optional look, optional narration/notes. Apply complete snapshots deterministically; provide previous/next, keyboard, thumbnails, step reorder, capture current scene, edit, duplicate, import/export validated JSON, and restore exploration state. Explicitly distinguish a presentation-only step from a lesson that intentionally loads a simulation scenario. No executable import content.
- Seed progression: chamber anatomy, quartz and supports, continuous ICP winding, local and collective magnetic guides, gas flow, electrons and ionisation, bulk plasma, sheath and wafer bias, ion transport, wafer surface and etching, complete chamber. Label qualitative approximations and separate real physical quantities from artistic effects.
- Coordinate teaching presentation state and serialization with #4; integrate model/field pedagogy with #5/#6 and console controls with #7. Preserve standalone offline distribution and classic looks.

## Qualification

Run `node --test tests/*.test.mjs`, exact-source browser smoke and existing evaluator workflows. Geometry tests inspect the actual mesh vertices and shared field helper. Inspect in physical WebGPU from several angles for uninterrupted winding, support/flange clearance, terminal faces, local/bundle loops, correct semantic mask/occlusion, and camera/resize/overlay behaviour. Compare Canvas schematic separately. Do not represent software/CI tests as physical GPU qualification.
