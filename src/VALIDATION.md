# DroneForge validation — checked against five real aircraft (Dec 2026)

Phase 4: a credibility set. Five aircraft that actually exist, with specs
taken from the manufacturers' own published pages, run through the
**unmodified** solver (app.js v11, loaded headlessly in Node — the same
`solve()` and `catalogDesign()` functions the page runs). Nothing in the
solver was retuned for this test; the point is to measure, not to pass.

Two check types:

- **Catalog check** — the build is reassembled from the verified parts
  catalog (`parts.js`) and evaluated as a fixed combination: predicted
  all-up weight, top speed and flight time vs published.
- **Generative check** — for proprietary aircraft with no catalog parts
  (DJI), the forge is given the manufacturer's published mission (top
  speed + flight time) and the design it synthesizes is compared with
  the real aircraft's weight and pack energy.

## Results

| Build | Metric | Published | DroneForge | Δ |
|---|---|---|---|---|
| iFlight Nazgul Evoque F5 V2 6S | AUW | 656 g | 668 g | **+1.9%** |
| | Top speed | 190 km/h | 173 km/h | −9.1% |
| | Hover time | 11.5 min | 16.1 min | +40.2% |
| GEPRC CineLog35 V3 O4 Pro | AUW | 491 g | 485 g | **−1.3%** |
| | Cruise time | 7–8.5 min | 18.5 min | +138% (vs midpoint) |
| | Top speed | not published | 196 km/h | — |
| iFlight Chimera7 Pro V2 6S HD | AUW | 1,621 g | 1,556 g | **−4.0%** |
| | Hover time | 30 min | 27.8 min | **−7.3%** |
| | Top speed | 140 km/h | 94 km/h | −33.1% |
| DJI Avata 2 (generative) | AUW | 377 g | 246 g | −34.9% |
| | Pack energy | 31.7 Wh | 12 Wh | −61.7% |
| DJI Mini 4 Pro (generative) | AUW | 249 g | 325 g | +30.4% |
| | Pack energy | 18.96 Wh | 26 Wh | +38.0% |

## How each anchor was derived

- **Nazgul Evoque F5 V2** (iFlight, shop.iflight.com): dry 419 g, takeoff
  ≈644 g with a 6S 1400 mAh pack, max speed 190 km/h, hover ≈11.5 min on
  a 6S 1550 mAh pack. Catalog build: Apex EVO 5″ frame (same 225 mm
  wheelbase), XING2 2207 1855KV (real: XING-E Pro 2207 1800KV), HQProp
  BMS 5.1×4.3×3, Tattu R-Line V5 1480 mAh 6S. AUW anchor = 419 g
  published dry + the pack's verified 237 g = 656 g.
- **CineLog35 V3 O4 Pro** (GEPRC, geprc.com): dry 280 ±2 g (ELRS),
  recommended 6S 1100–1300 mAh, cruise 7–8.5 min, no published top speed.
  Catalog build uses the exact GEP-CL35 V3 frame from the catalog;
  T-Motor F2203.5 2850KV and HQProp T3.5×3.5×3 stand in for the real
  SPEEDX2 2105.5 2650KV / HQProp D-T90 (the stand-in prop is
  higher-pitch, which inflates the speed figure — treat it as unchecked);
  CNHL 1100 mAh 6S pack (211 g). AUW anchor = 280 + 211 = 491 g.
- **Chimera7 Pro V2** (iFlight, shop.iflight.com): dry 725 g, takeoff
  1,621 ±5 g with the 6S 8000 mAh 21700 pack, max speed 140 km/h, hover
  ≈30 min. Catalog build uses the exact Chimera7 frame; EMAX ECO II
  2807 1300KV and HQProp 7×3.5×3 stand in for the XING2 2809 1250KV /
  HQ 7.5×3.7. The 8000 mAh pack is not in the catalog, so it is modeled
  at its published capacity (177.6 Wh) with its mass taken from
  iFlight's own two weights: 1,621 − 725 = 896 g.
- **DJI Avata 2** (DJI, dji.com/avata-2/specs): 377 g, 27 m/s (97.2 km/h,
  Manual mode), 23 min flight time, 4S Li-ion 31.7 Wh. Generative
  mission: 97.2 km/h, 23 min, ducted, freestyle. The forge designed a
  246 g, 6S, 3.1″ quad with a 12 Wh pack.
- **DJI Mini 4 Pro** (DJI, dji.com/mini-4-pro/specs): <249 g, 16 m/s
  (57.6 km/h, Sport), 34 min flight time (DJI's method: constant
  21.6 km/h in a wind tunnel, flown to forced landing), 2S Li-ion
  18.96 Wh. Generative mission: 57.6 km/h, 34 min, long-range. The
  forge designed a 325 g, 4S, 3.6″ quad with a 26 Wh pack.

## What the check exposed

1. **The mass model is the strong suit.** All three catalog builds land
   within ±4% on all-up weight.
2. **Flight time runs optimistic as props get small.** Hover power is a
   weight-only model (`135 · auw^1.35`) with no disk-loading term:
   +40% on the 5″, +138% on the 3.5″ ducted cinewhoop, −7% on the
   7.5″. This is the same bias the offline BEMT cross-check flagged in
   `src/AERO.md` — here it is quantified against production aircraft.
3. **Top speed reads conservative on low-pitch long-range props**
   (−33% on the Chimera): pitch speed carries fixed load/slip factors
   (0.82 × 0.78 ≈ 0.64 of ideal), and the catalog stand-in prop is
   slightly smaller than the real 7.5×3.7.
4. **Generative mode optimizes the mission, not the product.** Given
   DJI's missions it designs very different aircraft — lighter and
   hotter than the Avata 2 (whose real mass is guards, sensors and a
   pack sized by ~82 W of real average draw, vs ~25 W from the
   weight-only hover model at that weight), heavier than the Mini 4
   Pro (whose integrated 171 g dry airframe beats the generic mass
   allowances, and whose 34 min is measured to 0% battery while the
   forge sizes to 80% usable).
5. **The lightest-design search can exploit the hover model.** Asked
   for the Chimera's exact mission from scratch (140 km/h, 30 min,
   zero payload), `solve()` returned a 302 g 3.6″ 8S design on a
   21 Wh pack — a quad nobody would fly. That is why the Chimera is
   checked by catalog evaluation instead. (The app's own long-range
   preset — 120 km/h, 25 min, 120 g payload — produces a sane 7.4″,
   1,483 g design; the pathological corner needs the speed + endurance
   + zero-payload combination.)

## Dropped candidates

- **Flywoo Explorer LR 4 V2** — Flywoo publishes no top speed, and its
  only endurance figure (28 min) is for a 4S 18650 Li-ion pack the
  catalog doesn't carry. The AUW-only check also missed badly (solver
  436 g vs a 285 g anchor from Flywoo's 179 g dry + the catalog pack's
  106 g, +53%): the mass model's fixed electronics allowances are not
  built for gram-counted micro builds. Nothing honest to publish, so
  it is not in the set.

*Checked Dec 2026. Solver: app.js v11, unmodified. Harness and raw
outputs: phase4-results.json (working copy).*
