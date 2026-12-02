"use strict";
/* DroneForge sizing engine.
   Physics: drag-limited top speed. Required thrust in forward flight
   T_req(v) = sqrt( F_drag(v)^2 + (m g)^2 ),  F_drag = 0.5 * rho * Cd * A * v^2.
   Available thrust falls off with airspeed toward the prop's pitch speed:
   T_av(v) = T_static * max(0, 1 - v / v_pitch).
   Estimated Vmax = largest v where T_av(v) >= T_req(v). Estimates, not guarantees. */

const RHO = 1.225, G = 9.81;

const CLASSES = [
  { id:"5in", label:'5" freestyle/race class', maxSpeedKmh:130,
    frame:{name:'Apex-style 5" carbon frame, 5 mm arms', price:89.00, wheelbase:225, weight:118},
    motors:{name:"2207 1960KV brushless motor", price:24.99, count:4, weight:32, staticThrust:1750},
    stack:{name:"F7 flight controller + 60A 4-in-1 ESC stack (6S)", price:139.00, escA:60},
    props:{name:'5.1" tri-blade propellers, 4.3" pitch (set of 4)', price:4.49, dia:5.1, pitch:4.3},
    cells:6, frontal:0.0075, cd:0.95 },
  { id:"6in", label:'6" speed class', maxSpeedKmh:175,
    frame:{name:'Streamlined 6" carbon speed frame, 6 mm arms', price:119.00, wheelbase:260, weight:142},
    motors:{name:"2306 1750KV brushless motor", price:22.99, count:4, weight:34, staticThrust:1980},
    stack:{name:"F7 flight controller + 65A 4-in-1 ESC stack (6S)", price:149.00, escA:65},
    props:{name:'6" bi-blade speed propellers, 4.6" pitch (set of 4)', price:5.49, dia:6.0, pitch:4.6},
    cells:6, frontal:0.0085, cd:0.92 },
  { id:"7in", label:'7" long-range speed class', maxSpeedKmh:215,
    frame:{name:'Aero 7" carbon frame, enclosed canopy', price:149.00, wheelbase:295, weight:168},
    motors:{name:"2806.5 1300KV brushless motor", price:29.99, count:4, weight:48, staticThrust:2650},
    stack:{name:"H7 flight controller + 80A 4-in-1 ESC stack (8S)", price:189.00, escA:80},
    props:{name:'7" bi-blade propellers, 5.2" pitch (set of 4)', price:6.99, dia:7.0, pitch:5.2},
    cells:8, frontal:0.0095, cd:0.88 },
  { id:"x8", label:'7" X8 competition speed class', maxSpeedKmh:280,
    frame:{name:'X8 coaxial speed frame, full aero canopy', price:229.00, wheelbase:300, weight:215},
    motors:{name:"2806.5 1500KV brushless motor (coaxial pair)", price:29.99, count:8, weight:48, staticThrust:2400},
    stack:{name:"H7 flight controller + dual 80A 4-in-1 ESC stacks (8S)", price:329.00, escA:80},
    props:{name:'7" bi-blade propellers, 5.6" pitch (set of 4)', price:6.99, dia:7.0, pitch:5.6},
    cells:8, frontal:0.0105, cd:0.85 },
];

const BATTERIES = [ // per class id, ascending capacity
  { cls:"5in", name:"6S 1300 mAh LiPo, 130C", mah:1300, price:32.99, weight:208 },
  { cls:"5in", name:"6S 1500 mAh LiPo, 130C", mah:1500, price:36.99, weight:238 },
  { cls:"6in", name:"6S 1500 mAh LiPo, 130C", mah:1500, price:36.99, weight:238 },
  { cls:"6in", name:"6S 1800 mAh LiPo, 120C", mah:1800, price:44.99, weight:282 },
  { cls:"7in", name:"8S 1800 mAh LiPo, 120C", mah:1800, price:59.99, weight:342 },
  { cls:"7in", name:"8S 2200 mAh LiPo, 120C", mah:2200, price:69.99, weight:408 },
  { cls:"x8",  name:"8S 2200 mAh LiPo, 120C", mah:2200, price:69.99, weight:408 },
  { cls:"x8",  name:"8S 2600 mAh LiPo, 110C", mah:2600, price:82.99, weight:472 },
];

