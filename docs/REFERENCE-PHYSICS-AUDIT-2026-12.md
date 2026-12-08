# Reference dimensions, signs and source audit — 8 December 2026

The reference kernels were checked against their cited sources, their displayed parameter ranges and independent governing-equation calculations. No change to the numerical equations, physical defaults, state schemas or process coupling was warranted. This pass corrects an inaccurate geometry-factor comment, qualifies the role of a sheath citation, makes two existing validity assumptions more visible, and adds independent witnesses for heating and sheath equations.

This is verification of specified educational models. Agreement with an equation, conservation identity or refinement study does not establish that the model represents the displayed reactor.

## Dimensions and independent instruments

| Instrument | Internal quantity and conversion | Interpretation and boundary |
| --- | --- | --- |
| Prescribed-current field, vectors, scalar section, transect and atlas | Geometry uses scene coordinates. `g.B` scales as inverse scene length; `g.A` is scale-free. With `s` metres per scene unit, `B = μ₀ I g.B/(4πs)` in T and `E_ind = −μ₀ (dI/dt) g.A/(4π)` in V/m. | Vacuum filament model with an explicit synthetic return; no plasma, terminal-voltage or chamber-loading solution. |
| Selected-probe fidelity study | Same physical conversion for midpoint and exact straight-chord integrations at three path resolutions. | Numerical differences between prescribed paths; refinement does not certify an unknown true field. |
| Faraday and six-face magnetic flux | Surface `B` contributes `s⁻¹`, physical area `s²`; magnetic flux therefore scales as `s I`, in Wb. A contour contributes one `s`; induced circulation scales as `s dI/dt`, in V. | Fixed surfaces and contours with signed orientations. Entire required boundaries must clear the filament exclusion. |
| Collisional absorption | `heating()` returns J/s per electron; divide by elementary charge for eV/s per electron. | Cycle average for a prescribed harmonic field and collision frequency. No magnetic-force, distribution-function or loading calculation. |
| Constant-rate population | `g=n_g/n_ref`, `p=n_e/n_ref=n_i/n_ref`, and `τ=t/t_ref`; `k`, paired loss and reservoir relaxation are normalized. | Arbitrary reference density/time; equal ion/electron density and paired loss are imposed. |
| Energy-aware population | `U=1.5 p Te` is eV per reference density; `H` is eV per electron per normalized time. | Ionization threshold alone is atom-specific. The rate prefactor, losses and cooling are illustrative. |
| Absorbing slab | `X=x/L`, `θ=D t/L²`; `D` is m²/s, `L` is m, hence `t=θL²/D` is s and `Dπ²/L²` is s⁻¹. | Independent constant-diffusivity, source-free density equation with absorbing faces. |
| Planar sheath | `Te` is an energy in eV, `ns` is m⁻³, `ψ=(V_edge−V)/Te`, and `ξ=x/λ_D`. Ion/electron fluxes are m⁻²s⁻¹; conventional current is A/m². | Cold singly charged argon-mass ions, Boltzmann electrons, stationary planar geometry, prescribed edge field. |

The reference density in m⁻³ is separate from the illustrative laboratory process density labelled cm⁻³. Neither population's arbitrary `n_ref` is silently identified with either dimensioned density. The 100 μs conversion in optional probe-driven energy mode sets a time scale for that one-way input; it does not calibrate the other normalized coefficients.

## Field signs, scaling and limits

