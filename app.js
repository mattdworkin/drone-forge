"use strict";
/* DroneForge generative sizing engine — NO fixed catalog, NO hard limits.
   Give it any target and it synthesises a configuration: prop size and
   pitch, motor count, cell count, frame size and battery chemistry are
   all derived. When a target leaves the catalog world, the engine
   escalates through prototype technology tiers and says plainly which
   physical limit binds: drag power (grows with v^3), propeller tip Mach,
   or battery specific energy (Wh/kg). Estimates, not guarantees. */

const RHO = 1.225, G = 9.81, MACH = 343; // m/s, sea level

/* Battery technology tiers by specific energy. Start at LiPo; escalate
   only when the mass budget forces it. */
const CELL_TIERS = [
  { id:"lipo",  name:"LiPo pouch cells",               whkg:230, cost:1.0,  tier:0 },
  { id:"liion", name:"High-drain Li-ion cells",        whkg:265, cost:1.15, tier:0 },
  { id:"lis",   name:"Lithium-sulfur prototype packs", whkg:400, cost:2.6,  tier:1 },
  { id:"solid", name:"Solid-state prototype packs",    whkg:480, cost:4.0,  tier:2 },
];

/* Body styles change the physics, not just the picture: each carries its
   own drag, frontal-area, frame-mass and (for ducts) static-thrust model. */
const BODY_STYLES = {
  open:   { name:"Open frame",      frameMassMul:1.0,  priceMul:1.0,  thrustMul:1.0  },
  bullet: { name:"Bullet fuselage", frameMassMul:1.12, priceMul:1.35, thrustMul:1.0  },
  ducted: { name:"Ducted",          frameMassMul:1.18, priceMul:1.25, thrustMul:1.10 },
};
const bodyOf = inp => BODY_STYLES[inp.body] || BODY_STYLES.open;

/* ---- real-parts catalog: the verified database in parts.js
   (window.PARTS_DB) — every entry a real product, specs + prices
   checked against maker/bench data and store listings. Catalog mode
   searches only these parts: no invented components. ---- */
const CATALOG = window.PARTS_DB;
let CAT = null;   // catalog-mode result for the current render (null in generative mode)
let STLINFO = null;   // user's uploaded frame model: { name, sizeMm, volumeCm3, triCount, mounts }
const STL_MATS = { pla:["PLA", 1.24], petg:["PETG", 1.27], abs:["ABS", 1.05], tpu:["TPU", 1.21], carbon:["carbon plate", 1.55] };
const stlMaterial = () => STL_MATS[$("stlMat").value] || STL_MATS.pla; // [name, g/cm³] of the selected print material
const stlPrintG = () => STLINFO ? STLINFO.volumeCm3 * stlMaterial()[1] * 0.6 : 0;

/* The uploaded frame as a design constraint set. When a frame model is
   loaded, the solver designs AROUND it: detected motor mounts lock the
   motor count (high-confidence reads only — low-confidence reads cap
   props and wheelbase but leave the count to the user's override),
   prop diameter is capped by the frame's motor spacing, the wheelbase
   is the frame's, and the printed weight replaces the modeled frame. */
let SHARE_FRAME = null; // frame constraints carried in by a shared build link (no model file behind them)
function currentFrame(){
  if (!STLINFO && SHARE_FRAME){
    const sel = ($("frameMotors") || {}).value || "auto";
    return { n: sel !== "auto" ? +sel : SHARE_FRAME.n, wbMm: SHARE_FRAME.wb, maxPropIn: SHARE_FRAME.mp,
             printG: SHARE_FRAME.pg, detected: !!SHARE_FRAME.n, conf: SHARE_FRAME.n ? "high" : null,
             shared: true, name: SHARE_FRAME.nm || "shared frame" };
  }
  if (!STLINFO) return null;
  const m = STLINFO.mounts;
  const sel = ($("frameMotors") || {}).value || "auto";
  const impliedWb = Math.hypot(STLINFO.sizeMm.x, STLINFO.sizeMm.z);
  let n = null, wbMm, maxPropIn, detected = false, conf = null;
  // a read of fewer than 3 or more than 8 mounts carries no wheelbase or
  // prop cap — treat it as unread and use the footprint instead
  if (m && m.count && m.wheelbaseMm && m.maxPropIn){
    detected = true; conf = m.confidence;
    wbMm = m.wheelbaseMm; maxPropIn = m.maxPropIn;
    if (sel !== "auto") n = +sel;
    else if (m.confidence === "high") n = m.count;
  } else {
    wbMm = Math.round(impliedWb);
    maxPropIn = Math.round(impliedWb / (25.4 * 1.66) * 10) / 10;
    if (sel !== "auto") n = +sel;
  }
  return { n, wbMm, maxPropIn, printG: stlPrintG(), detected, conf, shared: false, name: STLINFO.name };
}

/* Print guidance for a frame that has to survive a specific design:
   the power class (from thrust loading, prop size and AUW) sets the
   material floor, wall count and infill the print needs — and the
   warnings when the selected material or the physics outruns it. */
function printGuidance(c, d, inp){
  const auw = d.bat.auwKg;
  const perMotorKgf = d.tw * auw / c.n;
  const peakA = CAT ? CAT.combo.M.peakA : perMotorPeakA(c.dIn, c.cells);
  let cls = 0;
  if (d.tw >= 10 || c.dIn >= 6.5 || perMotorKgf >= 2.2 || inp.topSpeed >= 220) cls = 2;
  else if (d.tw >= 6.5 || c.dIn >= 4.5 || auw >= 0.45) cls = 1;
  const table = [
    { name:"Light", mat:"PETG (PLA is fine at this power)", walls:"4 walls", infill:"~40% gyroid", factor:0.45 },
    { name:"Sport", mat:"PETG-CF or nylon (plain PETG as a floor)", walls:"5–6 walls", infill:"60–70% gyroid", factor:0.60 },
    { name:"High-power", mat:"CF-nylon (PA-CF) — or a printed body on carbon arms", walls:"6+ walls", infill:"80–100% in the arms", factor:0.75 },
  ];
  const g = { cls, ...table[cls], perMotorKgf, peakA, warnings: [] };
  const selMat = STLINFO ? ($("stlMat") || {}).value : null;
  if (cls === 2 && selMat === "pla") g.warnings.push("You have PLA selected: at this power level PLA arms flex under load and motor heat softens the mounts — this class wants CF-nylon.");
  if (cls === 1 && selMat === "pla") g.warnings.push("PLA will fly at this power, but arm flex costs tune quality and a hot motor can soften its mount — PETG is the floor here.");
  if (peakA >= 40) g.warnings.push(`Motors peak ≈${Math.round(peakA)} A each — mount heat is real: use your strongest material around the motor bosses and check mount temperature after the first hover.`);
  if (cls === 2) g.warnings.push("A fully printed frame is at the edge of its structural envelope at this power — treat arms as consumables and inspect for layer-line cracks after every hard landing.");
  return g;
}

/* Evaluate one concrete catalog combination with the same physics as the
   generative model, but real masses and the motor's measured thrust. */
function catalogDesign(F, M, P, B, inp){
  const n = 4, cells = B.cells, kv = M.kv, dIn = P.dIn;
  const modeledG = dryMassKg(n, dIn, inp) * 1000;
  const modeledFrameG = inp.frame ? inp.frame.printG : frameMassG(wheelbaseMm(dIn, n), n) * bodyOf(inp).frameMassMul;
  const modeledFM = modeledFrameG + motorMassG(dIn) * n;
  const dryKg = (modeledG - modeledFM + (inp.frame ? inp.frame.printG : F.massG) + M.massG * n) / 1000;
  const auwKg = dryKg + B.massG / 1000;
  const bs = bodyOf(inp);
  const { cd, frontal } = aeroModel(inp, auwKg);
  const tip = tipSpeedMs(dIn, P.pitchRatio, cells, kv);
  const tipDerate = tip > 0.9 * MACH ? Math.pow(0.9 * MACH / tip, 2) : 1;
  const thrustPer = M.thrustKgf * Math.pow(dIn / M.propRef, 2.15) * tipDerate * bs.thrustMul;
  const Tstatic = n * thrustPer * G;
  const vp = pitchSpeedMs(dIn, P.pitchRatio, cells, kv);
  const vmax = vmaxMs(Tstatic, vp, cd, frontal, auwKg);
  const estFlightMin = B.wh * 0.8 / (hoverW(auwKg) * 1.25) * 60;
  const cfg = { n, dIn, pitchRatio:P.pitchRatio, cells, kv, wb: inp.frame ? inp.frame.wbMm : F.wb, frontal, cd, tip, vmax:vmax * 3.6, tw:n * thrustPer / auwKg };
  const bat = { tier:CELL_TIERS[0], wh:B.wh, battKg:B.massG / 1000, auwKg, frac:(B.massG / 1000) / auwKg, closed:true };
  return { cfg, bat, estFlightMin, combo:{ F, M, P, B } };
}

