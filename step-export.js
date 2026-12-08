/* DroneForge — STEP export of the current design's frame plates.
 *
 * Lazy-loaded as an ES module the first time the user clicks Export:
 * pulls Replicad + the OpenCascade WASM kernel from jsDelivr (pinned
 * 1.2.1, MIT wrapper / LGPL OCCT) and builds a real B-rep solid —
 * a unibody main plate (center plate + arms) with motor mounting
 * holes and stack holes, plus a top plate — then downloads it as
 * .step for Fusion 360 / FreeCAD / printing services.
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

function buildFramePlates(R, { wb, n = 4, dIn }){
  const plateT = dIn >= 6 ? 4 : 3;                 // main plate thickness (mm)
  const stackMm = dIn < 4 ? 25.5 : 30.5;           // stack mounting pattern
  const stackH = dIn < 4 ? 20 : 25;                // standoff height to top plate
  const Rring = wb / 2;                            // centre → motor (wb = diagonal)
  const propMm = dIn * 25.4;
  const armW = Math.max(13, Math.min(22, propMm * 0.14));
  const armLen = Rring + armW * 0.5;
  const plateSide = Math.max(stackMm + 38, Rring * 0.95);

  let plate = R.drawRoundedRectangle(plateSide, plateSide, 6).sketchOnPlane("XY").extrude(plateT);
  const angles = [];
  for (let i = 0; i < n; i++) angles.push(45 + (i * 360) / n);
  for (const a of angles){
    const arm = R.drawRoundedRectangle(armLen, armW, armW / 2 - 0.1)
      .translate(armLen / 2 - plateSide * 0.16, 0)
      .rotate(a)
      .sketchOnPlane("XY")
      .extrude(plateT);
    plate = plate.fuse(arm);
  }
  const hole = (x, y, r, t, z0) =>
    R.drawCircle(r).translate(x, y).sketchOnPlane("XY").extrude(t + 2).translateZ(z0 - 1);
  const pattern = dIn < 4.5 ? 16 : 19;             // motor mount pattern (mm)
  for (const a of angles){
    const rad = (a * Math.PI) / 180;
    const mx = Math.cos(rad) * Rring, my = Math.sin(rad) * Rring;
    plate = plate.cut(hole(mx, my, 3, plateT, 0));                       // centre bore
    for (let k = 0; k < 4; k++){
      const ha = rad + Math.PI / 4 + (k * Math.PI) / 2;
      plate = plate.cut(hole(mx + Math.cos(ha) * (pattern / Math.SQRT2),
                             my + Math.sin(ha) * (pattern / Math.SQRT2), 1.6, plateT, 0));
    }
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1])
    plate = plate.cut(hole((sx * stackMm) / 2, (sy * stackMm) / 2, 1.6, plateT, 0));

  const topSide = plateSide * 0.86;
  let top = R.drawRoundedRectangle(topSide, topSide, 5).sketchOnPlane("XY").extrude(2).translateZ(stackH);
  for (const sx of [-1, 1]) for (const sy of [-1, 1])
    top = top.cut(hole((sx * stackMm) / 2, (sy * stackMm) / 2, 1.6, 2, stackH));

  return { solid: R.makeCompound([plate, top]), stackMm, plateT };
}

export async function exportFrameSTEP(design, setStatus){
  setStatus("Loading CAD kernel (one-time, ~15 MB)…");
  const R = await loadKernel();
  setStatus("Building frame solid…");
  const { solid, stackMm, plateT } = buildFramePlates(R, design);
  const volumeMm3 = R.measureVolume(solid);
  const blob = solid.blobSTEP();
  const filename = `droneforge-frame-${design.wb}mm.step`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { filename, stackMm, plateT, massG: Math.round(volumeMm3 * 1.55e-3) };
}
