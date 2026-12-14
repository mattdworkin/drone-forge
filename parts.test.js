"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { CATALOG:db, PRESETS, solveCatalog, solveCatalogMode, catalogBOM, catalogBench, available } = require("./solver.js");
const { verifyParts } = require("./verify-parts.js");

const products = Object.entries(db).filter(([k]) => k !== "drones").flatMap(([,v]) => v);
const mission = { ...PRESETS.freestyle, gps:true };

test("catalog audit covers products, fit dimensions and retail units", t => {
  assert.ok(products.length >= 80);
  assert.equal(new Set(products.map(p => p.name)).size, products.length);
  for (const [group, rows] of Object.entries(db)) {
    t.diagnostic(`${group}: ${rows.length} (${rows.filter(available).length} in stock)`);
    for (const p of rows) {
      assert.ok(p.name && p.maker && p.price > 0 && Number.isFinite(p.price));
      assert.equal(new URL(p.source_url).protocol, "https:");
      assert.equal(new Date(p.verified_date).toISOString().slice(0,10), p.verified_date);
      assert.equal(typeof p.in_stock, "boolean");
    }
  }
  for (const f of db.frames) for (const field of ["cameraBayMm","vtxMountMm","maxStackHeightMm","motorMountMm","stackMm"])
    assert.ok(field in f);
  for (const b of db.batteries) {
    assert.ok(b.connector && b.footprintMm.length === 2 && b.footprintMm.every(x => x > 0));
    assert.ok(Math.abs(b.wh - 3.7*b.cells*b.mah/1000) < 0.001);
  }
  for (const s of db.stacks) assert.ok(s.uarts > 0 && "heightMm" in s);
  for (const p of db.props) assert.ok(p.boreMm > 0 && p.setsPerUnit > 0);
  for (const k of ["cameras","vtx","antennas","gps","receivers","buzzers","hardware","straps","capacitors"])
    assert.ok(db[k].some(available), k);
  for (const system of ["analog","O4","O4 Pro","Walksnail"])
    assert.ok(db.cameras.some(c => c.system === system));
});

test("Nazgul hover anchors stay attached to their specific variants and packs", () => {
  const analog = db.drones.find(p => p.name.includes("analog"));
  const hd = db.drones.find(p => p.name.includes("O4"));
  assert.notEqual(analog.specs_url, hd.specs_url);
  assert.deepEqual([analog.dryG, hd.dryG], [419,436]);
  for (const drone of [analog,hd]) assert.deepEqual([drone.hoverMin, drone.hoverMah], [11.5,1550]);
});

test("every bench series preserves its own measured endpoint and provenance", () => {
  for (const motor of db.motors) {
    assert.ok(motor.shaftMm > 0);
    if (motor.bench_source === null) {
      for (const prop of db.props) assert.equal(catalogBench(motor,prop,6), null);
      continue;
    }
    assert.ok(motor.bench.length > 0);
    for (const series of motor.bench) {
      assert.equal(new URL(series.source_url).protocol, "https:");
      assert.ok(series.prop && series.cells <= motor.maxCells && series.points.length >= 2);
      let previous = 0;
      for (const row of series.points) {
        assert.ok(row.throttle > previous && row.currentA > 0 && row.thrustG > 0 && row.volts > 0);
        previous = row.throttle;
      }
      const full = series.points.at(-1);
      assert.equal(full.throttle,100);
      assert.equal(full.thrustG/1000,series.thrustKgf);
      assert.equal(full.currentA,series.peakA);
    }
  }
});

test("same diameter does not transfer current or thrust between props", () => {
  const m = db.motors.find(m => m.kv === 1855);
  const gf = db.props.find(p => p.benchCode === "GF51466");
  const j40 = db.props.find(p => p.benchCode === "5140");
  const reading = p => {
    const r = catalogBench(m,p,6);
    return [r.peakA, r.thrustKgf];
  };
  assert.deepEqual(reading(gf),[35.08,1.685]);
  assert.deepEqual(reading(j40),[35.53,1.436]);
  assert.equal(catalogBench(m, gf, 4), null);
  assert.equal(catalogBench(m, { ...gf, boreMm:1.5 }, 6), null);
  assert.equal(catalogBench(m, db.props.find(p => p.name.startsWith("HQProp BMS")), 6), null);
  assert.equal(catalogBench({ ...m, bench_source:null }, gf, 6), null);
  const one = { ...m.bench[0], points:[m.bench[0].points.at(-1)] };
  assert.equal(catalogBench({ ...m, bench:[one] }, gf, 6), null);
});

