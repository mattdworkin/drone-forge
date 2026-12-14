"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseSTL, unitsFor, measure, inspectMesh, frameWeight, clearance, balance } = require("./stl-measure.js");
const { solve, solveCatalogMode, PRESETS } = require("./solver.js");

function near(value, expected, tolerance = 1e-5) {
  assert.ok(Number.isFinite(value) && Math.abs(value-expected) < tolerance, value+" vs "+expected);
}

function cube(side) {
  const corners = Array.from({length:8}, (_,i) => [i&1,(i>>1)&1,(i>>2)&1].map(x => x*side));
  return [[0,1,5,4],[2,6,7,3],[0,2,3,1],[4,5,7,6],[0,4,6,2],[1,3,7,5]]
    .flatMap(([a,b,c,d]) => [a,b,c,a,c,d].flatMap(i => corners[i]));
}

function reverse(p) {
  return p.map((v,i) => p[i%9 < 3 ? i+3 : i%9 < 6 ? i-3 : i]);
}

function binary(p) {
  const buf = new ArrayBuffer(84+p.length/9*50);
  const dv = new DataView(buf);
  dv.setUint32(80,p.length/9,true);
  p.forEach((v,i) => dv.setFloat32(96+Math.floor(i/9)*50+i%9*4,v,true));
  return buf;
}

// Four adjoining square cells. Triangulate the annulus in each cell
// and omit their common walls to make a closed, drilled plate.
function pad(x,z,pitch,angle = 0,diameter = 3.2,thickness = 4) {
  const pos = [], h = pitch/2;
  const quad = (a,b,c,d) => pos.push(...a,...b,...c,...a,...c,...d);
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    function point(i,y,outer) {
      const t = Math.PI*i/8, u = Math.cos(t), v = Math.sin(t);
      const radius = outer ? h/Math.max(Math.abs(u),Math.abs(v)) : diameter/2;
      const a = sx*h+radius*u, b = sz*h+radius*v;
      return [x+a*Math.cos(angle)-b*Math.sin(angle),y,z+a*Math.sin(angle)+b*Math.cos(angle)];
    }
    for (let i = 0; i < 16; i++) {
      const a = point(i,0,false), b = point(i+1,0,false), c = point(i,0,true), d = point(i+1,0,true);
      const above = ([u,,v]) => [u,thickness,v];
      quad(a,c,d,b);
      quad(above(a),above(b),above(d),above(c));
      quad(a,b,above(b),above(a));
      const mid = Math.PI*(i+0.5)/8;
      if (Math.max(sx*Math.cos(mid),sz*Math.sin(mid)) > Math.SQRT1_2) quad(d,c,above(c),above(d));
    }
  }
  return pos;
}

const deadcat = [[-100,-60],[100,-60],[55,80],[-55,80]];
function frame(motor,stack) {
  return [...deadcat.flatMap(([x,z]) => pad(x,z,motor,0.37)), ...pad(0,10,stack,0,2.4,6)];
}

test("binary and ASCII cube, globally reversed winding, volume and centroid", () => {
  const p = cube(10);
  const ascii = "solid\n"+p.map((v,i) => (i%9 ? "" : "facet\n")+(i%3 ? " " : "\nvertex ")+v+(i%9 === 8 ? "\nendfacet\n" : "")).join("");
  for (const buf of [binary(p),new TextEncoder().encode(ascii).buffer,binary(reverse(p))]) {
    const m = measure(parseSTL(buf),"mm");
    assert.equal(m.mesh.watertight,true);
    assert.equal(m.mesh.consistent,true);
    near(m.mesh.volumeCm3,1);
    near(m.mesh.areaMm2,600);
    near(m.mesh.centroid.x,0);
    near(m.minWallMm,10);
  }
  assert.equal(inspectMesh(reverse(p)).reversed,true);
  assert.throws(() => parseSTL(binary(p).slice(0,-12)));
});

