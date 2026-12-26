# DroneForge

DroneForge compares FPV quad builds from a dated parts catalog. Set a prop class, minimum cruise time, target top speed, payload in grams, USD budget and optional 4S or 6S preference. Select a ranked build to review its estimates, power limits and linked shopping list. The default mission returns 16 central-estimate matches among 30 eligible combinations.

## Dreamforge

Set the mission, then choose a commercial kit, a kit with printed accessories or an open printed X. Choose a printer before selecting either print mode. The camera example loads a deliberately difficult target. Route distance covers the entire trip and sets a time floor at the entered pace. The model cannot predict radio coverage, wind or power at that pace. Context and experience change guidance only.

The balanced order sums fractional target misses and uses cell preference, Pareto membership, price and mass as tie breakers. Cost, endurance, speed and mass sorts keep matches first. Part swaps select the first ranked combination containing the chosen part. Compare up to six saved links against the current design. Links depend on this snapshot and ordering.

Use the print studio for prototype parts. Printed mode replaces frame mass with both plates and four accessories. Hybrid adds the accessories to the kit. Density is an editable assumption. Check the actual spool, slicer and scale. Plate volume uses a 1 mm outline grid with hole volumes removed. Accessories use exact rectangular volumes. The plate exporter requires the existing CDN kernel. Accessories export locally as ASCII STL or faceted STEP. These shapes need attachment and routing work.

Prices and stock throughout this document are from 14 Dec 2026. Verify before buying.

## Using the results

- The 14 December 2026 snapshot contains 107 components, 86 listed in stock, plus two reference aircraft. Prices and availability can change. Check each vendor link and variant before buying.
- Search covers 3.5″ ducted, 4″, 5″ including 5.1″, and 7″ builds. Speed must be 1–350 km/h, cruise time 1–60 minutes, payload 0–2,000 g and budget positive. Input limits describe model coverage. They do not certify a payload capacity.
- The solver checks published fit dimensions, pack voltage, an exact prop and cell-count motor bench row, 20% ESC headroom and peak motor current against 55% of labeled pack C. The planner also requires thrust-to-weight ≥ 2.5, disk loading ≤ 35 kg/m² and pack mass ≤ 52% of flying weight. Missing dimensions leave fit unverified. The first compatible video kit and accessories are used. Search varies frame, prop, motor, pack and stack.
- The original planner API sums fractional misses in speed, cruise time and budget. Zero means all three central estimates fit. Ties favor the preferred cell count, then lower basket cost, then lighter flying weight. Negative margins show what to relax. Cruise time and top speed describe separate flight conditions.
- Basket quantities include two batteries and at least three prop sets. The flying mass includes one pack, frame, four motors, payload and a combined allowance for electronics, props and hardware (68 g below 4″, 187 g otherwise). Individual masses absent from the catalog are marked unknown. Verify actual mass, payload attachment and balance, connector ratings, auxiliary loads, cooling, hardware and wiring. Allow separately for tax, shipping, radio, goggles, charger, tools and payload.
- Copy the list or download CSV. Bookmark or copy the build URL to save mission fields and ranked selection. Links assume the same catalog and ranking version. Uploaded meshes stay local and are excluded from links.

## Frame tools

The drawing shows a generated main plate and prop sweeps. Download STEP for editable B-rep geometry or binary STL for the mesh. Both include a main plate and a separate top plate. These are custom concepts based on wheelbase and mounts. In commercial mode the shopping list and performance estimates use the commercial frame. Substituting plates changes mass and may invalidate performance, especially on ducted builds.

Motor square corners sit at radius p/√2 for pitch p. Primary motor and stack patterns take priority over conflicting secondary patterns. The audit checks arm reach and 1.5 mm edge and hole spacing. Plate thickness follows a thrust-based rule of thumb. Strength, fatigue, vibration, ducts, camera, strap and wiring provisions need separate engineering.

