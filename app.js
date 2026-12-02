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

/* ---- component models (empirical, calibrated to real builds) ---- */
const motorThrustKgf = dIn => 0.045 * Math.pow(dIn, 2.15);   // per motor, static
const motorMassG     = dIn => 32 * Math.pow(dIn / 5.1, 2.4);
const motorPrice     = dIn => 14 + dIn * 2.2;
const wheelbaseMm    = dIn => Math.round(dIn * 38 + 40);
const frameMassG     = (wb, n) => 118 * Math.pow(wb / 225, 2.1) * Math.pow(n / 4, 0.45);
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
  const wb = wheelbaseMm(dIn);
  const g = frameMassG(wb, n) + motorMassG(dIn) * n
          + 95 + (inp.fpv ? 32 : 0) + (inp.gps ? 12 : 0)
          + 60 + inp.payload;
  return g / 1000;
}

/* Battery sizing with a damped fixed point (hover power grows faster
   than linearly with mass, so a naive loop diverges on silly inputs —
   divergence is itself the answer: that tier cannot close the design). */
function sizeBattery(dryKg, flightTimeMin){
  for (const tier of CELL_TIERS){
    let battKg = Math.max(0.2, dryKg * 0.4), prev = 0;
    for (let i = 0; i < 40; i++){
      const auw = dryKg + battKg;
      const wh = hoverW(auw) * 1.25 * (flightTimeMin / 60) / 0.8;
      const next = Math.min(wh / tier.whkg, dryKg * 6);
      battKg = 0.5 * battKg + 0.5 * next;
      if (Math.abs(battKg - prev) < 0.005) break;
      prev = battKg;
    }
    const auwKg = dryKg + battKg;
    const wh = hoverW(auwKg) * 1.25 * (flightTimeMin / 60) / 0.8;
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
  const bat = sizeBattery(dryKg, inp.flightTime);
  const wb = wheelbaseMm(dIn);
  const aero = inp.topSpeed > 200 || inp.style === "longrange";
  const frontal = 0.0038 * Math.pow(bat.auwKg, 0.62) * (aero ? 0.78 : 1);
  const cd = aero ? 0.78 : 0.92;
  const tip = tipSpeedMs(dIn, pitchRatio, cells, kv);
  // transonic tips destroy prop efficiency — derate thrust hard past Mach 0.9
  const tipDerate = tip > 0.9 * MACH ? Math.pow(0.9 * MACH / tip, 2) : 1;
  const Tstatic = n * motorThrustKgf(dIn) * G * tipDerate;
  const vp = pitchSpeedMs(dIn, pitchRatio, cells, kv);
  let vmax = 0;
  for (let v = 0; v <= 220; v += 0.5){
    const drag = 0.5 * RHO * cd * frontal * v * v;
    const req = Math.sqrt(drag * drag + Math.pow(bat.auwKg * G, 2));
    if (Tstatic * Math.max(0, 1 - v / vp) >= req) vmax = v; else if (v > 5) break;
  }
  return { n, dIn, pitchRatio, cells, kv, wb, frontal, cd, tip,
           vmax: vmax * 3.6, bat, tw: n * motorThrustKgf(dIn) / bat.auwKg };
}

function solve(inp){
  const twTarget = inp.style === "race" ? 9 : inp.style === "freestyle" ? 8 : 7;
  let best = null, bestScore = -1;
  outer:
  for (const n of [4, 6, 8, 12, 16]){
    // base prop size from the thrust need at a provisional mass
    const provKg = dryMassKg(n, 6, inp) * 1.6;
    const dBase = Math.min(20, Math.max(3.5, Math.pow(twTarget * provKg / n / 0.045, 1 / 2.15)));
    for (const scale of [1, 1.3, 1.7, 2.2, 2.8]){
      const dIn = Math.min(24, dBase * scale);
      for (const pr of [0.8, 1.0, 1.25, 1.5]){
        const c = fullDesign(n, dIn, pr, inp, twTarget);
        const meets = c.vmax >= inp.topSpeed && c.tip < 0.85 * MACH && c.bat.closed;
        if (meets){ best = c; break outer; }
        // fallback ranking: reward speed, punish supersonic tips and unclosed batteries
        let score = c.vmax - Math.max(0, c.tip - 0.9 * MACH) * 0.9 - (c.bat.closed ? 0 : 60);
        if (score > bestScore){ bestScore = score; best = c; }
      }
    }
  }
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
  } else if (bat.tier.tier > 0 || c.dIn > 7.5 || c.cells > 6){
    level = 1; label = "CUSTOM / PROTOTYPE PARTS";
    binding = "Buildable, but not off the shelf: oversized or prototype components are doing real work in this design.";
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

  const vEl = $("verdict");
  vEl.className = "verdict lvl" + d.level;
  vEl.innerHTML = `<b>${d.label}</b><span>${d.binding}</span>`;

  /* BOM */
  const lines = [];
  const add = (part, item, qty, unit, tag) => lines.push({ part, item, qty, unit, total: qty * unit, tag });
  add("Airframe", `Carbon frame, ${c.wb} mm wheelbase, ${c.n}-motor layout`, 1,
      framePrice(c.wb, c.n, custom), custom ? "extrapolated" : "");
  add("Motors", `Brushless motor, ${c.kv}KV, sized for ${c.dIn.toFixed(1)}" props (${c.cells}S)`, c.n,
      motorPrice(c.dIn), c.dIn > 8.5 ? "extrapolated" : "");
  add("Flight controller + ESC", c.n > 4 ? `H7 FC + dual ESC stacks, ${c.cells}S rated` : `H7 FC + 4-in-1 ESC stack, ${c.cells}S rated`,
      1, 120 + c.cells * 6 + (c.n > 4 ? 90 : 0), c.cells > 8 ? "extrapolated" : "");
  add("Propellers", `${c.dIn.toFixed(1)}" propellers, pitch ratio ${c.pitchRatio} — 3 sets`, 3, 2 + c.dIn * 0.8, c.pitchRatio > 1.0 ? "custom pitch" : "");
  add("Battery", `${d.bat.tier.name} — ${Math.round(d.bat.wh)} Wh total, 2 packs`, 2,
      (d.bat.wh / 2) * 0.62 * d.bat.tier.cost, d.bat.tier.tier > 0 ? "prototype" : "");
  if (inp.fpv) add("FPV system", inp.topSpeed > 200 ? "Analog FPV camera + 800 mW VTX (digital latency costs control margin at speed)" : "Digital FPV air unit + camera", 1, inp.topSpeed > 200 ? 64.98 : 229.00, "");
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

  /* stats */
  $("headlineStats").innerHTML = [
    [Math.round(c.vmax) + " km/h", "est. top speed"],
    [d.tw.toFixed(1) + " : 1", "thrust-to-weight"],
    [d.bat.auwKg >= 10 ? d.bat.auwKg.toFixed(1) + " kg" : Math.round(d.bat.auwKg * 1000) + " g", "all-up weight"],
    [inp.flightTime + " min", "cruise (sized)"],
    [c.wb + " mm", "wheelbase"],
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
    ["REQ-STR-001", `The airframe SHALL be a ${c.wb} mm wheelbase, ${c.n}-motor carbon structure clearing ${c.dIn.toFixed(1)}" propellers by ≥8 mm tip-to-tip. Verification: inspection.`],
    ["REQ-MASS-001", `All-up weight SHALL NOT exceed ${d.bat.auwKg.toFixed(2)} kg including ${inp.payload} g payload. Verification: scale.`],
  ];
  if (inp.gps) reqs.push(["REQ-EST-001", "State estimation SHALL fuse GPS (10 Hz) with IMU acceleration (200 Hz) in a Kalman filter and report ground speed to ±0.5 m/s for top-speed verification. Reference: src/kalman_drone.py. Verification: logged comparison vs GPS Doppler."]);
  if (inp.fpv) reqs.push(["REQ-CTL-002", "FPV and ExpressLRS control links SHALL hold at 1 km line-of-sight; failsafe SHALL be drop-and-disarm on link loss. Verification: range test."]);
  reqs.push(["REQ-SAF-001", "Speed runs SHALL be conducted at a sanctioned site under FAA registration / Remote ID rules, with pre-arm checks and a tested failsafe. Verification: inspection + failsafe test."]);
  if (d.level >= 2) reqs.push(["REQ-LIM-001", `LIMIT ANALYSIS — ${d.binding}`]);
  $("reqList").innerHTML = reqs.map(([id, t]) => `<li><span class="rid">${id}</span> — ${t}</li>`).join("");

  drawDrone(c, inp, d);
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

for (const id of ["topSpeed", "topSpeedNum", "flightTime", "flightTimeNum", "payload", "payloadNum", "style", "fpv", "gps", "budget"]){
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
render();
