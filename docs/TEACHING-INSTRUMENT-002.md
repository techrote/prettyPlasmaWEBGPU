# PLASMA-TEACHING-INSTRUMENT-002

Stacked on qualified gallery #14 at `2fec1210566e76a7e718ab63e04163576b0058b3`. Draft/HOLD. No mainline/public deployment.

## Implementation

- Every saved lesson gets a real, bounded 180×120 raster thumbnail rendered by the shared Canvas chamber renderer using an explicitly illustrative static reference, not the live process. A user can save the current step and request a live thumbnail; capture is performed after an existing visible render, not by an extra simulation submission. Empty frames are rejected. Live captures are session-only; imported/exported galleries regenerate schematic previews rather than loading arbitrary raster payloads.
- Stable-ID drag/drop reordering, existing keyboard/button reorder preserved. Step-local component callouts (up to six, plain text, anchored to named geometry; projected using last 3D camera matrix or fixed 2D schematic coordinates). Labels hide with their layers and are not depth-occlusion-tested. Smooth 550 ms shortest-yaw camera transitions in real 3D, cancelled by manual camera input; respects reduced-motion preference. Lecture view hides the authoring panel and offers compact previous/next/exit controls.
- Gallery v2 adds annotations and a field-study switch. Strict v1 migration, bounded text and complete masks. No simulation settings, raster payloads or executable import content.
- A separately labelled winding-only Biot–Savart vector cross-section in the teaching panel and lecture inset, with four selectable azimuths and positive/negative reference-current direction. Integrates 384 midpoint segments of the actual helical centreline, omits the common current/permeability multiplier, excludes finite conductor neighborhoods, displays normalized projected direction and relative magnitude. It is a fixed signed-current reference, not an RF, plasma, material, return-lead or full electromagnetic solution. Existing 3D magnetic guide loops remain explicitly geometric.
- Preserves live process inputs and original laboratory defaults; no new physical clock or process command playback.

## Qualification

Run all Node tests and the extracted browser smoke. Physical GPU still requires owner visual acceptance. Verify 3D screenshot availability, label positioning from multiple angles, camera transitions/cancellation, drag/drop on desktop, narrow viewport lecture mode, 2D fallback and import/export. No new performance or physical claim. Exploded geometry, true clipping-plane cross-sections, full electromagnetic/induced-field model, process scenarios and WebXR are deferred to dedicated successors; the field inset is a central section, not a geometric cutting plane.
