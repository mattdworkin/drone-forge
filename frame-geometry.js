"use strict";
/* DroneForge — frame plate geometry for STEP export, kept free of any CAD
   kernel so it can be audited in Node. step-export.js turns this plan into
   a Replicad/OpenCascade solid; frame-geometry.test.js checks the same plan.

   Rules (P0-3):
   - each arm runs from the centre out past the motor centre by the motor
     pad radius, and a round pad at the motor centre carries every hole;
   - every hole keeps >= MIN_EDGE_MM of solid material to the outline and
     to every other hole (checked by audit(), which export refuses to skip);
   - stack holes come from the chosen stack and the patterns the frame
     carries, never from prop size; a pattern that would collide with an
     already-cut pattern is dropped and named in the notes;
   - main plate thickness comes from a per-motor peak thrust load table;
   - plates only: standoff holes join the plates, but there are no camera,
     battery-strap or wiring cutouts. */
(function (factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else globalThis.FrameGeometry = factory();
})(function () {

const MIN_EDGE_MM = 1.5;      // hard floor the audit enforces
const DESIGN_EDGE_MM = 2.5;   // what the generator aims for (margin over the floor)
const M3 = 1.6, M2 = 1.1;     // clearance-hole radii (3.2 mm, 2.2 mm)

// Per-motor peak thrust (kgf) -> main plate thickness (mm). Rule-of-thumb
// sizes matching common carbon frames (3" ~3 mm, 5" ~5 mm, 7" 5-6 mm).
// A sizing heuristic, not a stress analysis.
const LOAD_TABLE = [
  { maxKgf:0.45, plateT:2.5 },
  { maxKgf:0.9,  plateT:3   },
  { maxKgf:1.4,  plateT:4   },
  { maxKgf:2.4,  plateT:5   },
  { maxKgf:3.5,  plateT:6   },
  { maxKgf:Infinity, plateT:8 },
];

const motorHoleR = p => (p <= 12 ? M2 : M3);
const stackHoleR = p => (p === 25.5 || p <= 16 ? M2 : M3);

function plateThickness(motorKgf){
  return LOAD_TABLE.find(r => motorKgf <= r.maxKgf).plateT;
}

function defaultMotorPattern(dIn){
  return dIn < 3.2 ? 12 : dIn < 4.5 ? 16 : 19;
}

// Generic static thrust when the design does not carry its own figure.
const genericMotorKgf = dIn => 0.045 * Math.pow(dIn, 2.15);

function holeClear(a, b){
  return Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
}

/* design: { wb, n, dIn, motorKgf?, stackMm?, stackHeightMm?, frameStackMm?[],
             motorMountMm?, frameMotorMm?[] } */
function plan(design){
  const { wb, n = 4, dIn } = design;
  if (!(wb > 0) || !(dIn > 0) || !(n >= 3)) throw new Error("frame plan needs wheelbase, prop size and motor count");
  const notes = [];
  const Rring = wb / 2;
  const motorKgf = design.motorKgf > 0 ? design.motorKgf : genericMotorKgf(dIn);
  const plateT = design.thickness || plateThickness(motorKgf);
  const topT = 2;

  /* ---- stack patterns: chosen first, then what the frame carries ---- */
  const stackHoles = [];
  const stackPatterns = [];
  const wanted = [];
  if (design.stackMm) wanted.push({ p:design.stackMm, chosen:true });
  for (const p of design.frameStackMm || []) wanted.push({ p, chosen:false });
  if (!wanted.length){
    wanted.push({ p:30.5, chosen:false }, { p:20, chosen:false });
    notes.push("No flight stack chosen for this design — cut the standard 30.5 mm and 20 mm patterns.");
  }
  for (const { p, chosen } of wanted){
    if (stackPatterns.includes(p)) continue;
    const r = stackHoleR(p);
    const holes = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1])
      holes.push({ x:sx * p / 2, y:sy * p / 2, r, kind:"stack", pattern:p, plate:"main" });
    const clash = holes.some(h => stackHoles.some(o => holeClear(h, o) < DESIGN_EDGE_MM));
    if (clash && !chosen){
      notes.push(`Frame's ${p} mm stack pattern overlaps the ${stackPatterns.join("/")} mm holes — left uncut.`);
      continue;
    }
    stackPatterns.push(p);
    stackHoles.push(...holes);
  }
  const stackSpan = Math.max(...stackHoles.map(h => Math.abs(h.x) + h.r));

  /* ---- centre plate ---- */
  const plateCorner = 6, topCorner = 5;
  const plateSide = Math.max(2 * (stackSpan + 17), Rring * 0.95);
  const topSide = plateSide * 0.86;
  const stackH = design.stackHeightMm > 0 ? Math.max(20, design.stackHeightMm + 8) : dIn < 4 ? 20 : 25;

  /* ---- standoffs joining the plates: inside the top plate's rounded
     corner with DESIGN_EDGE_MM to spare ---- */
  const h = topSide / 2, rho = M3 + DESIGN_EDGE_MM + 0.5;
  const so = Math.min(h - rho, h - topCorner + (topCorner - rho) / Math.SQRT2);
  const standoffs = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1])
    standoffs.push({ x:sx * so, y:sy * so, r:M3, kind:"standoff", plate:"both" });
  if (standoffs.some(s => stackHoles.some(o => holeClear(s, o) < DESIGN_EDGE_MM)))
    throw new Error("standoff holes collide with the stack pattern");

  /* ---- motor patterns: chosen motor, then frame extras rotated 45° ---- */
  const motorPatterns = [];
  const primary = design.motorMountMm || (design.frameMotorMm && design.frameMotorMm[0]) || defaultMotorPattern(dIn);
  motorPatterns.push({ p:primary, rot:0 });
  for (const p of design.frameMotorMm || []){
    if (motorPatterns.some(m => m.p === p)) continue;
    if (motorPatterns.length >= 2){ notes.push(`Frame's ${p} mm motor pattern not cut — two patterns already on each pad.`); continue; }
    motorPatterns.push({ p, rot:Math.PI / 4 });
  }
  // shaft / e-clip bore, shrunk for small patterns so the ligament holds
  // (sized from the chosen motor; an extra pattern that would cut into it is dropped)
  // Mount patterns are square side lengths (16x16 mm): centre-to-hole is p/√2.
  const boreR = Math.min(3, primary / Math.SQRT2 - motorHoleR(primary) - DESIGN_EDGE_MM);
  if (!(boreR >= 1)) throw new Error("motor pattern too small for a shaft bore");
  const padR = Math.max(...motorPatterns.map(m => m.p / Math.SQRT2 + motorHoleR(m.p))) + DESIGN_EDGE_MM;

  const propMm = dIn * 25.4;
  const armW = design.armWidth || Math.max(13, Math.min(22, propMm * 0.14));
  const tipExt = Math.max(padR, armW / 2);
  const armLen = Rring + tipExt;        // from the centre to the arm tip

  const arms = [], pads = [], motorHoles = [];
  for (let i = 0; i < n; i++){
    const a = (45 + (i * 360) / n) * Math.PI / 180;
    const mx = Math.cos(a) * Rring, my = Math.sin(a) * Rring;
    arms.push({ angle:a, start:0, length:armLen, width:armW, corner:armW / 2 - 0.1, motor:{ x:mx, y:my } });
    pads.push({ x:mx, y:my, r:padR });
    motorHoles.push({ x:mx, y:my, r:boreR, kind:"bore", plate:"main", motor:i });
    let dropped = false;
    for (const { p, rot } of motorPatterns){
      const r = motorHoleR(p);
      const ring = [];
      for (let k = 0; k < 4; k++){
        const ha = a + Math.PI / 4 + rot + (k * Math.PI) / 2;
        ring.push({ x:mx + Math.cos(ha) * p / Math.SQRT2, y:my + Math.sin(ha) * p / Math.SQRT2, r, kind:"motor", pattern:p, plate:"main", motor:i });
      }
      if (rot && ring.some(hh => motorHoles.some(o => o.motor === i && holeClear(hh, o) < DESIGN_EDGE_MM))){
        dropped = true; continue;
      }
      motorHoles.push(...ring);
    }
    if (dropped && i === 0) notes.push(`Frame's ${motorPatterns[1].p} mm motor pattern would cut into the ${primary} mm pattern or shaft bore — left uncut.`);
  }
  const cutMotorPatterns = [...new Set(motorHoles.filter(x => x.kind === "motor").map(x => x.pattern))];

  notes.push("Plates only: standoff holes join the plates; no camera, battery-strap or wiring cutouts.");
  return {
    wb, n, dIn, Rring, motorKgf, plateT, topT, stackH,
    plateSide, plateCorner, topSide, topCorner,
    arms, pads,
    holes:[...stackHoles, ...standoffs, ...motorHoles],
    stackPatterns, motorPatterns:cutMotorPatterns, padR, boreR, armW,
    notes,
  };
}