function solveCatalog(inp){
  let best = null, bestKey = null, fastest = null, evaluated = 0;
  // with the user's own frame loaded, catalog frames drop out of the
  // search — their frame's spacing gates the props instead, and the
  // frame-dependent fit gates (motor bolt pattern, stack mounting)
  // can't be checked, so they're skipped rather than guessed
  const frameList = inp.frame ? [CATALOG.frames[0]] : CATALOG.frames;
  for (const F of frameList) for (const M of CATALOG.motors) for (const P of CATALOG.props) for (const B of CATALOG.batteries) for (const S of CATALOG.stacks){
    if (P.dIn > (inp.frame ? inp.frame.maxPropIn : F.propIn) + 0.05) continue; // prop must fit the frame
    if (P.dIn > M.propRef + 0.05) continue;               // motor can't swing a bigger prop than it was benched on
    if (!inp.frame && F.motorMountMm.length && M.mountMm && !F.motorMountMm.includes(M.mountMm)) continue; // motor bolts must match the frame's arms
    if (!inp.frame && F.stackMm.length && !F.stackMm.includes(S.mountMm)) continue; // stack must bolt into the frame
    if (B.cells > M.maxCells || B.cells > S.maxCells) continue;
    if (M.peakA > S.escA) continue;
    evaluated++;
    const r = catalogDesign(F, M, P, B, inp);
    r.combo.S = S;
    if (!fastest || r.cfg.vmax > fastest.cfg.vmax) fastest = r;
    const meetsSpeed = r.cfg.vmax >= inp.topSpeed, meetsTime = r.estFlightMin >= inp.flightTime;
    const cost = (inp.frame ? Math.round(inp.frame.printG * 0.025 * 100) / 100 : F.price) + 4 * M.price + P.price * Math.ceil(3 / P.setsPerUnit) + 2 * B.price + S.price;
    const rank = meetsSpeed && meetsTime ? 0 : meetsSpeed ? 1 : meetsTime ? 2 : 3;
    // within a rank, get as close to the missed target as possible:
    // both met → lightest; speed only → longest endurance; otherwise → fastest
    const closeness = rank === 0 ? r.bat.auwKg : rank === 1 ? -r.estFlightMin : -r.cfg.vmax;
    const key = [rank, closeness, r.bat.auwKg, cost];
    if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] &&
        (key[1] < bestKey[1] - 1e-9 || (Math.abs(key[1] - bestKey[1]) <= 1e-9 &&
        (key[2] < bestKey[2] - 1e-9 || (Math.abs(key[2] - bestKey[2]) <= 1e-9 && key[3] < bestKey[3])))))){
      best = r; bestKey = key; best.meetsSpeed = meetsSpeed; best.meetsTime = meetsTime;
    }
  }
  return { best, fastest, evaluated };
}

function solveCatalogMode(inp){
  const { best, fastest, evaluated } = solveCatalog(inp);
  if (!best){ CAT = null; return solve(inp); }
  CAT = { combo: best.combo, estFlightMin: best.estFlightMin, meetsSpeed: best.meetsSpeed,
          meetsTime: best.meetsTime, evaluated, fastestVmax: fastest.cfg.vmax };
  const c = best.cfg;
  let level, label, binding;
  if (best.meetsSpeed && best.meetsTime){
    level = 0; label = "BUILDABLE TODAY — all catalog parts";
    binding = `Every component below is a real, buyable product — the solver searched ${evaluated} catalog combinations and this one meets both targets (${inp.topSpeed} km/h and ${inp.flightTime} min cruise).`;
  } else if (best.meetsSpeed){
    level = 1; label = "CATALOG BUILD — endurance short";
    binding = `This all-real-parts build reaches ${Math.round(c.vmax)} km/h, but its pack gives ≈${Math.round(best.estFlightMin)} min cruise against your ${inp.flightTime} min — a bigger or Li-ion pack would close the gap, and neither is in the catalog yet.`;
  } else {
    level = 2; label = "CATALOG LIMIT — no buyable build reaches the target";
    binding = `The fastest all-catalog combination manages ≈${Math.round(fastest.cfg.vmax)} km/h against your ${inp.topSpeed} km/h target. Below is the closest build that actually exists — switch back to Generative mode to see what the target really takes.`;
  }
  return { cfg: c, bat: best.bat, tw: c.tw, level, label, binding };
}

/* ---- real-world products (verified Dec 2026: names, prices, links) ----
   When the generated spec lands inside a real product's envelope, the BOM
   swaps in that product at its real listed price and links its page. */
