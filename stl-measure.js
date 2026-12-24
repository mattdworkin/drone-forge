"use strict";
// Binary/ASCII STL -> flat, centred, Y-up triangles in mm. No renderer needed.
(function (factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./mounts.js"));
  else globalThis.STLMeasure = factory(globalThis.MountDetect);
})(function (MountDetect) {
  const scales = { mm:1, cm:10, inch:25.4 };
  const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
  const mean = (rows, key) => rows.reduce((sum,p) => sum + p[key], 0) / rows.length;
  const centre = rows => ({ x:mean(rows,"x"), z:mean(rows,"z") });

  const vertexKey = (p,i) => Math.round(p[i]*1e4)+","+Math.round(p[i+1]*1e4)+","+Math.round(p[i+2]*1e4);

  function parseSTL(buf) {
    const dv = new DataView(buf);
    const count = buf.byteLength >= 84 ? dv.getUint32(80,true) : 0;
    const bytes = 84 + count * 50;
    const decoder = new TextDecoder();
    let pos;
    if (bytes === buf.byteLength || (count && bytes < buf.byteLength &&
        !/^\s*solid/i.test(decoder.decode(buf.slice(0,80))))) {
      pos = new Float32Array(count * 9);
      for (let i = 0; i < count; i++)
        for (let k = 0; k < 9; k++) pos[i*9+k] = dv.getFloat32(96+i*50+k*4,true);
    } else {
      const text = decoder.decode(buf);
      if (!/\bfacet\b/i.test(text)) throw Error("No STL faces found");
      const vertices = /\bvertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/gi;
      pos = [];
      for (const m of text.matchAll(vertices)) pos.push(+m[1],+m[2],+m[3]);
      // A vertex line the pattern cannot read (nan/inf coordinates from a
      // damaged export) must not vanish silently: dropping a whole facet
      // leaves a count divisible by 3, so the check below would pass and
      // the frame would be measured from incomplete geometry.
      const declared = text.match(/^\s*vertex\b/gim)?.length ?? 0;
      if (pos.length !== declared * 3) throw Error("Missing or damaged triangles");
    }
    if (!pos.length || pos.length % 9 || !pos.every(Number.isFinite)) throw Error("Missing or damaged triangles");
    return pos;
  }

  function unitsFor(span, selection = "auto") {
    const candidates = Object.keys(scales).filter(u => span*scales[u] >= 100 && span*scales[u] <= 500);
    const suggested = candidates.length === 1 ? candidates[0] : null;
    const unit = selection === "auto" ? suggested : selection;
    if (unit && !Object.hasOwn(scales,unit)) throw Error("Unknown STL units");
    return { unit, suggested, candidates, span, outside:!!unit && !candidates.includes(unit) };
  }

  function measure(raw, selection = "auto") {
    if (!raw.length || raw.length % 9) throw Error("Expected complete triangles");
    const lo = [Infinity,Infinity,Infinity], hi = [-Infinity,-Infinity,-Infinity];
    for (let i = 0; i < raw.length; i++) {
      const k = i%3;
      lo[k] = Math.min(lo[k],raw[i]);
      hi[k] = Math.max(hi[k],raw[i]);
    }
    const dim = hi.map((v,k) => v-lo[k]);
    const units = unitsFor(Math.max(...dim), selection);
    if (!Number.isFinite(units.span) || !(units.span > 0)) throw Error("Invalid frame dimensions");
    const triCount = raw.length / 9;
    if (!units.unit) return { units, triCount }; // ask before solving an ambiguous scale
    const scale = scales[units.unit];
    const y = dim.indexOf(Math.min(...dim)), x = y === 0 ? 1 : 0, z = 3-x-y;
    const sizeMm = { x:dim[x]*scale, y:dim[y]*scale, z:dim[z]*scale };
    const pos = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i += 3) {
      pos[i] = (raw[i+x]-lo[x]-dim[x]/2)*scale;
      pos[i+1] = (raw[i+y]-lo[y])*scale;
      pos[i+2] = (raw[i+z]-lo[z]-dim[z]/2)*scale*(y === 1 ? 1 : -1);
    }
    if (!pos.every(Number.isFinite)) throw Error("Invalid frame dimensions");
    const mesh = inspectMesh(pos);
    const { holes, wallMm } = findHoles(pos, mesh);
    const patterns = findPatterns(holes, Math.max(sizeMm.x,sizeMm.z));
    const mounts = layout(pos, patterns.motors, mesh);
    const thickness = sampleThickness(pos, mounts, sizeMm);
    const minWallMm = Math.min(wallMm, thickness.minimum);
    const layoutConfidence = mounts?.source === "holes" ? mounts.confidence : "low";
    const confidence = {
      dimensions:units.outside ? "low" : "high",
      holes:mesh.volumeCm3 ? "high" : "low",
      wheelbase:layoutConfidence,
      motors:patterns.motors.length === mounts?.count ? layoutConfidence : "low",
      thickness:layoutConfidence === "high" && !thickness.boreFallback ? "medium" : "low",
      wall:"low",
    };
    return { units, triCount, sizeMm, pos, mesh, holes, confidence, ...patterns, mounts,
      armThicknessMm:thickness.atMount, minWallMm:Number.isFinite(minWallMm) ? minWallMm : null };
  }

  // Weld coincident STL vertices to a 0.0001 mm grid. Each undirected
  // edge must have two opposite traversals. Check signed volumes per
  // connected shell too, so reversed parts cannot silently cancel out.
  function inspectMesh(p) {
    const vertices = new Map(), edges = new Map();
    const count = p.length / 9, parent = new Int32Array(count);
    const volumes = new Float64Array(count);
    let openEdges = 0, nonManifold = 0, flipped = 0, degenerate = 0;
    let volume6 = 0, areaMm2 = 0, skinMm2 = 0, mx = 0, mz = 0;
    function root(i) {
      while (i !== parent[i]) i = parent[i] = parent[parent[i]];
      return i;
    }
    function vertex(i) {
      const key = vertexKey(p,i);
      if (!vertices.has(key)) vertices.set(key,vertices.size);
      return vertices.get(key);
    }
    function edge(a,b,t) {
      const key = Math.min(a,b)*p.length + Math.max(a,b);
      const prev = edges.get(key), sign = a < b ? 1 : -1;
      if (prev === undefined) {
        edges.set(key, sign*(t+1));
        openEdges++;
      } else if (prev === 0) nonManifold++;
      else {
        if (Math.sign(prev) === sign) flipped++;
        parent[root(t)] = root(Math.abs(prev)-1);
        edges.set(key,0);
        openEdges--;
      }
    }
    for (let i = 0; i < p.length; i += 9) {
      const t = i/9, a = vertex(i), b = vertex(i+3), c = vertex(i+6);
      parent[t] = t;
      const x = p[i], y = p[i+1], z = p[i+2];
      const u = p[i+3]-x, v = p[i+4]-y, w = p[i+5]-z;
      const r = p[i+6]-x, s = p[i+7]-y, h = p[i+8]-z;
      const nx = v*h-w*s, ny = w*r-u*h, nz = u*s-v*r;
      const area = Math.hypot(nx,ny,nz)/2;
      if (!area || a === b || b === c || c === a) { degenerate++; continue; }
      edge(a,b,t); edge(b,c,t); edge(c,a,t);
      areaMm2 += area;
      skinMm2 += Math.abs(ny)/2;
      const vol = volumes[t] = x*nx+y*ny+z*nz;
      volume6 += vol;
      mx += vol*(x+p[i+3]+p[i+6]);
      mz += vol*(z+p[i+5]+p[i+8]);
    }
    const shells = new Map();
    for (let i = 0; i < count; i++) {
      const id = root(i);
      shells.set(id,(shells.get(id) || 0)+volumes[i]);
    }
    const watertight = count > 0 && !openEdges && !nonManifold && !degenerate;
    const consistent = !flipped && [...shells.values()].every(v => v*volume6 > 0);
    const trusted = watertight && consistent;
    return { watertight, consistent, openEdges, nonManifold, flipped, degenerate, areaMm2, skinMm2,
      reversed:trusted && volume6 < 0, volumeCm3:trusted ? Math.abs(volume6)/6000 : null,
      centroid:trusted ? { x:mx/(4*volume6), z:mz/(4*volume6) } : null };
  }

  // Fit x²+z² = 2cx*x + 2cz*z + constant about the sample mean.
  // Uneven tessellation can put the mean well away from a bore's axis.
  function fitCircle(points) {
    const origin = centre(points);
    let xx = 0, zz = 0, xz = 0, xr = 0, zr = 0;
    for (const p of points) {
      const x = p.x-origin.x, z = p.z-origin.z, r2 = x*x+z*z;
      xx += x*x;
      zz += z*z;
      xz += x*z;
      xr += x*r2;
      zr += z*r2;
    }
    const det = xx*zz-xz*xz;
    if (det <= 0) return null;
    const mid = { x:origin.x+(xr*zz-zr*xz)/(2*det), z:origin.z+(zr*xx-xr*xz)/(2*det) };
    const radius = points.reduce((sum,p) => sum+distance(mid,p),0)/points.length;
    if (radius < 0.5 || radius > 6) return null;
    for (let i = 0; i < points.length; i++) {
      if (Math.abs(distance(mid,points[i])-radius) > 0.06 ||
          distance(points[i],points[(i+1)%points.length]) > radius) return null;
    }
    return { ...mid, radius };
  }

  // Trace the horizontal rims of vertical walls. An inward-facing
  // cylinder is a bore, an outward-facing one is a boss. Pair matching
  // rims to avoid counting the two ends as separate holes.
  function findHoles(p, mesh) {
    const adjacent = new Map(), segments = [];
    function endpoint(i) {
      const key = vertexKey(p,i);
      if (!adjacent.has(key)) adjacent.set(key,{ x:p[i], y:p[i+1], z:p[i+2], edges:[] });
      return adjacent.get(key);
    }
    for (let i = 0; i < p.length; i += 9) {
      const a = p[i+1], b = p[i+4], c = p[i+7];
      if (Math.max(a,b,c)-Math.min(a,b,c) < 0.01) continue;
      for (let k = 0; k < 9; k += 3) {
        const u = i+k, v = i+(k+3)%9, w = i+(k+6)%9;
        if (Math.abs(p[u+1]-p[v+1]) > 0.0001) continue;
        const dx = p[v]-p[u], dz = p[v+2]-p[u+2];
        if (Math.abs(dx*(p[w+2]-p[u+2])-dz*(p[w]-p[u])) > 0.001*Math.hypot(dx,dz)) continue;
        const from = endpoint(u), to = endpoint(v);
        const edge = { from, to, up:p[w+1] > p[u+1] };
        from.edges.push(edge);
        to.edges.push(edge);
        segments.push(edge);
      }
    }
    let wallMm = Infinity;
    const rims = [];
    for (const first of segments) {
      if (first.used) continue;
      const loop = [], points = [];
      let point = first.from, edge = first;
      while (point.edges.length === 2 && !edge.used) {
        loop.push(edge);
        points.push(point);
        edge.used = true;
        point = edge.from === point ? edge.to : edge.from;
        edge = point.edges.find(e => e !== edge);
      }
      if (point !== first.from || points.length < 8) continue;
      const mid = fitCircle(points);
      if (!mid) continue;
      const { from, to, up } = first;
      const inward = (to.x-from.x)*(mid.z-from.z)-(to.z-from.z)*(mid.x-from.x);
      if ((inward > 0) !== (up !== mesh.reversed)) continue;
      const rim = { ...mid, y:from.y, up };
      for (const e of loop) e.rim = rim;
      rims.push(rim);
    }
    const holes = [];
    for (const bottom of rims) {
      if (!bottom.up) continue;
      let top;
      for (const r of rims) {
        if (!r.up && r.y > bottom.y && (!top || r.y < top.y) &&
            distance(r,bottom) < 0.05 && Math.abs(r.radius-bottom.radius) < 0.05) top = r;
      }
      if (!top) continue;
      holes.push({ x:top.x, z:top.z, y:top.y, diameterMm:top.radius+bottom.radius,
        depthMm:top.y-bottom.y, confidence:mesh.volumeCm3 ? "high" : "low" });
      // In-plane material between the bore and another cut or edge.
      for (const e of segments) {
        const a = e.from, b = e.to;
        if (e.rim === bottom || Math.abs(a.y-bottom.y) > 0.001) continue;
        const dx = b.x-a.x, dz = b.z-a.z;
        const t = Math.max(0, Math.min(1, ((bottom.x-a.x)*dx+(bottom.z-a.z)*dz)/(dx*dx+dz*dz)));
        const gap = Math.hypot(a.x+t*dx-bottom.x,a.z+t*dz-bottom.z)-bottom.radius;
        if (gap > 0) wallMm = Math.min(wallMm,gap);
      }
    }
    return { holes, wallMm };
  }

  // Use each candidate diagonal to predict the other two corners.
  // This works for a square at any angle, including multiple patterns
  // sharing the same centre. Require all four bores on one plane.
  function findPatterns(holes, span) {
    const motors = [], stacks = [];
    const screws = holes.filter(h => h.diameterMm <= 5);
    for (let i = 0; i < screws.length; i++) {
      const a = screws[i];
      for (let j = i+1; j < screws.length; j++) {
        const b = screws[j], mid = centre([a,b]);
        const central = Math.hypot(mid.x,mid.z) < span*0.24;
        const sizes = central ? [20,25.5,30.5] : [12,16,19,25];
        const pitch = distance(a,b)/Math.SQRT2;
        const sizeMm = sizes.find(n => Math.abs(n-pitch) <= 0.35);
        if (!sizeMm || Math.abs(a.y-b.y) > 0.1) continue;
        const dx = (b.z-a.z)/2, dz = (a.x-b.x)/2;
        const corner = sign => screws.find(h => Math.abs(h.y-a.y) <= 0.1 &&
          distance(h,{ x:mid.x+sign*dx, z:mid.z+sign*dz }) <= 0.4);
        const group = [a,b,corner(1),corner(-1)];
        if (group.some(h => !h || Math.abs(h.diameterMm-a.diameterMm) > 0.3)) continue;
        const list = central ? stacks : motors;
        if (list.some(m => m.sizeMm === sizeMm && distance(m,mid) < 0.5)) continue;
        list.push({ ...centre(group), y:a.y, sizeMm, pitchMm:(pitch+distance(group[2],group[3])/Math.SQRT2)/2,
          diameterMm:mean(group,"diameterMm"), depthMm:mean(group,"depthMm"),
          confidence:group.every(h => h.confidence === "high") ? "high" : "low" });
      }
    }
    return { motors, stacks };
  }

  function layout(pos, motors, mesh) {
    const pads = [];
    for (const m of motors) {
      if (pads.some(p => distance(m,p) < 1)) continue;
      pads.push({ ...m, angleDeg:(Math.atan2(m.z,m.x)*180/Math.PI+360)%360 });
    }
    pads.sort((a,b) => a.angleDeg-b.angleDeg);
    const n = pads.length;
    if (n >= 3 && n <= 8) {
      const gaps = pads.map((p,i) => (pads[(i+1)%n].angleDeg-p.angleDeg+360)%360);
      const reliable = mesh.volumeCm3 && [3,4,6,8].includes(n) &&
        Math.max(...gaps) < 180 && Math.min(...gaps) > 15 &&
        pads.every(p => p.sizeMm === pads[0].sizeMm);
      return { mounts:pads, count:n, ...MountDetect.spacing(pads), source:"holes",
        confidence:reliable ? "high" : "low" };
    }
    const tips = MountDetect.analyze(pos);
    if (!tips?.wheelbaseMm) return null;
    return { ...tips, source:"tips", confidence:motors.length || !mesh.volumeCm3 ? "low" : tips.confidence };
  }

  // Probe local solid intervals with vertical rays. Separate surfaces
  // (e.g. a top plate) must never count the air gap as arm thickness.
  function sampleThickness(p, layout, size) {
    const samples = [];
    const mounts = layout?.mounts || [];
    for (const m of mounts) {
      for (const [x,z] of [[5,0],[-5,0],[0,5],[0,-5]])
        samples.push({ x:m.x+x, z:m.z+z, hits:[], mount:m });
    }
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++)
      samples.push({ x:x*size.x/11, z:z*size.z/11, hits:[] });
    for (let i = 0; i < p.length; i += 9) {
      const x = p[i], z = p[i+2], u = p[i+3]-x, v = p[i+5]-z, r = p[i+6]-x, s = p[i+8]-z;
      const det = u*s-v*r;
      if (Math.abs(det) < 1e-8) continue;
      const left = Math.min(x,p[i+3],p[i+6]), right = Math.max(x,p[i+3],p[i+6]);
      for (const q of samples) {
        if (q.x < left || q.x > right) continue;
        const a = ((q.x-x)*s-(q.z-z)*r)/det, b = ((q.z-z)*u-(q.x-x)*v)/det;
        if (a >= -1e-7 && b >= -1e-7 && a+b <= 1.0000001)
          q.hits.push(p[i+1]*(1-a-b)+a*p[i+4]+b*p[i+7]);
      }
    }
    let minimum = Infinity;
    const atMount = new Map();
    for (const q of samples) {
      const ys = q.hits.sort((a,b) => a-b).filter((v,i,h) => !i || v-h[i-1] > 0.001);
      if (ys.length%2) continue;
      for (let i = 1; i < ys.length; i += 2) {
        const thickness = ys[i]-ys[i-1];
        minimum = Math.min(minimum, thickness);
        if (q.mount && Math.abs(ys[i]-q.mount.y) < 0.5)
          atMount.set(q.mount,Math.min(atMount.get(q.mount) ?? Infinity,thickness));
      }
    }
    // A large centre cutout can miss all probes. In that case the
    // straight screw bore depth is a lower-confidence local estimate.
    let boreFallback = false;
    for (const m of mounts) {
      if (!atMount.has(m) && m.depthMm) {
        atMount.set(m,m.depthMm);
        boreFallback = true;
      }
    }
    const complete = atMount.size && atMount.size === mounts.length;
    return { minimum, atMount:complete ? Math.min(...atMount.values()) : null, boreFallback };
  }

  // Approximate the skins and perimeters separately. Only the remaining
  // core receives infill. Carbon sheet is solid.
  function frameWeight(mesh, { density, walls = 4, infill = 40, solid = false, scaleG, fallbackG }) {
    if (Number.isFinite(scaleG) && scaleG > 0) return { printG:scaleG, source:"scale" };
    if (!mesh.volumeCm3) return { printG:fallbackG, source:"wheelbase" };
    const mm3 = mesh.volumeCm3*1000;
    const skin = Math.min(1,mesh.skinMm2*0.8/mm3);
    const sides = Math.min(1,(mesh.areaMm2-mesh.skinMm2)*walls*0.4/mm3);
    const core = (1-skin)*(1-sides);
    const fraction = solid ? 1 : 1-core*(1-infill/100);
    return { printG:mesh.volumeCm3*density*fraction, source:solid ? "solid" : "print" };
  }

  function clearance(layout, diameterMm) {
    if (!layout || !Number.isFinite(diameterMm)) return null;
    return { gapMm:layout.nearestMm-diameterMm,
      confidence:layout.source === "holes" ? layout.confidence : "low" };
  }

  // Positions relative to the footprint centre. Unlocated items still
  // contribute to total mass, with zero first moment at that origin.
  function balance(mounts, masses) {
    if (mounts.length < 3) return null;
    const thrust = centre(mounts);
    let x = 0, z = 0, totalG = 0, unplacedG = 0;
    for (const m of masses) {
      if (!(m.g > 0)) continue;
      totalG += m.g;
      if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) unplacedG += m.g;
      else { x += m.x*m.g; z += m.z*m.g; }
    }
    if (!totalG) return null;
    const cg = { x:x/totalG, z:z/totalG };
    // Minimum squared deviation from equal vertical lift subject to
    // force and roll/pitch moment balance. No yaw or motor saturation.
    const arms = mounts.map(m => ({ x:m.x-thrust.x, z:m.z-thrust.z }));
    let xx = 0, zz = 0, xz = 0;
    for (const a of arms) { xx += a.x*a.x; zz += a.z*a.z; xz += a.x*a.z; }
    const det = xx*zz-xz*xz;
    if (det <= 1e-10*xx*zz) return null;
    const dx = cg.x-thrust.x, dz = cg.z-thrust.z;
    const kx = (dx*zz-dz*xz)/det, kz = (dz*xx-dx*xz)/det;
    const imbalancePct = arms.map(a => 100*arms.length*(a.x*kx+a.z*kz));
    return { thrust, cg, offsetMm:distance(cg,thrust), imbalancePct, unplacedG,
      unplaced:unplacedG > 0.001, negativeLoad:imbalancePct.some(v => v < -100) };
  }

  return { parseSTL, unitsFor, measure, inspectMesh, findPatterns, frameWeight, clearance, balance };
});
