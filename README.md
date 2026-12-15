# DroneForge

**Describe the drone you want in plain words. Get back a system-engineering requirements set, a priced bill of materials, and a picture of the machine.**

DroneForge is a design tool for fast, precise multirotor drones, built around one goal: **the highest achievable top speed for a given set of broad requirements.**

Live at **[matthewtdworkin.com/drone-forge](https://matthewtdworkin.com/drone-forge/)** — or [run it locally](#run-it-locally). A four-step flow (Mission → Workshop → The Machine → Build Sheet) walks you through setting:

- **Target top speed** — the design goal everything is sized against
- **Cruise flight time**
- **Payload** (e.g. an action camera)
- **Mission style** — top-speed runs, precision racing, freestyle, or long-range speed
- **Body style** — open frame, bullet fuselage or ducted
- **Parts mode** — real parts (the default), or Explorer (what-if)
- **Options** — FPV system, GPS with Kalman-fused speed telemetry, budget cap

**Supported envelope.** DroneForge designs for 2.5–10″ props, up to 8S, up to 8 motors, up to 2 kg payload, up to 60 min flight time and up to 350 km/h. Past any of those it draws no design and names the limit in plain words (for example, “Top speed 400 km/h is above the 350 km/h limit DroneForge supports.”). Sliders span the envelope.

**Real parts is the default.** It searches the dated catalog only. **Explorer (what-if)** is the generative designer: every result is labelled `WHAT-IF`, parts are invented rather than bought, and it stays inside the envelope unless you tick **Go past the supported envelope**. With that toggle on it also lifts the search limits (props to 24″, up to 16 motors, up to 20S) and says which limit each design crosses. Explorer only reports “targets met” for designs with T/W ≥ 2.5, disk loading ≤ 35 kg/m² and a pack ≤ 52% of all-up weight, and, inside the envelope, never pairs sub-5″ props with 8S (the what-if override can, and says so) — floors that stop the lightest-design search from picking an underpowered toy.

In Explorer, prop diameter and pitch, motor count (4–8, or your own frame's count), cell count, frame size and even battery chemistry are all derived from your numbers. Push a parameter to an extreme and the machine bends to compensate — more motors, bigger props, higher-pitch propellers, LiPo or Li-ion packs. Push far enough and it tells you, in a **feasibility verdict**, exactly which wall you hit:

- **Buildable today** — catalog part classes
- **Custom / prototype parts** — buildable, not off the shelf
- **Beyond catalog** — an extrapolated design, parts generated and priced as custom work
- **Physics wall** — drag power (grows with v³), propeller tip Mach (~0.85 is where props fall apart), or battery specific energy (Wh/kg — the number that decides whether an electric aircraft can exist at all)

You get back:

1. **The machine, in 3D** — a real-time 3D model (orbit/zoom, spinning props) rebuilt from the solver's configuration on every change — motor count and layout (coaxial pairs past 8), prop size and pitch, wheelbase, cell count, payload, verdict accent color — with the top-down rendering kept as a toggle. **Body styles change the physics, not just the picture**: Open frame, Bullet fuselage (Cd 0.35 — corrected by the aero validation below — slimmer frontal area, ~12% heavier shell, verdict notes the custom fabrication), or Ducted (+10% static thrust, higher drag and mass) — the solver, BOM, requirements and 3D shape all follow the choice
2. **Headline numbers** — estimated top speed, thrust-to-weight, all-up weight, hover/cruise/aggressive endurance ranges, estimated hover throttle, prop tip speed
3. **Derived requirements** — REQ-numbered, system-engineering style statements (performance, structure, power, mass, estimation, safety), each with a verification method
4. **A bill of materials** — every part named and priced, quantities included, with the **total cost kept in plain sight**
5. **Real-world matches** — dated product links accompany listed prices. The 5″ reference panel separates analog and O4 Nazgul variants, including their receivers, dry weights and hover test packs.
6. **Preset real builds** — one click loads the specs builders actually use: 5″ freestyle, 5″ race, 7″ long range, 3.5″ cinewhoop, an explorer mission, and a speed-record attempt for the extremes
7. **Real-parts catalog mode** — search 107 components plus two reference aircraft, checked 2026-12-14. Select a prop class and analog or digital FPV. The search requires in-stock offers, a matching motor test at full throttle, 20% ESC headroom and a pack that covers peak draw at 55% of its labeled C rating. Eligible sizes include 3.5″, 4″, 5″, 5.1″ and 7″. Each 5″ preset has 30 eligible combinations. Both fall short of the requested top speed. See [coverage and limitations](src/VALIDATION.md#catalog-search-on-2026-12-14).
8. **[Measure your own frame (STL)](#measuring-a-frame-stl)** — check units, volume, mounting holes, wall and arm thickness, prop spacing, print weight and balance. The solver uses the frame constraints and the Build Sheet includes a copyable fit report.
9. **STEP export (real CAD)** — one click builds a true B-rep solid of the current design's frame in the browser (Replicad over the OpenCascade kernel, lazy-loaded from CDN), downloaded as `.step` for Fusion 360, FreeCAD, or a machining/printing service. The plan comes from `frame-geometry.js`: each arm runs past its motor centre by the motor-pad radius, and a round pad carries every motor hole. Motor holes use the chosen motor's pattern (12 mm on M2, 16/19 mm on M3) plus any second pattern the catalog frame carries, rotated 45°. Stack holes use the chosen stack's pattern (20, 25.5 or 30.5 mm), not the prop size, plus every pattern the catalog frame carries that doesn't collide. A generated design with no stack gets 30.5 + 20 mm. Main-plate thickness comes from a per-motor peak-thrust load table (2.5–8 mm). This is a rule of thumb, not a stress analysis. Four M3 standoff holes join it to a 2 mm top plate. Before any CAD runs, an audit checks arm reach and ≥ 1.5 mm of material around every hole and between holes. A plan that fails is refused, never downloaded. **Plates only:** there are no camera, battery-strap or wiring cutouts.
10. **Offline aero validation** — `src/aero_analysis.py` (AeroSandbox + NeuralFoil, both MIT) cross-checks the sizing equations against a motor-matched blade-element prop model and maker bench data, and a Hoerner body-drag estimate; findings live in `src/AERO.md` — including the bullet drag coefficient correction (0.52 → 0.35) it produced
11. **Validation against real builds** — the three fixed builds retain AUW errors within ±4%. Central endurance errors are +11.0% for Nazgul, +10.1% for CineLog35 and −5.1% for Chimera7. Both published speeds are underestimated. The two DJI missions exceed the generated designs’ endurance. See `src/VALIDATION.md` for calibration assumptions, limitations and before-and-after results. Run `node --test` for the regression checks (73 tests).
12. **Build checks** — the practical panel: hover throttle %, peak current per motor vs the ESC's rating, the battery C-rating the build actually demands (packs are sized by discharge as well as energy, the way real builds are), motor RPM sanity, and weight class (sub-250 g vs FAA registration / Remote ID, 55 lb ceiling)
13. **Copy shopping list / build link** — one button copies a plain-text list (parts, quantities, prices, product URLs, total) ready to paste into notes or a cart; another copies a shareable link that rebuilds the exact design (mission inputs plus, for an uploaded frame, its read constraints — the STL file itself can't travel in a URL)

## Measuring a frame STL

In **The Machine**, upload a binary or ASCII STL. The browser reads it locally, including when WebGL is unavailable. Export with the plate flat on a coordinate plane. DroneForge takes the shortest bounding-box axis as vertical. **Auto** uses the longest side to test millimetres, inches and centimetres against a typical 100–500 mm span. If several units fit or none do, select the export unit to continue. Switch units at any time to remeasure from the original coordinates.

### Reading the panel

- **Volume** uses signed tetrahedra only after checking for degenerate triangles, paired edges, opposite edge directions and consistent signs across connected shells. Faces with uniformly reversed winding give the same mass. Leaks, mixed winding or non-manifold edges disable the volume estimate. The solver then uses a rough wheelbase-based frame mass until you enter a weight. Self-intersections and overlapping solids can still give incorrect results.
- **Holes** come from paired circular rims on vertical cylindrical walls. The panel shows fitted diameters and recognises rotated four-hole squares at 12, 16, 19 or 25 mm on outer pads and 20, 25.5 or 30.5 mm near the centre. The diagonal must imply a pitch within 0.35 mm of nominal. Slots, tilted or blind features, fine details, chamfers and offset stacks can be missed or misclassified. Catalog spacing mismatches produce warnings. Verify fit before ordering.
- **Wheelbase** uses the longest measured motor-to-motor span, including on rectangular and deadcat quads. Tricopters use the motor circle diameter. The solver caps prop diameter at 97% of the closest motor spacing. The displayed tip gap subtracts the selected prop diameter from that spacing, using the catalog diameter where available. This is a planar disc check. It excludes frame, duct, wiring and vertical clearance.
- **Thickness** uses vertical probes around the mounts with screw bore depth as a fallback. The minimum wall sample combines vertical sections across the frame with in-plane distances from bores to nearby edges. Small local features can be missed. Treat this as a rough sample.
- **Confidence** is a heuristic. Repeated matching bolt squares give the strongest evidence. When those are unavailable, the app tries arm-tip clusters and finally a footprint estimate. Only high-confidence layouts set motor count automatically. Check the cyan markers in 3D or numbered motors in the top-down view. An override that disagrees with the measured layout disables the tip-gap and balance results.

### Weight and balance

The print estimate assumes 0.4 mm per wall and 0.8 mm each for the top and bottom skins. Projected surface areas approximate shell volume and infill applies to the remaining core. Defaults are four walls and 40% infill. Carbon plate uses full density. **PLA is for test-fit only**, including Light builds.

Enter the bare frame's **scale weight** in grams to replace the estimate. Both solvers use it for all-up weight. The generative BOM estimates material cost at $0.025/g and the catalog BOM lists a supplied frame among the exclusions. Clearing the field restores the estimate. A build link carries the effective weight and sizing constraints. It omits the mesh, detailed measurements and slider positions. The copied fit report includes the measurements and balance results. STEP export generates a separate symmetric design.

Move the battery and payload centres along X (right) and Z (back), relative to the footprint centre. The balance model places equal motor masses at their mounts and the frame at its solid-volume centroid when available. Unplaced mass, including electronics and hardware, stays at the footprint centre and is flagged. The centre of thrust assumes equal lift. The displayed percentages are deviations from equal per-motor lift that balance roll and pitch with the smallest sum of squared deviations. Negative required lift triggers a warning. This static estimate omits yaw, controller mixing, saturation, movement and physical placement constraints.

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

## Run it locally

It's a static site: no build step, nothing to install. From this directory:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` straight from disk also works, except for STEP export: browsers won't load its module from a `file://` page. STEP export also needs a connection the first time, to download the CAD kernel.

### Asset versions

Every script and stylesheet URL carries a version, like `app.js?v=17`, so returning visitors don't get a stale cached copy. **When you change a JS or CSS file, bump its number:**

- Most are in `index.html`.
- `step-export.js` is loaded on demand, so its version is in the `import()` call in `app.js`. Bump both, since that edit changes `app.js` too.

## Project layout

```
index.html          Four-step UI — Mission, Workshop, The Machine, Build Sheet
app.js              UI, BOM, requirements, share links, SVG renderer
share-link.js       DOM-free build-link encode/decode and link validation
share-link.test.js  Share-link round-trip and tampered-link tests
solver.js           DOM-free physics, generative sizing and catalog search
solver.test.js      Physics, electrical margins and fixed-build validation
flow.js             Stepper / guided-flow presentation layer
viz3d.js            Three.js model, STL display and mount markers
three.min.js        Three.js, self-hosted
stl-measure.js      DOM-free STL parsing, measurements, print mass and balance
stl-measure.test.js Synthetic STL, geometry and mass regression tests
mounts.js           Arm-tip clustering and motor spacing
mounts.test.js      Mount-detector tests on synthetic frames (`node --test mounts.test.js`)
parts.js            Dated offers, fit data and motor test tables
parts.test.js       Catalog integrity, preset counts, checkout and link-check tests
verify-parts.js     Dependency-free online link and age audit
step-export.js      STEP frame export (Replicad/OpenCascade, lazy-loaded); audits the plan first
frame-geometry.js   DOM- and CAD-free frame plate plan, load table and hole/arm audit
step-export.test.js Frame-plan regression: arm reach, hole edge distance, stack patterns (3.5/5/7″)
envelope.test.js    Supported envelope, Explorer floors, default UI mode, no fake delay
verify-step.mjs     Optional OpenCascade STEP round trip (see "Checking the STEP export")
styles.css          Styling
src/kalman_drone.py GPS+IMU Kalman filter + simulated speed-run demo (numpy)
src/aero_analysis.py Offline aero validation (AeroSandbox + NeuralFoil) — see src/AERO.md
src/VALIDATION.md   Solver vs five manufacturer-spec builds, misses included
```

## Checking the STEP export

`node --test` checks the frame plan geometrically (`step-export.test.js`). To check the real B-rep, run the optional OpenCascade round trip. It needs the CAD kernel (~15 MB) from npm:

```bash
npm install --prefix /tmp/df-occt replicad@1.2.1 replicad-opencascadejs@1.2.1
node verify-step.mjs /tmp/df-occt/node_modules
```

For 3.5″, 5.1″ and 7.5″ designs it builds the solid the browser builds, writes STEP, re-imports the file, and measures the re-imported solid. It checks that every hole is through, that each hole has a full 1.5 mm ring of material, that there is material at motor centre plus pad radius, and that plate thickness and top-plate height are correct. `DF_LEGACY_ARMS=1` rebuilds the pre-fix arms as a negative control, and those checks fail. FreeCAD is not part of this check.

## Checking the catalog

Run `node --test` offline. Run `node verify-parts.js` with Node 20+ and internet access to check product and bench URLs. The command exits nonzero for missing data, dates older than 30 days, dead pages or inconclusive HTTP checks. A blocked request needs a manual check. A successful request does not refresh a price or confirm inventory.

To update a listing, check the exact variant, retail unit, USD price and stock at its source. Set the row's verification date individually. Keep the original batch date for unchanged entries. Set `stale:true` on unresolved offers to exclude them from selection. Bench tables store throttle, volts, current and thrust for a single prop code and cell count. Leave `bench_source` null if the measurements are unavailable.

## Notes

- Catalog rows show `price checked YYYY-MM-DD` and link to the seller. Generated price estimates are labeled in the table and copied shopping list. Prices include two packs, three prop sets and listed spares. Totals exclude payload, radio, goggles, charger, tools, tax and shipping. Confirm stock and fit before ordering.
- Fly legally: FAA registration / Remote ID and local rules apply. Speed builds belong at sanctioned fields, not parks.

## License

MIT — see `LICENSE`. The Kalman filter book linked above is CC BY 4.0 by its author; no content from it is reproduced here beyond the citation.
