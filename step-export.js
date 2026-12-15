/* DroneForge — STEP export of the current design's frame plates.
 *
 * Lazy-loaded as an ES module the first time the user clicks Export:
 * pulls Replicad + the OpenCascade WASM kernel from jsDelivr (pinned
 * 1.2.1, MIT wrapper / LGPL OCCT) and builds a real B-rep solid from the
 * plan in frame-geometry.js — a unibody main plate (centre plate, arms
 * and motor pads) with motor, stack and standoff holes, plus a top plate —
 * then downloads it as .step for Fusion 360 / FreeCAD / printing services.
 * The plan is audited (arm reach, hole edge distance) before any CAD runs;
 * a plan that fails the audit is refused, never exported.
 * Plates only: no camera, battery-strap or wiring cutouts.
 * Nothing is sent to a server; the CAD runs entirely in the browser.
 */

const CDN = "https://cdn.jsdelivr.net/npm";
let kernelPromise = null;

function loadKernel(){
  if (!kernelPromise){
    kernelPromise = (async () => {
      const R = await import(`${CDN}/replicad@1.2.1/dist/replicad.js`);
      const ocMod = await import(`${CDN}/replicad-opencascadejs@1.2.1/dist/replicad_single.js`);
      const OC = await ocMod.default({
        locateFile: f => `${CDN}/replicad-opencascadejs@1.2.1/dist/${f}`,
      });
      R.setOC(OC);
      return R;
    })();
    // don't cache a failed download — the next click should try again
    kernelPromise.catch(() => { kernelPromise = null; });
  }
  return kernelPromise;
}

/* Audited plan for a design; throws with the audit's findings. */
export function auditedPlan(design, FG = globalThis.FrameGeometry){
  if (!FG) throw new Error("frame geometry module not loaded");
  const P = FG.plan(design);
  const { ok, problems } = FG.audit(P);
  if (!ok) throw new Error("frame geometry failed its check — " + problems.slice(0, 3).join("; "));
  return P;
}

/* Replicad solid for a plan. Exported so the offline OCCT check
   (verify-step.mjs) builds exactly what the browser builds. */
export function buildFramePlates(R, P){
  const cyl = (h, t, z0) =>
    R.drawCircle(h.r).translate(h.x, h.y).sketchOnPlane("XY").extrude(t + 2).translateZ(z0 - 1);

  let plate = R.drawRoundedRectangle(P.plateSide, P.plateSide, P.plateCorner).sketchOnPlane("XY").extrude(P.plateT);
  for (const a of P.arms){
    const arm = R.drawRoundedRectangle(a.length, a.width, a.corner)
      .translate(a.start + a.length / 2, 0)       // from the centre out past the motor
      .rotate((a.angle * 180) / Math.PI)
      .sketchOnPlane("XY")
      .extrude(P.plateT);
    plate = plate.fuse(arm);
  }
  for (const p of P.pads)
    plate = plate.fuse(R.drawCircle(p.r).translate(p.x, p.y).sketchOnPlane("XY").extrude(P.plateT));
  for (const h of P.holes)
    if (h.plate === "main" || h.plate === "both") plate = plate.cut(cyl(h, P.plateT, 0));

  let top = R.drawRoundedRectangle(P.topSide, P.topSide, P.topCorner).sketchOnPlane("XY").extrude(P.topT).translateZ(P.stackH);
  for (const h of P.holes)
    if (h.plate === "both") top = top.cut(cyl(h, P.topT, P.stackH));

  return { plate, top, solid:R.makeCompound([plate, top]) };
}

export async function exportFrameSTEP(design, setStatus, format="step"){
  const P = auditedPlan(design);                 // refuse before the 15 MB download
  setStatus("Loading CAD kernel (one-time, ~15 MB)…");
  const R = await loadKernel();
  setStatus("Building frame solid…");
  const { solid } = buildFramePlates(R, P);
  const volumeMm3 = R.measureVolume(solid);
  if (!(volumeMm3 > 0)) throw new Error("the CAD kernel produced an empty solid");
  const blob = format === "stl" ? solid.blobSTL({binary:true}) : solid.blobSTEP();
  const filename = `droneforge-frame-${Math.round(design.wb)}mm.${format}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { filename, stackPatterns:P.stackPatterns, motorPatterns:P.motorPatterns, plateT:P.plateT,
    notes:P.notes, massG:Math.round(volumeMm3 * 1.55e-3) };
}
