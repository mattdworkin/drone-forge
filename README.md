# DroneForge

**Describe the drone you want in plain words. Get back a system-engineering requirements set, a priced bill of materials, and a picture of the machine.**

DroneForge is a design tool for fast, precise multirotor drones, built around one goal: **the highest achievable top speed for a given set of broad requirements.**

Open `index.html` in a browser (or the GitHub Pages site for this repo) and set:

- **Target top speed** — the design goal everything is sized against
- **Cruise flight time**
- **Payload** (e.g. an action camera)
- **Mission style** — top-speed runs, precision racing, freestyle, or long-range speed
- **Options** — FPV system, GPS with Kalman-fused speed telemetry, budget cap

**There are no limits on the inputs.** The designer is *generative*, not a catalog picker: prop diameter and pitch, motor count (4–16), cell count, frame size and even battery chemistry are all derived from your numbers. Push a parameter to an extreme and the machine bends to compensate — more motors, bigger props, higher-pitch propellers, prototype lithium-sulfur or solid-state packs. Push far enough and it tells you, in a **feasibility verdict**, exactly which wall you hit:

- **Buildable today** — catalog part classes
- **Custom / prototype parts** — buildable, not off the shelf
- **Beyond catalog** — an extrapolated design, parts generated and priced as custom work
- **Physics wall** — drag power (grows with v³), propeller tip Mach (~0.85 is where props fall apart), or battery specific energy (Wh/kg — the number that decides whether an electric aircraft can exist at all)

You get back:

1. **The machine, in 3D** — a real-time 3D model (orbit/zoom, spinning props) rebuilt from the solver's configuration on every change — motor count and layout (coaxial pairs past 8), prop size and pitch, wheelbase, cell count, payload, verdict accent color — with the top-down rendering kept as a toggle. **Body styles change the physics, not just the picture**: Open frame, Bullet fuselage (Cd 0.52, slimmer frontal area, ~12% heavier shell, verdict notes the custom fabrication), or Ducted (+10% static thrust, higher drag and mass) — the solver, BOM, requirements and 3D shape all follow the choice
2. **Headline numbers** — estimated top speed, thrust-to-weight, all-up weight, cruise endurance
3. **Derived requirements** — REQ-numbered, system-engineering style statements (performance, structure, power, mass, estimation, safety), each with a verification method
4. **A bill of materials** — every part named and priced, quantities included, with the **total cost kept in plain sight**
5. **Real-world matches** — there is no open parts-catalog API for this industry, so the app carries a curated set of *verified* real products (checked Dec 2026: iFlight, T-Motor, SpeedyBee, HQProp, Gens Ace/Tattu, DJI, ImpulseRC). Whenever the generated spec lands inside a real product's envelope, the BOM swaps that product in at its real listed price, tagged `real product`, with a link to its page at the maker/store. A matches panel also names the **closest complete drone you can buy** (e.g. iFlight Nazgul Evoque F5, factory-rated at 190 km/h) and states plainly which components have no real counterpart at extreme settings
6. **Preset real builds** — one click loads the specs builders actually use: 5″ freestyle, 5″ race, 7″ long range, 3.5″ cinewhoop, a sub-250 g explorer (the designer genuinely solves it at ~210 g), and a speed-record attempt for the extremes
9. **Real-parts catalog mode** — flip Parts mode and the solver stops inventing: it searches only verified buyable products (GEPRC/ImpulseRC/iFlight frames, T-Motor motors with maker bench-test thrust, HQProp/EMAX props, Tattu packs with listed masses, a 3–6S SpeedyBee stack — 3″/5″/7″ quads), ranks every valid combination with the same physics, and reports the closest build that actually exists — including an honest "catalog limit" verdict naming the gap when no buyable combination reaches the target
10. **Upload your own frame (STL)** — drop in an STL of a frame you designed or want to print (binary or ASCII, parsed locally in the browser — the file never leaves the page): it appears in the 3D view with the generated design, auto-oriented flat, and the build checks report its implied wheelbase vs the design's, the largest props its motor spacing clears, and its estimated printed weight (solid volume × material density × a 60% shells/infill factor) swapped into the design's AUW and thrust-to-weight
11. **STEP export (real CAD)** — one click builds a true B-rep solid of the current design's frame in the browser (Replicad over the OpenCascade kernel, lazy-loaded from CDN): a unibody main plate with motor mounting holes (16/19 mm patterns) and stack holes (25.5/30.5 mm), plus a top plate, downloaded as `.step` for Fusion 360, FreeCAD, or a machining/printing service
12. **Offline aero validation** — `src/aero_analysis.py` (AeroSandbox + NeuralFoil, both MIT) cross-checks the sizing equations against a motor-matched blade-element prop model and maker bench data, and a Hoerner body-drag estimate; findings live in `src/AERO.md` — including the bullet drag coefficient correction (0.52 → 0.35) it produced
13. **Verified against real builds (Phase 4)** — five production aircraft (iFlight Nazgul Evoque F5 V2, GEPRC CineLog35 V3, iFlight Chimera7 Pro V2, DJI Avata 2, DJI Mini 4 Pro) checked against the unmodified solver, with the manufacturers' published specs as anchors: all-up weight lands within ±4% on the catalog-checked builds, while the flight-time model's small-prop optimism (+40% at 5″, +138% at 3.5″ ducted) and the pitch-speed model's conservatism on long-range props (−33%) are published as measured, not tuned away. Method, anchors and raw numbers in `src/VALIDATION.md`; the summary panel sits on the Build Sheet step
7. **Build checks** — the practical panel: hover throttle %, peak current per motor vs the ESC's rating, the battery C-rating the build actually demands (packs are sized by discharge as well as energy, the way real builds are), motor RPM sanity, and weight class (sub-250 g vs FAA registration / Remote ID, 55 lb ceiling)
8. **Copy shopping list** — one button copies a plain-text list (parts, quantities, prices, product URLs, total) ready to paste into notes or a cart

