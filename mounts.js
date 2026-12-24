"use strict";
/* DroneForge motor-mount detection — pure geometry analysis, no DOM or
   Three.js dependencies (runs in the browser and in node tests).
 *
 * Input: a flat xyz vertex array (mm) of an STL frame model, already
 * oriented flat (y up) and centered on x/z. A quad/hex frame's motor
 * mounts live at the arm tips: the outermost ring of material, clustered
 * at a few distinct angles. So: take the outer ring of vertices, build an
 * angular histogram, and find the clusters. From the clusters we derive
 * motor count, positions, wheelbase (longest motor span), and the
 * largest prop the spacing clears (nearest-neighbour distance).
 *
 * Honest by design: it reports a confidence. "high" only when the layout
 * looks like a real multirotor frame (3-8 mounts, evenly sized radii,
 * well separated). Anything else comes back "low" and the UI asks the
 * user to confirm the motor count instead of silently designing around
 * a misread. */
(function () {
  function analyze(pos) {
    const nPts = Math.floor(pos.length / 3);
    if (nPts < 200) return null;

    // stride-sample very large models so this stays fast
    const stride = nPts > 400000 ? Math.ceil(nPts / 400000) : 1;
    const pts = [];
    let rMaxAll = 0;
    for (let i = 0; i < nPts; i += stride) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      // A NaN/Infinity vertex (damaged export, hand-built array) must
      // not poison the percentile sort and histogram below: comparisons
      // against NaN are all false, so a few bad vertices used to make
      // analyze() return null for an otherwise readable frame.
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      const r = Math.hypot(x, z);
      if (r > rMaxAll) rMaxAll = r;
      pts.push([x, y, z, r]);
    }
    if (rMaxAll < 20) return null; // implausibly small for a frame (mm)

    // robust outer radius: 99th percentile, so a stray vertex can't stretch it
    const rs = pts.map(p => p[3]).sort((a, b) => a - b);
    const rMax = rs[Math.floor(rs.length * 0.99)];

    const BINS = 72; // 5 degrees each
    const outer = pts.filter(p => p[3] > 0.6 * rMax);
    if (outer.length < 100) return null;
    const hist = new Array(BINS).fill(0);
    for (const p of outer) {
      let a = Math.atan2(p[2], p[0]); if (a < 0) a += Math.PI * 2;
      hist[Math.floor(a / (Math.PI * 2) * BINS) % BINS]++;
    }
    // smooth: a mount pad spans several bins; borrow from neighbours
    const smooth = hist.map((v, i) => v + 0.5 * (hist[(i + 1) % BINS] + hist[(i + BINS - 1) % BINS]));
    const peak = Math.max(...smooth);
    if (peak <= 0) return null;
    const thresh = peak * 0.3;

    // contiguous runs above threshold (circular): start the scan just
    // after a below-threshold bin so no run straddles the wrap point
    const above = smooth.map(v => v >= thresh);
    const startBin = above.indexOf(false);
    if (startBin === -1) return null; // material in every direction — not a frame layout we can read
    const runs = [];
    let cur = null;
    for (let k = 1; k <= BINS; k++) {
      const i = (startBin + k) % BINS;
      if (above[i]) {
        if (!cur) cur = { bins: [] };
        cur.bins.push(i);
      } else if (cur) { runs.push(cur); cur = null; }
    }
    if (cur) runs.push(cur);

    const mounts = [];
    for (const run of runs) {
      const binSet = new Set(run.bins);
      if (binSet.size > 13) continue; // wider than ~65 degrees: a body edge, not an arm tip
      const members = outer.filter(p => {
        let a = Math.atan2(p[2], p[0]); if (a < 0) a += Math.PI * 2;
        return binSet.has(Math.floor(a / (Math.PI * 2) * BINS) % BINS);
      });
      if (members.length < Math.max(20, outer.length * 0.01)) continue;
      // the mount is the pad at the arm TIP: take the outermost band of
      // members and use its centroid — the pad's centre. (The mean of all
      // members is dragged inward by the arm shaft; the outer edge alone
      // overshoots by the pad's own radius.)
      const mrs = members.map(p => p[3]).sort((a, b) => a - b);
      const tipMax = mrs[mrs.length - 1];
      if (tipMax < 0.72 * rMax) continue; // not at the extremes — not a mount
      const band = members.filter(p => p[3] >= tipMax * 0.86);
      // the 0.95 factor is calibrated on synthetic frames with known
      // mount positions: the outer band's centroid sits ~5% proud of
      // the pad centre because the band is sliced by the pad's corner
      const cx = band.reduce((s, p) => s + p[0], 0) / band.length * 0.95;
      const cz = band.reduce((s, p) => s + p[2], 0) / band.length * 0.95;
      const tipR = Math.hypot(cx, cz);
      const ang = Math.atan2(cz, cx);
      const tipYs = band.map(p => p[1]).sort((a, b) => a - b);
      mounts.push({
        x: cx,
        z: cz,
        y: tipYs.length ? tipYs[Math.floor(tipYs.length * 0.95)] : 0,
        r: tipR,
        angleDeg: Math.round((ang * 180 / Math.PI + 360) % 360),
      });
    }
    mounts.sort((a, b) => a.angleDeg - b.angleDeg);
    if (mounts.length < 3 || mounts.length > 8) {
      return mounts.length ? { count: mounts.length, mounts, confidence: "low" } : null;
    }

    const radii = mounts.map(m => m.r);
    const meanRad = radii.reduce((s, v) => s + v, 0) / radii.length;
    const cv = Math.sqrt(radii.reduce((s, v) => s + (v - meanRad) ** 2, 0) / radii.length) / meanRad;

    // smallest angular gap between neighbouring mounts
    let minGap = 360;
    for (let i = 0; i < mounts.length; i++) {
      const gap = (mounts[(i + 1) % mounts.length].angleDeg - mounts[i].angleDeg + 360) % 360;
      if (gap < minGap) minGap = gap;
    }

    const typical = [3, 4, 6, 8].includes(mounts.length);
    const confidence = typical && cv <= 0.10 && minGap >= 25 ? "high" : "low";
    return {
      count: mounts.length,
      mounts,
      ...spacing(mounts),
      confidence,
    };
  }

  // Longest centre-to-centre span handles asymmetric quads. A tricopter
  // has no opposite pair, so retain its motor circle diameter convention.
  function spacing(mounts) {
    let nearestMm = Infinity, farthestMm = 0;
    for (let i = 0; i < mounts.length; i++) {
      for (let j = i + 1; j < mounts.length; j++) {
        const d = Math.hypot(mounts[i].x - mounts[j].x, mounts[i].z - mounts[j].z);
        nearestMm = Math.min(nearestMm, d);
        farthestMm = Math.max(farthestMm, d);
      }
    }
    if (mounts.length === 3) {
      const [a,b,c] = mounts;
      const area2 = Math.abs((b.x-a.x)*(c.z-a.z) - (c.x-a.x)*(b.z-a.z));
      if (area2 > 0) farthestMm = Math.hypot(a.x-b.x,a.z-b.z) * Math.hypot(b.x-c.x,b.z-c.z)
        * Math.hypot(c.x-a.x,c.z-a.z) / area2;
    }
    return { nearestMm, wheelbaseMm: Math.round(farthestMm), maxPropIn: nearestMm * 0.97 / 25.4 };
  }

  const api = { analyze, spacing };
  if (typeof window !== "undefined") window.MountDetect = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
