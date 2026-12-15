"use strict";
/* P0-3 regression: the exported frame plan must put solid material under
   every motor and stack hole. These are geometric assertions on the plan
   step-export.js builds; the OpenCascade round trip of the real STEP file
   is verify-step.mjs (needs the CAD kernel, so it is not run here). */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const FG = require("./frame-geometry.js");
const { solveCatalogMode, solve } = require("./solver.js");

const base = { topSpeed:120, flightTime:5, payload:0, style:"freestyle", body:"open", fpv:true, gps:false, partsMode:"catalog" };
const CLASSES = [
  { label:'3.5"', inp:{ ...base, propClass:3.5, body:"ducted" } },
  { label:'5"',   inp:{ ...base, propClass:5 } },
  { label:'7"',   inp:{ ...base, propClass:7, flightTime:8, style:"longrange", gps:true } },
];

function exported(inp){
  const d = solveCatalogMode(inp);
  assert.ok(d, "catalog search found a build");
  const design = FG.fromSolution(d);
  return { d, design, P:FG.plan(design) };
}

for (const { label, inp } of CLASSES){
  test(`${label} catalog build: arms reach past every motor centre by the pad radius`, () => {
    const { P } = exported(inp);
    assert.equal(P.arms.length, 4);
    for (const a of P.arms){
      const motorR = Math.hypot(a.motor.x, a.motor.y);
      assert.ok(Math.abs(motorR - P.wb / 2) < 1e-9);
      assert.ok(a.start + a.length >= motorR + P.padR - 1e-9, `tip ${a.start + a.length} < ${motorR + P.padR}`);
      // the motor centre itself and the full pad edge are solid
      for (let k = 0; k < 36; k++){
        const t = (k / 36) * 2 * Math.PI;
        assert.ok(FG.insideMain(P, a.motor.x + (P.padR - 0.01) * Math.cos(t), a.motor.y + (P.padR - 0.01) * Math.sin(t)));
      }
    }
  });

  test(`${label} catalog build: every hole keeps >= 1.5 mm of material`, () => {
    const { P } = exported(inp);
    const { ok, problems } = FG.audit(P, 1.5);
    assert.ok(ok, problems.join("\n"));
    const motorHoles = P.holes.filter(h => h.kind === "motor");
    assert.equal(motorHoles.length, 4 * 4 * P.motorPatterns.length);
  });

  test(`${label} catalog build: stack holes follow the chosen stack, not the prop size`, () => {
    const { d, design, P } = exported(inp);
    const S = d.catalog.combo.S, F = d.catalog.combo.F;
    assert.equal(design.stackMm, S.mountMm);
    assert.ok(P.stackPatterns.includes(S.mountMm));
    const chosen = P.holes.filter(h => h.kind === "stack" && h.pattern === S.mountMm);
    assert.equal(chosen.length, 4);
    for (const h of chosen){
      assert.equal(Math.abs(h.x), S.mountMm / 2);
      assert.equal(Math.abs(h.y), S.mountMm / 2);
    }
    // every pattern the frame carries is either cut or named as skipped
    for (const p of F.stackMm)
      assert.ok(P.stackPatterns.includes(p) || P.notes.some(n => n.includes(`${p} mm stack`)), `${p} mm`);
    for (const p of F.motorMountMm)
      assert.ok(P.motorPatterns.includes(p) || P.notes.some(n => n.includes(`${p} mm motor`)), `${p} mm`);
  });
}

test("chosen 20x20 stack on a 5\" design is cut as 20 mm even though old code keyed 30.5 to prop size", () => {
  const P = FG.plan({ wb:225, n:4, dIn:5, stackMm:20 });
  assert.deepEqual(P.stackPatterns, [20]);
  assert.ok(FG.audit(P).ok);
});

test("plate thickness comes from the per-motor load table", () => {
  assert.equal(FG.plateThickness(0.3), 2.5);
  assert.equal(FG.plateThickness(0.8), 3);
  assert.equal(FG.plateThickness(1.7), 5);
  assert.equal(FG.plateThickness(3), 6);
  const light = FG.plan({ wb:225, n:4, dIn:5, motorKgf:0.8 });
  const heavy = FG.plan({ wb:225, n:4, dIn:5, motorKgf:2.0 });
  assert.ok(heavy.plateT > light.plateT);
});

test("plates-only scope is stated, and standoffs join both plates", () => {
  const P = FG.plan({ wb:225, n:4, dIn:5, stackMm:30.5 });
  assert.ok(P.notes.some(n => /no camera, battery-strap or wiring cutouts/.test(n)));
  const standoffs = P.holes.filter(h => h.kind === "standoff");
  assert.equal(standoffs.length, 4);
  assert.ok(standoffs.every(h => h.plate === "both"));
});

test("generated designs across the envelope (2.5-10\", 4-8 motors) pass the audit", () => {
  for (const dIn of [2.5, 3, 4, 5, 6, 7, 8, 10]) for (const n of [4, 6, 8]){
    const wb = Math.round(Math.max(dIn * 38 + 40, (dIn * 25.4 * 1.06) / Math.sin(Math.PI / n)));
    const P = FG.plan({ wb, n, dIn });
    const { ok, problems } = FG.audit(P);
    assert.ok(ok, `${dIn}" x${n}: ${problems[0]}`);
  }
  const d = solve({ ...base, partsMode:"generative", topSpeed:150, flightTime:6 });
  assert.ok(FG.audit(FG.plan(FG.fromSolution(d))).ok);
});

test("the pre-fix arm geometry is caught by the audit (export refuses it)", async () => {
  const P = FG.plan({ wb:225, n:4, dIn:5.1, stackMm:30.5 });
  P.pads = [];
  for (const a of P.arms){ a.length = P.Rring + a.width / 2; a.start = -P.plateSide * 0.16; }
  const { ok, problems } = FG.audit(P);
  assert.equal(ok, false);
  assert.ok(problems.some(p => /stops short of motor centre/.test(p)));
  assert.ok(problems.some(p => /motor hole .* edge distance/.test(p)));

  const { auditedPlan } = await import("./step-export.js");
  const broken = { plan:() => P, audit:FG.audit };
  assert.throws(() => auditedPlan({}, broken), /failed its check/);
  assert.doesNotThrow(() => auditedPlan({ wb:225, n:4, dIn:5.1, stackMm:30.5 }, FG));
});

test("motor holes form the advertised square: side p, diagonal p√2 (6.3 review B1)", () => {
  for (const p of [12, 16, 19]){
    const P = FG.plan({ wb:225, n:4, dIn:5.1, motorMountMm:p });
    assert.ok(FG.audit(P).ok, `${p} mm audit`);
    const holes = P.holes.filter(h => h.kind === "motor" && h.motor === 0 && h.pattern === p);
    assert.equal(holes.length, 4);
    const dists = [];
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++)
      dists.push(Math.hypot(holes[i].x - holes[j].x, holes[i].y - holes[j].y));
    dists.sort((a, b) => a - b);
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(dists[i] - p) < 1e-9, `${p} side ${dists[i]}`);
    for (let i = 4; i < 6; i++) assert.ok(Math.abs(dists[i] - p * Math.SQRT2) < 1e-9, `${p} diagonal ${dists[i]}`);
  }
});
