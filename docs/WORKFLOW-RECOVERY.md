# Teaching sessions and reliable project import

The teaching editor now keeps unfinished work portable without changing the saved-gallery format or laboratory process state.

## Choose the right export

**Export saved gallery** retains its existing meaning: it contains saved lesson steps. Use **Save step** or **Save all** first when that is the intended deliverable.

**Edit and arrange gallery → Session backup and recovery → Export session backup** includes the saved gallery, all working lesson drafts and the selected lesson. A draft may have an empty title while it is being edited. Importing the backup restores that unfinished title; publishing it with Save step or Save all still requires a valid title. The backup does not contain laboratory settings, running process state, undo history, live thumbnail images, search filters or layout preferences.

**Import session backup** validates the complete candidate before applying its gallery and drafts. It creates an undo checkpoint. Existing gallery JSON and project JSON retain their own separate import buttons. The session schema is `prettyplasma.teaching-session/1`; gallery versions supported by the application also migrate inside a session backup. Saved gallery files have a 2 MiB limit and complete session files a 4 MiB limit, measured in UTF-8 bytes. Import readers, parsers, exports and browser recovery use the same shared limits and error messages.

These budgets accommodate all 64 saved lessons, their existing text and six-callout limits, and a working draft for every lesson. Tests include three-byte CJK, astral Unicode and six-byte JSON escapes per UTF-16 code unit. The former 512 KiB gallery / 1 MiB session limits could reject files created entirely through valid editor actions. The larger budgets do not expand lesson or text limits, include image caches, or promise browser-storage capacity. A storage-quota failure retains the last stored copy and current drafts, reports the failure, and still permits a portable session export.

## Optional browser recovery

**Keep a recovery copy in this browser** is off initially. Enabling it coalesces teaching edits into a local recovery copy and remembers that preference. Returning to the same origin/path in the same browser profile can expose the saved recovery copy. File-URL storage availability and persistence depend on the browser.

After opening or reloading the application, an existing recovery copy is protected. Use **Restore recovery copy** to resume it, or **Forget recovery & turn off** to remove that copy and disable further automatic saving. The application does not silently replace the saved copy with the default gallery while waiting for that choice. Restore creates an undo checkpoint.

Successful gallery and session imports schedule a fresh recovery copy after their asynchronous read completes. The same recovery scheduling covers lesson application, drag reordering, toolbar view changes and camera resets, even when those actions occur outside the editor's event roots. Storage changes from another tab suspend automatic writing until the copy is explicitly addressed. The writer also compares the currently stored value before replacing it. This is a recovery aid, not a multi-user editing or cross-tab transaction system. Quota, security and parse failures produce an explicit message; they do not report a successful save or discard the current drafts. Browser storage can be cleared by the browser or user. Export a session backup when a durable, portable file is required.

Turning recovery off in another tab cancels queued writes and updates the local checkbox. Every writer also checks the stored preference immediately before saving, so a pending timer or page-hide flush cannot rely on a stale checkbox while waiting for the storage event. External deletion of the copy pauses this tab until its user explicitly enables recovery again. Another tab enabling the preference does not automatically opt an already-open tab in. Local working drafts are retained through all these transitions.

## Workflow corrections

- Project import now cancels obsolete reads and ignores stale asynchronous completions and errors. Selecting a newer file determines which valid import may apply; an older read cannot overwrite it later.
- File-read errors, cancellation, over-size files and synchronous read failures have visible outcomes. Cancelling the file picker does not report an import failure.
- Gallery and session imports share the same latest-selection generation. A newer selection, including a rejected one, prevents an older delayed result or error from replacing the working session. Leaving Teaching or explicitly restoring browser recovery also invalidates pending teaching-file reads. An empty picker selection does not replace the previously chosen file.
- Project download object URLs remain available briefly after activation, matching the existing gallery download behavior.
- Lesson search and thumbnail titles use the current working text, including drafts preserved while navigating. Continuing to edit an already-dirty title updates search results.

## Laboratory panels and accessible controls

Reset layout restores each panel's initial position and size, expands minimized content, and brings off-screen title bars back into reach. Opening or restoring a panel also bounds its position; visible panels are repositioned after a viewport shrink. Dock pressed state follows both individual toggles and Hide/Restore panels.

Title bars support mouse and touch dragging. Keyboard users can focus a title bar, move it with arrow keys, hold Shift for larger movements, and use Home to restore that panel's position. Minimize buttons expose their panel name and expanded state. Resized panels collapse to their title bar and recover the chosen height when expanded. Preset selectors also expose their panel name. Number editors, turbulence sliders and overlay checkboxes have associated accessible labels; keyboard focus has an explicit visible outline.

Moving keyboard focus into an overlapped laboratory panel raises it above its peers. Panel stacking remains bounded below the toolbar and notifications through long editing sessions. The UI SETTINGS disclosure is positioned outside the toolbar's scroll clipping and closes with Escape while returning focus to its summary. Its unsupported settings remain disabled.

