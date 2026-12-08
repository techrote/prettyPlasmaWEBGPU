# Teaching sessions and reliable project import

The teaching editor now keeps unfinished work portable without changing the saved-gallery format or laboratory process state.

## Choose the right export

**Export saved gallery** retains its existing meaning: it contains saved lesson steps. Use **Save step** or **Save all** first when that is the intended deliverable.

**Edit and arrange gallery → Session backup and recovery → Export session backup** includes the saved gallery, all working lesson drafts and the selected lesson. A draft may have an empty title while it is being edited. Importing the backup restores that unfinished title; publishing it with Save step or Save all still requires a valid title. The backup does not contain laboratory settings, running process state, undo history, live thumbnail images, search filters or layout preferences.

**Import session backup** validates the complete candidate before applying its gallery and drafts. It creates an undo checkpoint. Existing gallery JSON and project JSON retain their own separate import buttons. The session schema is `prettyplasma.teaching-session/1`; gallery versions supported by the application also migrate inside a session backup. The maximum session file size is 1 MiB measured in UTF-8 bytes.

## Optional browser recovery

**Keep a recovery copy in this browser** is off initially. Enabling it coalesces teaching edits into a local recovery copy and remembers that preference. Returning to the same origin/path in the same browser profile can expose the saved recovery copy. File-URL storage availability and persistence depend on the browser.

After opening or reloading the application, an existing recovery copy is protected. Use **Restore recovery copy** to resume it, or **Forget recovery & turn off** to remove that copy and disable further automatic saving. The application does not silently replace the saved copy with the default gallery while waiting for that choice. Restore creates an undo checkpoint.

Storage changes from another tab suspend automatic writing until the copy is explicitly addressed. The writer also compares the currently stored value before replacing it. This is a recovery aid, not a multi-user editing or cross-tab transaction system. Quota, security and parse failures produce an explicit message; they do not report a successful save or discard the current drafts. Browser storage can be cleared by the browser or user. Export a session backup when a durable, portable file is required.

## Workflow corrections

- Project import now cancels obsolete reads and ignores stale asynchronous completions and errors. Selecting a newer file determines which valid import may apply; an older read cannot overwrite it later.
- File-read errors, cancellation, over-size files and synchronous read failures have visible outcomes. Cancelling the file picker does not report an import failure.
- Project download object URLs remain available briefly after activation, matching the existing gallery download behavior.
- Lesson search and thumbnail titles use the current working text, including drafts preserved while navigating. Continuing to edit an already-dirty title updates search results.

## Laboratory panels and accessible controls

Reset layout restores each panel's initial position and size, expands minimized content, and brings off-screen title bars back into reach. Opening or restoring a panel also bounds its position; visible panels are repositioned after a viewport shrink. Dock pressed state follows both individual toggles and Hide/Restore panels.

Title bars support mouse and touch dragging. Keyboard users can focus a title bar, move it with arrow keys, hold Shift for larger movements, and use Home to restore that panel's position. Minimize buttons expose their panel name and expanded state. Number editors, turbulence sliders and overlay checkboxes have associated accessible labels; keyboard focus has an explicit visible outline.

Committed number edits show the bounded value actually applied. Empty or invalid text restores the previous setting. Particle and trail counts are rounded to integral values, so editing them cannot create a project that fails its own integer validation on import. The initial 13.56 MHz bias frequency and 2 µm target are represented exactly by both their numeric editor and associated slider. Process formulas and initial values are unchanged.

## Reproducible checks

`node --test tests/workflow.test.mjs` executes actual import event handlers with controlled asynchronous read completion, actual search routing, schema validation, byte limits, migrations, recovery write coalescing, protected startup, storage failure and external-change handling. The initial repository source reproduced an older project import winning over a newer selection and silent file-read failure; the regression fixtures reject that behavior.

`REQUIRE_BROWSER=1 node tools/workflow-browser-smoke.mjs` exercises the standalone file in real Chromium with WebGPU deliberately disabled: draft search, session export/import, real browser storage and reload, protected recovery, undo/redo, invalid-import rollback, a simulated storage-quota exception, process-setting isolation, actual mouse/touch/keyboard panel movement, accessible-name inspection, bounded numeric edits and narrow-layout checks. It writes `plasma-workflow-browser.json` with source identity and observations plus `plasma-workflow-recovery.png`. A successful Canvas run does not establish GPU behavior or physical hardware performance.