The [OpenStax Biot–Savart derivation](https://openstax.org/books/university-physics-volume-2/pages/12-1-the-biot-savart-law) fixes the right-handed `dl × r` orientation. The [Virginia potential formulation](https://galileoandeinstein.phys.virginia.edu/Elec_Mag/2022_Lectures/EM_38_Maxwells_Equations.html) distinguishes the induction term from the full electric field `E=−∇φ−∂A/∂t`. This application only supplies the latter term for its specified filament potential. It does not reconstruct electrostatic or capacitive fields.

For positive polarity `I=I_peak cos(φ)` and `dI/dt=−ω I_peak sin(φ)`. Thus the displayed signed induction amplitude is positive at 90°, whereas the magnetic field is at its zero crossing. Reversing polarity reverses both instantaneous vectors. DC retains B with zero induction; off has zero instantaneous fields. Peak values are reference amplitudes, and cycle-average heating is independent of phase and polarity.

Uniformly scaling every physical length at the same current and frequency reduces B by the inverse length factor while leaving local inductive E unchanged. This follows directly from the dimensions of the two line integrals, and explains why scale does not invalidate energy-probe geometry. It does change magnetic flux, induced circulation and physical plot axes.

The Faraday disk satisfies `u × v = n`; its positive contour is `c+r(u cosθ+v sinθ)`. A +y-normal disk therefore uses `[r cosθ,y,−r sinθ]`. [Fitzpatrick's Faraday derivation](https://farside.ph.utexas.edu/teaching/355/Surveyhtml/node99.html) fixes the negative flux-rate sign. The Gauss box uses six outward faces. Shared-edge cancellation is a topological check; the separately sampled B surfaces provide the numerical divergence witness.

At the allowed 0.5–2 mm/unit mappings, the existing 350-unit extent indicator gives `ωL/c ≈ 0.00367–0.01467`. This is a retardation scale check, not a test of plasma loading, finite wire radius, electrostatic contributions or return-path realism. Filament exclusion prevents evaluating the singular wire model; it does not determine the accuracy immediately outside that exclusion. Scalar tiles remain discrete samples, and the atlas mean remains an arithmetic mean over valid points.

The kernel deliberately retains its fixed educational constants, including `μ₀=4π×10⁻⁷`. [NIST's 2022 CODATA table](https://physics.nist.gov/cuu/pdf/RevModPhys.97.025002.pdf) distinguishes the measured modern permeability from that historical exact value. The difference is far below this discretization's demonstrated errors; the stored digits and CSV precision are not a claim of metrological accuracy.

## Heating and population closures

[McDonald's Drude note](https://kirkmcd.princeton.edu/examples/drude.pdf) supplies the linear drag equation and harmonic conductivity. Its metallic-electron context does not validate a plasma collision rate. Here the explicitly chosen equation is `m dv/dt + mνv = −eE`, with constant `ν` in s⁻¹ and angular frequency `ω=2πf`. Its cycle-average electric work is

`P_e = e² ν |E_peak|² / [2 m (ν²+ω²)]`.

The factor 1/2 is required because the input is a peak amplitude. Zero collisions give zero dissipative cycle average, without implying zero oscillatory electron motion. Steady current produces no inductive field in this model, so DC heating is zero for that reason. The scalar map does not multiply by a local electron density and therefore is not W/m³.

The new periodic-trajectory witness integrates the drag ODE, electric work and friction loss. A numerically integrated period map supplies the periodic initial velocity; the witness never calls the production harmonic-power expression. It covers zero collisions and five positive frequencies from 10³ to 10⁷ s⁻¹, including `ν=ω`. Existing tests separately cover the peak-square law and one-way eV conversion.

[NIST ASD's argon entry](https://physics.nist.gov/cgi-bin/ASD/ie.pl?spectra=argon&units=1) confirms the first threshold, 15.7596119 eV. The idealized Maxwellian rate integrates a constant cross section above this threshold and zero below. Its normalized prefactor is not a measured argon reaction coefficient. [Hurlbatt et al.'s review](https://doi.org/10.1002/ppap.201600138) provides the global particle/energy-balance framework and explains why distribution and reaction choices matter.

The energy ledger accounts for threshold energy, cooling and the removed electrons' mean kinetic energy. It excludes ion/sheath kinetic energy, neutral energy and unmodeled reactions. The constant-rate population and slab are separate equations; the [Colorado ambipolar-diffusion lecture](https://impact.colorado.edu/Kempf%20Teaching%20Portfolio/PHYS5150_2023/Scripts/plasma%2019%20Ambipolar%20diffusion.pdf) provides physical background for paired diffusion, not the prescribed numerical D or a calibration of the 0D loss.

## Sheath coordinates, boundary conditions and numerical evidence

With `x` increasing from plasma edge toward the negative wall, `V=−Te ψ`, so `E_x=Te ψ'/λ_D` is positive. Cold-ion energy and continuity give `v_i/c_s=√(M²+2ψ)` and `n_i/ns=M/√(M²+2ψ)`. Electron density is `exp(−ψ)`. Substitution in dimensional Poisson gives the implemented `ψ''=n_i/ns−n_e/ns`, with `λ_D²=ε₀ Te/(e ns)` because Te is entered in eV.

[Fitzpatrick's sheath derivation](https://farside.ph.utexas.edu/teaching/plasma/lectures1/node62.html) uses a coordinate toward the plasma and `y=√2 x/λ_D`. Its derivative sign and first-integral factor therefore cannot be copied without transformation. After reversing the coordinate and accounting for √2, it agrees with the implemented equation. The floating condition equates one-sided electron thermal flux with `ns M c_s`; increasing M reduces the floating potential drop. A prescribed positive drop need not float.

[Kaganovich's boundary-matching work](https://arxiv.org/abs/physics/0208041) motivates explicitly specifying an edge field in addition to Bohm entry. The application prescribes that field; it does not solve the surrounding plasma to obtain it. Width depends on that choice and on the wall drop. [Baalrud et al., *Global nonambipolar flow*](https://plasmatheory.engin.umich.edu/wp-content/uploads/sites/519/2021/01/BaalrudPOP2007.pdf), concerns separately collecting boundaries. It supplies context for why local floating flux equality is not universal, rather than this profile's governing equations.

The new independent witness integrates the second-order Poisson initial-value problem with RK4 and locates the wall crossing. It never evaluates the production first integral. Across 27 combinations of M=1/1.5/2, edge field=0.025/0.05/0.2 and drop=0.25/4/8, the existing 256-interval Simpson width agrees within 1.4×10⁻⁴ relative; wall field agrees within 10⁻⁸. Halving the independent RK4 step at the worst width case changes its width by less than 10⁻⁹ relative.

A separate adaptive-quadrature audit of 128 combinations, using SciPy 1.17.0, found a maximum sampled relative width difference of 1.32446945×10⁻⁴ at M=2, edge field=0.025 and drop=8: 9.00652536 versus 9.00771840 Debye lengths. Its grid was M=1/1.01/1.05/1.1/1.25/1.5/1.75/2, edge field=0.025/0.05/0.1/0.2, drop=0.25/1/4/8, integrating the reciprocal first-integral field with `scipy.integrate.quad(epsabs=1e-12, epsrel=2e-13)`. These sampled bounds describe numerical integration of the chosen model, not measurement error or a certified bound over every possible API input. The browser's displayed ranges are narrower than some pure-kernel argument ranges.

## Reproduction and scope

Run `node --test tests/reference-dimensional.test.mjs` for the three new independent witnesses. Existing `tests/plasma-reference.test.mjs`, `tests/reference-numerics.test.mjs`, `tools/plasma-reference-checks.js` and browser tests cover field orientation and scaling, conservation, Maxwellian quadrature, numerical refinement, exclusions, source embedding and actual presentation controls.

At this audit checkpoint, `node --test tests/reference-dimensional.test.mjs tests/plasma-reference.test.mjs tests/reference-numerics.test.mjs` passed **123/123**, and `node tools/build-standalone.mjs --check` passed. The generated 701,087-byte HTML has SHA-256 `57b53a6bf8cc37fb344e6f27d5e7d5320a6bdcf542b5e0cb10fd06f11c3154c7`. This identifies the tested standalone source; later integrated candidates require their own build and test gate.

Canonical changes in this pass are a comment, two explanatory paragraphs, citation clarification and tests. No calibration, new model, process feedback, timing behavior, shader, default or saved-state field is introduced. GPU and owner-hardware qualification remain separate from these CPU numerical witnesses.