Laboratory panels fit a 320-pixel viewport, including a wrapped toolbar, and their content scrolls within the remaining height. Panel bounds account for the whole scroll container when opening, focusing, dragging, resizing or expanding a disclosure. This prevents keyboard focus from scrolling the hidden document and removing the toolbar; desktop positions that already fit are retained. Dense number fields have room for the initial power and frequency values, labels wrap their units, and the narrowest layout uses one parameter per row. The teaching editor retains its separate responsive layout and keyboard navigation.

Committed number edits show the bounded value actually applied. Empty or invalid text restores the previous setting. Particle and trail counts are rounded to integral values, so editing them cannot create a project that fails its own integer validation on import. The initial 13.56 MHz bias frequency and 2 µm target are represented exactly by both their numeric editor and associated slider. Process formulas and initial values are unchanged.

The electrode-temperature, selectivity, exposure, gamma, contrast, saturation and hue controls now cover their full existing project-schema domains. Previously, valid imported values could appear correctly in the number editor while the slider silently stopped at a narrower endpoint. Both controls now display the accepted endpoints. This retains accepted projects and does not narrow the schema or change defaults.

Importing a laboratory project or restoring a linked look while teaching changes the laboratory configuration without altering the active lesson's dimension or working camera. The toolbar's 2D/3D buttons still edit the active teaching view when teaching is selected.

Unsupported gas-panel presets carry the same explicit visual-only classification as their main recipe equivalents. Loading or saving a chamber-clean, oxide, nitride or resist-strip demonstration cannot relabel it as a custom silicon etch. Editing gas flows deliberately returns to the existing custom-mixture workflow. Physics, process and performance placeholder presets remain disabled and labelled reserved; no kinetics were invented to activate them.

Saving a panel preset under an existing name updates its single option; deleting it removes every matching option. Blank names are ignored and names are treated as ordinary text keys. The Save prompt and confirmation specify that panel presets live in the current tab session. Export a project to keep the active laboratory settings in a portable file.

## Reproducible checks

`node --test tests/workflow.test.mjs` executes actual import event handlers with controlled asynchronous read completion, actual search routing, schema validation, byte limits, migrations, recovery write coalescing, protected startup, storage failure and external-change handling. The initial repository source reproduced an older project import winning over a newer selection and silent file-read failure; the regression fixtures reject that behavior.

`REQUIRE_BROWSER=1 node tools/workflow-browser-smoke.mjs` exercises the standalone file in real Chromium with WebGPU deliberately disabled: draft search, session export/import, real browser storage and reload, protected recovery, undo/redo, invalid-import rollback, a simulated storage-quota exception, process-setting isolation, actual mouse/touch/keyboard panel movement, accessible-name inspection, bounded numeric edits and narrow-layout checks. It writes `plasma-workflow-browser.json` with source identity and observations plus `plasma-workflow-recovery.png`. A successful Canvas run does not establish GPU behavior or physical hardware performance.

`REQUIRE_BROWSER=1 node tools/configuration-browser-smoke.mjs` uses actual file imports to check accepted control endpoints and laboratory/lesson isolation. It enumerates the exposed laboratory numeric controls, named looks and optical controls through the project validator, then exercises repeated Save/Load/Delete with ordinary and special-property names. It writes `plasma-configuration-browser.json` with exact application identity and observations.

`REQUIRE_BROWSER=1 node tools/recovery-multitab-browser-smoke.mjs` opens two real same-origin pages using an ephemeral localhost server that serves the unchanged standalone bytes. It checks external opt-out, cancellation of a queued peer write, a flush before the peer's storage event arrives, copy deletion and explicit re-enabling. It writes `plasma-recovery-multitab-browser.json`; this complements the offline file-URL recovery witness.

`node --test tests/teaching-capacity.test.mjs` round-trips maximum schema-bounded galleries and complete draft sessions with CJK, astral characters, control escapes and unpaired-surrogate escapes. It checks exact byte boundaries and retains the original lesson/text limits. `REQUIRE_BROWSER=1 node tools/teaching-capacity-browser-smoke.mjs` creates 64 maximum-content lessons through the editor, captures 64 real Canvas thumbnails, creates drafts for all lessons, downloads both actual exports with native Enter, and reimports the exact Blobs through file inputs. It checks thumbnail exclusion, incomplete-title preservation, actual recovery and an injected quota failure without data loss. Evidence is written to `plasma-teaching-capacity-browser.json`.

`REQUIRE_BROWSER=1 node tools/teaching-import-browser-smoke.mjs` checks 22 same-type and cross-type gallery/session file selections. Real `File` input events reach deliberately delayed or rejected text-read promises, then resolve in an adversarial order. The witness covers stale successes/errors, newer malformed or oversized files, mode changes, explicit recovery restoration and empty selections. It verifies the complete working session, status messages and unchanged laboratory state, preserving its observations in `plasma-teaching-import-browser.json` before asserting the outcome.

`REQUIRE_BROWSER=1 node tools/accessibility-browser-smoke.mjs` sends real Tab, Space, Enter, Escape, Page Down and Ctrl+S input. It checks covered-panel focus, bounded stacking, the settings popup, 320-pixel panel and teaching layouts, disclosure growth and viewport resize without document scrolling, editing guards and focus return from presentation. It writes `plasma-accessibility-browser.json` and desktop/narrow screenshots. This is a focused browser regression, not a complete accessibility certification.
