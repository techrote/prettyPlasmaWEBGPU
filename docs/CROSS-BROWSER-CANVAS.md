# Offline Canvas qualification across browsers

The application still opens directly from its standalone HTML file. On
2026-12-08, the existing Firefox **137.0** executable and Chromium
**158.0.8127.0** both reproduced a teaching-card focus loss: activating a card
replaced its DOM node and left keyboard focus on the document body. The corrected
implementation preserves the lesson's stable ID across replacement. Both
browsers now pass the same actual-keyboard workflow.

The shared witness covers:

- Enter and Page Down navigation with valid and unfinished drafts preserved.
- A real Canvas thumbnail completing after focus has moved to another card.
- Actual gallery-file import replacing the focused card, followed by Undo.
- Native disclosure Tab order, search and clear-search focus.
- Reorder, deletion and undo boundaries, including restoration of a deleted
  lesson's unfinished draft.
- Browser recovery opt-in and forgetting a copy without discarding drafts.
- Lecture navigation, a polite atomic title, and unchanged laboratory process
  settings and wafer state.
- Visible rejection of lecture Save and Ctrl+Shift+S for unfinished titles,
  with the complete draft session and saved lessons preserved.

Chromium additionally checks its computed accessibility tree. These are native
keyboard and browser-semantics witnesses; spoken screen-reader output has not
been measured by these tools.

## Firefox workflow

`tools/firefox-browser-smoke.mjs` uses an already installed Playwright driver and
a compatible Firefox executable. It does not install or download either, and it
adds no dependency to the application. Supply explicit locations when the driver
or binary is outside the usual module/browser cache paths:

```bash
PLAYWRIGHT_MODULE=/path/to/playwright-core \
FIREFOX_BIN=/path/to/playwright-firefox/firefox \
REQUIRE_BROWSER=1 node tools/firefox-browser-smoke.mjs
```

Without a discovered driver/browser, the optional tool reports a skip.
`REQUIRE_BROWSER=1` makes their absence an error. The launch explicitly disables
WebGPU and uses software Canvas presentation. The page is loaded through a
`file:` URL, without a server or remote runtime imports.

In addition to the shared keyboard workflow, this tool checks numeric commit
bounds, preservation of a temporarily blank number field, exact initial bias
frequency, a genuine browser session-file download, reimport of those exact
bytes with an unfinished lesson title, visible Canvas pixels, and a 320-pixel
desktop viewport with internally scrollable panels and a stationary toolbar.
If file-origin storage is unavailable, the tool records that browser outcome;
portable session export/import still runs.

The shared Teaching scroll fixture traverses every available editor and lecture
control in both Tab directions, checking the actual visible viewport, nested
thumbnail clipping, sticky navigation and retained focus across three sizes.
Firefox's additional native stop on the named overflow panel is recorded
separately from the controls. A temporary button after the application provides
an explicit native traversal endpoint and is removed afterward: this headless
Firefox driver retains the last control at the end of even a two-button page,
so browser-chrome focus navigation is not qualified.

It writes `plasma-firefox-browser.json` with the browser version, executable,
exact standalone SHA-256, workflow observations and page errors, plus
`plasma-firefox-browser.png`. The JSON records the actual source tested, so a
later source change requires another run before claiming the same coverage.
Failure reports retain completed observations and the assertion through the
shared atomic diagnostic writer.

This qualification concerns the observed Firefox and Chromium Canvas paths.
It does not establish physical-GPU behavior, WebGPU support in Firefox, other
browser versions, mobile-browser behavior or sustained rendering performance.