## How it sizes a drone

Top speed is drag-limited, so the engine works the physics, not a lookup table:

- Required thrust in forward flight: `T_req(v) = sqrt( F_drag(v)^2 + (m·g)^2 )`, with `F_drag = ½·ρ·Cd·A·v²`
- Available thrust falls off with airspeed toward the propeller's pitch speed (from motor KV, pack voltage and prop pitch)
- Estimated Vmax is the largest `v` where available thrust still meets required thrust
- If a configuration can't reach your target, the engine escalates — more motors, larger or higher-pitch props, more cells, better battery chemistry — and the requirements include a limit analysis naming the binding constraint when it can't get there

Estimates, not guarantees: real top speed depends on tune, battery sag, wind and build quality.

## Speed you can prove: the Kalman filter

A top-speed claim is only as good as its measurement. GPS position is noisy (~1.5 m) and slow (10 Hz); an accelerometer is fast (200 Hz) but drifts. `src/kalman_drone.py` implements a Kalman filter that fuses IMU acceleration (as the control input) with GPS position and Doppler velocity to estimate ground speed — the same estimation stack the generated requirements call for (REQ-EST-001).

```bash
python3 src/kalman_drone.py
# True top speed (simulation):       159.0 km/h
# Kalman-estimated top speed:        159.3 km/h
# Estimation error:                   0.26 km/h
```

The estimation approach follows Roger Labbe's [*Kalman and Bayesian Filters in Python*](https://github.com/rlabbe/Kalman-and-Bayesian-Filters-in-Python) (CC BY 4.0), chapters 4–6 — the book this project started from.

## Project layout

```
index.html          UI — broad-requirements form, visualisation, requirements, BOM
app.js              Sizing engine, parts catalog, SVG drone renderer
styles.css          Styling
src/kalman_drone.py GPS+IMU Kalman filter + simulated speed-run demo (numpy)
```

## Notes

- BOM prices are representative 2026 US retail for the named class of part — verify before buying. Airframe total excludes transmitter, goggles, charger and tools.
- Fly legally: FAA registration / Remote ID and local rules apply. Speed builds belong at sanctioned fields, not parks.

## License

MIT — see `LICENSE`. The Kalman filter book linked above is CC BY 4.0 by its author; no content from it is reproduced here beyond the citation.