/* ---- point containment (2D outline of each plate) ---- */
function inRoundedRect(lx, ly, L, W, rr){
  const dx = Math.max(Math.abs(lx) - (L / 2 - rr), 0);
  const dy = Math.max(Math.abs(ly) - (W / 2 - rr), 0);
  if (Math.abs(lx) > L / 2 + 1e-9 || Math.abs(ly) > W / 2 + 1e-9) return false;
  return dx * dx + dy * dy <= rr * rr + 1e-9;
}

function insideMain(P, x, y){
  if (inRoundedRect(x, y, P.plateSide, P.plateSide, P.plateCorner)) return true;
  for (const a of P.arms){
    // arm drawn from the centre outwards: local frame along the arm
    const c = Math.cos(-a.angle), s = Math.sin(-a.angle);
    const lx = x * c - y * s - a.start - a.length / 2, ly = x * s + y * c;
    if (inRoundedRect(lx, ly, a.length, a.width, a.corner)) return true;
  }
  return P.pads.some(p => Math.hypot(x - p.x, y - p.y) <= p.r + 1e-9);
}

function insideTop(P, x, y){
  return inRoundedRect(x, y, P.topSide, P.topSide, P.topCorner);
}

/* Every hole keeps MIN_EDGE_MM of material to the outline (sampled around
   a ring of radius r + edge) and to every other hole on the same plate;
   every arm reaches past its motor centre by at least the pad radius. */
