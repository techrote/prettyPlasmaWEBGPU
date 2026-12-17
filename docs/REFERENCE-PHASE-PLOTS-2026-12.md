# Reference integral plots through an RF cycle

## Reproduced presentation defect

At the integration base `090f488`, the Gauss face bars and Faraday parameter
sweeps chose their ordinate limits from the instantaneous signal. Thus a
quarter-cycle magnetic flux, including the floating-point remainder of
`cos(π/2)`, filled the same fraction of the plot as the peak field. The model
numbers were small; their displayed relative size was misleading.

The actual-source baseline witness gave a largest Gauss bar of 195.84 intrinsic
pixels at both 0° and 90°. The Faraday flux curve filled 92.59% of its positive
ordinate range at both phases, even though the 90° ordinate limit was only
`4.3201840636204467e-23 Wb`. At 180°, the induction curve similarly expanded
the nonzero numerical remainder of `sin(π)` to 92.59% of the chart range.

## Corrected behavior

The signed numerical results retain their original values. Gauss bars now use
the largest face flux/circulation at the prescribed 1 A current as their fixed
scale. Faraday flux uses the prescribed current amplitude; its two induction
curves share the 1 A, 1 MHz derivative-amplitude scale. Geometry, quadrature and
the physical length mapping still determine these bounds. Phase and polarity
change the signed data within them.

Off mode displays only a zero baseline, and DC induction likewise displays
only zero. An entirely excluded sweep is labeled unavailable, has no ordinate
ticks and no numeric series. Partly excluded sweeps retain gaps. Gauss retains
its exclusion messages. The numerical readouts and CSVs keep their computed
values, including small trigonometric remainders; no threshold or rounding was
added to the physical model.

Faraday draw keys now include both canvases' intrinsic dimensions, so resizing
a closed instrument cannot leave it blank after reopening. Plot quantity
labels begin above the plotting area, clear of the highest ordinate tick.

## Qualification

The qualified standalone artifact is 732,314 bytes, SHA-256
`d920aa2df59ede565f4995ea7ee33496760feaaa1d0d8cce5521c5bed5c3840f`.
Tests use the generated application, not a second implementation of its UI.

```
node tools/build-standalone.mjs --check
node --test tests/reference-phase-plots.test.mjs
node --test tests/*.test.mjs
CHROME_BIN=/tmp/chromium REQUIRE_BROWSER=1 node tools/reference-phase-browser-smoke.mjs /tmp/plasma-reference-phase-browser.json
```

The eight focused source tests cover cosine/sine proportionality, both
polarities, cardinal and nearby phases, 0.5–2 mm/unit, RF/DC/off transitions,
unchanged CSV quantities, exclusion gaps, entirely excluded sweeps, and hidden
intrinsic resize. The near-cardinal source cases include 89.999999° and
90.000001° to verify that real small signals remain proportional; the normal UI
continues to use its existing one-degree slider increments.
The complete deterministic suite passed 291/291 tests at this artifact.

Actual Chromium 158.0.8127.0 in forced Canvas mode passed the browser witness.
At 90°, the largest Gauss bar was `1.1991741457250883e-14` intrinsic pixels and
the Faraday flux maximum was `5.669661107163672e-17` of its fixed positive
ordinate limit. At 45°, the largest bar was 138.479792 pixels, matching the
cosine factor. RF phase and physical scale reused the same numerical geometry.
Live controls, all-excluded cases, closed-panel resize, restored teaching
session pixels and unmodified illustrative process state passed. The two
quarter-cycle screenshots were visually inspected; flux is a zero-height
baseline while induction retains its expected peak shape. No JavaScript errors
were reported.

These are numerical/presentation and Canvas checks. They do not add a new
physical model, accuracy claim, measured plasma effect or GPU qualification.