test("leaks, backward faces, mixed shell orientations and duplicate faces invalidate volume", () => {
  const p = cube(20);
  for (const broken of [p.slice(9),[...reverse(p.slice(0,9)),...p.slice(9)],
    [...p,...reverse(p).map(v => v+30)],[...p,...p.slice(0,9)]]) {
    const mesh = inspectMesh(broken);
    assert.equal(mesh.volumeCm3,null);
    assert.equal(mesh.centroid,null);
    assert.equal(frameWeight(mesh,{ fallbackG:82 }).printG,82);
    assert.equal(frameWeight(mesh,{ scaleG:91 }).printG,91);
  }
  assert.equal(inspectMesh(p.slice(9)).openEdges,3);
  assert.equal(inspectMesh([...reverse(p.slice(0,9)),...p.slice(9)]).flipped,3);
});

test("units use longest bounding dimension, pause on ambiguity and rescale all three axes", () => {
  assert.equal(unitsFor(210).suggested,"mm");
  assert.equal(unitsFor(28).suggested,"cm");
  assert.equal(unitsFor(8).suggested,"inch");
  assert.equal(unitsFor(501,"mm").outside,true);
  assert.deepEqual(unitsFor(12).candidates,["cm","inch"]);
  assert.equal(measure(cube(12)).units.unit,null);
  near(measure(cube(12),"cm").mesh.volumeCm3,1728);
  near(measure(cube(8)).sizeMm.x,203.2);
});

for (const [motor,stack] of [[12,20],[16,25.5],[19,30.5],[25,20]]) {
  test("drilled deadcat plates with rotated "+motor+" mm motor squares and "+stack+" mm stack", () => {
    const m = measure(parseSTL(binary(frame(motor,stack))));
    assert.equal(m.mesh.watertight,true);
    assert.equal(m.holes.length,20);
    assert.equal(m.motors.length,4);
    for (const p of m.motors) {
      assert.equal(p.sizeMm,motor);
      near(p.pitchMm,motor);
      near(p.diameterMm,3.2);
    }
    assert.deepEqual(m.stacks.map(p => p.sizeMm),[stack]);
    near(m.stacks[0].diameterMm,2.4);
    near(m.armThicknessMm,4);
    near(m.minWallMm,4);
    assert.equal(m.mounts.confidence,"high");
    assert.equal(m.mounts.wheelbaseMm,Math.round(Math.hypot(155,140)));
    near(m.mounts.nearestMm,110);
    near(clearance(m.mounts,101.6).gapMm,8.4);
    assert.ok(clearance(m.mounts,127).gapMm < 0);
  });
}

test("minimum wall includes the material between a hole and the pad edge", () => {
  near(measure(pad(0,0,6,0,4),"mm").minWallMm,1);
});

test("CG and minimum-deviation lift balance moments, including unplaced mass", () => {
  const mounts = [[-50,-50],[50,-50],[50,50],[-50,50]].map(([x,z]) => ({x,z}));
  const centred = balance(mounts,[{g:300,x:0,z:0}]);
  near(centred.offsetMm,0);
  assert.equal(centred.unplaced,false);
  const b = balance(mounts,[{g:200,x:0,z:20},{g:100,x:0,z:-10},{g:100}]);
  near(b.offsetMm,7.5);
  assert.equal(b.unplacedG,100);
  assert.equal(b.unplaced,true);
  b.imbalancePct.forEach((v,i) => near(v,i<2 ? -15 : 15));
  const asym = balance(deadcat.map(([x,z]) => ({x,z})),[{g:1,x:10,z:0}]);
  near(asym.thrust.z,10);
  for (const axis of [0,1]) near(deadcat.reduce((s,m,i) => s+m[axis]*(1+asym.imbalancePct[i]/100)/4,0),axis ? 0 : 10);
  assert.equal(balance(mounts,[{g:1,x:120,z:0}]).negativeLoad,true);
});

