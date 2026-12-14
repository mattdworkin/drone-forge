"use strict";
const { MACH, bodyOf, designFor, ENVELOPE, CATALOG, PRESETS, available, motorPrice, framePrice } = window.DroneSolver;
let STLINFO = null; // raw STL vertices plus the current measurements
const STL_MATS = { pla:["PLA", 1.24], petg:["PETG", 1.27], abs:["ABS", 1.05], tpu:["TPU", 1.21], carbon:["carbon plate", 1.55] };
const stlMaterial = () => STL_MATS[$("stlMat").value] || STL_MATS.pla; // [name, g/cm³] of the selected print material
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
             printG: SHARE_FRAME.pg, source:SHARE_FRAME.source, detected: !!SHARE_FRAME.n, conf: SHARE_FRAME.n ? "high" : null,
             shared: true, name: SHARE_FRAME.nm || "shared frame" };
  }
  if (!STLINFO?.mesh) return null;
  const m = STLINFO.mounts;
  const sel = ($("frameMotors") || {}).value || "auto";
  const impliedWb = Math.hypot(STLINFO.sizeMm.x, STLINFO.sizeMm.z);
  let n = null, wbMm, maxPropIn, detected = false, conf = null;
  // a read of fewer than 3 or more than 8 mounts carries no wheelbase or
  // prop cap — treat it as unread and use the footprint instead
  if (m && m.count && m.wheelbaseMm && m.maxPropIn){
    detected = true; conf = m.confidence;
    wbMm = m.wheelbaseMm; maxPropIn = m.maxPropIn;
    if (m.confidence === "high") n = m.count;
  } else {
    wbMm = Math.round(impliedWb);
    maxPropIn = Math.round(impliedWb / (25.4 * 1.66) * 10) / 10;
  }
  if (sel !== "auto") n = +sel;
  const weight = STLMeasure.frameWeight(STLINFO.mesh, {
    ...printOptions(), fallbackG:DroneSolver.frameMassG(wbMm,n || m?.count || 4)
  });
  const placement = {
    battery:{ x:+$("batteryX").value, z:+$("batteryZ").value },
    payload:{ x:+$("payloadX").value, z:+$("payloadZ").value },
  };
  return { n, wbMm, maxPropIn, ...weight, detected, conf, positions:m?.mounts,
    placement, shared:false, name:STLINFO.name };
}

/* Print guidance for a frame that has to survive a specific design:
   the power class (from thrust loading, prop size and AUW) sets the
   material floor, wall count and infill the print needs — and the
   warnings when the selected material or the physics outruns it. */
function printGuidance(c, d, inp){
  const auw = d.bat.auwKg;
  const perMotorKgf = d.tw * auw / c.n;
  const peakA = d.electrical.peakA;
  let cls = 0;
  if (d.tw >= 10 || c.dIn >= 6.5 || perMotorKgf >= 2.2 || inp.topSpeed >= 220) cls = 2;
  else if (d.tw >= 6.5 || c.dIn >= 4.5 || auw >= 0.45) cls = 1;
  const table = [
    { name:"Light", mat:"PETG (PLA for test-fit only)", walls:"4 walls", infill:"~40% gyroid" },
    { name:"Sport", mat:"PETG-CF or nylon (plain PETG as a floor)", walls:"5–6 walls", infill:"60–70% gyroid" },
    { name:"High-power", mat:"CF-nylon (PA-CF) — or a printed body on carbon arms", walls:"6+ walls", infill:"80–100% in the arms" },
  ];
  const g = { cls, ...table[cls], perMotorKgf, peakA, warnings: [] };
  const selMat = STLINFO ? ($("stlMat") || {}).value : null;
  if (cls === 2 && selMat === "pla") g.warnings.push("You have PLA selected: at this power level PLA arms flex under load and motor heat softens the mounts — this class wants CF-nylon.");
  if (cls === 1 && selMat === "pla") g.warnings.push("Use PLA for test-fit only. Choose at least PETG for this class.");
  if (peakA >= 40) g.warnings.push(`Motors peak ≈${Math.round(peakA)} A each — mount heat is real: use your strongest material around the motor bosses and check mount temperature after the first hover.`);
  if (cls === 2) g.warnings.push("A fully printed frame is at the edge of its structural envelope at this power — treat arms as consumables and inspect for layer-line cracks after every hard landing.");
  return g;
}

