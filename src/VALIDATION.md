# DroneForge validation — P0-1 physics and P0-4 catalog (Dec 2026)

Run `node --test` from the repo root. The three fixed builds in
`solver.test.js` call the same `catalogDesign()` exported by `solver.js`
that the browser uses. The baseline is the original Phase 4 method,
replayed on app.js v13 before extraction. Published values and part
substitutions come from the existing validation set. No new flight or
bench measurements were taken.

## Fixed builds

Signed error is 100 × (estimate / published − 1), using unrounded
values. The previous solver returned only one duration, based on a
cruise multiplier even for the two hover comparisons. P0-1 uses the
published flight profile and the central estimate for each comparison.
The CineLog35 reference is the 7.75 min midpoint.

| Build | Metric | Published | Before (error) | Current (error) |
|---|---|---:|---:|---:|
| Nazgul Evoque F5 V2 6S analog | AUW | 656 g | 668.4 g (+1.89%) | 668.4 g (+1.89%) |
| | Hover | 11.5 min | 16.12 (+40.18%) | 12.77 (+11.01%) |
| | Top speed | 190 km/h | 172.8 (−9.05%) | 156.6 (−17.58%) |
| CineLog35 V3 O4 Pro | AUW | 491 g | 484.6 g (−1.30%) | 484.6 g (−1.30%) |
| | Cruise | 7–8.5 min | 18.47 (+138.33%) | 8.54 (+10.14%) |
| | Top speed | unpublished | 196.2 km/h | unavailable |
| Chimera7 Pro V2 6S HD | AUW | 1,621 g | 1,556.4 g (−3.99%) | 1,556.4 g (−3.99%) |
| | Hover | 30 min | 27.80 (−7.33%) | 28.46 (−5.12%) |
| | Top speed | 140 km/h | 93.6 (−33.14%) | 84.6 (−39.57%) |

All three central endurance estimates are within their respective
15%, 25% and 15% tolerances. All three AUWs remain within 4%. Speed
error grew on both published comparisons. The pitch-speed model
still underpredicts the low-pitch Chimera stand-in in particular.

| Build | Hover W | Hover min | Cruise min | Aggressive min | Speed km/h |
|---|---:|---:|---:|---:|---:|
| Nazgul | 115.8 | 11.9–13.6 | 9.7–11.1 | 5.1–5.8 | 144–171 |
| CineLog35 | 105.4 | 9.7–11.1 | 8.0–9.1 | 4.2–4.8 | unavailable |
| Chimera7 | 280.8 | 26.6–30.4 | 21.4–24.5 | 10.9–12.5 | 77.4–93.6 |

## Catalog search on 2026-12-14

Run `node --test parts.test.js` for counts using the same presets as the
browser, automatic video selection and no uploaded frame. Each combination
counts one frame, motor, prop, pack and stack with a complete priced BOM.
Accessory alternatives do not multiply the count. The right column also
requires the central speed and cruise estimates to meet the mission.

| Preset | Eligible | Both targets |
|---|---:|---:|
| 5″ Freestyle | 30 | 0 |
| 5″ Race | 30 | 0 |
| 7″ Long Range | 28 | 0 |
| 3.5″ Cinewhoop | 32 | 10 |
| Explorer | 70 | 12 |
| Speed Record Attempt | 70 | 0 |

The 5″ class comprises 16 combinations at 5.0″ and 14 at 5.1″.
The two 5″ presets have the same hardware options and different payloads.
Their fastest central estimates are 138.6 and 142.2 km/h. Explorer and
Speed Record Attempt leave the size open. Explorer has no mass target.
The speed attempt models the drag of a custom shell, which the BOM excludes.

### Measured powertrains

The catalog stores 71 selected throttle rows across 16 tables. Each table
has a source URL. A 16 V test maps to 4S and a 24–25.2 V test to 6S.
Measured voltage remains on each row. Throttle points describe one prop at
one voltage class. Search uses the 100% row for both current and thrust,
without fitting a curve to fill missing props, voltages or throttle steps.