Load a flat ASCII or binary STL to inspect its projected shape, dimensions, detected holes, volume, wall estimate and motor spacing against the selected prop. Choose units manually if automatic scaling is ambiguous. The shortest bounding dimension is taken as vertical. Inferred mounts can be wrong. Leaks may prevent volume measurement and overlapping shells can corrupt it. Inspection does not replace the selected frame.

## Validation and limits

Fixed-build results from `node --test` use the original calibration fixtures. The estimates have no physical build or flight testing by this project.

| Fixture | Estimated / reference AUW | Estimated / reference time | Time error |
| --- | --- | --- | --- |
| Nazgul analog | 668.4 / 656 g | 12.766 / 11.5 min hover | +11.0% |
| CineLog35 | 484.6 / 491 g | 8.536 / 7.75 min cruise | +10.1% |
| Chimera7 | 1556.4 / 1621 g | 28.464 / 30 min hover | −5.1% |

All three AUW errors are within 4%. Top speed is weakly validated. The model underestimates both published speeds. Slip and usable-energy ranges are sensitivity estimates without statistical confidence guarantees. Wind, pack sag, payload shape and pilot behavior can materially change results. See [calibration notes](src/VALIDATION.md) and [aero analysis](src/AERO.md) for the underlying models and earlier experiments.

## Architecture and local checks

The static page works under a subdirectory such as `/drone-forge/`. There is no build step or backend. Serve the repository root and open http://localhost:8000/ in a modern browser.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

- `parts.js` supplies dated records. `solver.js` handles physics and eligibility. `planner.js` ranks candidates. The legacy generative calculations remain available to regression tests. Dreamforge adds printed structures around catalog powertrains in `dream.js`. Accessory meshes and exports live in `accessory.js`.
- `index.html`, `styles.css` and `app.js` handle inputs, results, query state and downloads. A plan-derived SVG and local canvas projection replace Three.js and the animated wizard so the preview exposes actual hole placement and works without WebGL.
- `mounts.js` and `stl-measure.js` inspect meshes. `frame-geometry.js` plans and audits plates. `step-export.js` loads Replicad and OpenCascade 1.2.1 from jsDelivr on demand. Browser CAD exports require CDN access and WebAssembly support. Search and STL inspection run without that download.

Run the dependency-free tests with Node 24. Install the pinned kernel outside the repository for the independent STEP check.

```sh
node --test
npm install --prefix /tmp/df-occt replicad@1.2.1 replicad-opencascadejs@1.2.1
node verify-step.mjs /tmp/df-occt/node_modules
```

The 81 tests include ranking, envelope, catalog, calibration, mesh and geometry regressions. The separate OpenCascade check exports and re-imports 3.5″, 5.1″ and 7.5″ fixtures and checks solid volume, plate heights, through holes, material rings and arm tips.

For optional desktop and mobile captures, run `node verify-ui.cjs ~/workspace/droneforge-ui-review` with Playwright available to Node and Chromium installed. The script routes the subdirectory to local files. Set CHROMIUM_PATH for a custom binary.

### Dreamforge design assistant

Use Node 24 from this directory.

```sh
OPENUI_TELEMETRY_DISABLED=1 npm install
npm run build
npm test
npm start
```

Open http://127.0.0.1:4173/drone-forge/ or the server root. The build replaces
the native preview stub in openui.js with a local Lang Core bundle. Rebuild
after changing library.mjs or design.js. Static hosting needs the generated
file for OpenUI, but requires no API server for deterministic local cards.

For conversational routing, export OPENAI_API_KEY in the server shell before
starting Node. OPENAI_MODEL defaults to gpt-4.1-mini. Never put credentials in
site files. The server sends the question, up to three previous turns and a
selection summary to OpenAI. Without a key, shortcuts and keyword matches
choose cards locally. A new selection clears context. The payload slider
previews a fresh search before applying it.

api/design.mjs exports a Node request/response handler. Mount at api/design
relative to the page, with streaming enabled. The development server is for
loopback only. Add access controls and usage limits before exposing a paid endpoint.