function audit(P, edge = MIN_EDGE_MM){
  const problems = [];
  const check = (hole, plateName, inside) => {
    const R = hole.r + edge;
    for (let k = 0; k < 96; k++){
      const t = (k / 96) * 2 * Math.PI;
      if (!inside(P, hole.x + R * Math.cos(t), hole.y + R * Math.sin(t))){
        problems.push(`${hole.kind} hole at (${hole.x.toFixed(1)}, ${hole.y.toFixed(1)}) has < ${edge} mm edge distance on the ${plateName} plate`);
        return;
      }
    }
  };
  const main = P.holes.filter(h => h.plate === "main" || h.plate === "both");
  const top = P.holes.filter(h => h.plate === "both");
  for (const h of main) check(h, "main", insideMain);
  for (const h of top) check(h, "top", insideTop);
  for (const list of [main, top])
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++)
      if (holeClear(list[i], list[j]) < edge)
        problems.push(`${list[i].kind} and ${list[j].kind} holes leave < ${edge} mm between them`);
  for (const a of P.arms){
    const motorR = Math.hypot(a.motor.x, a.motor.y);
    const tip = a.start + a.length;
    if (tip < motorR + P.padR - 1e-9) problems.push(`arm tip ${tip.toFixed(1)} mm stops short of motor centre + pad (${(motorR + P.padR).toFixed(1)} mm)`);
  }
  return { ok:problems.length === 0, problems };
}

/* Solver result -> export design. Catalog builds carry their frame's,
   motor's and stack's real patterns; generated builds carry the stack the
   solver picked (if any) and their per-motor thrust. */
function fromSolution(d){
  const c = d.cfg, combo = d.catalog && d.catalog.combo;
  const stack = combo ? combo.S : d.electrical && d.electrical.stack;
  const F = combo && combo.F;
  return {
    wb:c.wb, n:c.n, dIn:c.dIn, cells:c.cells,
    motorKgf:c.tw > 0 ? (c.tw * d.bat.auwKg) / c.n : null,
    stackMm:stack ? stack.mountMm : null,
    stackHeightMm:stack ? stack.heightMm : null,
    frameStackMm:F ? F.stackMm : [],
    motorMountMm:combo ? combo.M.mountMm : null,
    frameMotorMm:F ? F.motorMountMm : [],
  };
}

return { plan, audit, fromSolution, insideMain, insideTop, plateThickness, LOAD_TABLE, MIN_EDGE_MM, DESIGN_EDGE_MM };
});
