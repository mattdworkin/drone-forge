"use strict";
/* Tests for mounts.js — the pure motor-mount detector. Run with:
     node --test mounts.test.js
   Fixtures are synthetic frames with known mount positions: a centre
   body, one arm shaft per motor, and a pad disc at each arm tip. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { analyze } = require("./mounts.js");

function syntheticFrame(motorCount, radiusMm) {
  const pos = [];
  // centre body
  for (let i = 0; i < 400; i++) {
    const a = (i / 400) * Math.PI * 2;
    const r = (18 * (i % 7)) / 7;
    pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
  }
  for (let m = 0; m < motorCount; m++) {
    const a = Math.PI / 4 + (m * 2 * Math.PI) / motorCount;
    const ux = Math.cos(a), uz = Math.sin(a);
    const px = -uz, pz = ux;
    // arm shaft
    for (let r = 15; r <= radiusMm; r += 2)
      for (const off of [-4, -2, 0, 2, 4])
        pos.push(ux * r + px * off, 0, uz * r + pz * off);
    // mount pad disc at the tip
    for (let i = 0; i < 300; i++) {
      const t = (i / 300) * Math.PI * 2;
      const rr = 9 * Math.sqrt((i % 10) / 10);
      pos.push(ux * radiusMm + Math.cos(t) * rr, 1, uz * radiusMm + Math.sin(t) * rr);
    }
  }
  return pos;
}

for (const [motors, radius] of [[3, 100], [4, 112], [6, 150]]) {
  test(`reads a synthetic ${motors}-motor frame with high confidence`, () => {
    const res = analyze(syntheticFrame(motors, radius));
    assert.ok(res, "expected a result");
    assert.equal(res.count, motors);
    assert.equal(res.confidence, "high");
    // wheelbase is twice the centre-to-motor radius (the detector's
    // outer-band centroid sits a few percent inside the pad centre)
    assert.ok(
      Math.abs(res.wheelbaseMm - 2 * radius) <= 0.08 * 2 * radius,
      `wheelbase ${res.wheelbaseMm} mm vs expected ~${2 * radius} mm`
    );
    assert.ok(res.maxPropIn > 0, "expected a positive prop clearance");
    assert.equal(res.mounts.length, motors);
  });
}

test("returns null for too few vertices", () => {
  assert.equal(analyze([]), null);
  assert.equal(analyze(new Array(300).fill(50)), null); // 100 points
});

test("returns null for an implausibly small model", () => {
  // 300 points, all within 10 mm of the centre — not a frame in mm
  const pos = [];
  for (let i = 0; i < 300; i++) {
    const a = (i / 300) * Math.PI * 2;
    pos.push(Math.cos(a) * 10, 0, Math.sin(a) * 10);
  }
  assert.equal(analyze(pos), null);
});
