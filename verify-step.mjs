/* Offline OpenCascade round-trip check for the STEP export (P0-3).
 *
 *   npm install --prefix /tmp/df-occt replicad@1.2.1 replicad-opencascadejs@1.2.1
 *   node verify-step.mjs /tmp/df-occt/node_modules
 *
 * For 3.5", 5.1" and 7.5" catalog-style designs it builds the same solid
 * the browser builds, writes STEP, re-imports that STEP into OCCT, then
 * measures the re-imported B-rep (not the plan):
 *   - every hole is a through hole (a core cylinder intersects 0 volume)
 *   - every hole has a full 1.5 mm ring of material around it
 *   - material exists just inside the arm tip, beyond motor centre + pad
 *   - main plate thickness and top plate Z match the plan
 * Not part of `node --test` (needs the ~15 MB kernel); the plan-level
 * assertions live in frame-geometry.test.js. FreeCAD is not used. */
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const nm = path.resolve(process.argv[2] || "node_modules");
const R = await import(pathToFileURL(path.join(nm, "replicad/dist/replicad.js")).href);
const ocInit = (await import(pathToFileURL(path.join(nm, "replicad-opencascadejs/dist/replicad_single.js")).href)).default;
const OC = await ocInit({ locateFile: f => path.join(nm, "replicad-opencascadejs/dist", f) });
R.setOC(OC);
const FG = require("./frame-geometry.js");
const { buildFramePlates } = await import("./step-export.js");

const CASES = [
  { name:'3.5" cinewhoop', design:{ wb:142, n:4, dIn:3.5, motorKgf:0.62, stackMm:25.5, frameStackMm:[25.5], motorMountMm:12, frameMotorMm:[12] } },
  { name:'5.1" freestyle', design:{ wb:225, n:4, dIn:5.1, motorKgf:1.7, stackMm:30.5, frameStackMm:[20, 30.5], motorMountMm:16, frameMotorMm:[16, 19] } },
  { name:'7.5" long range', design:{ wb:327, n:4, dIn:7.5, motorKgf:2.3, stackMm:30.5, frameStackMm:[30.5], motorMountMm:19, frameMotorMm:[16, 19] } },
];

// Strict: a measurement error is a verification failure, never a silent 0
// (a swallowed error would fake a through hole / full ring).
const vol = s => { const v = R.measureVolume(s);
  if (!Number.isFinite(v) || v < 0) throw new Error(`measureVolume returned ${v}`); return v; };
const cylAt = (x, y, r, z0, h) => R.drawCircle(r).translate(x, y).sketchOnPlane("XY").extrude(h).translateZ(z0);
let failures = 0;
const fail = m => { failures++; console.log("  FAIL", m); };

for (const { name, design } of CASES){
  const P = FG.plan(design);
  if (process.env.DF_LEGACY_ARMS){
    // negative control: the pre-fix arm (Rring + armW/2, pulled back 16% of
    // the plate side, no motor pad) — these checks must fail on it
    P.pads = [];
    for (const a of P.arms){ a.length = P.Rring + a.width / 2; a.start = -P.plateSide * 0.16; }
  }
  const { solid } = buildFramePlates(R, P);
  const blob = solid.blobSTEP();
  const back = await R.importSTEP(blob);          // round trip through the STEP file
  const bb = back.boundingBox;
  // Round trip must preserve the solid: same volume and bounding box as the
  // pre-export compound, and exactly the two plate solids when the kernel
  // exposes topology (a detached pad/arm fragment changes the count).
  const vBefore = vol(solid), vBack = vol(back);
  if (Math.abs(vBack - vBefore) > Math.max(1, vBefore * 0.001))
    fail(`round-trip volume ${vBack.toFixed(1)} vs pre-export ${vBefore.toFixed(1)} mm³`);
  const bb0 = solid.boundingBox;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++)
    if (Math.abs(bb.bounds[j][i] - bb0.bounds[j][i]) > 0.01) fail(`round-trip bbox axis ${i} side ${j}`);
  const solids = back.solids;
  if (Array.isArray(solids) && solids.length !== 2)
    fail(`re-imported STEP has ${solids.length} solids, expected 2 plates`);
  console.log(`${name}: STEP ${(blob.size / 1024).toFixed(0)} kB, volume ${vol(back).toFixed(0)} mm³, bbox z ${bb.bounds[0][2].toFixed(2)}..${bb.bounds[1][2].toFixed(2)}`);
  if (Math.abs(bb.bounds[1][2] - (P.stackH + P.topT)) > 0.01) fail("top plate Z");

  let checked = 0;
  for (const h of P.holes){
    const plates = h.plate === "both" ? [[0, P.plateT], [P.stackH, P.topT]] : [[0, P.plateT]];
    for (const [z0, t] of plates){
      const core = vol(back.clone().intersect(cylAt(h.x, h.y, h.r * 0.98, z0 - 0.5, t + 1)));  // full thickness incl. both faces: a blind skin fails
      if (core > 1e-3) fail(`${h.kind} hole at (${h.x.toFixed(1)},${h.y.toFixed(1)}) not through (${core.toFixed(3)} mm³ material)`);
      const ringOuter = cylAt(h.x, h.y, h.r + 1.5, z0, t);
      const ringFull = vol(ringOuter.clone().cut(cylAt(h.x, h.y, h.r * 1.02, z0, t)));
      const ringGot = vol(back.clone().intersect(ringOuter).cut(cylAt(h.x, h.y, h.r * 1.02, z0, t)));
      if (!(ringFull > 0) || ringGot < ringFull * 0.999) fail(`${h.kind} hole at (${h.x.toFixed(1)},${h.y.toFixed(1)}) z${z0}: ring ${ringGot.toFixed(2)}/${ringFull.toFixed(2)} mm³`);
      checked++;
    }
  }
  for (const a of P.arms){
    const rr = Math.hypot(a.motor.x, a.motor.y) + P.padR - 0.5;
    const x = Math.cos(a.angle) * rr, y = Math.sin(a.angle) * rr;
    if (!(vol(back.clone().intersect(cylAt(x, y, 0.2, 0.05, P.plateT - 0.1))) > 0)) fail("no material at motor centre + pad");
    const thick = vol(back.clone().intersect(cylAt(a.motor.x * 0.6, a.motor.y * 0.6, 0.2, -1, P.plateT + 2)));
    if (Math.abs(thick / (Math.PI * 0.04) - P.plateT) > 0.05) fail(`plate thickness ${(thick / (Math.PI * 0.04)).toFixed(2)} vs ${P.plateT}`);
  }
  console.log(`  ${checked} hole checks, ${P.arms.length} arm-tip checks; plate ${P.plateT} mm, stack ${P.stackPatterns.join("+")} mm, motor ${P.motorPatterns.join("+")} mm`);
}
console.log(failures ? `${failures} FAILURE(S)` : "OCCT round trip: all checks passed");
process.exit(failures ? 1 : 0);
