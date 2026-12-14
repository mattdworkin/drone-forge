"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { CATALOG, CELL_TIERS, hoverW, flightTimes, benchThrust, discharge, escFits,
  sizeBattery, fullDesign, catalogDesign, solveCatalogMode, solve } = require("./solver.js");

const mission = { topSpeed:120, flightTime:6, payload:0, style:"freestyle", body:"open", fpv:true, gps:false };
function part(group, prefix) {
  const rows = CATALOG[group].filter(p => p.name.startsWith(prefix));
  assert.equal(rows.length, 1, prefix);
  return rows[0];
}
const apex = part("frames", "ImpulseRC Apex");
const xing = part("motors", "iFlight XING2 2207");
const hq = part("props", "HQProp BMS");
const tattu = part("batteries", "Tattu R-Line V5 1480");
const cineMotor = part("motors", "T-Motor F2203.5");
const emax = part("motors", "EMAX ECO II 2807");

function near(actual, expected, tolerance = 1e-8) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${actual} expected within ${tolerance} of ${expected}`);
}

test("browser globals and CommonJS run the same solver without a DOM", () => {
  const browser = vm.createContext({});
  for (const file of ["parts.js", "solver.js"]) {
    vm.runInContext(fs.readFileSync(require.resolve("./" + file), "utf8"), browser);
  }
  assert.equal(browser.DroneSolver.CATALOG, browser.PARTS_DB);
  near(browser.DroneSolver.solve(mission).bat.wh, solve(mission).bat.wh);
  near(browser.DroneSolver.solveCatalogMode(mission).cfg.vmax, solveCatalogMode(mission).cfg.vmax);
});

test("150C is a label, never unconditional coverage", () => {
  const overloaded = catalogDesign(apex, emax, hq, part("batteries", "Tattu R-Line V5 1300"), mission);
  const rating = overloaded.bat.discharge;
  assert.ok(rating.reqC > 150 && rating.reqC < 160);
  assert.equal(rating.withinLabel, false);
  assert.equal(rating.covered, false);
  const naz = catalogDesign(apex, xing, hq, tattu, mission).bat.discharge;
  near(naz.reqC, 4 * xing.peakA / 1.48); // label Ah, no conversion of rounded Wh
  assert.equal(naz.withinLabel, true);
  assert.equal(naz.covered, false);
  assert.equal(discharge(82.5, 1, 150).covered, true);
  assert.equal(discharge(82.51, 1, 150).covered, false);
  assert.equal(discharge(60, 1, 95).covered, false);
  assert.equal(discharge(60, 1, undefined).covered, false);
});

test("generative matches are rechecked at actual pack capacity, mass and rating", () => {
  const matched = sizeBattery(0.4, 4, 5, 6, 28, mission);
  assert.equal(matched.pack, tattu);
  near(matched.auwKg, 0.637);
  assert.equal(matched.wh, tattu.wh);
  assert.equal(matched.discharge.covered, true);
  near(matched.discharge.reqC, 112 / 1.48);
  const overload = sizeBattery(0.4, 4, 5, 6, 60, mission);
  assert.equal(overload.closed, false);
  assert.equal(overload.pack, undefined);
  assert.equal(overload.discharge.covered, false);
  assert.equal(overload.discharge.withinLabel, true);
  const aboveLabel = sizeBattery(0.4, 4, 5, 6, 105, mission);
  assert.ok(aboveLabel.discharge.reqC > 150);
  assert.equal(aboveLabel.discharge.withinLabel, false);
  assert.equal(aboveLabel.discharge.covered, false);
});

test("ESC continuous rating includes 20% headroom in both searches", () => {
  assert.ok(escFits(25, 30));
  assert.ok(!escFits(25.01, 30));
  assert.ok(!escFits(emax.peakA, 55));
  const generated = fullDesign(4, 7.5, 1, mission);
  assert.ok(generated.electrical.minEscA > 55);
  assert.ok(generated.electrical.stack.escA >= generated.electrical.minEscA);
  assert.equal(fullDesign(4, 12, 1, mission).electrical.stack, null);
  const result = solveCatalogMode(mission);
  const { S, B } = result.catalog.combo;
  assert.ok(1.2 * result.electrical.peakA <= S.escA);
  assert.equal(result.electrical.stack, S);
  assert.ok(result.bat.discharge.reqC <= B.cRate * 0.55);
  assert.ok(result.cfg.thrustSource);
});

test("the catalog search rejects a failing stack or pack even when every other check passes", () => {
  // Isolate one motor/prop pairing so no other build can mask a failed gate.
  const stack = part("stacks", "SpeedyBee F405 Mini");
  const motor = part("motors", "GEPRC SPEEDX2 1804 2450");
  const db = { ...CATALOG,
    frames:[part("frames", "Flywoo Explorer")], motors:[motor],
    props:[part("props", "Gemfan Hurricane 4023")], batteries:[tattu], stacks:[stack]
  };
  const browser = vm.createContext({ PARTS_DB:db });
  vm.runInContext(fs.readFileSync(require.resolve("./solver.js"), "utf8"), browser);
  const search = () => browser.DroneSolver.solveCatalogMode(mission);
  assert.ok(search());
  const peak = search().electrical.peakA;
  db.stacks = [part("stacks", "iFlight BLITZ Mini")]; // correct holes, too wide
  assert.equal(search(), null);
  db.stacks = [{ ...stack, heightMm:20 }];
  assert.equal(search(), null);
  // Simulate a continuous limit exactly equal to peak. It lacks the margin.
  db.stacks = [{ ...stack, escA:peak }];
  assert.equal(search(), null);
  db.stacks = [stack];
  db.batteries = [{ ...tattu, cRate:90 }];
  assert.equal(search(), null);
});

test("momentum power uses total area, mass to 3/2, efficiency and fixed auxiliaries", () => {
  const area = 4 * Math.PI * (5 * 0.0254 / 2) ** 2;
  const ideal = 9.81 ** 1.5 / Math.sqrt(2 * 1.225 * area);
  const shaftAndDrive = hoverW(1, 4, 5, 0);
  near(shaftAndDrive, ideal / (0.60 * 0.75));
  near(hoverW(1, 4, 5, 12), shaftAndDrive + 12);
  near(hoverW(2, 4, 5, 0), shaftAndDrive * 2 ** 1.5);
  near(hoverW(1, 4, 10, 0), shaftAndDrive / 2);
  near(hoverW(1, 8, 5, 0), shaftAndDrive / Math.sqrt(2));
  near(hoverW(1, 16, 5), hoverW(1, 8, 5)); // coaxial
});

test("each flight profile reports its own range and energy budget", () => {
  const bat = { auwKg:0.7, wh:32.9 };
  const profiles = flightTimes(bat, 4, 5, mission);
  assert.ok(profiles.hover.estimate > profiles.cruise.estimate);
  assert.ok(profiles.cruise.estimate > profiles.aggressive.estimate);
  for (const profile of Object.values(profiles)) {
    assert.ok(profile.min < profile.estimate && profile.estimate < profile.max);
    near(profile.estimate * profile.watts / 60, bat.wh * 0.75);
  }
});

test("single bench points cannot supply a diameter curve or a different cell count", () => {
  assert.equal(benchThrust(xing, 5.1, 6).thrustKgf, xing.thrustKgf);
  assert.equal(benchThrust(xing, 5.1, 4), null);
  assert.equal(benchThrust(xing, 5, 6), null);
  assert.equal(benchThrust(cineMotor, 3.5, 6), null);
  assert.equal(benchThrust(emax,7,6).thrustKgf, 2.64);
  assert.equal(solveCatalogMode({ ...mission, frame:{ n:4, wbMm:142, printG:100, maxPropIn:3 } }), null);
});

test("interpolation is local, voltage-specific and bounds extrapolation", () => {
  // Arithmetic fixture for the fixed-build diameter model.
  const curve = { bench:[
    { cells:6, dIn:6, thrustKgf:4 }, { cells:6, dIn:4, thrustKgf:1 },
    { cells:4, dIn:5.5, thrustKgf:1 }, { cells:6, dIn:5, thrustKgf:2 }
  ] };
  near(benchThrust(curve, 5.5, 6).thrustKgf, 3);
  assert.match(benchThrust(curve, 5.5, 6).source, /interpolation/);
  near(benchThrust(curve, 3.9, 6).thrustKgf, 0.9);
  assert.match(benchThrust(curve, 6.1, 6).source, /extrapolation/);
  assert.equal(benchThrust(curve, 6.3, 6), null);
  assert.equal(benchThrust(curve, 3, 6), null);
  assert.equal(benchThrust(curve, 5, 4), null);
});

test("loaded voltage and prop slip drive speed, with a range for unknown slip", () => {
  const { cfg } = catalogDesign(apex, xing, hq, tattu, mission);
  assert.ok(cfg.loadedVolts < 4.2);
  near(cfg.rpm, xing.kv * tattu.cells * cfg.loadedVolts * 0.82);
  assert.ok(cfg.speedRange[0] < cfg.vmax && cfg.vmax < cfg.speedRange[1]);
  const { cfg:known } = catalogDesign(apex, xing, { ...hq, slip:cfg.slip[0] }, tattu, mission);
  assert.deepEqual(known.speedRange, [cfg.speedRange[1], cfg.speedRange[1]]);
});

test("generated pack energy stays consistent with mass, even at the feasibility limit", () => {
  assert.deepEqual(CELL_TIERS.map(t => [t.id, t.whkg]), [["lipo",140], ["liion",210]]);
  const sized = sizeBattery(0.8, 4, 7, 8, 26, { ...mission, flightTime:1 });
  assert.ok(sized.closed);
  near(sized.wh, 26 * 4 / (sized.tier.cRate * 0.55) * 8 * 3.7, 1e-6);
  near(sized.wh, sized.battKg * sized.whkg);
  const result = solve({ ...mission, flightTime:240 });
  assert.equal(result.bat.closed, false);
  assert.equal(result.level, 3);
  near(result.bat.frac, 0.52);
  near(result.bat.wh, result.bat.battKg * result.bat.whkg);
  assert.ok(result.flight.cruise.max < 240);
});

// Same fixed combinations and mission flags as src/VALIDATION.md.
// These measure hover or cruise even when a full-throttle rating is absent.
const anchors = [
  { name:"Nazgul analog", parts:[apex, xing, hq, tattu], inputs:{ topSpeed:190 },
    grams:656, profile:"hover", minutes:11.5, tolerance:0.15, vmax:156.6 },
  { name:"CineLog35", parts:[part("frames","GEPRC GEP-CL35"), cineMotor,
      part("props","HQProp T3.5"), part("batteries","CNHL Black")],
    inputs:{body:"ducted"}, grams:491, profile:"cruise", minutes:(7 + 8.5) / 2, tolerance:0.25 },
  { name:"Chimera7", parts:[{ wb:327, massG:271 } /* original HD fixture, not the newer O4 frame */, emax, part("props","HQProp DP 7"),
      { cells:6, chemistry:"liion", mah:8000, wh:177.6, massG:1621 - 725 }],
    inputs:{ topSpeed:140, style:"longrange", gps:true },
    grams:1621, profile:"hover", minutes:30, tolerance:0.15, vmax:84.6 }
];
for (const a of anchors) {
  test(`${a.name} fixed-build AUW and ${a.profile} time`, t => {
    const { cfg, bat, flight } = catalogDesign(...a.parts, { ...mission, ...a.inputs });
    const grams = bat.auwKg * 1000, minutes = flight[a.profile].estimate;
    t.diagnostic(`${grams.toFixed(1)} g, ${minutes.toFixed(3)} min`);
    if (a.vmax) near(cfg.vmax, a.vmax);
    else assert.equal(cfg.vmax, null);
    near(grams, a.grams, a.grams * 0.04);
    near(minutes, a.minutes, a.minutes * a.tolerance);
  });
}