const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text} ↗</a>`;

/* ------------------------------- UI ------------------------------- */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const unesc = s => s.replace(/&(amp|lt|gt|quot|#39);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" }[k])); // inverse of esc, for plain-text copies
const money = n => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const positions = ["batteryX","batteryZ","payloadX","payloadZ"];
const fixed = n => Number(n.toFixed(2));
const weightSources = { scale:"scale", wheelbase:"wheelbase estimate", solid:"solid plate estimate", print:"print estimate" };
const massLabel = f => `${fixed(f.printG)} g (${weightSources[f.source] || "shared weight"})`;

function printOptions(){
  const walls = +$("stlWalls").value, infill = $("stlInfill").valueAsNumber;
  return {
    density:stlMaterial()[1], solid:$("stlMat").value === "carbon",
    walls:Number.isInteger(walls) && walls >= 1 ? walls : 4,
    infill:infill >= 0 && infill <= 100 ? infill : 40,
    scaleG:$("stlScale").valueAsNumber,
  };
}

function drawBalance(mounts, b){
  const points = [...mounts,b.cg,b.thrust];
  const scale = 80/Math.max(...points.map(p => Math.max(Math.abs(p.x),Math.abs(p.z))));
  const x = p => 110+p.x*scale, z = p => 110+p.z*scale;
  $("cgMap").hidden = false;
  $("cgMap").innerHTML = `<svg viewBox="0 0 220 220" role="img" aria-label="Top-down motor positions, centre of thrust and centre of gravity">
    <path d="M10 110H210 M110 10V210" stroke="#3a465a" stroke-dasharray="3 4"/>
    <polygon points="${mounts.map(p => x(p)+","+z(p)).join(" ")}" fill="#141922" stroke="#66758f"/>
    ${mounts.map((p,i) => `<circle cx="${x(p)}" cy="${z(p)}" r="13" fill="#232d3f"/>
      <text x="${x(p)}" y="${z(p)+4}" fill="#e8edf4" font-size="12" text-anchor="middle">M${i+1}</text>`).join("")}
    <line x1="${x(b.cg)}" y1="${z(b.cg)}" x2="${x(b.thrust)}" y2="${z(b.thrust)}" stroke="#ffb020"/>
    <circle cx="${x(b.thrust)}" cy="${z(b.thrust)}" r="9" fill="none" stroke="#39d0ff" stroke-width="2"/>
    <circle cx="${x(b.cg)}" cy="${z(b.cg)}" r="5" fill="#ffb020"/>
  </svg>`;
}

function balanceReport(inp, d){
  const F = inp.frame;
  const ready = d && F.positions?.length === d.cfg.n;
  for (const id of positions) {
    $(id).disabled = !ready || (id.startsWith("payload") && !inp.payload);
    $(id+"Out").textContent = $(id).value + " mm";
  }
  const output = $("cgReport");
  $("cgMap").hidden = true;
  if (!ready) {
    output.textContent = d ? "Balance needs one measured position per motor. Check the motor count."
      : "Balance needs a design with a battery and matching motor positions.";
    return "";
  }
  const motorG = d.catalog?.combo.M.massG ?? DroneSolver.motorMassG(d.cfg.dIn);
  const masses = [
    ...F.positions.map(({x,z}) => ({ g:motorG, x, z })),
    { g:F.printG, ...STLINFO.mesh.centroid },
    { g:d.bat.battKg*1000, ...F.placement.battery },
    { g:inp.payload, ...F.placement.payload },
  ];
  masses.push({ g:d.bat.auwKg*1000-masses.reduce((s,m) => s+m.g,0) });
  const b = STLMeasure.balance(F.positions,masses);
  if (!b) {
    output.textContent = "The mount layout does not support a balance calculation.";
    return "";
  }
  drawBalance(F.positions,b);
  const coords = p => `(${p.x.toFixed(1)}, ${p.z.toFixed(1)})`;
  const loads = b.imbalancePct.map((v,i) => {
    const delta = Math.round(v*10)/10;
    return `M${i+1} ${delta >= 0 ? "+" : ""}${delta.toFixed(1)}%`;
  }).join(" · ");
  const result = `CG ${coords(b.cg)} vs centre of thrust ${coords(b.thrust)} mm · ${b.offsetMm.toFixed(1)} mm offset`;
  const note = [
    b.unplaced && `Unplaced mass of ${fixed(b.unplacedG)} g is assumed at the footprint centre.`,
    b.negativeLoad && "This estimate calls for negative lift at a motor. Recheck the load positions.",
  ].filter(Boolean).join(" ");
  output.innerHTML = `<b>${b.offsetMm.toFixed(1)} mm offset</b>
    <div><span class="cgdot">●</span> CG ${coords(b.cg)} mm</div>
    <div><span class="thrustdot">○</span> Centre of thrust ${coords(b.thrust)} mm</div>
    <p>Estimated change from equal load<br>${loads}</p><div class="framewarning">${note}</div>`;
  return `Battery ${coords(F.placement.battery)}, payload ${coords(F.placement.payload)} mm. ${result}. ${loads}. ${note}`;
}

// Keep raw measurements and print controls available even on a solver miss.
function renderFrame(inp, d){
  const f = inp.frame, model = STLINFO;
  $("framePanel").hidden = !f && !model;
  $("measurePanel").hidden = !model?.mesh;
  $("unitField").hidden = !model;
  $("motorField").hidden = !f;
  $("frameAutoOpt").textContent = model?.mounts?.confidence === "high" ? `Detected (${model.mounts.count})`
    : f?.shared && SHARE_FRAME.n ? `Shared (${SHARE_FRAME.n})` : "Solver chooses";
  $("unitHint").textContent = "";
  $("frameWarnings").textContent = "";
  if (!model) {
    if (f) $("frameSummary").textContent = `Shared frame · ${f.name} · ${f.wbMm} mm wheelbase · ${massLabel(f)}. Upload the STL for measurements.`;
    return "";
  }
  const { units, mesh, sizeMm, mounts, motors, stacks, holes, armThicknessMm, minWallMm, confidence } = model;
  const warnings = [];
  $("unitHint").textContent = `Longest side in file units · ${fixed(units.span)}. ` +
    (units.suggested ? `Suggested unit · ${units.suggested}.` : "STL files omit units.");
  if (!units.unit) {
    $("frameSummary").textContent = model.name;
    $("frameWarnings").textContent = (units.candidates.length
      ? "Both inches and centimetres fit the usual 100–500 mm range."
      : "No available unit fits the usual 100–500 mm range.") + " Choose the export units above to continue.";
    return "";
  }
  if (units.outside) warnings.push("The longest side is outside 100–500 mm. Double-check the export units.");
  if (!mesh.watertight) warnings.push("The mesh has open, overlapping or damaged edges. Repair it before using its volume.");
  else if (!mesh.consistent) warnings.push("Some faces or shells point in different directions. Check the mesh orientation before using its volume.");
  if (mesh.reversed) warnings.push("All faces point inward. The volume uses the corrected sign.");
  if (model.triCount > 500000) warnings.push("This large model may slow down the 3D view.");
  if (!mounts) warnings.push("No motor layout found. Wheelbase and prop limit use the footprint. Check the motor count.");
  else if (mounts.confidence !== "high") warnings.push("The mount layout is uncertain. Check the markers and choose a motor count.");
  const mismatch = mounts && (d?.cfg.n ?? f.n) && (d?.cfg.n ?? f.n) !== mounts.count;
  if (mismatch) warnings.push("The motor count differs from the measured layout. The prop limit still uses the detected spacing.");
  if (f.source === "print" && (!$("stlWalls").value || !$("stlWalls").validity.valid ||
      !$("stlInfill").value || !$("stlInfill").validity.valid))
    warnings.push("Use a positive whole number of walls and 0–100% infill. Check the settings used below.");
  if (f.source === "wheelbase") warnings.push("Frame weight uses a rough wheelbase estimate. Enter a scale weight for better accuracy.");
  if ($("stlMat").value === "pla") warnings.push("PLA is for test-fit only, even in the Light class.");
  const options = printOptions();
  if ($("stlScale").validity.badInput || ($("stlScale").value && !(options.scaleG > 0)))
    warnings.push("Scale weight must be positive. Using an estimate.");
  $("stlWalls").disabled = $("stlInfill").disabled = f.source !== "print";
  $("weightValue").textContent = massLabel(f);
  $("weightHint").textContent = ({
    scale:"Scale weight replaces the estimate throughout this build. Clear it to restore the estimate.",
    wheelbase:"Print settings need a closed mesh with consistent face directions.",
    solid:"Carbon plate uses the full solid volume.",
    print:`${stlMaterial()[0]} · ${options.walls} walls at 0.4 mm · 0.8 mm top and bottom skins · ${options.infill}% infill. Weigh the bare frame to override.`,
  })[f.source];
  $("frameSummary").textContent = `${model.name} · ${model.triCount.toLocaleString()} triangles · ${massLabel(f)}`;
  const rows = [];
  const row = (name, value, confidence) => rows.push([name,value ?? "Unavailable",value == null ? "—" : confidence]);
  const mm = v => v == null ? null : fixed(v)+" mm";
  const patterns = list => [...new Set(list.map(m => {
    const pitch = fixed(m.pitchMm);
    const measured = pitch === m.sizeMm ? "" : ` (measured ${pitch})`;
    return `${m.sizeMm} × ${m.sizeMm} mm${measured} · Ø${fixed(m.diameterMm)} mm`;
  }))].join(", ") || null;
  row("Width × depth × height", [sizeMm.x,sizeMm.z,sizeMm.y].map(fixed).join(" × ")+" mm",confidence.dimensions);
  row("Closed volume",mesh.volumeCm3 ? fixed(mesh.volumeCm3)+" cm³" : null,"high");
  row("Motor positions",mounts ? `${mounts.count} from ${mounts.source === "holes" ? "bolt centres" : "arm tips"}` : null,mounts?.confidence);
  row("Wheelbase",mm(f.wbMm),confidence.wheelbase);
  row("Motor holes",patterns(motors),confidence.motors);
  row("Stack holes",patterns(stacks),confidence.holes);
  row("All bore diameters",holes.length ? [...new Set(holes.map(h => mm(h.diameterMm)))].join(", ") : null,confidence.holes);
  row("Thinnest mount",mm(armThicknessMm),confidence.thickness);
  row("Minimum wall sample",mm(minWallMm),confidence.wall);
  row("Nearest motors",mm(mounts?.nearestMm),confidence.wheelbase);
  row("Prop limit",fixed(f.maxPropIn)+"″",confidence.wheelbase);
  const gap = d && !mismatch && STLMeasure.clearance(mounts,d.catalog?.combo.P.diameterMm ?? d.cfg.dIn*25.4);
  row("Prop tip to tip",mm(gap ? gap.gapMm : null),gap?.confidence);
  if (gap && gap.gapMm < 0) warnings.push("The prop discs overlap.");
  if (d?.catalog && !motors.some(m => m.sizeMm === d.catalog.combo.M.mountMm))
    warnings.push(`Selected motors need ${d.catalog.combo.M.mountMm} mm spacing. No matching square found. Check fit before ordering.`);
  const stack = d?.electrical.stack;
  if (stack && !stacks.some(s => s.sizeMm === stack.mountMm))
    warnings.push(`Selected stack needs ${stack.mountMm} mm spacing. No matching square found. Check fit before ordering.`);
  $("measurements").innerHTML = rows.map(([name,value,conf]) =>
    `<div><dt>${name}</dt><dd>${value}<small class="${conf}">${conf}</small></dd></div>`).join("");
  $("frameWarnings").innerHTML = warnings.map(w => `<div>${esc(w)}</div>`).join("");
  const cg = balanceReport(inp,d);
  return [...rows.map(([k,v,c]) => `${k} · ${v} (${c})`), ...warnings, cg].join("\n");
}

/* Everything the solver needs, read from the form. */
function readInputs(){
  return {
    topSpeed: Math.max(1, +$("topSpeedNum").value || 0),
    flightTime: Math.max(1, +$("flightTimeNum").value || 0),
    payload: Math.max(0, +$("payloadNum").value || 0),
    style: $("style").value,
    body: $("body").value,
    partsMode: $("partsMode").value, propClass:+$("propClass").value, video:$("video").value,
    whatIf: $("partsMode").value !== "catalog" && $("whatIf").checked,
    fpv: $("fpv").checked, gps: $("gps").checked,
    budget: parseFloat($("budget").value) || 0,
    frame: currentFrame(),
  };
}

/* The solver can come back empty-handed on numbers far outside any
   aircraft (say, a one-tonne payload for hours). Say so, and clear every
   output so nothing from the previous design is mistaken for this one. */
function renderNoDesign(inp){
  window.__dfDesign = null;
  lastShopping = lastFitReport = "";
  $("verdict").className = "verdict lvl3";
  $("verdict").innerHTML = `<b>NO DESIGN FOUND</b><span>The solver found no aircraft for these numbers. ${inp.partsMode === "catalog"
    ? "No in-stock build passes these size, video, bench and electrical checks. Try any prop class or automatic FPV selection."
    : inp.frame ? "Check the frame units and weight, or ease the speed, flight time or payload."
    : "Ease the speed, flight time or payload and it will try again."}</span>`;
  clearOutputs(inp);
}

/* Inputs past the supported envelope get no design — just which limit,
   in plain words, and how to explore past it on purpose. */
function renderOutside(inp, violations){
  window.__dfDesign = null;
  lastShopping = lastFitReport = "";
  $("verdict").className = "verdict lvl3";
  const explorerHint = inp.partsMode === "catalog"
    ? "Switch to Explorer (what-if) and tick “Go past the supported envelope” to see an unsupported what-if sketch."
    : "Tick “Go past the supported envelope” to see an unsupported what-if sketch.";
  $("verdict").innerHTML = `<b>OUTSIDE THE SUPPORTED ENVELOPE</b><span>${violations.map(v => esc(v.message)).join(" ")} `
    + `DroneForge designs ${ENVELOPE.minPropIn}–${ENVELOPE.maxPropIn}″ props, up to ${ENVELOPE.maxCells}S and ${ENVELOPE.maxMotors} motors, `
    + `${ENVELOPE.maxPayloadG / 1000} kg payload, ${ENVELOPE.maxFlightMin} min and ${ENVELOPE.maxSpeedKmh} km/h. ${explorerHint}</span>`;
  clearOutputs(inp);
}

function clearOutputs(inp){
  for (const id of ["bomBody", "realMatches", "checks", "headlineStats", "reqList", "droneSvg"]) $(id).innerHTML = "";
  $("reqList").innerHTML = `<li class="empty">No requirements yet: there is no design for the current numbers.</li>`;
  $("bomBody").innerHTML = `<tr><td colspan="5" class="empty">No parts yet: there is no design for the current numbers.</td></tr>`;
  $("bomTotal").textContent = "—";
  $("bomTotal").classList.remove("over");
  $("budgetMsg").textContent = "";
  $("fitPanel").hidden = true;
  renderFrame(inp,null);
  $("copyBtn").disabled = $("stepBtn").disabled = true;
  if (window.DroneViz) DroneViz.clear();
}

function render(){
  const inp = readInputs();
  $("catalogFields").hidden = inp.partsMode !== "catalog";
  $("whatIfRow").hidden = inp.partsMode === "catalog";
  $("video").disabled = !inp.fpv;
  // set before anything below builds a link, so the fit report's is current
  lastShare = { v: 1, ts: inp.topSpeed, ft: inp.flightTime, pl: inp.payload, st: inp.style, bd: inp.body,
    pm: inp.partsMode, wi: inp.whatIf ? 1 : 0, pc:inp.propClass, vid:inp.video, fpv: inp.fpv ? 1 : 0, gps: inp.gps ? 1 : 0, bg: inp.budget || 0,
    fr: inp.frame ? { n: inp.frame.n, wb: inp.frame.wbMm, mp: inp.frame.maxPropIn, pg: inp.frame.printG, source:inp.frame.source, nm: inp.frame.name } : null };
  $("topSpeed").value = Math.min(ENVELOPE.maxSpeedKmh, inp.topSpeed);
  $("flightTime").value = Math.min(ENVELOPE.maxFlightMin, inp.flightTime);
  $("payload").value = Math.min(ENVELOPE.maxPayloadG, inp.payload);
  $("speedOut").textContent = inp.topSpeed + " km/h";
  $("timeOut").textContent = inp.flightTime + " min";
  $("payloadOut").textContent = inp.payload >= 1000 ? (inp.payload / 1000) + " kg" : inp.payload + " g";

  const pending = STLINFO && !STLINFO.units.unit;
  $("shareBtn").disabled = !!pending;
  if (pending) {
    renderNoDesign(inp);
    $("verdict").innerHTML = "<b>Choose STL units</b><span>Confirm the scale in Frame measurements to size this build.</span>";
    return;
  }
  let d;
  try { d = designFor(inp); }
  catch (e) {
    console.warn("DroneForge: the solver returned no design", e);
    renderNoDesign(inp);
    return;
  }
  if (!d) return renderNoDesign(inp);
  if (d.outside) return renderOutside(inp, d.outside);
  const measurements = renderFrame(inp,d);
  const { cfg:c, catalog:CAT, flight } = d;
  const minutes = p => `${p.min.toFixed(1)}–${p.max.toFixed(1)} min`;
  const times = `hover ${minutes(flight.hover)}, cruise ${minutes(flight.cruise)}, aggressive ${minutes(flight.aggressive)}`;
  const speed = [...new Set(c.speedRange.map(Math.round))].join("–") + " km/h";
  $("copyBtn").disabled = $("stepBtn").disabled = false;
  window.__dfDesign = { ...FrameGeometry.fromSolution(d), body: inp.body };
  const custom = d.level >= 1;
  const bs = bodyOf(inp);

  const vEl = $("verdict");
  vEl.className = "verdict lvl" + d.level;
  vEl.innerHTML = `<b>${d.label}</b><span>${d.binding}</span>`;

  const mStack = d.electrical.stack;
  const battReal = d.bat.pack;
  const checkedLine = ({ part, product, qty, unit, total }) => ({
    part, qty, unit, total, item:link(product.source_url, esc(product.name)),
    tag:"price checked " + product.verified_date
  });
  const lines = CAT ? CAT.lines.map(checkedLine) : [];
  if (!CAT) {
    const estimate = (part, item, qty, unit) => lines.push({ part, item, qty, unit, total:qty*unit, tag:"estimated" });
    const listed = (part, product, qty) => lines.push(checkedLine({ part, product, qty,
      unit:product.price, total:qty*product.price }));
    estimate("Airframe", inp.frame ? `Your frame — ${esc(inp.frame.name)} · ${massLabel(inp.frame)}`
      : `${bs.name}, ${c.wb} mm wheelbase, ${c.n}-motor layout`, 1,
      inp.frame ? inp.frame.printG * 0.025 : framePrice(c.wb, c.n, custom) * bs.priceMul);
    estimate("Motors", `Brushless motor, ${c.kv}KV, sized for ${c.dIn.toFixed(1)}" props (${c.cells}S)`, c.n, motorPrice(c.dIn));
    if (mStack) listed("Flight stack", mStack, 1);
    else estimate("Flight controller + ESC", `H7 FC + ESCs for ${c.n} motors, ≥${d.electrical.minEscA} A continuous each, ${c.cells}S`, 1,
      120 + c.cells * 6 + (c.n > 4 ? 90 : 0));
    estimate("Propellers", `${c.dIn.toFixed(1)}" propellers, pitch ratio ${c.pitchRatio}`, 3, 2 + c.dIn * 0.8);
    if (battReal) listed("Battery", battReal, 2);
    else estimate("Battery", `${d.bat.tier.name} — ${c.cells}S ${d.bat.wh.toFixed(1)} Wh per pack, ${d.bat.tier.cRate}C design rating`, 2,
      d.bat.wh * 0.62 * d.bat.tier.cost);
    if (inp.fpv) estimate("FPV system", "Analog camera, transmitter and antenna", 1, 64.98);
    if (inp.gps) estimate("Navigation", "M10 GPS and compass", 1, 29.99);
    estimate("Receiver", "ExpressLRS receiver", 1, 14.99);
    estimate("Safety", "Self-powered lost-model buzzer", 1, 12.99);
    if (inp.payload >= 100) estimate("Payload mount", "Payload mount and vibration damping", 1, 9.99 + inp.payload * 0.01);
    estimate("Consumables", "Hardware, straps, mounts and spares", 1, 19.99);
  }
  const exclusions = [inp.payload && `${inp.payload} g payload`, CAT && inp.frame && `user-supplied frame · ${massLabel(inp.frame)}`,
    CAT && inp.body === "bullet" && "custom bullet shell"].filter(Boolean);
  const excluded = exclusions.length ? "Excluded from total — " + exclusions.join(", ") + "." : "";

  const total = lines.reduce((s, l) => s + l.total, 0);
  $("bomBody").innerHTML = lines.map(l =>
    `<tr role="row"><th scope="row" role="rowheader">${l.part}</th><td role="cell" class="item">${l.item}${l.tag ? ` <em class="tag">${l.tag}</em>` : ""}</td>` +
    `<td role="cell" class="num" data-label="Qty">${l.qty}</td><td role="cell" class="num" data-label="Unit">${money(l.unit)}</td><td role="cell" class="num" data-label="Line total">${money(l.total)}</td></tr>`).join("");
  const totEl = $("bomTotal");
  totEl.textContent = money(total);
  totEl.classList.toggle("over", inp.budget > 0 && total > inp.budget);
  $("budgetMsg").textContent = excluded + " " + (inp.budget > 0 ? (total > inp.budget
    ? `Over your ${money(inp.budget)} cap by ${money(total - inp.budget)}. At extreme targets the physics sets the price — something has to give.`
    : `Inside your ${money(inp.budget)} cap by ${money(inp.budget - total)}.`) : "");

  const anchors = CATALOG.drones.filter(available).map(p =>
    `<div class="match"><span>${link(p.source_url, esc(p.name))} · ${money(p.price)} · price checked ${p.verified_date}<br>${p.dryG} g dry · ${link(p.specs_url, p.hoverMin + " min published hover")} on ${p.hoverMah} mAh</span></div>`).join("");
  if (CAT) {
    const { F, M, P, B, S, bench } = CAT.combo;
    const notes = [`Confirm battery space for ${B.sizeMm.join(" × ")} mm and ${B.connector} lead routing.`];
    if (F?.suppliedConnector && F.suppliedConnector !== B.connector)
      notes.push(`The BOM uses a separate ${B.connector} lead to the ESC pads. The supplied ${F.suppliedConnector} board is unused.`);
    if (F?.maxStackWidthMm && S.minWidthMm) notes.push(`Fit the ${S.minWidthMm} mm side across the ${F.maxStackWidthMm} mm stack bay. Confirm cable clearance.`);
    if (!S.heightMm || !F?.maxStackHeightMm) notes.push("Check assembled stack height including wiring.");
    if (inp.fpv) {
      if (!F?.cameraBayMm) notes.push("Check camera bay width.");
      if (F?.cameraNote) notes.push(F.cameraNote);
      const tx = CAT.lines.find(l => l.part === "Video transmitter")?.product;
      if (tx) notes.push(`Check space for the ${tx.sizeMm.join(" × ")} mm VTX and available regulated 5 V current.`);
    }
    $("realMatches").innerHTML = `<h3>Catalog coverage</h3><div class="match"><span>${CAT.evaluated} eligible frame, motor, prop, battery and stack combinations. ${CAT.onTarget} meet both targets. ${M.name} · ${P.name} · ${link(bench.source_url,"bench table")}.</span></div>` +
      `<div class="match gap"><span>${notes.join(" ")}</span></div>` +
      (P.dIn >= 5 && P.dIn < 6 ? "<h3>5″ reference aircraft</h3>" + anchors : "");
  } else {
    $("realMatches").innerHTML = "<h3>Real-world matches</h3>" +
      (Math.abs(c.dIn - 5) <= 1.2 ? anchors : "") +
      '<div class="match"><span>Confirm generated dimensions, pack capacity and discharge ratings with suppliers.</span></div>';
  }

  /* ---- practical build checks: the stuff that decides whether a
     real build flies well or comes back in a bag ---- */
  const { hoverThrottle, rpm } = c;
  const hoverPct = Math.round(hoverThrottle * 100);
  const { peakA, minEscA, escOK } = d.electrical;
  const { totalPeakA, packAh, reqC, cRate, deratedC, covered, withinLabel } = d.bat.discharge;
  const checks = [];
  const chk = (cls, text) => checks.push(`<div class="check ${cls}">${text}</div>`);
  chk(hoverThrottle <= 0.5 ? "" : hoverThrottle <= 0.65 ? "warn" : "bad",
    `<b>Estimated hover throttle ≈ ${hoverPct}%.</b> ${hoverThrottle <= 0.5 ? "Healthy margin for payload and wind." : hoverThrottle <= 0.65 ? "Workable, but payload and wind margin are thin." : "Underpowered — this build would feel sluggish and sag under load. Add thrust or cut weight."}`);
  chk(escOK === false ? "bad" : "",
    `<b>ESC headroom</b> · ${peakA.toFixed(1)} A peak per motor requires ≥${minEscA} A continuous with 20% margin. ${mStack ? `Selected stack rated ${mStack.escA} A per motor.` : "Verify the continuous rating before ordering."}`);
  chk(covered ? "" : withinLabel ? "warn" : "bad",
    `<b>Battery discharge</b> · ${totalPeakA.toFixed(1)} A peak on ${packAh.toFixed(2)} Ah requires <b>${reqC.toFixed(1)}C</b>. ${battReal ? "Pack label" : "Assumed design rating"} ${cRate}C × 0.55 = ${deratedC.toFixed(2)}C derated. ${covered ? "Within derated capacity." : withinLabel ? "Exceeds derated capacity." : "Exceeds even the nominal rating."}`);
  chk("", `<b>Estimated thrust</b> · ${c.thrustSource}.${CAT ? " Bench codes can cover different brands or revisions. Verify prop geometry." : ""}`);
  chk("", `<b>Estimated speed</b> · ${speed} at ${c.loadedVolts} V/cell under load, ${[...new Set(c.slip.map(x => Math.round(x * 100)))].join("–")}% slip${CAT?.combo.P.slip == null ? " (assumed)" : ""}.`);
  chk("", `<b>Estimated flight time</b> · ${times} with 70–80% usable energy. Central cruise estimate ${flight.cruise.estimate.toFixed(1)} min.`);
  if (rpm > 48000) chk("warn", `<b>Motor speed:</b> ${Math.round(rpm).toLocaleString()} RPM under load is past typical bell/bearing comfort (~48k). Expect heat and short bearing life.`);
  if (d.bat.auwKg < 0.25) chk("", `<b>Weight class:</b> ${Math.round(d.bat.auwKg * 1000)} g all-up — under 250 g, so no FAA registration for recreational flight in the US (airspace and safety rules still apply).`);
  else if (d.bat.auwKg <= 25) chk("warn", `<b>Weight class:</b> ${d.bat.auwKg.toFixed(2)} kg all-up — over 250 g, so FAA registration and Remote ID apply for outdoor flight in the US.`);
  else chk("bad", `<b>Weight class:</b> ${d.bat.auwKg.toFixed(1)} kg all-up — over the 55 lb recreational/Part 107 ceiling. This is no longer a hobby aircraft in regulatory terms.`);
  if (inp.payload > 0) chk("", `<b>Payload:</b> ${inp.payload} g carried at an estimated ${hoverPct}% hover throttle — re-check after weighing the real payload; grams here change everything above.`);
  if (CAT && !inp.frame){
    const { F, S } = CAT.combo;
    chk("", `<b>Stack fit</b> · The ${S.name.split(" stack")[0]} stack's ${S.mountMm}×${S.mountMm} mm mount matches the ${F.name.split(" frame")[0]} frame.`);
  }
  if (inp.frame){
    const F = inp.frame, pg = printGuidance(c,d,inp);
    const fitHow = F.shared ? "carried in a shared link" : F.detected
      ? `${STLINFO.mounts.count} mounts detected · ${F.conf} confidence` : "footprint estimate";
    chk(F.conf === "high" ? "" : "warn", `<b>${esc(F.name)}</b> · ${fitHow} · ${F.wbMm} mm wheelbase · props up to ${F.maxPropIn.toFixed(1)}″ · ${massLabel(F)} in the mass budget.`);
    if (CAT) chk("warn", `<b>Check mechanical fit</b> · Selected motor spacing ${CAT.combo.M.mountMm} mm and stack spacing ${CAT.combo.S.mountMm} mm. Confirm all holes and clearances on the supplied frame.`);
    chk(pg.cls === 2 || pg.warnings.length ? "warn" : "",
      `<b>Print guidance · ${pg.name} class</b> · ${pg.mat} · ${pg.walls}, ${pg.infill}. ${pg.warnings.join(" ")}`);
    const powerLine = CAT
      ? `Catalog powertrain: ${CAT.combo.M.name} · ${CAT.combo.P.name.split(" propellers")[0]} props · ${CAT.combo.B.name} · ${CAT.combo.S.name}. Gates passed: prop ≤ ${F.maxPropIn.toFixed(1)}" cap, ESC ${CAT.combo.S.escA} A ≥ ${minEscA} A with margin, pack ${deratedC.toFixed(2)}C derated vs ≈${Math.round(reqC)}C demand. Stack mount ${CAT.combo.S.mountMm}×${CAT.combo.S.mountMm} mm — verify against your frame's holes.`
      : `Generative powertrain: ${c.kv}KV motors, ${c.dIn.toFixed(1)}" props at pitch ratio ${+c.pitchRatio.toFixed(3)}, ${c.cells}S.`;
    const fitLines = [
      `<p><span>Frame:</span> <b>${esc(F.name)}</b> — ${F.n ? F.n + " mounts · " : ""}${F.wbMm} mm wheelbase · props ≤ ${F.maxPropIn.toFixed(1)}" · ${massLabel(F)} <span>(${fitHow})</span></p>`,
      `<p><span>Design solved for it:</span> ${c.n} motors · ${c.dIn.toFixed(1)}" props · ${c.cells}S · est. ${speed} · AUW ${Math.round(d.bat.auwKg * 1000)} g · thrust-to-weight ${d.tw.toFixed(1)}:1 · estimated hover throttle ${hoverPct}%</p>`,
      `<p><span>Powertrain:</span> ${CAT ? `${CAT.combo.M.name} · ${CAT.combo.P.name.split(" propellers")[0]} · ${CAT.combo.B.name} · ${CAT.combo.S.name}` : `${c.kv}KV motors, ${c.cells}S, pitch ratio ${c.pitchRatio}`}</p>`,
      `<p><span>Print guidance (${pg.name} class):</span> ${pg.mat}; ${pg.walls}, ${pg.infill}.${pg.warnings.length ? " " + pg.warnings.join(" ") : ""}</p>`,
      measurements ? `<p>${esc(measurements).replace(/\n/g,"<br>")}</p>` : "",
      `<p><span>Verdict:</span> ${d.label}</p>`,
    ];
    $("fitPanel").hidden = false;
    $("fitBody").innerHTML = fitLines.join("");
    lastFitReport =
      `DRONEFORGE FIT REPORT — ${F.name}\n` +
      `Frame: ${F.n ? F.n + " mounts, " : ""}${F.wbMm} mm wheelbase, props up to ${F.maxPropIn.toFixed(1)}", ${massLabel(F)} (${fitHow})\n` +
      `Design: ${c.n} motors, ${c.dIn.toFixed(1)}" props, ${c.cells}S, est. ${speed}, AUW ${Math.round(d.bat.auwKg * 1000)} g, T/W ${d.tw.toFixed(1)}:1, estimated hover throttle ${hoverPct}%\n` +
      `${powerLine}\n` + (measurements ? measurements+"\n" : "") +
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
    `Design: ${c.n} motors, ${c.dIn.toFixed(1)}" props, ${c.cells}S ${c.kv}KV, ${c.wb} mm, AUW ${d.bat.auwKg.toFixed(2)} kg, est. ${speed}\nEstimated flight time — ${times}\n\n` +
    lines.map(l => `• ${l.part}: ${strip(l.item)} ×${l.qty} — ${money(l.total)} (${l.tag})${urlOf(l.item)}`).join("\n") +
    `\n\nTOTAL: ${money(total)} ${excluded}\nVerdict: ${d.label}`;

  /* stats */
  $("headlineStats").innerHTML = [
    [speed, "est. top speed"],
    [d.tw.toFixed(1) + " : 1", "est. thrust-to-weight"],
    [d.bat.auwKg >= 10 ? d.bat.auwKg.toFixed(1) + " kg" : Math.round(d.bat.auwKg * 1000) + " g", "all-up weight"],
    [minutes(flight.hover), "est. hover"],
    [minutes(flight.cruise), "est. cruise"],
    [minutes(flight.aggressive), "est. aggressive"],
    [Math.round(flight.hover.watts) + " W", "est. hover draw"],
    [hoverPct + "%", "est. hover throttle"],
    ["Mach " + (c.tip / MACH).toFixed(2), "prop tip speed"],
  ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join("");

  /* requirements */
  const reqs = [
    ["REQ-PRF-001", `The aircraft SHALL achieve a level-flight top speed of at least ${inp.topSpeed} km/h at maximum take-off weight, sea level, ISA. Estimated range ${speed}. Verification: flight test, GPS-logged.`],
    ["REQ-PRF-002", `Static thrust-to-weight SHALL be at least ${Math.max(2, Math.floor(d.tw))}:1. This configuration: ${d.tw.toFixed(1)}:1 from ${c.n} motors on ${c.dIn.toFixed(1)}" propellers. Verification: thrust stand.`],
    ["REQ-PWR-001", `Propulsion SHALL be a ${c.cells}S system, ${c.kv}KV motors, propellers at pitch ratio ${+c.pitchRatio.toFixed(3)}. Tip speed at full throttle is Mach ${(c.tip / MACH).toFixed(2)} and SHALL NOT exceed Mach 0.85 in the as-built configuration without a documented efficiency waiver. Verification: tachometer + analysis.`],
    ["REQ-PWR-002", `Aerodynamic drag power at target speed is ≈${c.dragKw.toFixed(2)} kW. The power system SHALL sustain this plus climb margin for 30 s without thermal rollback. Verification: bench + flight telemetry.`],
    ["REQ-PWR-003", `Energy storage SHALL support ${inp.flightTime} min cruise. The ${d.bat.wh.toFixed(1)} Wh ${d.bat.tier.name} pack (${Math.round(d.bat.whkg)} Wh/kg, ${Math.round(d.bat.frac * 100)}% of AUW) gives an estimated ${times}. Verification: timed flight test.`],
    ["REQ-STR-001", inp.frame ? `The airframe SHALL be the operator-supplied frame (${esc(inp.frame.name)}): ${c.wb} mm wheelbase, ${c.n}-motor layout, propellers capped at ${inp.frame.maxPropIn.toFixed(1)}" by the frame constraints, frame mass ${massLabel(inp.frame)}. Design drag coefficient Cd ${c.cd.toFixed(2)} on frontal area ${c.frontal.toFixed(4)} m². Verification: inspection + fit check.`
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
  const propR = Math.max(9, (d.catalog?.combo.P.diameterMm ?? c.dIn*25.4) / 2 * 1.02 * scale * 0.62);
  const hue = d.level >= 3 ? "#ff5d5d" : d.level >= 1 ? "#ffb020" : "#39d0ff";
  const pos = [];
  const measured = inp.frame?.positions?.length === c.n;
  for (let i = 0; i < c.n; i++){
    const a = Math.PI / 4 + i * 2 * Math.PI / c.n;
    const m = measured && inp.frame.positions[i];
    pos.push(m ? [cx + m.x*R*2/c.wb, cy + m.z*R*2/c.wb] : [cx + R*Math.cos(a), cy + R*Math.sin(a)]);
  }
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Top-down view of the generated drone">`;
  s += `<defs><radialGradient id="disc" cx="50%" cy="50%"><stop offset="70%" stop-color="#ffffff" stop-opacity="0.05"/><stop offset="96%" stop-color="#ffffff" stop-opacity="0.16"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>`;
  for (const [mx, my] of pos) s += `<line x1="${cx}" y1="${cy}" x2="${mx}" y2="${my}" stroke="#3a465a" stroke-width="${Math.max(4, 13 * scale)}" stroke-linecap="round"/>`;
  for (const [mx, my] of pos) s += `<circle cx="${mx}" cy="${my}" r="${propR}" fill="url(#disc)" stroke="#8fa3bf" stroke-opacity="0.35"/>`;
  const bodyW = Math.max(50, 104 * scale), bodyH = bodyW * 0.58;
  s += `<rect x="${cx - bodyW / 2}" y="${cy - bodyH / 2}" width="${bodyW}" height="${bodyH}" rx="14" fill="#232d3f" stroke="${hue}" stroke-width="2"/>`;
  s += `<rect x="${cx - bodyW / 5}" y="${cy - bodyH / 2.6}" width="${bodyW / 2.5}" height="${bodyH / 1.3}" rx="4" fill="#39465e" stroke="#5a6c8a"/><text x="${cx}" y="${cy + 4}" fill="#cfe0f4" font-size="10" text-anchor="middle">${c.cells}S</text>`;
  for (const [mx, my] of pos) s += `<circle cx="${mx}" cy="${my}" r="${Math.max(4, 9 * scale)}" fill="#161c26" stroke="${hue}" stroke-width="2"/>`;
  if (measured) pos.forEach(([mx,my],i) => {
    s += `<text x="${mx}" y="${my-14}" text-anchor="middle" fill="#39d0ff" font-size="12">M${i+1}</text>`;
  });
  s += `<circle cx="${cx}" cy="${cy - bodyH / 2}" r="5" fill="${hue}"/><text x="${cx}" y="${cy - bodyH / 2 - 10}" fill="#9aa7ba" font-size="10" text-anchor="middle">FRONT</text>`;
  s += `<text x="${cx}" y="24" fill="#e8edf4" font-size="15" font-weight="700" text-anchor="middle">${c.n}-MOTOR · ${c.dIn.toFixed(1)}" PROPS · ${c.wb} MM</text>`;
  s += `<text x="${cx}" y="42" fill="${hue}" font-size="12" text-anchor="middle">target ${inp.topSpeed} km/h · AUW ${d.bat.auwKg.toFixed(2)} kg · battery ${Math.round(d.bat.frac * 100)}% of mass</text>`;
  s += `<text x="${cx}" y="${H - 10}" fill="#9aa7ba" font-size="11" text-anchor="middle">${d.label}</text>`;
  s += `</svg>`;
  $("droneSvg").innerHTML = s;
}

/* Slider <-> number-field pairs stay in sync; everything re-renders
   live on any input. Sliders span the supported envelope; a number typed
   past it gets the plain-language envelope message (or, in Explorer with
   the what-if toggle, an unsupported sketch). */
const SYNC_PAIRS = [["topSpeed", "topSpeedNum", ENVELOPE.maxSpeedKmh], ["flightTime", "flightTimeNum", ENVELOPE.maxFlightMin],
  ["payload", "payloadNum", ENVELOPE.maxPayloadG]];
for (const [slider, num, cap] of SYNC_PAIRS){
  $(slider).addEventListener("input", e => { $(num).value = e.target.value; render(); });
  $(num).addEventListener("input", e => { $(slider).value = Math.min(cap, +e.target.value || 0); render(); });
}
for (const id of ["style", "body", "partsMode", "whatIf", "propClass", "video", "fpv", "gps", "budget"])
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
  $("propClass").value = p.propClass || 0;
  $("style").value = p.style; $("body").value = p.body || "open"; $("fpv").checked = p.fpv; $("gps").checked = p.gps;
  render();
});

/* Parse once. Changing the unit remeasures the original coordinates. */
const stlFileEl = $("stlFile");
let uploadId = 0;
function loadFrame(raw,name,unit,newFile){
  const model = STLMeasure.measure(raw,unit);
  if (model.mesh) window.DroneViz?.setUserModel(model);
  else window.DroneViz?.clearUserModel();
  STLINFO = { ...model, raw, name };
  if (newFile){
    $("frameMotors").value = "auto";
    $("stlScale").value = "";
  }
  $("stlUnits").value = unit;
  for (const id of positions) {
    const limit = Math.floor((model.sizeMm?.[id.endsWith("X") ? "x" : "z"] || 0)/2);
    $(id).min = -limit;
    $(id).max = limit;
    $(id).value = 0;
  }
  $("stlClear").hidden = false;
  $("stlReport").textContent = "";
}
stlFileEl.addEventListener("change", async () => {
  const f = stlFileEl.files?.[0];
  if (!f) return;
  const id = ++uploadId;
  stlFileEl.value = "";
  $("stlReport").textContent = `Reading ${f.name}…`;
  try {
    const buf = await f.arrayBuffer();
    if (id !== uploadId) return;
    loadFrame(STLMeasure.parseSTL(buf),f.name,"auto",true);
  } catch (e) {
    if (id === uploadId) $("stlReport").textContent = `Couldn't read ${f.name}. ${e.message}. Export as binary or ASCII STL and try again.`
      + (STLINFO ? ` Still using ${STLINFO.name}.` : "");
    return;
  }
  render();
});
$("stlUnits").addEventListener("change", () => {
  loadFrame(STLINFO.raw,STLINFO.name,$("stlUnits").value,false);
  render();
});
for (const id of ["stlWalls","stlInfill","stlScale","stlMat","frameMotors",...positions])
  $(id).addEventListener("input",render);

/* ---- STEP export (Replicad/OpenCascade, lazy-loaded module) ---- */
const stepBtn = $("stepBtn");
stepBtn.addEventListener("click", async () => {
  const dg = window.__dfDesign;
  if (!dg) return;
  const set = t => { $("stepStatus").textContent = t; };
  stepBtn.disabled = true;
  try {
    const mod = await import("./step-export.js?v=3");
    const res = await mod.exportFrameSTEP(dg, set);
    set(`Saved ${res.filename} — main plate (${res.plateT} mm) + top plate, ≈${res.massG} g in carbon plate, `
      + `${res.stackPatterns.join(" + ")} mm stack and ${res.motorPatterns.join(" + ")} mm motor patterns, for a ${dg.wb} mm / ${dg.n}-motor / ${dg.dIn.toFixed(1)}" design. `
      + res.notes.join(" "));
  } catch (e) {
    // browsers refuse module imports on file:// pages, so no retry will help there
    if (location.protocol === "file:") set("STEP export needs DroneForge served over HTTP — see “Run it locally” in the README.");
    else if (/failed its check/.test(e && e.message)) set("STEP export refused — " + e.message + ". Nothing was downloaded.");
    else set("STEP export failed — " + (e && e.message ? e.message : "the CAD kernel couldn't load") + ". It needs a one-time download from jsDelivr; check the connection and try again.");
  } finally { stepBtn.disabled = !window.__dfDesign; }
});

$("stlClear").addEventListener("click", () => {
  if (window.DroneViz) DroneViz.clearUserModel();
  uploadId++;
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
      isOption("style", s.st) && isOption("body", s.bd) && isOption("partsMode", s.pm) &&
      (s.pc === undefined || (isNum(s.pc,0) && isOption("propClass", String(s.pc)))) &&
      (s.vid === undefined || isOption("video",s.vid));
    if (!ok) return null;
    s.bg = isNum(s.bg, 0) ? s.bg : 0;
    if (s.fr){
      const f = s.fr;
      if (!isNum(f.wb, 1) || !isNum(f.mp, 0.1)) return null;
      s.fr = { n: [3, 4, 6, 8].includes(f.n) ? f.n : null, wb: f.wb, mp: f.mp,
               pg: isNum(f.pg, 0) ? f.pg : 0, source:["print","scale","wheelbase","solid"].includes(f.source) ? f.source : null, nm: String(f.nm || "shared frame").slice(0, 120) };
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
  $("propClass").value = s.pc || 0; $("video").value = s.vid || "";
  $("style").value = s.st; $("body").value = s.bd; $("partsMode").value = s.pm;
  $("whatIf").checked = s.wi === 1;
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