test("walls and infill change estimated weight, scale replaces it in both solver modes", () => {
  const mesh = inspectMesh(cube(50));
  const weight = options => frameWeight(mesh,{ density:1.2, ...options }).printG;
  assert.ok(weight({walls:4}) > weight({walls:2}));
  assert.ok(weight({infill:60}) > weight({infill:10}));
  near(weight({solid:true}),150);
  near(weight({infill:100}),150);
  near(weight({scaleG:0}),weight({}));
  for (const solver of [solve, solveCatalogMode]) {
    const dry = scaleG => {
      const frame = { n:4, wbMm:235, maxPropIn:5.3, printG:weight({scaleG}) };
      near(frame.printG,scaleG);
      const d = solver({...PRESETS.freestyle,frame});
      return { grams:(d.bat.auwKg-d.bat.battKg)*1000, prop:d.cfg.dIn, motor:d.catalog?.combo.M };
    };
    const a = dry(106), b = dry(106.5);
    assert.equal(a.prop,b.prop);
    assert.equal(a.motor,b.motor);
    near(b.grams-a.grams,0.5);
  }
});

test("Z-up inch export with all normals reversed keeps hole centres and volume", () => {
  const p = frame(16,25.5);
  const zUp = reverse(p).map((v,i,a) => (i%3 === 0 ? v : i%3 === 1 ? -a[i+1] : a[i-1])/25.4);
  const a = measure(p), b = measure(parseSTL(binary(zUp)),"inch");
  assert.equal(b.mesh.reversed,true);
  assert.equal(b.motors.length,4);
  near(b.mesh.volumeCm3,a.mesh.volumeCm3,1e-4);
  near(b.mounts.nearestMm,a.mounts.nearestMm);
  near(b.armThicknessMm,4);
});

test("rectangular frame, multiple simultaneous stack patterns and a missing corner", () => {
  const corners = [[-100,-50],[100,-50],[-100,50],[100,50]];
  const p = corners.flatMap(([x,z]) => pad(x,z,16));
  const a = measure(p);
  assert.equal(a.mounts.wheelbaseMm,224);
  near(a.mounts.nearestMm,100);
  const holes = [20,25.5,30.5].flatMap(size => measure(pad(0,0,size),"mm").holes);
  const {findPatterns} = require("./stl-measure.js");
  const {stacks} = findPatterns(holes,230);
  assert.deepEqual(stacks.map(s => s.sizeMm).sort((x,y) => x-y),[20,25.5,30.5]);
  assert.equal(findPatterns(holes.slice(0,3),230).stacks.length,0);
});

test("leaky drilled frame still measures spacing but downgrades confidence", () => {
  const m = measure(frame(19,30.5).slice(9));
  assert.equal(m.mesh.volumeCm3,null);
  assert.equal(m.mounts.confidence,"low");
  assert.equal(m.confidence.thickness,"low");
  assert.equal(m.confidence.holes,"low");
  near(clearance(m.mounts,100).gapMm,10);
});

test("bore fits tolerate uneven tessellation and report actual spacing near nominal", () => {
  const p = frame(16.2,25.5);
  const m = measure(p);
  assert.equal(m.motors[0].sizeMm,16);
  near(m.motors[0].pitchMm,16.2);
  // Move the first vertex of one cylinder along its rim at both heights.
  const h = m.holes[0];
  const q = m.pos.slice();
  const angle = Math.atan2(q[2]-h.z,q[0]-h.x)+0.25;
  for (let i = 0; i < q.length; i+=3) {
    if (q[i] !== m.pos[0] || q[i+2] !== m.pos[2]) continue;
    q[i] = h.x+1.6*Math.cos(angle);
    q[i+2] = h.z+1.6*Math.sin(angle);
  }
  const changed = measure(q);
  assert.equal(changed.holes.length,20);
  near(changed.motors[0].pitchMm,16.2);
});