const REAL = {
  frame5: { name:"ImpulseRC Apex EVO 5\" frame kit — Mr Steele Edition", maker:"ImpulseRC / GetFPV", price:142.99,
            url:"https://www.getfpv.com/impulserc-apex-evo-5-fpv-frame-kit-mr-steele-version.html" },
  motor5: { name:"T-Motor F60 Pro V 2207.5", maker:"T-Motor (official store)", price:26.90, kvOptions:[1750, 1950, 2020, 2550], thrustKgf:1.99,
            url:"https://www.t-hobby.com/products/brushless-motor-for-fpv-drones-60pro-v-2207-5?variant=35ddd7e9-2b6a-419f-a056-e13042272b13" },
  motorsBrowse: { name:"T-Motor motor range (larger stators)", maker:"Pyrodrone", url:"https://pyrodrone.com/collections/t-motor-motors" },
  stack6: { name:"SpeedyBee F405 V4 BLS 55A stack (3–6S)", maker:"SpeedyBee (official store)", price:65.99,
            url:"https://www.speedybee.com/speedybee-f405-v4-bls-55a-30x30-fc-esc-stack/?setCurrencyId=2" },
  props5: { name:"HQProp BMS 5.1x4.3x3 racing propellers (set of 4)", maker:"HQProp / RC-N-Go", price:3.99,
            url:"https://www.rc-n-go.com/collections/propellers/products/hqprop-bms-racing-5-1x4-3-3-blade-propellers-gray" },
  batt6: { name:"Tattu R-Line V5 1480mAh 6S 150C LiPo", maker:"Gens Ace / Tattu (official store)", price:36.99, wh:32.9,
            url:"https://genstattu.com/tattu-r-line-version-5-0-1480mah-6s-150c-22-2v-lipo-battery-pack-with-xt60-plug/" },
  batt4: { name:"Tattu R-Line V5 1300mAh 4S 150C LiPo", maker:"Gens Ace / Tattu (official store)", price:29.99, wh:19.2,
            url:"https://genstattu.com/tattu-r-line-version-5-0-1300mah-4s-14-8v-150c-lipo-battery-pack-with-xt60-plug/" },
  fpvPro: { name:"DJI O4 Air Unit Pro", maker:"DJI (official store)", price:229.00,
            url:"https://store.dji.com/ph/product/dji-o4-air-unit-pro?from=site-nav&set_region=PH" },
  drones: [
    { name:"iFlight Nazgul Evoque F5 V2 6S BNF", maker:"iFlight (official store)", price:329.99, propIn:5, maxSpeed:190, hoverMin:7.5,
      url:"https://shop.iflight.com/Nazgul-Evoque-F5-V2-6S-Pro1954?search=evoque&page=2" },
    { name:"iFlight Chimera7 Pro V2 6S BNF", maker:"iFlight (official store)", price:499.99, propIn:7.5, maxSpeed:140, hoverMin:25,
      url:"https://shop.iflight.com/iflight-quads-cat25/Chimera7-Pro-V2-6S-Pro1947?sort=p.sort_order&order=ASC&limit=15" },
  ],
};
const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text} ↗</a>`;

/* Real builds people actually spec — the practical front door. */
const PRESETS = {
  freestyle: { topSpeed:150, flightTime:6,  payload:120, style:"freestyle", body:"open", fpv:true,  gps:false },
  race:      { topSpeed:190, flightTime:3,  payload:0,   style:"race",      body:"open", fpv:true,  gps:false },
  longrange: { topSpeed:120, flightTime:25, payload:120, style:"longrange", body:"open", fpv:true,  gps:true  },
  cinewhoop: { topSpeed:80,  flightTime:6,  payload:250, style:"freestyle", body:"ducted", fpv:true,  gps:false },
  sub250:    { topSpeed:90,  flightTime:12, payload:0,   style:"longrange", body:"open",   fpv:true,  gps:true  },
  speedrun:  { topSpeed:260, flightTime:4,  payload:0,   style:"speed",     body:"bullet", fpv:true,  gps:true  },
};

/* ---- component models (empirical, calibrated to real builds) ---- */
const motorThrustKgf = dIn => 0.045 * Math.pow(dIn, 2.15);   // per motor, static
const motorMassG     = dIn => 9 + 26 * Math.pow(dIn / 5.1, 2.2);
const perMotorPeakA  = (dIn, cells) => 20 * motorThrustKgf(dIn) * Math.pow(5.1 / dIn, 0.8) * (cells / 6);
const motorPrice     = dIn => 14 + dIn * 2.2;
const wheelbaseMm    = (dIn, n = 4) => Math.round(Math.max(dIn * 38 + 40,
  (dIn * 25.4 * 1.06) / Math.sin(Math.PI / n))); // motor ring must clear the prop discs
const frameMassG     = (wb, n) => 118 * Math.pow(wb / 225, 2.1) * Math.pow(n / 4, 0.45) * (wb < 190 ? 0.55 : 1);
const framePrice     = (wb, n, custom) => (45 + wb * 0.2 + Math.max(0, n - 4) * 18) * (custom ? 1.8 : 1);
const hoverW         = auwKg => 135 * Math.pow(auwKg, 1.35);
const SLIP = 0.78;

function revPerSec(cells, kv){ return kv * cells * 4.2 * 0.82 / 60; }
function pitchSpeedMs(dIn, pitchRatio, cells, kv){
  return revPerSec(cells, kv) * pitchRatio * dIn * 0.0254 * SLIP;
}
function tipSpeedMs(dIn, pitchRatio, cells, kv){
  return Math.PI * dIn * 0.0254 * revPerSec(cells, kv);
}

/* Drag model shared by the generative and catalog solvers. Bullet Cd
   validated Dec 2026 vs NeuralFoil/Hoerner (src/AERO.md): clean body
   ≈0.08, so 0.35 keeps a ~4x appendage allowance. Duct rings are
   draggy at speed. */
function aeroModel(inp, auwKg){
  const aero = inp.topSpeed > 200 || inp.style === "longrange";
  let cd = aero ? 0.78 : 0.92, frMul = aero ? 0.78 : 1;
  if (inp.body === "bullet"){ cd = 0.35; frMul = 0.80; }
  if (inp.body === "ducted"){ cd = Math.max(cd, 0.95); frMul = 1.10; }
  return { cd, frontal: 0.0038 * Math.pow(auwKg, 0.62) * frMul };
}

/* Top speed is where falling thrust (linear to pitch speed) meets the
   thrust required to hold altitude against drag. Swept, not solved
   closed-form, so the transonic derate upstream stays honest. */
function vmaxMs(Tstatic, vp, cd, frontal, auwKg){
  let vmax = 0;
  for (let v = 0; v <= 220; v += 0.5){
    const drag = 0.5 * RHO * cd * frontal * v * v;
    const req = Math.sqrt(drag * drag + Math.pow(auwKg * G, 2));
    if (Tstatic * Math.max(0, 1 - v / vp) >= req) vmax = v; else if (v > 5) break;
  }
  return vmax;
}

function dryMassKg(n, dIn, inp){
  const wb = wheelbaseMm(dIn, n);
  const micro = dIn < 4; // toothpick class: AIO board, light camera, minimal hardware
  const frameG = inp.frame ? inp.frame.printG : frameMassG(wb, n) * bodyOf(inp).frameMassMul;
  const g = frameG + motorMassG(dIn) * n
          + (micro ? 28 : 95) + (inp.fpv ? (micro ? 18 : 32) : 0) + (inp.gps ? 12 : 0)
          + (micro ? 22 : 60) + inp.payload;
  return g / 1000;
}

/* Battery sizing with a damped fixed point (hover power grows faster
   than linearly with mass, so a naive loop diverges on silly inputs —
   divergence is itself the answer: that tier cannot close the design). */
function sizeBattery(dryKg, flightTimeMin, minWh = 0){
  for (const tier of CELL_TIERS){
    let battKg = Math.max(0.2, dryKg * 0.4), prev = 0;
    for (let i = 0; i < 40; i++){
      const auw = dryKg + battKg;
      const wh = hoverW(auw) * 1.25 * (flightTimeMin / 60) / 0.8;
      const next = Math.min(Math.max(wh, minWh) / tier.whkg, dryKg * 6);
      battKg = 0.5 * battKg + 0.5 * next;
      if (Math.abs(battKg - prev) < 0.005) break;
      prev = battKg;
    }
    const auwKg = dryKg + battKg;
    const wh = Math.max(hoverW(auwKg) * 1.25 * (flightTimeMin / 60) / 0.8, minWh);
    const frac = battKg / auwKg;
    if (frac <= 0.52) return { tier, wh, battKg, auwKg, frac, closed: true };
    if (tier.id === "solid") return { tier, wh, battKg, auwKg, frac, closed: false };
  }
}

/* One full candidate design. */
function fullDesign(n, dIn, pitchRatio, inp){
  const cellsOptions = dIn < 5 ? [4, 6, 8] : dIn < 8 ? [6, 8, 12] : dIn < 13 ? [8, 12, 14] : [12, 14, 16, 20];
  const vpTarget = 1.15 * (inp.topSpeed / 3.6);
  let cells = cellsOptions[0], kv = 1200, bestErr = 1e9;
  for (const s of cellsOptions){
    const kvNeed = vpTarget / (s * 4.2 * 0.82 / 60 * pitchRatio * dIn * 0.0254 * SLIP);
    const err = Math.abs(Math.log(kvNeed / 1200));
    if (err < bestErr){ bestErr = err; cells = s; kv = Math.max(90, Math.round(kvNeed / 10) * 10); }
  }
  const dryKg = dryMassKg(n, dIn, inp);
  // a pack is sized by discharge as well as energy: full-throttle current
  // at a best-case 150C rating sets a floor on capacity
  const minWh = (perMotorPeakA(dIn, cells) * n / 150) * cells * 3.7;
  const bat = sizeBattery(dryKg, inp.flightTime, minWh);
  const wb = inp.frame ? inp.frame.wbMm : wheelbaseMm(dIn, n);
  const bs = bodyOf(inp);
  const { cd, frontal } = aeroModel(inp, bat.auwKg);
  const tip = tipSpeedMs(dIn, pitchRatio, cells, kv);
  // transonic tips destroy prop efficiency — derate thrust hard past Mach 0.9
  const tipDerate = tip > 0.9 * MACH ? Math.pow(0.9 * MACH / tip, 2) : 1;
  const Tstatic = n * motorThrustKgf(dIn) * G * tipDerate * bs.thrustMul; // ducts add ~10% static thrust
  const vp = pitchSpeedMs(dIn, pitchRatio, cells, kv);
  const vmax = vmaxMs(Tstatic, vp, cd, frontal, bat.auwKg);
  return { n, dIn, pitchRatio, cells, kv, wb, frontal, cd, tip,
           vmax: vmax * 3.6, bat, tw: n * motorThrustKgf(dIn) / bat.auwKg * bs.thrustMul };
}

function solve(inp){
  const twTarget = inp.style === "race" ? 9 : inp.style === "freestyle" ? 8 : 7;
  let best = null, bestScore = -1, bestMeet = null;
  for (const n of (inp.frame && inp.frame.n ? [inp.frame.n] : [4, 6, 8, 12, 16])){
    // base prop size from the thrust need at a provisional mass
    const provKg = dryMassKg(n, 6, inp) * 1.6;
    const dBase = Math.min(20, Math.max(3.5, Math.pow(twTarget * provKg / n / 0.045, 1 / 2.15)));
    for (const scale of [0.55, 0.7, 0.85, 1, 1.3, 1.7, 2.2, 2.8]){
      let dIn = Math.min(24, Math.max(2.5, dBase * scale));
      if (inp.frame) dIn = Math.min(dIn, inp.frame.maxPropIn); // the user's frame caps prop size
      for (const pr of [0.8, 1.0, 1.25, 1.5]){
        const c = fullDesign(n, dIn, pr, inp);
        const meets = c.vmax >= inp.topSpeed && c.tip < 0.85 * MACH && c.bat.closed;
        // among designs that meet the target, the lightest is the practical
        // one — with a small penalty per extra motor (fewer, simpler wins ties)
        const meetScore = c.bat.auwKg + 0.02 * (c.n - 4);
        if (meets && (!bestMeet || meetScore < bestMeet._meetScore)){ c._meetScore = meetScore; bestMeet = c; }
        // fallback ranking: reward speed, punish supersonic tips and unclosed batteries
        let score = c.vmax - Math.max(0, c.tip - 0.9 * MACH) * 0.9 - (c.bat.closed ? 0 : 60);
        if (score > bestScore){ bestScore = score; best = c; }
      }
    }
  }
  if (bestMeet) best = bestMeet;
  const c = best, bat = c.bat;

  /* ---- feasibility verdict ---- */
  const vRatio = c.vmax / inp.topSpeed;
  const beyondCatalog = c.dIn > 8.5 || c.cells > 8 || c.n > 8 || bat.tier.tier > 0 || inp.topSpeed > 260 || c.pitchRatio > 1.0;
  let level, label, binding;
  if (!bat.closed){
    level = 3; label = "PHYSICS WALL — battery specific energy";
    binding = `Even solid-state prototype cells (480 Wh/kg) would have to be about ${Math.round(bat.frac * 100)}% of the aircraft's mass to cruise ${inp.flightTime} min at this size — the design cannot close. This mission needs a chemistry well past 480 Wh/kg, or a hybrid turbine-generator like real long-endurance aircraft use.`;
  } else if (c.tip >= 0.95 * MACH && vRatio < 1){
    level = 3; label = "PHYSICS WALL — propeller tip speed";
    binding = `Reaching ${inp.topSpeed} km/h on propellers means tip speeds around Mach ${(c.tip / MACH).toFixed(2)}. Past ~Mach 0.85 props lose efficiency violently; the estimate tops out at ${Math.round(c.vmax)} km/h. Past this corner the real world switches to ducted fans or jets — a different aircraft.`;
  } else if (vRatio < 0.8){
    level = 3; label = "PHYSICS WALL — drag";
    binding = `Best achievable estimate is ${Math.round(c.vmax)} km/h. Drag power grows with the cube of speed — holding ${inp.topSpeed} km/h would take roughly ${Math.pow(inp.topSpeed / Math.max(c.vmax, 1), 3).toFixed(1)}× the power this configuration can carry. The shape, not the motors, is the limit.`;
  } else if (vRatio < 1 || beyondCatalog){
    level = 2; label = "BEYOND CATALOG — extrapolated design";
    binding = vRatio < 1
      ? `No configuration quite reaches ${inp.topSpeed} km/h — this is the closest physics allows (${Math.round(c.vmax)} km/h, ${c.n} motors, ${c.dIn.toFixed(1)}" props at pitch ratio ${c.pitchRatio}). Everything below is generated, not picked from a shelf.`
      : `This target leaves the catalog behind (${c.dIn.toFixed(1)}" props, ${c.cells}S, ${bat.tier.name.toLowerCase()}). The parts below are extrapolated — custom fabrication and prototype sourcing, priced accordingly.`;
  } else if (bat.tier.tier > 0 || c.dIn > 7.5 || c.cells > 6 || inp.body === "bullet"){
    level = 1; label = "CUSTOM / PROTOTYPE PARTS";
    binding = inp.body === "bullet"
      ? "Buildable, but the streamlined fuselage is a fabricated shell (molded composite or printed), not a shelf part — the drag benefit is real, the sourcing is custom."
      : "Buildable, but not off the shelf: oversized or prototype components are doing real work in this design.";
  } else {
    level = 0; label = "BUILDABLE TODAY — catalog parts";
    binding = "Everything in this design is a part class you can buy today.";
  }
  if (inp.frame && vRatio < 1 && c.dIn >= inp.frame.maxPropIn - 0.05)
    binding += ` Your frame's motor spacing caps propellers at ${inp.frame.maxPropIn.toFixed(1)}" — a larger frame is what this target needs.`;
  return { cfg: c, bat, tw: c.tw, level, label, binding };
}