- [iFlight XING2 2207 1855KV](https://shop.iflight.com/image/catalog/TEST%20REPORT/XING2-2207-1855KV.png)
  draws 35.08 A on GF51466 and 35.53 A on 5140. A 6S 1800 mAh 150C pack
  supplies 148.5 A after derating, covering 140.32 A and 142.12 A.
  The 1480 mAh pack supplies just 122.1 A under the same check.
- [iFlight XING 2005 1900KV](https://shop.iflight.com/image/catalog/TEST%20REPORT/XING-2005-1900KV.png)
  has a 5×3×3 test at 24 V, 19.37 A and 1030 g. The Rekon 5 Lite option
  uses the listed XT60 lead to the AIO solder pads and leaves the frame's
  supplied XT30 board unused. Confirm routing and pack retention.
- [GEPRC SPEEDX2 1804](https://geprc.com/wp-content/uploads/2022/10/GEPRC-SPEEDX2-1804-2450KV3450KV-Motor-14-1-1320x2501.jpg)
  covers D90 three-blade and 4023 props. The maker supplies 50% and 100%
  readings. The 3450KV 4023 test marked hot is excluded.
- [iFlight XING2 2809 1250KV](https://shop.iflight.com/image/catalog/TEST%20REPORT/XING2-2809-1250KV.png)
  draws 30.36 A on GF7040. The higher 8″ current belongs to another test.
- The [F60 Pro V](https://www.ligpower.com/product/f60prov-fpv-motor.html),
  [F90](https://www.ligpower.com/product/f90-fpv-motor.html) and
  [F2203.5](https://www.ligpower.com/product/f2203_5-kv2850-fpv-motor.html)
  have tables but their cited retail offers were unavailable. The EMAX
  maximum used in the historical comparison has no multi-point table here.

Prop codes can omit manufacturer, blade geometry or revision. In particular
5140 maps to the HQ J40 by size and 5×3×3 to the Nazgul by geometry.
GF51466 maps to the V2 listing. These are bench proxies. No full assembly
has been flight-tested. Frame clearance uses actual disc diameter where
published, the original 0.05″ allowance on nominal frame labels, and hard
limits for measured ducts and uploaded frames. The [51466 V2](https://www.gemfanhobby.com/hurricane-51466-v2-pc-3-blade.html)
has a 131.8 mm disc and 3.6″ pitch despite the model number.

The solver checks reported interfaces including shaft and bore, mounting
patterns, camera width, UART budget and the capacitor lead connector.
Unpublished fit limits remain unknown. Check stack height with wiring,
voltage rails, fastener lengths, camera and antenna mounts, and battery
footprint before ordering. Mass still uses P0-1 allowances for electronics
and hardware. A digital air unit replaces the camera, VTX and antenna lines.

### Retail checks

Prices are USD per linked variant. Retail offers and availability can
change independently. The 2026-12-14 review found the following.

- [GetFPV Source One V5](https://www.getfpv.com/tbs-source-one-v5-5-frame-kit.html)
  was $38.99 and out of stock. Both GetFPV frames are excluded.
- [SpeedyBee F405 V4 BLS 55A](https://www.speedybee.com/speedybee-f405-v4-bls-55a-30x30-fc-esc-stack/)
  displayed $65.99 and “Discontinued” despite an in-stock metadata flag.
  The Mini had the same conflict. Both manufacturer offers are excluded.
  [Tekkonect](https://www.tekkonect.com/products/speedybee-f405-mini-bls-35a-20x20-stack)
  still listed the Mini in stock at $89.99. The [Mini drawing](https://store-fhxxhuiq8q.mybigcommerce.com/product_images/img_SpeedyBee_F405_Mini_BLS_35A/SpeedyBee-f405-mini-stack-Manual-en.pdf)
  gives 32 × 35 × 15.2 mm. Only the narrow orientation fits the Flywoo
  frame's 32.5 mm bay. The wider 20 mm stacks are excluded there.
- The old Tattu 1480 mAh URL returned 404.
  [NewBeeDrone](https://newbeedrone.com/products/tattu-r-line-version-5-0-1480mah-6s-150c-fpv-racing-battery-22-2v-lipo-battery-pack-with-xt60-plug)
  listed the 237 g pack in stock at $36.99. The database now calculates
  32.856 Wh from nominal voltage and Ah before rounding for display.
- [B&H](https://www.bhphotovideo.com/c/product/1870780-REG/dji_cp_fp_00000233_01_o4_air_unit_pro.html)
  showed the O4 Pro in stock at $229. The US DJI URL redirected to a
  storefront, so the DJI-direct quote is unused. The standard O4 was
  out of stock at the linked retailer.
- [ZoneFPV analog F5X without RX](https://zonefpv.com/products/iflight-nazgul-evoque-f5-v2-6s-5inch-freestyle-quadcopter-fpv-drone-mini-f722-55a-1-6w-vtx-xing-e-pro-2207?variant=48231339098360)
  was $399.96. [NewBeeDrone O4 F5D ELRS](https://newbeedrone.com/products/iflight-nazgul-evoque-f5-v2-o4-6s-hd)
  was $715.99. [Pyrodrone](https://pyrodrone.com/products/iflight-nazgul-evoque-f5d-v2-o4-6s-hd-deadcat-bnf-w-dji-o4-air-unit-pro-choose-receiver)
  listed the $814.99 PNP option as unavailable and the $834.99 ELRS
  option in stock. Its 7.5 min / 1480 mAh figure is separate from
  iFlight's 11.5 min / 1550 mAh comparison.

GetFPV and B&H required separate web checks. Automated HTTP failures
on those pages are flagged for review even when the listing can be
verified manually.

## Model and limits

- At sea level, `T = AUW_kg × 9.81` N and `A = discs × π × (D_m / 2)²`.
  Coaxial pairs above eight motors share a disc. Ideal induced power
  is `T^1.5 / sqrt(2 × 1.225 × A)` W. Divide by a rotor figure of merit
  of 0.60 and drivetrain efficiency of 0.75, then add 12 W for
  electronics with FPV or 5 W without it. The lower end of the
  efficiency ranges allows for small props and part-load losses.
  These are global calibration assumptions. The three comparisons
  are regression checks on the calibration set, not independent trials.
- Cruise uses 1.25× hover propulsion power and aggressive flight 2.5×.
  Auxiliary draw stays fixed. The simple duty factors do not model a
  particular route. Minutes = 60 × pack Wh × usable fraction / watts.
  The range varies usable energy from 70% to 80% with 75% for sizing
  and ranking, leaving a nominal 25% reserve. It shows reserve
  sensitivity only. Actual conditions can put flight time outside it.
- Generated packs use 140 Wh/kg LiPo or 210 Wh/kg Li-ion. The assumed
  label requirements are 95C and 10C respectively, drawn from pack
  classes in the database. Peak demand divided by 0.55 × label C
  sets minimum Ah. Nominal energy uses 3.7 V/cell. The solver searches
  up to the existing 52% AUW pack limit and reports only the energy
  the chosen mass can hold. It can substitute a catalog pack up to
  10% heavier than the sized pack within the limit, after checking
  endurance and current at the listed mass, Ah, Wh and C rating.
- Catalog searches require ESC continuous A ≥ 1.20 × motor peak A
  and peak pack demand ≤ 0.55 × label C × pack Ah. The derating
  is a design allowance. It does not measure sustained performance.
  Both searches use the same discharge check. Hover throttle is a
  square-law estimate, `sqrt(1 / thrust-to-weight)`.
- The fixed-build comparison helper still supports same-cell diameter
  proxies and interpolation. Its bounded extrapolation stops at the
  smaller of 25% of the end interval and 5% of the end diameter.
  Strict recommendations bypass that fallback. Generative mode keeps
  the generic diameter model.
- The top-speed model uses 3.6 V/cell under load as a sag allowance
  and 0.82 of voltage × KV for loaded RPM. It takes a prop's fractional
  slip when supplied. No current prop has that measurement, so the
  default estimates use 10–25% slip with 17.5% central. These are
  scenario assumptions. The solver has no pack resistance curves.
- The fixed builds isolate mass and energy. **None qualifies as a
  full-throttle catalog recommendation.** Nazgul requires 94.81C
  against 82.5C derated. CineLog35 requires 101.67C against 71.5C
  and its motor has only a 4″ bench point for a 3.5″ stand-in.
  Chimera's external pack has no documented C rating here. Its speed
  and Nazgul's speed assume the motor can reach the reference thrust.

## Generative mission checks

These two proprietary DJI aircraft have no matching parts in the
database. Both missions use zero payload with FPV and GPS enabled.
Neither mission closes under P0-1. The fallback figures below show
the closest candidates at the pack limit, so their mass and energy
cannot be interpreted as reproductions of the published aircraft.

| Mission | Published AUW / Wh | Before AUW / Wh | P0-1 fallback AUW / Wh | P0-1 cruise |
|---|---:|---:|---:|---:|
| Avata 2 | 377 g / 31.7 | 246 g / 12.15 | 2,306 g / 167.85 | 14.3–16.3 min |
| Mini 4 Pro | 249 g / 18.96 | 325 g / 26.17 | 1,845 g / 134.30 | 14.4–16.5 min |

## How each anchor was derived

All three catalog checks use four motors, FPV and no payload. Only
Chimera has GPS enabled. Nazgul and CineLog35 use freestyle with open
and ducted bodies respectively. Chimera uses long-range and open.

- **[Nazgul Evoque F5 V2 analog](https://shop.iflight.com/Nazgul-Evoque-F5-V2-6S-Pro1954)**: dry 419 g, takeoff
  ≈644 g with a 6S 1400 mAh pack, max speed 190 km/h, hover ≈11.5 min on
  a 6S 1550 mAh pack. Catalog build: Apex EVO 5″ frame (same 225 mm
  wheelbase), XING2 2207 1855KV (real: XING-E Pro 2207 1800KV), HQProp
  BMS 5.1×4.3×3, Tattu R-Line V5 1480 mAh 6S. AUW anchor = 419 g
  published dry + the pack's verified 237 g = 656 g. The separate
  [O4 HD](https://shop.iflight.com/index.php?product_id=2444&route=product%2Fproduct)
  lists 436 ±5 g dry and 11.5 min on 1550 mAh. The regression uses
  the analog weights throughout.
- **CineLog35 V3 O4 Pro** (GEPRC, geprc.com): dry 280 ±2 g (ELRS),
  recommended 6S 1100–1300 mAh, cruise 7–8.5 min, no published top speed.
  Catalog build uses the exact GEP-CL35 V3 frame from the catalog;
  T-Motor F2203.5 2850KV and HQProp T3.5×3.5×3 stand in for the real
  SPEEDX2 2105.5 2650KV / HQProp D-T90.
  The CNHL 1100 mAh 6S pack weighs 211 g. AUW anchor = 280 + 211 = 491 g.
- **Chimera7 Pro V2** (iFlight, shop.iflight.com): dry 725 g, takeoff
  1,621 ±5 g with the 6S 8000 mAh 21700 pack, max speed 140 km/h, hover
  ≈30 min. The fixture retains the earlier 271 g HD frame. The listed O4 kit
  weighs 355 g. In the HD comparison, EMAX ECO II
  2807 1300KV and HQProp 7×3.5×3 stand in for the XING2 2809 1250KV /
  HQ 7.5×3.7. The 8000 mAh pack is not in the catalog, so it is modeled
  at its published capacity (177.6 Wh) with its mass taken from
  iFlight's own two weights: 1,621 − 725 = 896 g.
- **DJI Avata 2** (DJI, dji.com/avata-2/specs): 377 g, 27 m/s (97.2 km/h,
  Manual mode), 23 min flight time, 4S Li-ion 31.7 Wh. Generative
  mission: 97.2 km/h, 23 min, ducted, freestyle.
- **DJI Mini 4 Pro** (DJI, dji.com/mini-4-pro/specs): <249 g, 16 m/s
  (57.6 km/h, Sport), 34 min flight time (DJI's method: constant
  21.6 km/h in a wind tunnel, flown to forced landing), 2S Li-ion
  18.96 Wh. Generative mission: 57.6 km/h, 34 min, long-range.

## Dropped candidates

- **Flywoo Explorer LR 4 V2** — Flywoo publishes no top speed, and its
  only endurance figure (28 min) is for a 4S 18650 Li-ion pack the
  catalog doesn't carry. The AUW-only check also missed badly (solver
  436 g vs a 285 g anchor from Flywoo's 179 g dry + the historical pack's
  106 g, +53%): the mass model's fixed electronics allowances are not
  built for gram-counted micro builds. Nothing honest to publish, so
  it is not in the set.