const EXTRAS = {
  fpvCam:{name:"Digital FPV air unit + camera (DJI O4 class)", price:229.00, weight:32},
  fpvCamAnalog:{name:"Analog FPV camera + 800 mW VTX", price:64.98, weight:18},
  gps:{name:"M10 GPS module with compass (for Kalman speed telemetry)", price:29.99, weight:12},
  rx:{name:"ExpressLRS 2.4 GHz receiver", price:14.99, weight:2},
  buzzer:{name:"Self-powered lost-model buzzer", price:12.99, weight:6},
  hardware:{name:"Hardware kit: straps, TPU mounts, props nuts, threadlocker", price:19.99, weight:40},
  mount:{name:"TPU action-camera mount, 20° wedge", price:9.99, weight:14},
};

function pitchSpeed(cls){
  const kv = cls.id==="5in"?1960: cls.id==="6in"?1750: cls.id==="7in"?1300:1500;
  const volts = cls.cells * 4.2;
  const rpm = kv * volts * 0.82;                 // loaded rpm estimate
  return rpm * cls.props.pitch * 0.0254 / 60 * 0.62; // m/s, with slip factor
}

function estimateVmax(cls, auwKg){
  const Tstatic = cls.motors.staticThrust * cls.motors.count / 1000 * G; // N
  const vp = pitchSpeed(cls);
  let vmax = 0;
  for (let v = 0; v <= 95; v += 0.25){
    const drag = 0.5 * RHO * cls.cd * cls.frontal * v * v;
    const req = Math.sqrt(drag*drag + Math.pow(auwKg*G,2));
    const av = Tstatic * Math.max(0, 1 - v / vp);
    if (av >= req) vmax = v; else if (v > 5) break;
  }
  return vmax * 3.6; // km/h
}

function pickClass(targetKmh, style){
  let start = targetKmh <= 130 ? 0 : targetKmh <= 175 ? 1 : targetKmh <= 215 ? 2 : 3;
  if (style === "longrange") start = Math.max(start, 2);
  return start;
}

function design(inp){
  let ci = pickClass(inp.topSpeed, inp.style);
  let result = null;
  while (ci < CLASSES.length){
    const cls = CLASSES[ci];
    // pick battery: smallest that meets cruise time, else largest
    const bats = BATTERIES.filter(b => b.cls === cls.id);
    let chosen = null, auw = 0, cruiseMin = 0;
    for (const bat of bats){
      const a = auwKg(cls, bat, inp);
      const t = cruiseMinutes(cls, bat, a);
      if (t >= inp.flightTime){ chosen = bat; auw = a; cruiseMin = t; break; }
      if (!chosen || t > cruiseMin){ chosen = bat; auw = a; cruiseMin = t; }
    }
    const vmax = estimateVmax(cls, auw);
    result = { cls, bat: chosen, auw, cruiseMin, vmax };
    if (vmax >= inp.topSpeed || ci === CLASSES.length - 1) break;
    ci++;
  }
  return result;
}

function auwKg(cls, bat, inp){
  let g = cls.frame.weight + cls.motors.weight * cls.motors.count + 95 /*stack+rx+wiring*/
        + bat.weight + inp.payload + 60 /*props, hardware, misc*/;
  if (inp.fpv) g += EXTRAS.fpvCam.weight;
  if (inp.gps) g += EXTRAS.gps.weight;
  return g / 1000;
}