test("preset coverage counts eligible stacks separately from meeting both targets", t => {
  for (const [name, input] of Object.entries(PRESETS)) {
    const { best, evaluated, onTarget, byDiameter } = solveCatalog(input);
    t.diagnostic(`${name}: ${evaluated} eligible, ${onTarget} on target, by diameter ${JSON.stringify(byDiameter)}`);
    assert.ok(best && evaluated > 0);
    assert.equal(evaluated,Object.values(byDiameter).reduce((a,b)=>a+b,0));
    if (input.propClass === 5) {
      assert.ok(byDiameter[5] > 0 && byDiameter[5.1] > 0);
      assert.ok(best.cfg.dIn >= 5 && best.cfg.dIn < 6);
    }
    if (input.propClass === 7 || input.propClass === 3.5) assert.equal(best.cfg.dIn,input.propClass);
    const { S, bench, B } = best.combo;
    assert.equal(best.bat.discharge.totalPeakA, 4*bench.peakA);
    assert.ok(4*bench.peakA <= B.cRate * 0.55 * B.mah/1000);
    assert.ok(S.escA >= bench.peakA*1.2);
    assert.equal(best.meetsSpeed && best.meetsTime, onTarget > 0);
  }
  assert.ok(solveCatalog({ ...mission, propClass:4 }).byDiameter[4] > 0);
});

test("catalog BOM has only dated stock rows at quote × quantity, including with a custom frame", () => {
  for (const frame of [null, { n:4, wbMm:235, maxPropIn:5.3, printG:112 }]) {
    const result = solveCatalogMode({ ...mission, video:"analog", frame });
    const { lines, combo } = result.catalog;
    const selected = new Set(lines.map(l => l.part));
    assert.equal(selected.has("Airframe"), !frame);
    for (const category of ["Motors","Flight stack","Propellers","Battery","FPV camera","Video transmitter",
      "Antenna","Receiver","GPS","Buzzer","Mounting hardware","Straps · spares","Power lead + capacitor"])
      assert.ok(selected.has(category),category);
    assert.equal(selected.has("Payload"),false);
    for (const l of lines) {
      assert.ok(products.includes(l.product) && available(l.product));
      assert.equal(l.unit,l.product.price);
      assert.equal(l.total,l.product.price*l.qty);
    }
    assert.equal(lines.find(l => l.part === "Power lead + capacitor").product.connector,combo.B.connector);
    assert.equal(lines.find(l => l.part === "Antenna").product.connector,
      lines.find(l => l.part === "Video transmitter").product.connector);
    assert.equal(result.electrical.peakA,combo.bench.peakA);
    for (const changes of [{price:null},{source_url:null},{verified_date:null},{stale:true},{in_stock:false}])
      assert.equal(catalogBOM({ ...combo, M:{ ...combo.M, ...changes } },{ ...mission, frame }),null);
    assert.equal(catalogBOM({ ...combo, S:{ ...combo.S, uarts:2 } },{ ...mission, frame }),null);
  }
});

test("an air unit replaces the analog chain, disabled options add no lines", () => {
  for (const video of ["O4 Pro","Walksnail"]) {
    const { lines } = solveCatalogMode({ ...mission, video }).catalog;
    assert.equal(lines.find(l => l.part === "FPV air unit").product.system,video);
    assert.ok(!lines.some(l => ["Antenna","Video transmitter","FPV camera"].includes(l.part)));
  }
  assert.equal(solveCatalogMode({ ...mission, video:"O4" }),null);
  const { lines } = solveCatalogMode({ ...mission, fpv:false, gps:false }).catalog;
  assert.ok(!lines.some(l => /GPS|FPV|Antenna|transmitter/.test(l.part)));
});

test("link audit deduplicates requests and distinguishes stale, dead and blocked sources", async () => {
  const example = db.cameras[0];
  const fixture = { products:[example, { ...example, verified_date:"2026-10-01" },
    { ...example, source_url:"https://example.org/dead" }, { ...example, source_url:"https://example.org/blocked" }] };
  let requests = 0;
  const { issues } = await verifyParts(fixture, { now:Date.parse("2026-12-14"), request:async url => {
    requests++;
    return new Response("",{status:url.endsWith("dead") ? 404 : url.endsWith("blocked") ? 403 : 200});
  } });
  assert.equal(requests,3);
  assert.deepEqual(issues.map(i=>i.split(" ")[0]),["DEAD","STALE","UNCHECKED"]);
});
