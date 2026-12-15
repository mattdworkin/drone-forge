"use strict";
/* Shared sizing engine. The only dependency is the parts database. */
(function (factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./parts.js"));
  else globalThis.DroneSolver = factory(globalThis.PARTS_DB);
})(function (CATALOG) {
const PRESETS = {
  freestyle: { propClass:5, topSpeed:150, flightTime:6,  payload:120, style:"freestyle", body:"open", fpv:true,  gps:false },
  race:      { propClass:5, topSpeed:190, flightTime:3,  payload:0,   style:"race",      body:"open", fpv:true,  gps:false },
  longrange: { propClass:7, topSpeed:120, flightTime:25, payload:120, style:"longrange", body:"open", fpv:true,  gps:true  },
  cinewhoop: { propClass:3.5, topSpeed:80,  flightTime:6,  payload:250, style:"freestyle", body:"ducted", fpv:true,  gps:false },
  sub250:    { topSpeed:90,  flightTime:12, payload:0,   style:"longrange", body:"open",   fpv:true,  gps:true  },
  speedrun:  { topSpeed:260, flightTime:4,  payload:0,   style:"speed",     body:"bullet", fpv:true,  gps:true  },
};

const RHO = 1.225, G = 9.81, MACH = 343;

/* Supported envelope (P0-5). Catalog mode and the default generative
   search stay inside it. Explorer's what-if toggle lifts the input caps
   and the prop/cell/motor search limits; its designs are labelled. */
const ENVELOPE = { minPropIn:2.5, maxPropIn:10, maxCells:8, maxMotors:8,
  maxPayloadG:2000, maxFlightMin:60, maxSpeedKmh:350 };
// Sane defaults for "targets met" in generated designs: enough thrust to
// climb and fight wind, and props big enough for the weight they lift.
const MIN_TW = 2.5, MAX_DISK_LOADING = 35; // kg/m² of swept disc
const diskLoading = (auwKg, n, dIn) => auwKg / ((n > 8 ? n / 2 : n) * Math.PI * (dIn * 0.0254 / 2) ** 2);

/* Plain-language reasons the inputs fall outside the supported envelope. */
function checkEnvelope(inp){
  const E = ENVELOPE, out = [];
  for (const [key, label, min] of [["topSpeed","Top speed (km/h)",1],["flightTime","Flight time (min)",1],["payload","Payload (g)",0]]) {
    if (!Number.isFinite(inp[key]) || inp[key] < min)
      out.push({limit:key, message:label+" must be a number of at least "+min+"."});
  }
  if (inp.topSpeed > E.maxSpeedKmh)
    out.push({ limit:"speed", message:`Top speed ${inp.topSpeed} km/h is above the ${E.maxSpeedKmh} km/h limit DroneForge supports.` });
  if (inp.flightTime > E.maxFlightMin)
    out.push({ limit:"flight time", message:`Flight time ${inp.flightTime} min is above the ${E.maxFlightMin} min limit DroneForge supports.` });
  if (inp.payload > E.maxPayloadG)
    out.push({ limit:"payload", message:`Payload ${inp.payload >= 1000 ? inp.payload / 1000 + " kg" : inp.payload + " g"} is above the ${E.maxPayloadG / 1000} kg limit DroneForge supports.` });
  const F = inp.frame;
  if (F?.n > E.maxMotors)
    out.push({ limit:"motors", message:`Your frame has ${F.n} motors; DroneForge supports up to ${E.maxMotors}.` });
  if (F?.maxPropIn > 0 && F.maxPropIn < E.minPropIn)
    out.push({ limit:"prop size", message:`Your frame's motor spacing fits only ${F.maxPropIn.toFixed(1)}″ props; DroneForge supports ${E.minPropIn}″ to ${E.maxPropIn}″.` });
  return out;
}
const C_DERATE = 0.55, ESC_MARGIN = 1.2, MAX_PACK_FRACTION = 0.52;
// Pack-level design assumptions. For a named pack always use its own label and capacity.
const CELL_TIERS = [
  { id:"lipo", name:"LiPo", whkg:140, cRate:95, cost:1.0 },
  { id:"liion", name:"Li-ion", whkg:210, cRate:10, cost:1.15 },
];

/* Body styles change the physics, not just the picture: each carries its
   own drag, frontal-area, frame-mass and (for ducts) static-thrust model. */
const BODY_STYLES = {
  open:   { name:"Open frame",      frameMassMul:1.0,  priceMul:1.0,  thrustMul:1.0  },
  bullet: { name:"Bullet fuselage", frameMassMul:1.12, priceMul:1.35, thrustMul:1.0  },
  ducted: { name:"Ducted",          frameMassMul:1.18, priceMul:1.25, thrustMul:1.10 },
};
const bodyOf = inp => BODY_STYLES[inp.body] || BODY_STYLES.open;

/* ---- component models (empirical, calibrated to real builds) ---- */
const motorThrustKgf = dIn => 0.045 * Math.pow(dIn, 2.15);   // per motor, static
const motorMassG     = dIn => 9 + 26 * Math.pow(dIn / 5.1, 2.2);
const perMotorPeakA  = (dIn, cells) => 20 * motorThrustKgf(dIn) * Math.pow(5.1 / dIn, 0.8) * (cells / 6);
const motorPrice     = dIn => 14 + dIn * 2.2;
const wheelbaseMm    = (dIn, n = 4) => Math.round(Math.max(dIn * 38 + 40,
  (dIn * 25.4 * 1.06) / Math.sin(Math.PI / n))); // motor ring must clear the prop discs
const frameMassG     = (wb, n) => 118 * Math.pow(wb / 225, 2.1) * Math.pow(n / 4, 0.45) * (wb < 190 ? 0.55 : 1);
const framePrice     = (wb, n, custom) => (45 + wb * 0.2 + Math.max(0, n - 4) * 18) * (custom ? 1.8 : 1);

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

// Ideal induced power over the swept area. Coaxial pairs share a disc.
// See src/VALIDATION.md for assumptions and sensitivity.
const FIGURE_OF_MERIT = 0.60, DRIVE_EFFICIENCY = 0.75;
const USABLE = 0.75, CRUISE = 1.25, AGGRESSIVE = 2.5;
function hoverW(auwKg, n, dIn, auxW = 12) {
  const discs = n > 8 ? n / 2 : n;
  const area = discs * Math.PI * (dIn * 0.0254 / 2) ** 2;
  const ideal = (auwKg * G) ** 1.5 / Math.sqrt(2 * RHO * area);
  return ideal / (FIGURE_OF_MERIT * DRIVE_EFFICIENCY) + auxW;
}

function flightTimes(bat, n, dIn, inp) {
  const aux = inp.fpv ? 12 : 5;
  const hover = hoverW(bat.auwKg, n, dIn, aux);
  function profile(multiplier) {
    const watts = (hover - aux) * multiplier + aux;
    const minutes = bat.wh * 60 / watts;
    return { watts, min:minutes * 0.70, estimate:minutes * USABLE, max:minutes * 0.80 };
  }
  return { hover:profile(1), cruise:profile(CRUISE), aggressive:profile(AGGRESSIVE) };
}

function discharge(totalPeakA, packAh, cRate) {
  const reqC = totalPeakA / packAh;
  const deratedC = cRate == null ? null : cRate * C_DERATE;
  return { totalPeakA, packAh, reqC, cRate, deratedC,
    withinLabel:cRate != null && reqC <= cRate,
    covered:deratedC != null && reqC <= deratedC };
}

function escFits(peakA, continuousA) {
  return peakA * ESC_MARGIN <= continuousA;
}

// Never mix voltages or motors. A single point supports only its own diameter.
// Even that is a proxy when pitch, blades or prop identity are unknown.
function benchThrust(motor, dIn, cells) {
  if (!Number.isFinite(cells)) return null;
  const points = (motor.bench?.length ? motor.bench : [
    { cells:motor.benchCells, dIn:motor.propRef, thrustKgf:motor.thrustKgf }
  ]).filter(p => p.cells === cells && p.thrustKgf > 0).sort((a,b) => a.dIn - b.dIn);
  const hit = points.find(p => p.dIn === dIn);
  if (hit) return { thrustKgf:hit.thrustKgf, source:"bench diameter proxy" };
  if (points.length < 2) return null;
  const upper = points.findIndex(p => p.dIn > dIn);
  const i = upper < 0 ? points.length - 1 : Math.max(1, upper);
  const a = points[i - 1], b = points[i];
  if (b.dIn <= a.dIn) return null;
  const t = (dIn - a.dIn) / (b.dIn - a.dIn);
  // Limit extrapolation to a quarter of the neighbouring interval and 5% of diameter.
  if (t < -0.25 || t > 1.25 || a.dIn - dIn > 0.05 * a.dIn || dIn - b.dIn > 0.05 * b.dIn) return null;
  const thrustKgf = a.thrustKgf + t * (b.thrustKgf - a.thrustKgf);
  return thrustKgf > 0 ? { thrustKgf, source:t < 0 || t > 1 ? "bench extrapolation" : "bench interpolation" } : null;
}

const LOADED_VOLTS = 3.6, RPM_FACTOR = 0.82;
// Slip is the fraction of pitch speed lost. No per-prop slip is published in the current DB.
const DEFAULT_SLIP = [0.10, 0.25];
function performance(n, prop, cells, kv, thrust, bat, inp) {
  const { dIn, pitchRatio } = prop;
  const { cd, frontal } = aeroModel(inp, bat.auwKg);
  const rps = kv * cells * LOADED_VOLTS * RPM_FACTOR / 60;
  const tip = Math.PI * dIn * 0.0254 * rps;
  const tipDerate = tip > 0.9 * MACH ? (0.9 * MACH / tip) ** 2 : 1;
  const kgf = thrust && n * thrust.thrustKgf * tipDerate * bodyOf(inp).thrustMul;
  const slip = prop.slip == null ? DEFAULT_SLIP : [prop.slip, prop.slip];
  const pitch = rps * pitchRatio * dIn * 0.0254;
  const speed = loss => kgf == null ? null : 3.6 * vmaxMs(kgf * G, pitch * (1 - loss), cd, frontal, bat.auwKg);
  const tw = kgf == null ? null : kgf / bat.auwKg;
  return { n, dIn, pitchRatio, cells, kv, frontal, cd, tip, tw, slip, loadedVolts:LOADED_VOLTS,
    diskLoading:diskLoading(bat.auwKg, n, dIn),
    rpm:rps * 60, thrustSource:thrust?.source, hoverThrottle:tw > 0 ? Math.sqrt(1 / tw) : null,
    vmax:speed((slip[0] + slip[1]) / 2), speedRange:[speed(slip[1]), speed(slip[0])],
    dragKw:0.5 * RHO * cd * frontal * (inp.topSpeed / 3.6) ** 3 / 1000 };
}

function catalogPack(B, dryKg, totalPeakA) {
  const tier = CELL_TIERS.find(t => t.id === (B.chemistry || "lipo"));
  const battKg = B.massG / 1000, auwKg = dryKg + battKg;
  const packAh = B.mah != null ? B.mah / 1000 : B.wh / (B.cells * 3.7);
  const check = discharge(totalPeakA, packAh, B.cRate);
  return { tier, wh:B.wh, whkg:B.wh / battKg, battKg, auwKg, frac:battKg / auwKg,
    pack:B, discharge:check, closed:check.covered };
}

// Endurance increases with pack mass up to our 52% AUW limit (induced
// power scales as mass^1.5). Bisect for the least mass that also supplies
// peak current. A miss reports only the energy that actually fits.
function sizeBattery(dryKg, n, dIn, cells, peakA, inp) {
  const total = n * peakA;
  const limitKg = dryKg * MAX_PACK_FRACTION / (1 - MAX_PACK_FRACTION);
  let fallback;
  for (const tier of CELL_TIERS) {
    const minAh = total / (tier.cRate * C_DERATE);
    let lo = minAh * cells * 3.7 / tier.whkg, hi = limitKg;
    function pack(kg) {
      const wh = kg * tier.whkg, auwKg = dryKg + kg;
      const check = discharge(total, wh / (cells * 3.7), tier.cRate);
      const bat = { tier, wh, whkg:tier.whkg, battKg:kg, auwKg, frac:kg / auwKg, discharge:check };
      bat.closed = check.covered && flightTimes(bat, n, dIn, inp).cruise.estimate >= inp.flightTime;
      return bat;
    }
    const max = pack(hi);
    if (!fallback || max.discharge.covered) fallback = max;
    for (let i = 0; max.closed && i < 32; i++) {
      const mid = (hi + lo) / 2;
      if (pack(mid).closed) hi = mid; else lo = mid;
    }
    const sized = max.closed ? pack(hi) : null;
    // Only substitute a listed pack if it meets both constraints at its
    // own mass. Recompute the entire result with its actual Ah, Wh and C.
    const matches = CATALOG.batteries.filter(b => available(b) && b.cells === cells && (b.chemistry || "lipo") === tier.id)
      .map(b => catalogPack(b, dryKg, total))
      .filter(b => b.closed && b.battKg <= Math.min(limitKg, hi * 1.10)
        && flightTimes(b, n, dIn, inp).cruise.estimate >= inp.flightTime);
    if (matches.length) return matches.sort((a,b) => a.battKg - b.battKg)[0];
    if (sized) return sized;
  }
  return fallback;
}

function electrical(peakA, stack) {
  return { peakA, minEscA:Math.ceil(peakA * ESC_MARGIN), stack,
    escOK:stack ? escFits(peakA, stack.escA) : null };
}

// Fixed evaluation also supports validation of incomplete builds. A missing
// thrust point leaves T/W and speed unknown, independently of hover energy.
function catalogDesign(F, M, P, B, inp, measured = catalogBench(M, P, B.cells)){
  const n = 4, cells = B.cells, kv = M.kv, dIn = P.dIn;
  const modeledG = dryMassKg(n, dIn, inp) * 1000;
  const modeledFrameG = inp.frame ? inp.frame.printG : frameMassG(wheelbaseMm(dIn, n), n) * bodyOf(inp).frameMassMul;
  const modeledFM = modeledFrameG + motorMassG(dIn) * n;
  const dryKg = (modeledG - modeledFM + (inp.frame ? inp.frame.printG : F.massG) + M.massG * n) / 1000;
  const bat = catalogPack(B, dryKg, n * (measured?.peakA ?? M.peakA));
  const thrust = measured ?? benchThrust(M, dIn, cells);
  const cfg = performance(n, P, cells, kv, thrust, bat, inp);
  cfg.wb = inp.frame ? inp.frame.wbMm : F.wb;
  const flight = flightTimes(bat, n, dIn, inp);
  return { cfg, bat, flight, estFlightMin:flight.cruise.estimate, combo:{ F, M, P, B } };
}

// Checkout and search use the same stock and provenance gate.
function available(p) {
  return p?.in_stock === true && !p.stale && Number.isFinite(p.price) && p.price > 0
    && /^https:\/\//.test(p.source_url) && /^\d{4}-\d\d-\d\d$/.test(p.verified_date)
    && Number.isFinite(Date.parse(p.verified_date)) && new Date(p.verified_date).toISOString().slice(0,10) === p.verified_date;
}

// Diameter-only comparisons are still allowed for fixed validation builds.
// Recommendations require the measured prop code, voltage and full-power row.
function catalogBench(motor, prop, cells) {
  if (!motor.bench_source || !prop.benchCode || !prop.boreMm || prop.boreMm !== motor.shaftMm) return null;
  const t = motor.bench?.find(t => t.prop === prop.benchCode && t.dIn === prop.dIn && t.cells === cells);
  if (!t?.source_url || !t.points || !t.points.some(p => p.throttle < 100 && p.currentA > 0 && p.thrustG > 0)) return null;
  const full = t.points.find(p => p.throttle === 100);
  if (!(full?.currentA > 0 && full.thrustG > 0 && full.volts > 0)) return null;
  return { thrustKgf:full.thrustG / 1000, peakA:full.currentA, source_url:t.source_url,
    source:`Bench · ${t.prop} at ${full.volts} V` };
}

function videoKit(F, inp) {
  if (!inp.fpv) return [];
  for (const camera of CATALOG.cameras) {
    if (!available(camera) || (inp.video && camera.system !== inp.video)) continue;
    if (F?.cameraBayMm && !F.cameraBayMm.some(w => w === camera.widthMm || w === camera.bracketMm)) continue;
    if (camera.system !== "analog") {
      if (F?.vtxMountMm && !camera.vtxMountMm.some(w => F.vtxMountMm.includes(w))) continue;
      if (F?.maxVtxHeightMm && camera.heightMm > F.maxVtxHeightMm) continue;
      return [["FPV air unit", camera]];
    }
    const tx = CATALOG.vtx.find(p => available(p) && p.inputV?.[0] <= 5 && p.inputV[1] >= 5
      && (!p.mountMm || !F?.vtxMountMm || F.vtxMountMm.includes(p.mountMm)));
    const antenna = CATALOG.antennas.find(p => available(p) && p.connector === tx?.connector);
    if (tx && antenna) return [["FPV camera", camera], ["Video transmitter", tx], ["Antenna", antenna]];
  }
  return null;
}

function catalogBOM({ F, M, P, B, S }, inp) {
  const video = videoKit(F, inp);
  const requiredUarts = 1 + (inp.fpv ? 1 : 0) + (inp.gps ? 1 : 0);
  if (!video || !(S.uarts >= requiredUarts)) return null;
  const power = CATALOG.capacitors.find(p => available(p) && p.connector && p.connector === B.connector && p.ratedV >= 4.2 * B.cells);
  const items = [
    ...(inp.frame ? [] : [["Airframe", F]]),
    ["Motors", M, 4], ["Flight stack", S], ["Propellers", P, Math.ceil(3 / P.setsPerUnit)],
    ["Battery", B, 2], ...video, ["Receiver", CATALOG.receivers.find(available)],
    ...(inp.gps ? [["GPS", CATALOG.gps.find(available)]] : []),
    ["Buzzer", CATALOG.buzzers.find(available)], ["Mounting hardware", CATALOG.hardware.find(p => available(p) && p.type === "mounting tape")],
    ["Straps · spares", CATALOG.straps.find(available), 2], ["Power lead + capacitor", power],
  ];
  if (!items.every(([,p]) => available(p))) return null;
  return items.map(([part, product, qty = 1]) => ({ part, product, qty, unit:product.price, total:qty * product.price }));
}

function solveCatalog(inp, collect){
  let best = null, bestKey = null, fastest = null, evaluated = 0, onTarget = 0;
  const byDiameter = {};
  if (inp.frame?.n && inp.frame.n !== 4) return { best, fastest, evaluated, onTarget, byDiameter };
  const frames = inp.frame ? [null] : CATALOG.frames.filter(available);
  const motors = CATALOG.motors.filter(available), packs = CATALOG.batteries.filter(available);
  const stacks = CATALOG.stacks.filter(available), props = CATALOG.props.filter(available);
  for (const F of frames) for (const P of props) {
    const propClass = P.dIn >= 5 ? Math.floor(P.dIn) : P.dIn;
    if (inp.propClass && propClass !== inp.propClass) continue;
    if (F && Math.floor(F.propIn) !== Math.floor(P.dIn)) continue;
    if (F && !!F.ducted !== (inp.body === "ducted")) continue;
    // P0-1 allows 0.05" on nominal frame labels. Hard duct and STL limits are exact.
    const clearance = F ? F.ductMm ?? (F.propIn + 0.05) * 25.4 : inp.frame.maxPropIn * 25.4;
    if (P.diameterMm > clearance + 1e-6) continue;
    for (const M of motors) {
      if (F?.motorMountMm.length && !F.motorMountMm.includes(M.mountMm)) continue;
      for (const B of packs) {
        if (B.cells > M.maxCells || (F?.batteryBayMm && B.footprintMm.some((d,i) => d > F.batteryBayMm[i]))) continue;
        const bench = catalogBench(M, P, B.cells);
        if (!bench) continue;
        const r = catalogDesign(F, M, P, B, inp, bench);
        if (!r.bat.closed || !(r.cfg.tw > 1)) continue;
        const meetsSpeed = r.cfg.vmax >= inp.topSpeed, meetsTime = r.estFlightMin >= inp.flightTime;
        const rank = meetsSpeed && meetsTime ? 0 : meetsSpeed ? 1 : meetsTime ? 2 : 3;
        const closeness = rank === 0 ? r.bat.auwKg : rank === 1 ? -r.estFlightMin : -r.cfg.vmax;
        for (const S of stacks) {
          if (F?.stackMm.length && !F.stackMm.includes(S.mountMm)) continue;
          if (F?.maxStackWidthMm && S.minWidthMm > F.maxStackWidthMm) continue;
          if (F?.maxStackHeightMm && S.heightMm > F.maxStackHeightMm) continue;
          if (B.cells < S.minCells || B.cells > S.maxCells || !escFits(bench.peakA, S.escA)) continue;
          const combo = { F, M, P, B, S, bench };
          const lines = catalogBOM(combo, inp);
          if (!lines) continue;
          evaluated++;
          if (!rank) onTarget++;
          byDiameter[P.dIn] = (byDiameter[P.dIn] || 0) + 1;
          const candidate = { ...r, combo, lines, meetsSpeed, meetsTime };
          if (!fastest || r.cfg.vmax > fastest.cfg.vmax) fastest = candidate;
          const cost = lines.reduce((sum, line) => sum + line.total, 0);
          collect?.({ ...candidate, cost });
          const key = [rank, closeness, r.bat.auwKg, cost];
          const diff = bestKey && key.findIndex((x,i) => Math.abs(x - bestKey[i]) > 1e-9);
          if (!bestKey || (diff >= 0 && key[diff] < bestKey[diff])) {
            best = candidate;
            bestKey = key;
          }
        }
      }
    }
  }
  return { best, fastest, evaluated, onTarget, byDiameter };
}

function solveCatalogMode(inp){
  const { best, fastest, evaluated, onTarget, byDiameter } = solveCatalog(inp);
  if (!best) return null;
  const catalog = { lines:best.lines, combo:best.combo, meetsSpeed:best.meetsSpeed, meetsTime:best.meetsTime,
    evaluated, onTarget, byDiameter, fastestVmax:fastest.cfg.vmax };
  const { cfg, bat, flight } = best;
  let level, label, binding;
  if (best.meetsSpeed && best.meetsTime){
    level = 0; label = "CATALOG BUILD — targets met";
    binding = `The central speed and cruise estimates meet both targets. ${evaluated} combinations passed the catalog checks.`;
  } else if (best.meetsSpeed){
    level = 1; label = "CATALOG BUILD — endurance short";
    binding = "The estimated top speed meets your target. Estimated cruise endurance falls short.";
  } else {
    level = 2; label = "CATALOG LIMIT — speed short";
    binding = `Among combinations with bench support and electrical headroom, the fastest central estimate is ${Math.round(fastest.cfg.vmax)} km/h against your ${inp.topSpeed} km/h target.`;
  }
  return { cfg, bat, flight, catalog, tw:cfg.tw, level, label, binding,
    electrical:electrical(best.combo.bench.peakA, best.combo.S) };
}

function fullDesign(n, dIn, pitchRatio, inp){
  // Inside the envelope: <=8S, and no 8S on sub-5" props (tiny motors at
  // 8S were how the lightest-design search gamed speed and endurance).
  const cellsOptions = !inp.whatIf ? (dIn < 5 ? [4, 6] : dIn < 8 ? [6, 8] : [8])
    : dIn < 5 ? [4, 6, 8] : dIn < 8 ? [6, 8, 12] : dIn < 13 ? [8, 12, 14] : [12, 14, 16, 20];
  const vpTarget = 1.15 * (inp.topSpeed / 3.6);
  const slip = (DEFAULT_SLIP[0] + DEFAULT_SLIP[1]) / 2;
  const dryKg = dryMassKg(n, dIn, inp);
  let best, bestErr = Infinity;
  for (const cells of cellsOptions){
    const kvNeed = vpTarget / (cells * LOADED_VOLTS * RPM_FACTOR / 60 * pitchRatio * dIn * 0.0254 * (1 - slip));
    const kv = Math.max(90, Math.round(kvNeed / 10) * 10);
    const peakA = perMotorPeakA(dIn, cells);
    const bat = sizeBattery(dryKg, n, dIn, cells, peakA, inp);
    // Prefer a feasible voltage before optimizing motor KV.
    const err = Math.abs(Math.log(kv / 1200)) + (bat.closed ? 0 : 100) + (bat.discharge.covered ? 0 : 100);
    if (err >= bestErr) continue;
    bestErr = err;
    const thrust = { thrustKgf:motorThrustKgf(dIn), source:"generic motor model" };
    const cfg = performance(n, { dIn, pitchRatio }, cells, kv, thrust, bat, inp);
    const stack = n === 4 && CATALOG.stacks.find(s => available(s) && s.mountMm === 30.5 && s.minCells <= cells
      && s.maxCells >= cells && escFits(peakA, s.escA));
    best = { ...cfg, bat, wb:inp.frame ? inp.frame.wbMm : wheelbaseMm(dIn, n),
      electrical:electrical(peakA, stack || null) };
  }
  return best;
}

function solve(inp, inputViolations = []){
  const twTarget = inp.style === "race" ? 9 : inp.style === "freestyle" ? 8 : 7;
  let best = null, bestScore = -Infinity, bestMeet = null;
  const E = ENVELOPE, wide = !!inp.whatIf;
  const motorCounts = inp.frame && inp.frame.n ? [inp.frame.n] : wide ? [4, 6, 8, 12, 16] : [4, 6, 8];
  const [propLo, propHi] = wide ? [2.5, 24] : [E.minPropIn, E.maxPropIn];
  for (const n of motorCounts){
    // base prop size from the thrust need at a provisional mass
    const provKg = dryMassKg(n, 6, inp) * 1.6;
    const dBase = Math.min(20, Math.max(3.5, Math.pow(twTarget * provKg / n / 0.045, 1 / 2.15)));
    for (const scale of [0.55, 0.7, 0.85, 1, 1.3, 1.7, 2.2, 2.8]){
      let dIn = Math.min(propHi, Math.max(propLo, dBase * scale));
      if (inp.frame) dIn = Math.min(dIn, inp.frame.maxPropIn); // the user's frame caps prop size
      for (const pr of [0.8, 1.0, 1.25, 1.5]){
        const c = fullDesign(n, dIn, pr, inp);
        if (!(c.tw > 1) || !Number.isFinite(c.bat.auwKg)) continue;
        // "Lightest that meets" is only safe with floors under it: T/W and
        // disk loading keep the search from picking an underpowered toy.
        const meets = c.vmax >= inp.topSpeed && c.tip < 0.85 * MACH && c.bat.closed
          && c.tw >= MIN_TW && c.diskLoading <= MAX_DISK_LOADING;
        // among designs that meet the target, the lightest is the practical
        // one — with a small penalty per extra motor (fewer, simpler wins ties)
        const meetScore = c.bat.auwKg + 0.02 * (c.n - 4);
        if (meets && (!bestMeet || meetScore < bestMeet._meetScore)){ c._meetScore = meetScore; bestMeet = c; }
        // Rank misses on fractions of both targets. Extra speed cannot
        // compensate for missing endurance or an undersized pack.
        const cruise = flightTimes(c.bat, n, dIn, inp).cruise.estimate;
        const score = Math.min(1, c.vmax / inp.topSpeed) + Math.min(1, cruise / inp.flightTime)
          - Math.max(0, c.tip / MACH - 0.85) - (c.bat.discharge.covered ? 0 : 3);
        if (score > bestScore){ bestScore = score; best = c; }
      }
    }
  }
  if (bestMeet) best = bestMeet;
  if (!best) return null;
  const c = best, bat = c.bat;

  /* ---- feasibility verdict ---- */
  const vRatio = c.vmax / inp.topSpeed;
  const beyondCatalog = c.dIn > 8.5 || c.cells > 8 || c.n > 8 || inp.topSpeed > 260 || c.pitchRatio > 1.0;
  let level, label, binding;
  if (!bat.closed){
    level = 3; label = "BATTERY LIMIT — mission infeasible";
    binding = `At the ${MAX_PACK_FRACTION * 100}% pack mass limit, this design falls short on ${bat.discharge.covered ? "cruise endurance" : "derated discharge capacity"}. Figures below describe the limited pack.`;
  } else if (c.tip >= 0.85 * MACH){
    level = 3; label = "PHYSICS WALL — propeller tip speed";
    binding = `Reaching ${inp.topSpeed} km/h on propellers means tip speeds around Mach ${(c.tip / MACH).toFixed(2)}. Past ~Mach 0.85 props lose efficiency violently; the estimate tops out at ${Math.round(c.vmax)} km/h. Past this corner the real world switches to ducted fans or jets — a different aircraft.`;
  } else if (vRatio < 0.8){
    level = 3; label = "PHYSICS WALL — drag";
    binding = `Best achievable estimate is ${Math.round(c.vmax)} km/h. Drag power grows with the cube of speed — holding ${inp.topSpeed} km/h would take roughly ${Math.pow(inp.topSpeed / Math.max(c.vmax, 1), 3).toFixed(1)}× the power this configuration can carry. The shape, not the motors, is the limit.`;
  } else if (c.tw < MIN_TW || c.diskLoading > MAX_DISK_LOADING){
    // The floors that gate "targets met" also gate the verdict: a fallback
    // candidate that fails them is never presented as meeting targets.
    level = 3; label = "FEASIBILITY FLOOR — thrust / disk loading";
    const fails = [c.tw < MIN_TW && `thrust-to-weight ${c.tw.toFixed(2)} is below the ${MIN_TW} floor`,
      c.diskLoading > MAX_DISK_LOADING && `disk loading ${c.diskLoading.toFixed(1)} kg/m² is above the ${MAX_DISK_LOADING} kg/m² ceiling`].filter(Boolean);
    binding = `No candidate in this search clears the sane-design floors: ${fails.join("; ")}. Figures below describe the closest candidate, not a design that meets targets.`;
  } else if (vRatio < 1 || beyondCatalog){
    level = 2; label = "BEYOND CATALOG — extrapolated design";
    binding = vRatio < 1
      ? `No configuration in this search quite reaches ${inp.topSpeed} km/h — this is the closest candidate found (${Math.round(c.vmax)} km/h, ${c.n} motors, ${c.dIn.toFixed(1)}" props at pitch ratio ${c.pitchRatio}). Everything below is generated, not picked from a shelf.`
      : `This target leaves the catalog behind (${c.dIn.toFixed(1)}" props, ${c.cells}S, ${bat.tier.name.toLowerCase()}). The parts below are extrapolated — custom fabrication and prototype sourcing, priced accordingly.`;
  } else if (c.dIn > 7.5 || c.cells > 6 || inp.body === "bullet"){
    level = 1; label = "CUSTOM / PROTOTYPE PARTS";
    binding = inp.body === "bullet"
      ? "Modeled as buildable, but the streamlined fuselage is a fabricated shell (molded composite or printed), not a shelf part — the drag benefit is an assumption of the model, and manufacturability is not validated."
      : "Modeled as buildable, but not off the shelf: oversized or prototype components are doing real work in this design.";
  } else {
    level = 0; label = "GENERATED DESIGN — targets met";
    binding = "Central estimates meet both targets. Verify generated component specifications with suppliers.";
  }
  if (inp.frame && vRatio < 1 && c.dIn >= inp.frame.maxPropIn - 0.05)
    binding += ` Your frame's motor spacing caps propellers at ${inp.frame.maxPropIn.toFixed(1)}" — a larger frame is what this target needs.`;
  if (wide){
    const past = [c.dIn > E.maxPropIn && `${c.dIn.toFixed(1)}″ props`, c.cells > E.maxCells && `${c.cells}S`,
      c.n > E.maxMotors && `${c.n} motors`,
      c.dIn < 5 && c.cells >= 8 && `sub-5″ props at ${c.cells}S`].filter(Boolean);
    const parts = [];
    if (inputViolations.length) parts.push(inputViolations.map(v => v.message).join(" "));
    if (past.length) parts.push(`Design crosses: ${past.join(", ")}.`);
    if (parts.length) binding = `Outside the supported envelope — ${parts.join(" ")} ` + binding;
  }
  label = "WHAT-IF · " + label;
  return { cfg:c, bat, tw:c.tw, level, label, binding, electrical:c.electrical, explorer:true,
    flight:flightTimes(bat, c.n, c.dIn, inp) };
}

/* Single entry point for the UI: envelope first, then the chosen mode.
   Outside the envelope (and without Explorer's what-if toggle) there is
   no design, only the plain-language reasons. */
function designFor(inp){
  const generative = inp.partsMode === "generative";   // real parts is the default
  const violations = checkEnvelope(inp);
  if (violations.length && !(generative && inp.whatIf)) return { outside:violations };
  const run = generative ? inp : { ...inp, whatIf:false };
  return generative ? solve(run, violations) : solveCatalogMode(run);
}

return { CATALOG, PRESETS, ENVELOPE, MIN_TW, MAX_DISK_LOADING, checkEnvelope, designFor, diskLoading, available, catalogBench, catalogBOM, MACH, CELL_TIERS, bodyOf, motorPrice, framePrice, frameMassG, motorMassG, hoverW, flightTimes,
  discharge, escFits, benchThrust, sizeBattery, catalogDesign, solveCatalog, solveCatalogMode,
  fullDesign, solve };
});