function cruiseMinutes(cls, bat, auw){
  const volts = cls.cells * 3.7;
  const wh = bat.mah / 1000 * volts;
  const hoverW = 135 * Math.pow(auw, 1.35);      // empirical for 5–7" builds
  const cruiseW = hoverW * 1.3;
  return wh * 0.8 / cruiseW * 60;
}

function money(n){ return "$" + n.toFixed(2); }

function render(){
  const inp = {
    topSpeed:+document.getElementById("topSpeed").value,
    flightTime:+document.getElementById("flightTime").value,
    payload:+document.getElementById("payload").value,
    style:document.getElementById("style").value,
    fpv:document.getElementById("fpv").checked,
    gps:document.getElementById("gps").checked,
    budget:parseFloat(document.getElementById("budget").value) || 0,
  };
  document.getElementById("speedOut").textContent = inp.topSpeed + " km/h";
  document.getElementById("timeOut").textContent = inp.flightTime + " min";
  document.getElementById("payloadOut").textContent = inp.payload + " g";

  const d = design(inp), cls = d.cls;
  const Tstatic = cls.motors.staticThrust * cls.motors.count / 1000; // kgf
  const tw = Tstatic / d.auw;
  const shortfall = d.vmax < inp.topSpeed;

  /* ---- BOM ---- */
  const lines = [];
  const add = (part, item, qty, unit) => lines.push({part, item, qty, unit, total: qty * unit});
  add("Airframe", cls.frame.name, 1, cls.frame.price);
  add("Motors", cls.motors.name, cls.motors.count, cls.motors.price);
  add("Flight controller + ESC", cls.stack.name, 1, cls.stack.price);
  add("Propellers", cls.props.name + " — 3 sets (1 fitted + 2 spares)", 3, cls.props.price);
  add("Battery", d.bat.name + " — 2 packs", 2, d.bat.price);
  if (inp.fpv) add("FPV system", inp.topSpeed > 200 ? EXTRAS.fpvCamAnalog.name : EXTRAS.fpvCam.name, 1,
                   inp.topSpeed > 200 ? EXTRAS.fpvCamAnalog.price : EXTRAS.fpvCam.price);
  if (inp.gps) add("Navigation", EXTRAS.gps.name, 1, EXTRAS.gps.price);
  add("Receiver", EXTRAS.rx.name, 1, EXTRAS.rx.price);
  add("Safety", EXTRAS.buzzer.name, 1, EXTRAS.buzzer.price);
  if (inp.payload >= 100) add("Payload mount", EXTRAS.mount.name, 1, EXTRAS.mount.price);
  add("Consumables", EXTRAS.hardware.name, 1, EXTRAS.hardware.price);

  const total = lines.reduce((s,l) => s + l.total, 0);
  document.getElementById("bomBody").innerHTML = lines.map(l =>
    `<tr><td>${l.part}</td><td>${l.item}</td><td>${l.qty}</td><td>${money(l.unit)}</td><td>${money(l.total)}</td></tr>`).join("");
  const totEl = document.getElementById("bomTotal");
  totEl.textContent = money(total);
  totEl.classList.toggle("over", inp.budget > 0 && total > inp.budget);
  document.getElementById("budgetMsg").textContent =
    inp.budget > 0 ? (total > inp.budget
      ? `Over your ${money(inp.budget)} cap by ${money(total - inp.budget)}. Meeting the speed target drives the cost — lower the target or raise the cap.`
      : `Inside your ${money(inp.budget)} cap by ${money(inp.budget - total)}.`) : "";

  /* ---- Headline stats ---- */
  document.getElementById("headlineStats").innerHTML = [
    [Math.round(d.vmax) + " km/h", "est. top speed"],
    [tw.toFixed(1) + " : 1", "thrust-to-weight"],
    [Math.round(d.auw * 1000) + " g", "all-up weight"],
    [d.cruiseMin.toFixed(0) + " min", "cruise endurance"],
    [cls.frame.wheelbase + " mm", "wheelbase"],
    [cls.cells + "S", "battery"],
  ].map(([b,s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join("");

  /* ---- Requirements ---- */
  const reqs = [
    ["REQ-PRF-001", `The aircraft SHALL achieve a level-flight top speed of at least ${inp.topSpeed} km/h at maximum take-off weight, sea level, ISA conditions. Estimated performance of this configuration: ${Math.round(d.vmax)} km/h (${shortfall ? "SHORTFALL — no catalog configuration reaches the target; treat target as a stretch goal or relax it" : "margin " + Math.round(d.vmax - inp.topSpeed) + " km/h"}). Verification: flight test with GPS ground-speed logging.`],
    ["REQ-PRF-002", `Static thrust-to-weight ratio SHALL be at least ${Math.max(4, Math.floor(tw))}:1 at full throttle. This configuration: ${tw.toFixed(1)}:1 (${cls.motors.count} × ${cls.motors.staticThrust} g motors). Verification: bench thrust stand.`],
    ["REQ-PRF-003", `Cruise endurance SHALL be at least ${inp.flightTime} min at 40% throttle with the selected pack. Estimated: ${d.cruiseMin.toFixed(0)} min on the ${d.bat.name}. Verification: timed flight test.`],
    ["REQ-STR-001", `The airframe SHALL be a ${cls.label} with ${cls.frame.wheelbase} mm wheelbase, carbon construction, sized for ${cls.props.dia}" propellers with at least 8 mm tip clearance. Verification: inspection.`],
    ["REQ-PWR-001", `The power system SHALL use a ${cls.cells}S LiPo of at least ${d.bat.mah} mAh and 110C discharge rating; the ESC stack SHALL sustain ${cls.stack.escA} A per channel with active current limiting. Verification: analysis + bench load test.`],
    ["REQ-MASS-001", `All-up weight SHALL NOT exceed ${Math.round(d.auw * 1000)} g including a ${inp.payload} g payload. Verification: scale.`],
  ];
  if (inp.gps) reqs.push(["REQ-EST-001", "State estimation SHALL fuse GPS position/velocity with IMU acceleration in a Kalman filter (constant-acceleration model, GPS at 10 Hz, IMU at 200 Hz) and SHALL report ground speed accurate to ±0.5 m/s for top-speed verification runs. Reference implementation: src/kalman_drone.py. Verification: logged comparison against GPS Doppler speed."]);
  if (inp.fpv) reqs.push(["REQ-CTL-002", "The FPV link SHALL sustain usable video at 1 km line-of-sight in an open field; control link SHALL be ExpressLRS 2.4 GHz with failsafe set to drop-and-disarm on link loss. Verification: range test."]);
  reqs.push(["REQ-SAF-001", "The aircraft SHALL implement pre-arm checks, a configurable geofence/max-distance failsafe where GPS is fitted, and SHALL be operated under FAA registration and Remote ID rules at a sanctioned site for speed runs. Verification: inspection + failsafe test."]);
  if (inp.style === "race") reqs.push(["REQ-PRF-004", "For precision racing, the tune SHALL prioritise rotational response: gyro loop 8 kHz, PID loop 8 kHz, dynamic idle enabled, and propellers SHALL be tri-blade for cornering bite. Verification: pilot evaluation on a timed course."]);
  if (inp.style === "longrange") reqs.push(["REQ-PRF-005", "For long-range speed, the build SHALL carry a directional or high-gain patch antenna option and return-to-home SHALL be configured and tested before any beyond-visual-range-adjacent flight (within legal limits). Verification: RTH test at 500 m."]);
  document.getElementById("reqList").innerHTML = reqs.map(([id, txt]) =>
    `<li><span class="rid">${id}</span> — ${txt}</li>`).join("");

  drawDrone(cls, inp);
}

function drawDrone(cls, inp){
  const W = 520, H = 430, cx = W/2, cy = H/2 + 6;
  const pxPerMm = 1.05;
  const half = cls.frame.wheelbase / 2 * pxPerMm * 0.7071; // X-quad arm endpoints
  const propR = cls.props.dia * 25.4 / 2 * pxPerMm * 0.92;
  const motors = [[-1,-1],[1,-1],[-1,1],[1,1]].map(([sx,sy]) => [cx + sx*half, cy + sy*half]);
  const speedHue = inp.topSpeed > 210 ? "#ff5d5d" : inp.topSpeed > 160 ? "#ffb020" : "#39d0ff";
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Top-down view of the designed drone">`;
  s += `<defs><radialGradient id="disc" cx="50%" cy="50%"><stop offset="70%" stop-color="#ffffff" stop-opacity="0.05"/><stop offset="96%" stop-color="#ffffff" stop-opacity="0.16"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>`;
  // arms
  for (const [mx,my] of motors) s += `<line x1="${cx}" y1="${cy}" x2="${mx}" y2="${my}" stroke="#3a465a" stroke-width="13" stroke-linecap="round"/>`;
  // prop discs
  for (const [mx,my] of motors) s += `<circle cx="${mx}" cy="${my}" r="${propR}" fill="url(#disc)" stroke="#8fa3bf" stroke-opacity="0.35"/>`;
  if (cls.motors.count === 8) for (const [mx,my] of motors) s += `<circle cx="${mx}" cy="${my}" r="${propR*0.55}" fill="none" stroke="#8fa3bf" stroke-opacity="0.4" stroke-dasharray="4 4"/>`;
  // body + canopy
  s += `<rect x="${cx-52}" y="${cy-30}" width="104" height="60" rx="16" fill="#232d3f" stroke="${speedHue}" stroke-width="2"/>`;
  s += `<ellipse cx="${cx}" cy="${cy-4}" rx="30" ry="17" fill="#2e3a4f" stroke="#4a5a75"/>`;
  // battery
  s += `<rect x="${cx-15}" y="${cy-24}" width="30" height="48" rx="4" fill="#39465e" stroke="#5a6c8a"/><text x="${cx}" y="${cy+4}" fill="#cfe0f4" font-size="10" text-anchor="middle">${cls.cells}S</text>`;
  // motors
  for (const [mx,my] of motors) s += `<circle cx="${mx}" cy="${my}" r="9" fill="#161c26" stroke="${speedHue}" stroke-width="2"/>`;
  // camera (front = up)
  s += `<circle cx="${cx}" cy="${cy-30}" r="6" fill="${speedHue}"/><text x="${cx}" y="${cy-44}" fill="#9aa7ba" font-size="11" text-anchor="middle">FPV CAMERA · FRONT</text>`;
  // dimension line: wheelbase diagonal between two motors
  const [x1,y1] = motors[0], [x2,y2] = motors[3];
  s += `<line x1="${x1}" y1="${y1+propR+14}" x2="${x2}" y2="${y2+propR+14}" stroke="#5a6c8a" stroke-dasharray="3 3"/><text x="${cx}" y="${y2+propR+30}" fill="#9aa7ba" font-size="11" text-anchor="middle">wheelbase ${cls.frame.wheelbase} mm · ${cls.props.dia}" props</text>`;
  s += `<text x="${cx}" y="24" fill="#e8edf4" font-size="15" font-weight="700" text-anchor="middle">${cls.label.toUpperCase()}</text>`;
  s += `<text x="${cx}" y="42" fill="${speedHue}" font-size="12" text-anchor="middle">target ${inp.topSpeed} km/h${inp.payload ? " · payload " + inp.payload + " g" : ""}</text>`;
  s += `</svg>`;
  document.getElementById("droneSvg").innerHTML = s;
}

for (const id of ["topSpeed","flightTime","payload","style","fpv","gps","budget"])
  document.getElementById(id).addEventListener("input", render);
document.getElementById("designBtn").addEventListener("click", render);
render();
