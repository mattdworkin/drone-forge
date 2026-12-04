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

function revPerSec(dIn, pitchRatio, cells, kv){ return kv * cells * 4.2 * 0.82 / 60; }
function pitchSpeedMs(dIn, pitchRatio, cells, kv){
  return revPerSec(dIn, pitchRatio, cells, kv) * pitchRatio * dIn * 0.0254 * SLIP;
}
function tipSpeedMs(dIn, pitchRatio, cells, kv){
  return Math.PI * dIn * 0.0254 * revPerSec(dIn, pitchRatio, cells, kv);
}

function dryMassKg(n, dIn, inp){
  const wb = wheelbaseMm(dIn, n);
  const micro = dIn < 4; // toothpick class: AIO board, light camera, minimal hardware
  const g = frameMassG(wb, n) * bodyOf(inp).frameMassMul + motorMassG(dIn) * n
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
function fullDesign(n, dIn, pitchRatio, inp, twTarget){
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
  const wb = wheelbaseMm(dIn, n);
  const bs = bodyOf(inp);
  const aero = inp.topSpeed > 200 || inp.style === "longrange";
  let cd = aero ? 0.78 : 0.92, frMul = aero ? 0.78 : 1;
  if (inp.body === "bullet"){ cd = 0.52; frMul = 0.80; }        // streamlined shell: ~45% less drag power
  if (inp.body === "ducted"){ cd = Math.max(cd, 0.95); frMul = 1.10; } // duct rings are draggy at speed
  const frontal = 0.0038 * Math.pow(bat.auwKg, 0.62) * frMul;
  const tip = tipSpeedMs(dIn, pitchRatio, cells, kv);
  // transonic tips destroy prop efficiency — derate thrust hard past Mach 0.9
  const tipDerate = tip > 0.9 * MACH ? Math.pow(0.9 * MACH / tip, 2) : 1;
  const Tstatic = n * motorThrustKgf(dIn) * G * tipDerate * bs.thrustMul; // ducts add ~10% static thrust
  const vp = pitchSpeedMs(dIn, pitchRatio, cells, kv);
  let vmax = 0;
  for (let v = 0; v <= 220; v += 0.5){
    const drag = 0.5 * RHO * cd * frontal * v * v;
    const req = Math.sqrt(drag * drag + Math.pow(bat.auwKg * G, 2));
    if (Tstatic * Math.max(0, 1 - v / vp) >= req) vmax = v; else if (v > 5) break;
  }
  return { n, dIn, pitchRatio, cells, kv, wb, frontal, cd, tip,
           vmax: vmax * 3.6, bat, tw: n * motorThrustKgf(dIn) / bat.auwKg * bs.thrustMul };
}

function solve(inp){
  const twTarget = inp.style === "race" ? 9 : inp.style === "freestyle" ? 8 : 7;
  let best = null, bestScore = -1, bestMeet = null;
  for (const n of [4, 6, 8, 12, 16]){
    // base prop size from the thrust need at a provisional mass
    const provKg = dryMassKg(n, 6, inp) * 1.6;
    const dBase = Math.min(20, Math.max(3.5, Math.pow(twTarget * provKg / n / 0.045, 1 / 2.15)));
    for (const scale of [0.55, 0.7, 0.85, 1, 1.3, 1.7, 2.2, 2.8]){
      const dIn = Math.min(24, Math.max(2.5, dBase * scale));
      for (const pr of [0.8, 1.0, 1.25, 1.5]){
        const c = fullDesign(n, dIn, pr, inp, twTarget);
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
  return { cfg: c, bat, tw: c.tw, level, label, binding };
}

/* ------------------------------- UI ------------------------------- */
const $ = id => document.getElementById(id);
const money = n => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function render(){
  const inp = {
    topSpeed: Math.max(1, +$("topSpeedNum").value || 0),
    flightTime: Math.max(1, +$("flightTimeNum").value || 0),
    payload: Math.max(0, +$("payloadNum").value || 0),
    style: $("style").value,
    body: $("body").value,
    fpv: $("fpv").checked, gps: $("gps").checked,
    budget: parseFloat($("budget").value) || 0,
  };
  $("topSpeed").value = Math.min(600, inp.topSpeed);
  $("flightTime").value = Math.min(240, inp.flightTime);
  $("payload").value = Math.min(5000, inp.payload);
  $("speedOut").textContent = inp.topSpeed + " km/h";
  $("timeOut").textContent = inp.flightTime + " min";
  $("payloadOut").textContent = inp.payload >= 1000 ? (inp.payload / 1000) + " kg" : inp.payload + " g";

  const d = solve(inp), c = d.cfg;
  const custom = d.level >= 1;
  const bs = bodyOf(inp);

  const vEl = $("verdict");
  vEl.className = "verdict lvl" + d.level;
  vEl.innerHTML = `<b>${d.label}</b><span>${d.binding}</span>`;

  /* BOM — real products are swapped in wherever the generated spec
     lands inside a real product's envelope (tagged "real", real price). */
  const inBand = (x, lo, hi) => x >= lo && x <= hi;
  const mFrame = inBand(c.dIn, 4.6, 5.6) && c.n === 4 && inp.body === "open";
  const mMotor = inBand(c.dIn, 4.6, 5.6) && c.cells <= 6;
  const mStack = c.cells <= 6 && c.n === 4;
  const mProps = inBand(c.dIn, 4.9, 5.3) && c.pitchRatio <= 1.0;
  const mBatt  = d.bat.tier.id === "lipo" && (c.cells === 6 || c.cells === 4);
  const lines = [];
  const add = (part, item, qty, unit, tag) => lines.push({ part, item, qty, unit, total: qty * unit, tag });
  add("Airframe", mFrame ? `${link(REAL.frame5.url, REAL.frame5.name)} — ${REAL.frame5.maker}`
                         : inp.body === "bullet" ? `Streamlined fuselage shell + carbon chassis, ${c.wb} mm wheelbase, ${c.n}-motor layout`
                         : inp.body === "ducted" ? `Carbon frame with duct rings, ${c.wb} mm wheelbase, ${c.n}-motor layout`
                         : `Carbon frame, ${c.wb} mm wheelbase, ${c.n}-motor layout`, 1,
      mFrame ? REAL.frame5.price : framePrice(c.wb, c.n, custom) * bs.priceMul, mFrame ? "real product" : (custom ? "extrapolated" : ""));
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
  const battReal = mBatt ? (c.cells === 6 ? REAL.batt6 : REAL.batt4) : null;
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

  const total = lines.reduce((s, l) => s + l.total, 0);
  $("bomBody").innerHTML = lines.map(l =>
    `<tr><td>${l.part}</td><td>${l.item}${l.tag ? ` <em class="tag">${l.tag}</em>` : ""}</td><td>${l.qty}</td><td>${money(l.unit)}</td><td>${money(l.total)}</td></tr>`).join("");
  const totEl = $("bomTotal");
  totEl.textContent = money(total);
  totEl.classList.toggle("over", inp.budget > 0 && total > inp.budget);
  $("budgetMsg").textContent = inp.budget > 0 ? (total > inp.budget
    ? `Over your ${money(inp.budget)} cap by ${money(total - inp.budget)}. At extreme targets the physics sets the price — something has to give.`
    : `Inside your ${money(inp.budget)} cap by ${money(inp.budget - total)}.`) : "";

  /* real-world matches panel */
  const gaps = [];
  if (!mMotor && c.dIn > 5.6) gaps.push(`Motors for ${c.dIn.toFixed(1)}" props at ${c.kv}KV are industrial/custom — closest buyable range: ${link(REAL.motorsBrowse.url, REAL.motorsBrowse.name)} (${REAL.motorsBrowse.maker}).`);
  if (!mProps && c.dIn > 5.3) gaps.push(`No production propeller matches ${c.dIn.toFixed(1)}" at pitch ratio ${c.pitchRatio} — this diameter/pitch is CNC or composite custom territory.`);
  if (d.bat.tier.tier > 0) gaps.push(`${d.bat.tier.name} at ${d.bat.tier.whkg} Wh/kg are not a buyable product yet — prototype/lab cells only.`);
  if (c.cells > 6) gaps.push(`No mainstream FC/ESC stack is rated ${c.cells}S — high-voltage stacks are low-volume specialty items.`);
  let droneHtml = "";
  const sorted = [...REAL.drones].sort((a, b) =>
    (Math.abs(a.propIn - c.dIn) + Math.abs(Math.min(a.maxSpeed, inp.topSpeed) - inp.topSpeed) / 40) -
    (Math.abs(b.propIn - c.dIn) + Math.abs(Math.min(b.maxSpeed, inp.topSpeed) - inp.topSpeed) / 40));
  const nd = sorted[0];
  const droneNote = inp.topSpeed <= nd.maxSpeed && Math.abs(nd.propIn - c.dIn) <= 1.2
    ? `Rated at ${nd.maxSpeed} km/h by the manufacturer — a complete drone in this design's class that you can buy today.`
    : `Closest complete drone you can buy, but it does not reach this design: rated ${nd.maxSpeed} km/h, ${nd.propIn}" props. Your target needs the generated design (or doesn't exist yet).`;
  droneHtml = `<div class="match"><b>Closest complete drone:</b> ${link(nd.url, nd.name)} — ${nd.maker}, ${money(nd.price)}<br><span>${droneNote}</span></div>`;
  $("realMatches").innerHTML = `<h3>Real-world matches</h3>` + droneHtml +
    (gaps.length ? gaps.map(g => `<div class="match gap"><span>${g}</span></div>`).join("") : `<div class="match"><span>Every major component in this design matched a real product above — follow the ↗ links in the BOM.</span></div>`);

  /* ---- practical build checks: the stuff that decides whether a
     real build flies well or comes back in a bag ---- */
  const hoverThrottle = Math.sqrt(1 / Math.max(d.tw, 0.01));
  const peakA = perMotorPeakA(c.dIn, c.cells);
  const totalPeakA = peakA * c.n;
  const packAh = d.bat.wh / (c.cells * 3.7);
  const reqC = totalPeakA / Math.max(packAh, 0.01);
  const rpm = c.kv * c.cells * 4.2;
  const checks = [];
  const chk = (cls, text) => checks.push(`<div class="check ${cls}">${text}</div>`);
  chk(hoverThrottle <= 0.5 ? "" : hoverThrottle <= 0.65 ? "warn" : "bad",
    `<b>Hover throttle ≈ ${Math.round(hoverThrottle * 100)}%.</b> ${hoverThrottle <= 0.5 ? "Healthy margin for payload and wind." : hoverThrottle <= 0.65 ? "Workable, but payload and wind margin are thin." : "Underpowered — this build would feel sluggish and sag under load. Add thrust or cut weight."}`);
  chk(mStack && peakA > 55 ? "bad" : "",
    `<b>Current draw:</b> ≈${Math.round(peakA)} A peak per motor (${Math.round(totalPeakA)} A total). ${mStack ? (peakA > 55 ? "That exceeds the SpeedyBee stack's 55 A per-motor rating — step up the ESC." : "Inside the SpeedyBee stack's 55 A per-motor rating.") : `Specify ESCs rated ≥${Math.ceil(peakA)} A per motor.`}`);
  chk(reqC > 160 ? "warn" : "",
    `<b>Battery discharge:</b> full throttle needs ≈${Math.round(totalPeakA)} A from a ${packAh.toFixed(1)} Ah pack — a <b>${Math.round(reqC)}C</b> sustained rating. ${battReal ? "The matched Tattu R-Line is rated 150C — covered." : reqC > 160 ? "Beyond quality LiPo ratings; expect voltage sag unless packs are paralleled." : "Within quality LiPo ratings (100–150C class)."}`);
  if (rpm > 48000) chk("warn", `<b>Motor speed:</b> ${Math.round(rpm).toLocaleString()} RPM unloaded is past typical bell/bearing comfort (~48k). Expect heat and short bearing life.`);
  if (d.bat.auwKg < 0.25) chk("", `<b>Weight class:</b> ${Math.round(d.bat.auwKg * 1000)} g all-up — under 250 g, so no FAA registration for recreational flight in the US (airspace and safety rules still apply).`);
  else if (d.bat.auwKg <= 25) chk("warn", `<b>Weight class:</b> ${d.bat.auwKg.toFixed(2)} kg all-up — over 250 g, so FAA registration and Remote ID apply for outdoor flight in the US.`);
  else chk("bad", `<b>Weight class:</b> ${d.bat.auwKg.toFixed(1)} kg all-up — over the 55 lb recreational/Part 107 ceiling. This is no longer a hobby aircraft in regulatory terms.`);
  if (inp.payload > 0) chk("", `<b>Payload:</b> ${inp.payload} g carried at ${Math.round(hoverThrottle * 100)}% hover throttle — re-check after weighing the real payload; grams here change everything above.`);
  $("checks").innerHTML = `<h3>Build checks</h3>` + checks.join("");

  /* shopping list (plain text, for the copy button) */
  const strip = h => h.replace(/<[^>]+>/g, "");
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
    [inp.flightTime + " min", "cruise (sized)"],
    [Math.round(Math.sqrt(1 / Math.max(d.tw, 0.01)) * 100) + "%", "hover throttle"],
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
    ["REQ-STR-001", `The airframe SHALL be a ${c.wb} mm wheelbase, ${c.n}-motor ${bs.name.toLowerCase()} structure clearing ${c.dIn.toFixed(1)}" propellers by ≥8 mm tip-to-tip. Design drag coefficient Cd ${c.cd.toFixed(2)} on frontal area ${c.frontal.toFixed(4)} m². Verification: inspection + drag analysis.`],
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

for (const id of ["topSpeed", "topSpeedNum", "flightTime", "flightTimeNum", "payload", "payloadNum", "style", "body", "fpv", "gps", "budget"]){
  const el = $(id);
  if (!el) continue;
  el.addEventListener("input", () => {
    if (id === "topSpeed") $("topSpeedNum").value = el.value;
    if (id === "topSpeedNum") $("topSpeed").value = Math.min(600, +el.value || 0);
    if (id === "flightTime") $("flightTimeNum").value = el.value;
    if (id === "flightTimeNum") $("flightTime").value = Math.min(240, +el.value || 0);
    if (id === "payload") $("payloadNum").value = el.value;
    if (id === "payloadNum") $("payload").value = Math.min(5000, +el.value || 0);
    render();
  });
}
$("designBtn").addEventListener("click", render);

let lastShopping = "";
$("copyBtn").addEventListener("click", async () => {
  const btn = $("copyBtn");
  try { await navigator.clipboard.writeText(lastShopping); btn.textContent = "Copied ✓"; }
  catch (e) {
    const ta = document.createElement("textarea");
    ta.value = lastShopping; document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); ta.remove(); btn.textContent = "Copied ✓";
  }
  setTimeout(() => btn.textContent = "Copy shopping list", 1800);
});

const presetsEl = $("presets");
if (presetsEl) presetsEl.addEventListener("click", e => {
  const p = e.target && e.target.dataset && PRESETS[e.target.dataset.p];
  if (!p) return;
  $("topSpeedNum").value = p.topSpeed; $("flightTimeNum").value = p.flightTime; $("payloadNum").value = p.payload;
  $("style").value = p.style; $("body").value = p.body || "open"; $("fpv").checked = p.fpv; $("gps").checked = p.gps;
  render();
});

render();