/* ------------------------------- UI ------------------------------- */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const unesc = s => s.replace(/&(amp|lt|gt|quot|#39);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" }[k])); // inverse of esc, for plain-text copies
const money = n => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* Everything the solver needs, read from the form. */
function readInputs(){
  return {
    topSpeed: Math.max(1, +$("topSpeedNum").value || 0),
    flightTime: Math.max(1, +$("flightTimeNum").value || 0),
    payload: Math.max(0, +$("payloadNum").value || 0),
    style: $("style").value,
    body: $("body").value,
    partsMode: $("partsMode").value,
    fpv: $("fpv").checked, gps: $("gps").checked,
    budget: parseFloat($("budget").value) || 0,
    frame: currentFrame(),
  };
}

/* The solver can come back empty-handed on numbers far outside any
   aircraft (say, a one-tonne payload for hours). Say so, and clear every
   output so nothing from the previous design is mistaken for this one. */
function renderNoDesign(inp){
  CAT = null;
  window.__dfDesign = null;
  lastShopping = lastFitReport = "";
  $("verdict").className = "verdict lvl3";
  $("verdict").innerHTML = `<b>NO DESIGN FOUND</b><span>The solver found no aircraft for these numbers. ${inp.frame
    ? "Check that your frame model was exported in millimeters, or ease the speed, flight time or payload."
    : "Ease the speed, flight time or payload and it will try again."}</span>`;
  for (const id of ["bomBody", "realMatches", "checks", "headlineStats", "reqList", "droneSvg"]) $(id).innerHTML = "";
  $("reqList").innerHTML = `<li class="empty">No requirements yet: there is no design for the current numbers.</li>`;
  $("bomBody").innerHTML = `<tr><td colspan="5" class="empty">No parts yet: there is no design for the current numbers.</td></tr>`;
  $("bomTotal").textContent = "—";
  $("bomTotal").classList.remove("over");
  $("budgetMsg").textContent = "";
  $("fitPanel").hidden = true;
  $("copyBtn").disabled = $("stepBtn").disabled = true;
  if (window.DroneViz) DroneViz.clear();
}

function render(){
  const inp = readInputs();
  // set before anything below builds a link, so the fit report's is current
  lastShare = { v: 1, ts: inp.topSpeed, ft: inp.flightTime, pl: inp.payload, st: inp.style, bd: inp.body,
    pm: inp.partsMode, fpv: inp.fpv ? 1 : 0, gps: inp.gps ? 1 : 0, bg: inp.budget || 0,
    fr: inp.frame ? { n: inp.frame.n, wb: inp.frame.wbMm, mp: inp.frame.maxPropIn, pg: Math.round(inp.frame.printG), nm: inp.frame.name } : null };
  $("topSpeed").value = Math.min(600, inp.topSpeed);
  $("flightTime").value = Math.min(240, inp.flightTime);
  $("payload").value = Math.min(5000, inp.payload);
  $("speedOut").textContent = inp.topSpeed + " km/h";
  $("timeOut").textContent = inp.flightTime + " min";
  $("payloadOut").textContent = inp.payload >= 1000 ? (inp.payload / 1000) + " kg" : inp.payload + " g";

  CAT = null;
  let d;
  try { d = inp.partsMode === "catalog" ? solveCatalogMode(inp) : solve(inp); }
  catch (e) {
    console.warn("DroneForge: the solver returned no design", e);
    renderNoDesign(inp);
    return;
  }
  const c = d.cfg;
  $("copyBtn").disabled = $("stepBtn").disabled = false;
  window.__dfDesign = { wb: c.wb, n: c.n, dIn: c.dIn, cells: c.cells, body: inp.body };
  const custom = d.level >= 1;
  const bs = bodyOf(inp);

  const vEl = $("verdict");
  vEl.className = "verdict lvl" + d.level;
  vEl.innerHTML = `<b>${d.label}</b><span>${d.binding}</span>`;

  /* BOM — real products are swapped in wherever the generated spec
     lands inside a real product's envelope (tagged "real", real price). */
  const inBand = (x, lo, hi) => x >= lo && x <= hi;
  const stlMatName = STLINFO ? stlMaterial()[0] : null;
  const filamentCost = inp.frame ? Math.round(inp.frame.printG * 0.025 * 100) / 100 : 0;
  const mFrame = !inp.frame && inBand(c.dIn, 4.6, 5.6) && c.n === 4 && inp.body === "open";
  const mMotor = inBand(c.dIn, 4.6, 5.6) && c.cells <= 6;
  const mStack = c.cells <= 6 && c.n === 4;
  const mProps = inBand(c.dIn, 4.9, 5.3) && c.pitchRatio <= 1.0;
  const mBatt  = d.bat.tier.id === "lipo" && (c.cells === 6 || c.cells === 4);
  const battReal = CAT ? null : (mBatt ? (c.cells === 6 ? REAL.batt6 : REAL.batt4) : null);
  const lines = [];
  const add = (part, item, qty, unit, tag) => lines.push({ part, item, qty, unit, total: qty * unit, tag });
  if (CAT){
    const { F, M, P, B, S } = CAT.combo;
    const plink = p => `${link(p.url, p.name)} — ${p.maker}`;
    if (inp.frame) add("Airframe", `Your printed frame — ${esc(inp.frame.name)} (≈${Math.round(inp.frame.printG)} g${stlMatName ? " in " + stlMatName : ""}, filament ≈${money(filamentCost)})`, 1, filamentCost, "your frame");
    else add("Airframe", plink(F), 1, F.price, "real product");
    add("Motors", plink(M), inp.frame && inp.frame.n ? inp.frame.n : 4, M.price, "real product");
    add("Flight stack", plink(S), 1, S.price, "real product");
    add("Propellers", plink(P), Math.ceil(3 / P.setsPerUnit), P.price, "real product");
    add("Battery", plink(B), 2, B.price, "real product");
    add("FPV system", inp.fpv ? (inp.topSpeed > 200
        ? "Analog FPV camera + VTX (sub-25 g class)"
        : `${link(REAL.fpvPro.url, REAL.fpvPro.name)} — ${REAL.fpvPro.maker}`) : "None — line-of-sight build",
      inp.fpv ? 1 : 0, inp.fpv ? (inp.topSpeed > 200 ? 34.99 : REAL.fpvPro.price) : 0,
      inp.fpv ? (inp.topSpeed > 200 ? "" : "real product") : "excluded");
    add("Navigation", inp.gps ? "GPS + compass module (BN-880 class)" : "None fitted", inp.gps ? 1 : 0, inp.gps ? 27.99 : 0, inp.gps ? "" : "excluded");
    add("Receiver", "ExpressLRS 2.4 GHz receiver", 1, 19.99, "");
    add("Buzzer", "Self-powered lost-model buzzer", 1, 12.99, "");
    add("Payload", inp.payload > 0 ? `Action camera / payload, ${inp.payload} g class` : "None", inp.payload > 0 ? 1 : 0, inp.payload > 0 ? 399.99 : 0, inp.payload > 0 ? "" : "excluded");
    add("Consumables", "Hardware kit: straps, mounts, threadlocker, spares", 1, 19.99, "");
  } else {
  add("Airframe", inp.frame ? `Your printed frame — ${esc(inp.frame.name)}, ${c.wb} mm wheelbase, ${c.n}-motor layout (≈${Math.round(inp.frame.printG)} g${stlMatName ? " in " + stlMatName : ""}, filament ≈${money(filamentCost)})`
                         : mFrame ? `${link(REAL.frame5.url, REAL.frame5.name)} — ${REAL.frame5.maker}`
                         : inp.body === "bullet" ? `Streamlined fuselage shell + carbon chassis, ${c.wb} mm wheelbase, ${c.n}-motor layout`
                         : inp.body === "ducted" ? `Carbon frame with duct rings, ${c.wb} mm wheelbase, ${c.n}-motor layout`
                         : `Carbon frame, ${c.wb} mm wheelbase, ${c.n}-motor layout`, 1,
      inp.frame ? filamentCost : mFrame ? REAL.frame5.price : framePrice(c.wb, c.n, custom) * bs.priceMul, inp.frame ? "your frame" : mFrame ? "real product" : (custom ? "extrapolated" : ""));
  const kvReal = mMotor ? REAL.motor5.kvOptions.reduce((a, b) => Math.abs(b - c.kv) < Math.abs(a - c.kv) ? b : a) : null;
  add("Motors", mMotor ? `${link(REAL.motor5.url, REAL.motor5.name + " " + kvReal + "KV")} — ${REAL.motor5.maker}`
                       : `Brushless motor, ${c.kv}KV, sized for ${c.dIn.toFixed(1)}" props (${c.cells}S)`, c.n,
      mMotor ? REAL.motor5.price : motorPrice(c.dIn), mMotor ? "real product" : (c.dIn > 8.5 ? "extrapolated" : ""));
  add("Flight controller + ESC", mStack ? `${link(REAL.stack6.url, REAL.stack6.name)} — ${REAL.stack6.maker}`
                       : (c.n > 4 ? `H7 FC + dual ESC stacks, ${c.cells}S rated` : `H7 FC + 4-in-1 ESC stack, ${c.cells}S rated`),
      1, mStack ? REAL.stack6.price : 120 + c.cells * 6 + (c.n > 4 ? 90 : 0), mStack ? "real product" : (c.cells > 8 ? "extrapolated" : ""));
  add("Propellers", mProps ? `${link(REAL.props5.url, REAL.props5.name)} — ${REAL.props5.maker}`
                       : `${c.dIn.toFixed(1)}" propellers, pitch ratio ${c.pitchRatio} — 3 sets`, 3,
      mProps ? REAL.props5.price : 2 + c.dIn * 0.8, mProps ? "real product" : (c.pitchRatio > 1.0 ? "custom pitch" : ""));
  add("Battery", battReal ? `${link(battReal.url, battReal.name)} — ${battReal.maker} (×2 packs)`
                       : `${d.bat.tier.name} — ${Math.round(d.bat.wh)} Wh per pack, 2 packs`, 2,
      battReal ? battReal.price : d.bat.wh * 0.62 * d.bat.tier.cost, battReal ? "real product" : (d.bat.tier.tier > 0 ? "prototype" : ""));
  if (inp.fpv) add("FPV system", inp.topSpeed > 200 ? "Analog FPV camera + 800 mW VTX (digital latency costs control margin at speed)"
                       : `${link(REAL.fpvPro.url, REAL.fpvPro.name)} — ${REAL.fpvPro.maker}`, 1,
      inp.topSpeed > 200 ? 64.98 : REAL.fpvPro.price, inp.topSpeed > 200 ? "" : "real product");
  if (inp.gps) add("Navigation", "M10 GPS + compass (Kalman speed telemetry)", 1, 29.99, "");
  add("Receiver", "ExpressLRS receiver", 1, 14.99, "");
  add("Safety", "Self-powered lost-model buzzer", 1, 12.99, "");
  if (inp.payload >= 100) add("Payload mount", "TPU / carbon payload mount and vibration damping", 1, 9.99 + inp.payload * 0.01, inp.payload > 2000 ? "custom" : "");
  add("Consumables", "Hardware kit: straps, mounts, threadlocker, spares", 1, 19.99, "");
  }

  const total = lines.reduce((s, l) => s + l.total, 0);
  $("bomBody").innerHTML = lines.map(l =>
    `<tr role="row"><th scope="row" role="rowheader">${l.part}</th><td role="cell" class="item">${l.item}${l.tag ? ` <em class="tag">${l.tag}</em>` : ""}</td>` +
    `<td role="cell" class="num" data-label="Qty">${l.qty}</td><td role="cell" class="num" data-label="Unit">${money(l.unit)}</td><td role="cell" class="num" data-label="Line total">${money(l.total)}</td></tr>`).join("");
  const totEl = $("bomTotal");
  totEl.textContent = money(total);
  totEl.classList.toggle("over", inp.budget > 0 && total > inp.budget);
  $("budgetMsg").textContent = inp.budget > 0 ? (total > inp.budget
    ? `Over your ${money(inp.budget)} cap by ${money(total - inp.budget)}. At extreme targets the physics sets the price — something has to give.`
    : `Inside your ${money(inp.budget)} cap by ${money(inp.budget - total)}.`) : "";

  /* real-world matches panel */
  if (CAT){
    const { F, M, P, B } = CAT.combo;
    $("realMatches").innerHTML = `<h3>Catalog coverage</h3>` +
      (inp.frame
        ? `<div class="match"><span>Searched <b>${CAT.evaluated} combinations</b> of the verified catalog against <b>your frame</b> (props ≤ ${inp.frame.maxPropIn.toFixed(1)}″, printed weight in the mass budget). Chosen powertrain: ${M.name} · ${P.name.split(" propellers")[0]} props · ${B.name}.</span></div>`
        : `<div class="match"><span>Searched <b>${CAT.evaluated} combinations</b> from the verified database (${CATALOG.frames.length} frames · ${CATALOG.motors.length} motors · ${CATALOG.props.length} props · ${CATALOG.batteries.length} packs · ${CATALOG.stacks.length} stacks, all checked ${CATALOG.verified}) — fit-gated on prop clearance, motor bolt pattern, stack mounting, cell count and ESC current before any physics ran. Chosen: ${F.name.split(" frame")[0]} frame · ${M.name} · ${P.name.split(" propellers")[0]} props · ${B.name}.</span></div>`) +
      (CAT.meetsSpeed && CAT.meetsTime
        ? `<div class="match"><span>This combination meets both of your targets with parts you can order today.</span></div>`
        : `<div class="match gap"><span>Gap to target: ${!CAT.meetsSpeed ? `top speed ≈${Math.round(CAT.fastestVmax)} km/h is the fastest the catalog goes` : ""}${!CAT.meetsSpeed && !CAT.meetsTime ? "; " : ""}${!CAT.meetsTime ? `cruise ≈${Math.round(CAT.estFlightMin)} min on the chosen pack` : ""}. Generative mode shows what closing the gap would take.</span></div>`);
  } else {
  const gaps = [];
  if (!mMotor && c.dIn > 5.6) gaps.push(`Motors for ${c.dIn.toFixed(1)}" props at ${c.kv}KV are industrial/custom — closest buyable range: ${link(REAL.motorsBrowse.url, REAL.motorsBrowse.name)} (${REAL.motorsBrowse.maker}).`);
  if (!mProps && c.dIn > 5.3) gaps.push(`No production propeller matches ${c.dIn.toFixed(1)}" at pitch ratio ${c.pitchRatio} — this diameter/pitch is CNC or composite custom territory.`);
  if (d.bat.tier.tier > 0) gaps.push(`${d.bat.tier.name} at ${d.bat.tier.whkg} Wh/kg are not a buyable product yet — prototype/lab cells only.`);
  if (c.cells > 6) gaps.push(`No mainstream FC/ESC stack is rated ${c.cells}S — high-voltage stacks are low-volume specialty items.`);
  const sorted = [...REAL.drones].sort((a, b) =>
    (Math.abs(a.propIn - c.dIn) + Math.abs(Math.min(a.maxSpeed, inp.topSpeed) - inp.topSpeed) / 40) -
    (Math.abs(b.propIn - c.dIn) + Math.abs(Math.min(b.maxSpeed, inp.topSpeed) - inp.topSpeed) / 40));
  const nd = sorted[0];
  const droneNote = inp.topSpeed <= nd.maxSpeed && Math.abs(nd.propIn - c.dIn) <= 1.2
    ? `Rated at ${nd.maxSpeed} km/h by the manufacturer — a complete drone in this design's class that you can buy today.`
    : `Closest complete drone you can buy, but it does not reach this design: rated ${nd.maxSpeed} km/h, ${nd.propIn}" props. Your target needs the generated design (or doesn't exist yet).`;
  const droneHtml = `<div class="match"><b>Closest complete drone:</b> ${link(nd.url, nd.name)} — ${nd.maker}, ${money(nd.price)}<br><span>${droneNote}</span></div>`;
  $("realMatches").innerHTML = `<h3>Real-world matches</h3>` + droneHtml +
    (gaps.length ? gaps.map(g => `<div class="match gap"><span>${g}</span></div>`).join("") : `<div class="match"><span>Every major component in this design matched a real product above — follow the ↗ links in the BOM.</span></div>`);
  }

  /* ---- practical build checks: the stuff that decides whether a
     real build flies well or comes back in a bag ---- */
  const hoverThrottle = Math.sqrt(1 / Math.max(d.tw, 0.01));
  const hoverPct = Math.round(hoverThrottle * 100);
  const peakA = CAT ? CAT.combo.M.peakA : perMotorPeakA(c.dIn, c.cells);
  const totalPeakA = peakA * c.n;
  const packAh = d.bat.wh / (c.cells * 3.7);
  const reqC = totalPeakA / Math.max(packAh, 0.01);
  const rpm = c.kv * c.cells * 4.2;
  const checks = [];
  const chk = (cls, text) => checks.push(`<div class="check ${cls}">${text}</div>`);
  chk(hoverThrottle <= 0.5 ? "" : hoverThrottle <= 0.65 ? "warn" : "bad",
    `<b>Hover throttle ≈ ${hoverPct}%.</b> ${hoverThrottle <= 0.5 ? "Healthy margin for payload and wind." : hoverThrottle <= 0.65 ? "Workable, but payload and wind margin are thin." : "Underpowered — this build would feel sluggish and sag under load. Add thrust or cut weight."}`);
  chk(mStack && peakA > 55 ? "bad" : "",
    `<b>Current draw:</b> ≈${Math.round(peakA)} A peak per motor (${Math.round(totalPeakA)} A total). ${mStack ? (peakA > 55 ? "That exceeds the SpeedyBee stack's 55 A per-motor rating — step up the ESC." : "Inside the SpeedyBee stack's 55 A per-motor rating.") : `Specify ESCs rated ≥${Math.ceil(peakA)} A per motor.`}`);
  chk(reqC > 160 ? "warn" : "",
    `<b>Battery discharge:</b> full throttle needs ≈${Math.round(totalPeakA)} A from a ${packAh.toFixed(1)} Ah pack — a <b>${Math.round(reqC)}C</b> sustained rating. ${battReal ? "The matched Tattu R-Line is rated 150C — covered." : reqC > 160 ? "Beyond quality LiPo ratings; expect voltage sag unless packs are paralleled." : "Within quality LiPo ratings (100–150C class)."}`);
  if (rpm > 48000) chk("warn", `<b>Motor speed:</b> ${Math.round(rpm).toLocaleString()} RPM unloaded is past typical bell/bearing comfort (~48k). Expect heat and short bearing life.`);
  if (d.bat.auwKg < 0.25) chk("", `<b>Weight class:</b> ${Math.round(d.bat.auwKg * 1000)} g all-up — under 250 g, so no FAA registration for recreational flight in the US (airspace and safety rules still apply).`);
  else if (d.bat.auwKg <= 25) chk("warn", `<b>Weight class:</b> ${d.bat.auwKg.toFixed(2)} kg all-up — over 250 g, so FAA registration and Remote ID apply for outdoor flight in the US.`);
  else chk("bad", `<b>Weight class:</b> ${d.bat.auwKg.toFixed(1)} kg all-up — over the 55 lb recreational/Part 107 ceiling. This is no longer a hobby aircraft in regulatory terms.`);
  if (inp.payload > 0) chk("", `<b>Payload:</b> ${inp.payload} g carried at ${hoverPct}% hover throttle — re-check after weighing the real payload; grams here change everything above.`);
  if (CAT){
    const { F, B, S } = CAT.combo;
    if (inp.frame)
      chk("warn", `<b>Stack fit:</b> the chosen stack mounts on a ${S.mountMm}×${S.mountMm} mm pattern — your frame's stack holes aren't read from the model yet, so confirm that spacing (or an adapter plate) before ordering.`);
    else
      chk("", `<b>Stack fit:</b> the ${S.name.split(" stack")[0]} stack's ${S.mountMm}×${S.mountMm} mm mount is one of the patterns the ${F.name.split(" frame")[0]} frame accepts — fit was a search gate, not an afterthought.`);
    if (reqC > B.cRate)
      chk("warn", `<b>Pack rating:</b> full-throttle demand (≈${Math.round(reqC)}C) exceeds the ${B.name}'s ${B.cRate}C rating — expect sag and a hot pack; a higher-C pack or gentler props would fix it.`);
    else
      chk("", `<b>Pack rating:</b> full-throttle demand ≈${Math.round(reqC)}C sits inside the ${B.name}'s ${B.cRate}C rating.`);
  }
  if (inp.frame){
    const F = inp.frame, printG = F.printG;
    const pg = printGuidance(c, d, inp);
    if (F.shared){
      chk("",
        `<b>Your frame (from a shared link):</b> this design was solved for <b>${esc(F.name)}</b> — ${F.n ? F.n + " motors, " : ""}${F.wbMm} mm wheelbase, props capped at ${F.maxPropIn.toFixed(1)}", printed weight ≈${Math.round(printG)} g carried in the link. Upload the STL itself to see the frame in 3D and re-read its mounts.`);
    } else if (F.detected && F.conf === "high" && F.n){
      chk("",
        `<b>Your frame drives this design:</b> ${F.n} motor mounts read from ${esc(F.name)} at a ${F.wbMm} mm wheelbase — motor count, wheelbase and the ${F.maxPropIn.toFixed(1)}" prop cap are locked to your frame, and its printed weight (≈${Math.round(printG)} g in ${stlMatName}) is in the mass budget. The cyan markers in the 3D view show the mounts as read; if they're wrong, override the count in the frame panel above.`);
    } else if (F.detected){
      chk("warn",
        `<b>Your frame — uncertain mount read:</b> I found ${STLINFO.mounts.count} possible mounts (≈${F.wbMm} mm wheelbase, props ≤ ${F.maxPropIn.toFixed(1)}"), but the layout doesn't look like a clean multirotor pattern, so the motor count is NOT locked. Check the cyan markers in the 3D view and set the count in the frame panel above. Prop cap and printed weight (≈${Math.round(printG)} g) are already applied.`);
    } else {
      chk("warn",
        `<b>Your frame — no mounts read:</b> I couldn't find a motor layout in this model, so the design uses your frame's footprint (≈${F.wbMm} mm wheelbase, props ≤ ${F.maxPropIn.toFixed(1)}") and its printed weight (≈${Math.round(printG)} g in ${stlMatName}). Set the motor count in the frame panel above to lock the design to your frame.`);
    }
    if (inp.partsMode === "catalog" && F.n && F.n !== 4)
      chk("warn", `<b>Catalog is quad-only:</b> your frame has ${F.n} mounts, but every catalog powertrain is a quad — treat it as a per-corner reference, or switch to Generative mode for a true ${F.n}-motor design.`);
    if (!CAT && c.dIn >= F.maxPropIn - 0.05)
      chk("", `<b>Prop clearance:</b> the design runs ${c.dIn.toFixed(1)}" props — right at your frame's ${F.maxPropIn.toFixed(1)}" limit.`);
    let densNote = "";
    if (STLINFO){
      const dens = stlMaterial()[1];
      const dG = STLINFO.volumeCm3 * dens * (pg.factor - 0.6);
      if (Math.abs(dG) >= 5) densNote = ` Printing at the recommended density instead of the assumed 60% changes frame weight by ≈${dG > 0 ? "+" : ""}${Math.round(dG)} g (AUW ≈${Math.round((d.bat.auwKg + dG / 1000) * 1000)} g).`;
    }
    chk(pg.cls === 2 ? "warn" : "",
      `<b>Printing this frame for this build — ${pg.name} class:</b> ${pg.mat}; ${pg.walls}, ${pg.infill}.${densNote}${pg.warnings.length ? " " + pg.warnings.join(" ") : ""}`);
    if (STLINFO){
      $("stlReport").innerHTML = `<b>${esc(STLINFO.name)}</b> — ${Math.round(STLINFO.sizeMm.x)}×${Math.round(STLINFO.sizeMm.y)}×${Math.round(STLINFO.sizeMm.z)} mm, ${STLINFO.triCount.toLocaleString()} triangles, ≈${Math.round(printG)} g printed in ${stlMatName}.${STLINFO.sizeMm.x < 40 ? " This model is very small — if it was exported in cm or inches rather than mm, re-export in mm." : ""}${STLINFO.triCount > 500000 ? " Large model — the 3D view may run slowly." : ""}`;
    }
    $("framePanel").hidden = false;
    $("frameSummary").innerHTML = F.shared
      ? `From a shared link: <b>${esc(F.name)}</b> — ${F.n ? F.n + " motors · " : ""}${F.wbMm} mm wheelbase · props up to ${F.maxPropIn.toFixed(1)}" · ≈${Math.round(printG)} g. Upload the STL to see it in 3D.`
      : F.detected
      ? `Read from the model: <b>${STLINFO.mounts.count} mounts</b> · ${F.wbMm} mm wheelbase · props up to ${F.maxPropIn.toFixed(1)}" · ≈${Math.round(printG)} g in ${stlMatName}${F.conf === "high" ? " — clean read, the design is locked to it." : " — uncertain read, confirm the count."}`
      : `No mount layout read from this model — using its footprint: ≈${F.wbMm} mm wheelbase · props up to ${F.maxPropIn.toFixed(1)}" · ≈${Math.round(printG)} g in ${stlMatName}. Set the motor count to lock the design.`;
    $("frameAutoOpt").textContent = F.detected && STLINFO ? `Use detected (${STLINFO.mounts.count})` : "Use detected";
    /* ---- fit report (panel on the build sheet + copyable text) ---- */
    const fitHow = F.shared ? "carried in a shared link" : F.detected && F.conf === "high" ? "clean read" : F.detected ? "uncertain read — count not locked" : "footprint fallback (no mounts read)";
    const powerLine = CAT
      ? `Catalog powertrain: ${CAT.combo.M.name} · ${CAT.combo.P.name.split(" propellers")[0]} props · ${CAT.combo.B.name} · ${CAT.combo.S.name}. Gates passed: prop ≤ ${F.maxPropIn.toFixed(1)}" cap, ESC ${CAT.combo.S.escA} A ≥ ${Math.round(CAT.combo.M.peakA)} A peak, pack ${CAT.combo.B.cRate}C vs ≈${Math.round(reqC)}C demand. Stack mount ${CAT.combo.S.mountMm}×${CAT.combo.S.mountMm} mm — verify against your frame's holes.`
      : `Generative powertrain: ${c.kv}KV motors, ${c.dIn.toFixed(1)}" props at pitch ratio ${c.pitchRatio}, ${c.cells}S.`;
    const fitLines = [
      `<p><span>Frame:</span> <b>${esc(F.name)}</b> — ${F.n ? F.n + " mounts · " : ""}${F.wbMm} mm wheelbase · props ≤ ${F.maxPropIn.toFixed(1)}" · ≈${Math.round(printG)} g${STLINFO ? " in " + stlMatName : ""} <span>(${fitHow})</span></p>`,
      `<p><span>Design solved for it:</span> ${c.n} motors · ${c.dIn.toFixed(1)}" props · ${c.cells}S · est. ${Math.round(c.vmax)} km/h · AUW ${Math.round(d.bat.auwKg * 1000)} g · thrust-to-weight ${d.tw.toFixed(1)}:1 · hover ≈${hoverPct}%</p>`,
      `<p><span>Powertrain:</span> ${CAT ? `${CAT.combo.M.name} · ${CAT.combo.P.name.split(" propellers")[0]} · ${CAT.combo.B.name} · ${CAT.combo.S.name}` : `${c.kv}KV motors, ${c.cells}S, pitch ratio ${c.pitchRatio}`}</p>`,
      `<p><span>Print guidance (${pg.name} class):</span> ${pg.mat}; ${pg.walls}, ${pg.infill}.${pg.warnings.length ? " " + pg.warnings.join(" ") : ""}</p>`,
      `<p><span>Verdict:</span> ${d.label}</p>`,
    ];
    $("fitPanel").hidden = false;
    $("fitBody").innerHTML = fitLines.join("");
    lastFitReport =
      `DRONEFORGE FIT REPORT — ${F.name}\n` +
      `Frame: ${F.n ? F.n + " mounts, " : ""}${F.wbMm} mm wheelbase, props up to ${F.maxPropIn.toFixed(1)}", printed ≈${Math.round(printG)} g (${fitHow})\n` +
      `Design: ${c.n} motors, ${c.dIn.toFixed(1)}" props, ${c.cells}S, est. ${Math.round(c.vmax)} km/h, AUW ${Math.round(d.bat.auwKg * 1000)} g, T/W ${d.tw.toFixed(1)}:1, hover ≈${hoverPct}%\n` +
      `${powerLine}\n` +
      `Print guidance (${pg.name} class): ${pg.mat}; ${pg.walls}, ${pg.infill}.${pg.warnings.length ? " " + pg.warnings.join(" ") : ""}\n` +
      `Verdict: ${d.label}\n` +
      `Full build: ${buildShareURL()}`;
  } else {
    $("framePanel").hidden = true;
    $("fitPanel").hidden = true;
  }

  $("checks").innerHTML = `<h3>Build checks</h3>` + checks.join("");

  /* shopping list (plain text, for the copy button) */
  const strip = h => unesc(h.replace(/<[^>]+>/g, ""));
  const urlOf = h => { const m = h.match(/href="([^"]+)"/); return m ? `\n    ${m[1]}` : ""; };
  lastShopping = `DroneForge build — target ${inp.topSpeed} km/h, ${inp.flightTime} min, ${inp.payload} g payload\n` +
    `Design: ${c.n} motors, ${c.dIn.toFixed(1)}" props, ${c.cells}S ${c.kv}KV, ${c.wb} mm, AUW ${d.bat.auwKg.toFixed(2)} kg, est. ${Math.round(c.vmax)} km/h\n\n` +
    lines.map(l => `• ${l.part}: ${strip(l.item)} ×${l.qty} — ${money(l.total)}${urlOf(l.item)}`).join("\n") +
    `\n\nTOTAL: ${money(total)}\nVerdict: ${d.label}`;

  /* stats */
  $("headlineStats").innerHTML = [
    [Math.round(c.vmax) + " km/h", "est. top speed"],
    [d.tw.toFixed(1) + " : 1", "thrust-to-weight"],
    [d.bat.auwKg >= 10 ? d.bat.auwKg.toFixed(1) + " kg" : Math.round(d.bat.auwKg * 1000) + " g", "all-up weight"],
    CAT ? [Math.round(CAT.estFlightMin) + " min", "cruise (est. from pack)"] : [inp.flightTime + " min", "cruise (sized)"],
    [hoverPct + "%", "hover throttle"],
    ["Mach " + (c.tip / MACH).toFixed(2), "prop tip speed"],
  ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join("");

  /* requirements */
  const dragKw = 0.5 * RHO * c.cd * c.frontal * Math.pow(inp.topSpeed / 3.6, 3) / 1000;
  const reqs = [
    ["REQ-PRF-001", `The aircraft SHALL achieve a level-flight top speed of at least ${inp.topSpeed} km/h at maximum take-off weight, sea level, ISA. Estimated: ${Math.round(c.vmax)} km/h. Verification: flight test, GPS-logged.`],
    ["REQ-PRF-002", `Static thrust-to-weight SHALL be at least ${Math.max(2, Math.floor(d.tw))}:1. This configuration: ${d.tw.toFixed(1)}:1 from ${c.n} motors on ${c.dIn.toFixed(1)}" propellers. Verification: thrust stand.`],
    ["REQ-PWR-001", `Propulsion SHALL be a ${c.cells}S system, ${c.kv}KV motors, propellers at pitch ratio ${c.pitchRatio}. Tip speed at full throttle is Mach ${(c.tip / MACH).toFixed(2)} and SHALL NOT exceed Mach 0.85 in the as-built configuration without a documented efficiency waiver. Verification: tachometer + analysis.`],
    ["REQ-PWR-002", `Aerodynamic drag power at target speed is ≈${dragKw.toFixed(2)} kW. The power system SHALL sustain this plus climb margin for 30 s without thermal rollback. Verification: bench + flight telemetry.`],
    ["REQ-PWR-003", `Energy storage SHALL provide ${Math.round(d.bat.wh)} Wh using ${d.bat.tier.name.toLowerCase()} (${d.bat.tier.whkg} Wh/kg) — a battery mass fraction of ${Math.round(d.bat.frac * 100)}% of AUW — for ${inp.flightTime} min cruise. Verification: timed flight test.`],
    ["REQ-STR-001", inp.frame ? `The airframe SHALL be the operator-supplied printed frame (${esc(inp.frame.name)}): ${c.wb} mm wheelbase, ${c.n}-motor layout, propellers capped at ${inp.frame.maxPropIn.toFixed(1)}" by the frame's motor spacing, printed mass ≈${Math.round(inp.frame.printG)} g. Design drag coefficient Cd ${c.cd.toFixed(2)} on frontal area ${c.frontal.toFixed(4)} m². Verification: inspection + fit check.`
                               : `The airframe SHALL be a ${c.wb} mm wheelbase, ${c.n}-motor ${bs.name.toLowerCase()} structure clearing ${c.dIn.toFixed(1)}" propellers by ≥8 mm tip-to-tip. Design drag coefficient Cd ${c.cd.toFixed(2)} on frontal area ${c.frontal.toFixed(4)} m². Verification: inspection + drag analysis.`],
    ["REQ-MASS-001", `All-up weight SHALL NOT exceed ${d.bat.auwKg.toFixed(2)} kg including ${inp.payload} g payload. Verification: scale.`],
  ];
  if (inp.gps) reqs.push(["REQ-EST-001", "State estimation SHALL fuse GPS (10 Hz) with IMU acceleration (200 Hz) in a Kalman filter and report ground speed to ±0.5 m/s for top-speed verification. Reference: src/kalman_drone.py. Verification: logged comparison vs GPS Doppler."]);
  if (inp.fpv) reqs.push(["REQ-CTL-002", "FPV and ExpressLRS control links SHALL hold at 1 km line-of-sight; failsafe SHALL be drop-and-disarm on link loss. Verification: range test."]);
  reqs.push(["REQ-SAF-001", "Speed runs SHALL be conducted at a sanctioned site under FAA registration / Remote ID rules, with pre-arm checks and a tested failsafe. Verification: inspection + failsafe test."]);
  if (d.level >= 2) reqs.push(["REQ-LIM-001", `LIMIT ANALYSIS — ${d.binding}`]);
  $("reqList").innerHTML = reqs.map(([id, t]) => `<li><span class="rid">${id}</span> — ${t}</li>`).join("");

  drawDrone(c, inp, d);
  if (window.DroneViz) DroneViz.update(c, inp, d);
}

function drawDrone(c, inp, d){
  const W = 520, H = 430, cx = W / 2, cy = H / 2 + 8;
  const scale = Math.min(1.15, 300 / c.wb);
  const R = c.wb / 2 * 1.02 * scale * 0.62;
  const propR = Math.max(9, c.dIn * 25.4 / 2 * 1.02 * scale * 0.62);
  const hue = d.level >= 3 ? "#ff5d5d" : d.level >= 1 ? "#ffb020" : "#39d0ff";
  const pos = [];
  for (let i = 0; i < c.n; i++){
    const a = Math.PI / 4 + i * 2 * Math.PI / c.n;
    pos.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]);
  }
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Top-down view of the generated drone">`;
  s += `<defs><radialGradient id="disc" cx="50%" cy="50%"><stop offset="70%" stop-color="#ffffff" stop-opacity="0.05"/><stop offset="96%" stop-color="#ffffff" stop-opacity="0.16"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>`;
  for (const [mx, my] of pos) s += `<line x1="${cx}" y1="${cy}" x2="${mx}" y2="${my}" stroke="#3a465a" stroke-width="${Math.max(4, 13 * scale)}" stroke-linecap="round"/>`;
  for (const [mx, my] of pos) s += `<circle cx="${mx}" cy="${my}" r="${propR}" fill="url(#disc)" stroke="#8fa3bf" stroke-opacity="0.35"/>`;
  const bodyW = Math.max(50, 104 * scale), bodyH = bodyW * 0.58;
  s += `<rect x="${cx - bodyW / 2}" y="${cy - bodyH / 2}" width="${bodyW}" height="${bodyH}" rx="14" fill="#232d3f" stroke="${hue}" stroke-width="2"/>`;
  s += `<rect x="${cx - bodyW / 5}" y="${cy - bodyH / 2.6}" width="${bodyW / 2.5}" height="${bodyH / 1.3}" rx="4" fill="#39465e" stroke="#5a6c8a"/><text x="${cx}" y="${cy + 4}" fill="#cfe0f4" font-size="10" text-anchor="middle">${c.cells}S</text>`;
  for (const [mx, my] of pos) s += `<circle cx="${mx}" cy="${my}" r="${Math.max(4, 9 * scale)}" fill="#161c26" stroke="${hue}" stroke-width="2"/>`;
  s += `<circle cx="${cx}" cy="${cy - bodyH / 2}" r="5" fill="${hue}"/><text x="${cx}" y="${cy - bodyH / 2 - 10}" fill="#9aa7ba" font-size="10" text-anchor="middle">FRONT</text>`;
  s += `<text x="${cx}" y="24" fill="#e8edf4" font-size="15" font-weight="700" text-anchor="middle">${c.n}-MOTOR · ${c.dIn.toFixed(1)}" PROPS · ${c.wb} MM</text>`;
  s += `<text x="${cx}" y="42" fill="${hue}" font-size="12" text-anchor="middle">target ${inp.topSpeed} km/h · AUW ${d.bat.auwKg.toFixed(2)} kg · battery ${Math.round(d.bat.frac * 100)}% of mass</text>`;
  s += `<text x="${cx}" y="${H - 10}" fill="#9aa7ba" font-size="11" text-anchor="middle">${d.label}</text>`;
  s += `</svg>`;
  $("droneSvg").innerHTML = s;
}

/* Slider <-> number-field pairs stay in sync; everything re-renders
   live on any input. Sliders are shortcuts — the number fields (and
   the solver) have no caps. */
const SYNC_PAIRS = [["topSpeed", "topSpeedNum", 600], ["flightTime", "flightTimeNum", 240], ["payload", "payloadNum", 5000]];
for (const [slider, num, cap] of SYNC_PAIRS){
  $(slider).addEventListener("input", e => { $(num).value = e.target.value; render(); });
  $(num).addEventListener("input", e => { $(slider).value = Math.min(cap, +e.target.value || 0); render(); });
}
for (const id of ["style", "body", "partsMode", "fpv", "gps", "budget"])
  $(id).addEventListener("input", render);
$("designBtn").addEventListener("click", render);

let lastShopping = "";
let lastFitReport = "";
let lastShare = null;
/* A build, encoded in a link: mission inputs plus — when a frame is
   loaded — the frame's read constraints (not the model file itself).
   Opening the link rebuilds the same design; the frame arrives as a
   SHARE_FRAME snapshot until the recipient uploads the STL. */
function buildShareURL(){
  if (!lastShare) return location.href;
  // href minus its hash, not origin + path: origin is "null" on file:// pages
  const base = location.href.split(/[?#]/)[0];
  const enc = btoa(unescape(encodeURIComponent(JSON.stringify(lastShare))))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return base + "#b=" + enc;
}
/* Pre-async-clipboard fallback. Returns whether the copy really happened. */
function legacyCopy(text){
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:0;left:0;opacity:0"; // fixed: selecting it must not scroll the page
  document.body.appendChild(ta);
  ta.select();
  try { return document.execCommand("copy"); }
  catch (e) { return false; }
  finally { ta.remove(); }
}
async function copyText(text, btn, label){
  let copied;
  try { await navigator.clipboard.writeText(text); copied = true; }
  catch (e) { copied = legacyCopy(text); btn.focus(); }
  btn.textContent = copied ? "Copied ✓" : "Copy failed";
  $("copyStatus").textContent = copied
    ? label.replace(/^Copy (.)/, (m, ch) => ch.toUpperCase()) + " copied to the clipboard."
    : "Your browser blocked clipboard access. Allow it for this page, then try again.";
  setTimeout(() => { btn.textContent = label; }, 1800);
}
$("copyBtn").addEventListener("click", () => copyText(lastShopping, $("copyBtn"), "Copy shopping list"));
$("fitBtn").addEventListener("click", () => copyText(lastFitReport, $("fitBtn"), "Copy fit report"));
$("shareBtn").addEventListener("click", () => copyText(buildShareURL(), $("shareBtn"), "Copy build link"));

$("presets").addEventListener("click", e => {
  const btn = e.target.closest("button[data-p]");
  const p = btn && PRESETS[btn.dataset.p];
  if (!p) return;
  $("topSpeedNum").value = p.topSpeed; $("flightTimeNum").value = p.flightTime; $("payloadNum").value = p.payload;
  $("style").value = p.style; $("body").value = p.body || "open"; $("fpv").checked = p.fpv; $("gps").checked = p.gps;
  render();
});

/* ---- uploaded frame model (STL): parse in the 3D view, check fit here ---- */
const stlFileEl = $("stlFile");
stlFileEl.addEventListener("change", async () => {
  const f = stlFileEl.files && stlFileEl.files[0];
  if (!f) return;
  const rep = $("stlReport");
  if (!window.DroneViz || !DroneViz.available){
    rep.textContent = "Frame upload needs the 3D view, which isn't available in this browser.";
    return;
  }
  rep.textContent = `Reading ${f.name}…`;
  let res;
  try { res = DroneViz.setUserModel(await f.arrayBuffer()); }
  catch (e) { res = { error: "the file couldn't be opened" }; }
  stlFileEl.value = ""; // so choosing the same file again (after a re-export) still fires
  if (res.error){
    // a failed read never replaces a frame that's already loaded
    rep.innerHTML = `Couldn't read <b>${esc(f.name)}</b> — ${esc(res.error)}. Export as STL (binary or ASCII) and try again.` +
      (STLINFO ? ` Still using <b>${esc(STLINFO.name)}</b>.` : "");
    return;
  }
  STLINFO = { name: f.name, sizeMm: res.sizeMm, volumeCm3: res.volumeCm3, triCount: res.triCount, mounts: res.mounts || null };
  $("stlClear").hidden = false;
  render();
  // render() writes the full report; if it found no design, don't leave "Reading…" up
  if (!window.__dfDesign) rep.textContent = `${f.name} loaded, but no design fits it.`;
});
$("stlMat").addEventListener("change", () => { if (STLINFO) render(); });
$("frameMotors").addEventListener("change", () => { if (STLINFO || SHARE_FRAME) render(); });

/* ---- STEP export (Replicad/OpenCascade, lazy-loaded module) ---- */
const stepBtn = $("stepBtn");
stepBtn.addEventListener("click", async () => {
  const dg = window.__dfDesign;
  if (!dg) return;
  const set = t => { $("stepStatus").textContent = t; };
  stepBtn.disabled = true;
  try {
    const mod = await import("./step-export.js?v=2");
    const res = await mod.exportFrameSTEP(dg, set);
    set(`Saved ${res.filename} — main plate (${res.plateT} mm) + top plate, ≈${res.massG} g in carbon plate, ${res.stackMm} mm stack pattern, for a ${dg.wb} mm / ${dg.n}-motor / ${dg.dIn.toFixed(1)}" design.`);
  } catch (e) {
    // browsers refuse module imports on file:// pages, so no retry will help there
    if (location.protocol === "file:") set("STEP export needs DroneForge served over HTTP — see “Run it locally” in the README.");
    else set("STEP export failed — " + (e && e.message ? e.message : "the CAD kernel couldn't load") + ". It needs a one-time download from jsDelivr; check the connection and try again.");
  } finally { stepBtn.disabled = !window.__dfDesign; }
});

$("stlClear").addEventListener("click", () => {
  if (window.DroneViz) DroneViz.clearUserModel();
  STLINFO = null;
  $("frameMotors").value = "auto";
  $("stlReport").textContent = "";
  stlFileEl.focus(); // the button is about to disappear; don't drop keyboard focus
  $("stlClear").hidden = true;
  render();
});

/* ---- shared build links: rebuild the design a link describes ---- */
/* A link is untrusted text. Decode it and check every field before any of
   it reaches the form; returns null if any of it doesn't hold up. */
function decodeShareLink(hash){
  try {
    const enc = /^#b=([A-Za-z0-9\-_]+)/.exec(hash)[1];
    const s = JSON.parse(decodeURIComponent(escape(atob(enc.replace(/-/g, "+").replace(/_/g, "/")))));
    const isNum = (v, min) => typeof v === "number" && Number.isFinite(v) && v >= min;
    const isOption = (id, v) => [...$(id).options].some(o => o.value === v);
    const ok = s.v === 1 && isNum(s.ts, 1) && isNum(s.ft, 1) && isNum(s.pl, 0) &&
      isOption("style", s.st) && isOption("body", s.bd) && isOption("partsMode", s.pm);
    if (!ok) return null;
    s.bg = isNum(s.bg, 0) ? s.bg : 0;
    if (s.fr){
      const f = s.fr;
      if (!isNum(f.wb, 1) || !isNum(f.mp, 0.1)) return null;
      s.fr = { n: [3, 4, 6, 8].includes(f.n) ? f.n : null, wb: f.wb, mp: f.mp,
               pg: isNum(f.pg, 0) ? f.pg : 0, nm: String(f.nm || "shared frame").slice(0, 120) };
    }
    return s;
  } catch (e) { return null; }
}
function applyShareLink(){
  const hash = location.hash || "";
  const s = hash.startsWith("#b=") ? decodeShareLink(hash) : null;
  window.__dfShareApplied = !!s; // flow.js opens The Machine only for a link that worked
  $("linkError").hidden = !!s || !hash.startsWith("#b=");
  if (!s) return;
  $("topSpeedNum").value = s.ts; $("flightTimeNum").value = s.ft; $("payloadNum").value = s.pl;
  $("style").value = s.st; $("body").value = s.bd; $("partsMode").value = s.pm;
  $("fpv").checked = !!s.fpv; $("gps").checked = !!s.gps;
  $("budget").value = s.bg || "";
  $("frameMotors").value = "auto";
  SHARE_FRAME = s.fr || null;
}
applyShareLink();
// Pasting a build link into an already-open DroneForge tab is a
// same-document navigation (no reload) — catch it and rebuild.
window.addEventListener("hashchange", () => { applyShareLink(); render(); });

render();
