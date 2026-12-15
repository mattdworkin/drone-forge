"use strict";
/* P0-5: supported envelope, sane defaults and default UI mode. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ENVELOPE, MIN_TW, MAX_DISK_LOADING, checkEnvelope, designFor } = require("./solver.js");

const read = f => fs.readFileSync(path.join(__dirname, f), "utf8");
const base = { topSpeed:150, flightTime:6, payload:0, style:"freestyle", body:"open", fpv:true, gps:false };

test("envelope limits are the P0-5 numbers", () => {
  assert.deepEqual(ENVELOPE, { minPropIn:2.5, maxPropIn:10, maxCells:8, maxMotors:8,
    maxPayloadG:2000, maxFlightMin:60, maxSpeedKmh:350 });
});

test("each input limit is inclusive and named in plain language when crossed", () => {
  assert.deepEqual(checkEnvelope({ ...base, topSpeed:350, flightTime:60, payload:2000 }), []);
  const cases = [
    [{ topSpeed:351 }, "speed", /Top speed 351 km\/h is above the 350 km\/h limit/],
    [{ flightTime:61 }, "flight time", /Flight time 61 min is above the 60 min limit/],
    [{ payload:2001 }, "payload", /Payload 2\.001 kg is above the 2 kg limit/],
    [{ frame:{ n:12, maxPropIn:5 } }, "motors", /12 motors; DroneForge supports up to 8/],
    [{ frame:{ n:4, maxPropIn:2 } }, "prop size", /fits only 2\.0″ props; DroneForge supports 2\.5″ to 10″/],
  ];
  for (const [over, limit, text] of cases){
    const v = checkEnvelope({ ...base, ...over });
    assert.equal(v.length, 1);
    assert.equal(v[0].limit, limit);
    assert.match(v[0].message, text);
  }
});

test("outside the envelope there is no design in catalog or default Explorer", () => {
  for (const partsMode of ["catalog", "generative"]){
    const r = designFor({ ...base, topSpeed:500, partsMode });
    assert.ok(r.outside, partsMode);
    assert.equal(r.cfg, undefined);
    assert.equal(r.outside[0].limit, "speed");
  }
  // the what-if toggle only opens Explorer, never catalog
  assert.ok(designFor({ ...base, topSpeed:500, partsMode:"catalog", whatIf:true }).outside);
  const sketch = designFor({ ...base, topSpeed:500, partsMode:"generative", whatIf:true });
  assert.ok(sketch.cfg);
  assert.match(sketch.label, /^WHAT-IF · /);
});

test("default Explorer search stays inside 2.5-10\" props, <=8S and <=8 motors", () => {
  for (const topSpeed of [40, 150, 250, 350]) for (const flightTime of [3, 20, 60])
    for (const payload of [0, 500, 2000]) for (const style of ["race", "longrange"]){
      const d = designFor({ ...base, topSpeed, flightTime, payload, style, partsMode:"generative" });
      const c = d.cfg, tag = `${topSpeed}/${flightTime}/${payload}/${style}`;
      assert.ok(c.dIn >= ENVELOPE.minPropIn && c.dIn <= ENVELOPE.maxPropIn, `${tag} prop ${c.dIn}`);
      assert.ok(c.cells <= ENVELOPE.maxCells, `${tag} ${c.cells}S`);
      assert.ok(c.n <= ENVELOPE.maxMotors, `${tag} ${c.n} motors`);
      assert.ok(!(c.dIn < 5 && c.cells > 6), `${tag} ${c.dIn}" at ${c.cells}S`);
      assert.match(d.label, /^WHAT-IF · /);
      // anything the verdict calls "targets met" clears the sane floors
      if (d.level <= 1){
        assert.ok(c.vmax >= topSpeed, tag);
        assert.ok(c.tw >= MIN_TW, `${tag} T/W ${c.tw}`);
        assert.ok(c.diskLoading <= MAX_DISK_LOADING, `${tag} disk loading ${c.diskLoading}`);
        assert.ok(d.bat.frac <= 0.52 + 1e-9, tag);
      }
    }
});

test("lightest-design exploit: 140 km/h + 30 min never returns a tiny 8S 'targets met' build", () => {
  for (const style of ["freestyle", "race", "longrange", "speed"]) for (const body of ["open", "bullet", "ducted"])
    for (const fpv of [true, false]) for (const gps of [true, false]){
      const d = designFor({ topSpeed:140, flightTime:30, payload:0, style, body, fpv, gps, partsMode:"generative" });
      const c = d.cfg;
      assert.ok(!(c.dIn < 5 && c.cells === 8), `${style}/${body}: ${c.dIn}" ${c.cells}S`);
      if (d.bat.auwKg < 0.6) assert.equal(d.level, 3, `${style}/${body}: ${Math.round(d.bat.auwKg * 1000)} g presented as ${d.label}`);
    }
});

test("what-if designs past the envelope say which limit they cross", () => {
  const d = designFor({ ...base, topSpeed:60, flightTime:5, payload:2000, partsMode:"generative", whatIf:true });
  assert.ok(d.cfg.dIn > 10, "this what-if needs props past the 10\" cap");
  assert.match(d.binding, /^Outside the supported envelope — Design crosses: \d+\.\d″ props\./);
  // the same mission without the toggle stays at the cap
  assert.ok(designFor({ ...base, topSpeed:60, flightTime:5, payload:2000, partsMode:"generative" }).cfg.dIn <= 10);
});

test("UI defaults to real parts; generative is labelled Explorer (what-if); toggle off", () => {
  const html = read("index.html");
  const select = /<select id="partsMode"[^>]*>([\s\S]*?)<\/select>/.exec(html)[1];
  assert.match(select, /<option value="catalog" selected>/);
  assert.doesNotMatch(select, /value="generative" selected/);
  assert.match(html, /data-parts="catalog" class="choice sel"/);
  assert.match(html, /data-parts="generative" class="choice"><b>Explorer \(what-if\)<\/b>/);
  assert.match(html, /<input type="checkbox" id="whatIf">/);  // unchecked
  assert.doesNotMatch(html, /<div id="catalogFields" hidden>/);
  // sliders span the envelope
  assert.match(html, /id="topSpeed" min="20" max="350"/);
  assert.match(html, /id="flightTime" min="1" max="60"/);
  assert.match(html, /id="payload" min="0" max="2000"/);
  assert.doesNotMatch(html, /no cap<\/span>/);
});

test("no fake forging delay between Workshop and The Machine", () => {
  const flow = read("flow.js"), html = read("index.html");
  assert.doesNotMatch(flow, /setTimeout|setInterval|FORGE_WORDS|1250/);
  assert.doesNotMatch(html, /id="forgeFx"/);
});

test("the physics note only claims what the solver does", () => {
  const html = read("index.html");
  const note = /<p class="note">Sizing uses ([\s\S]*?)<\/p>/.exec(html)[1];
  assert.match(note, /disc area/);
  assert.match(note, new RegExp(`T/W ≥ ${MIN_TW}`));
  assert.match(note, new RegExp(`disk loading ≤ ${MAX_DISK_LOADING} kg/m²`));
  const d = designFor({ ...base, partsMode:"generative" });
  assert.ok(Number.isFinite(d.cfg.diskLoading));
});

test("asset versions are bumped and the frame geometry ships before app.js", () => {
  const html = read("index.html"), app = read("app.js");
  assert.match(html, /solver\.js\?v=5[\s\S]*frame-geometry\.js\?v=2[\s\S]*share-link\.js\?v=1[\s\S]*app\.js\?v=18[\s\S]*flow\.js\?v=7/);
  assert.match(html, /styles\.css\?v=11/);
  assert.match(app, /step-export\.js\?v=3/);
});

test("fallback candidate failing T/W or disk floors is never 'targets met' (6.3 review M3)", () => {
  const { PRESETS } = require("./solver.js");
  const d = designFor({ ...PRESETS.freestyle, partsMode:"generative", topSpeed:1, flightTime:1,
    payload:500, frame:{ n:4, maxPropIn:3, wbMm:120, printG:100 } });
  assert.ok(d.cfg.tw < MIN_TW || d.cfg.diskLoading > MAX_DISK_LOADING, "repro still exercises the floors");
  assert.equal(d.level, 3);
  assert.doesNotMatch(d.label, /targets met/);
  assert.match(d.binding, /floor|ceiling/);
});

test("what-if override still names the exceeded mission limits (6.3 review M4)", () => {
  const { PRESETS } = require("./solver.js");
  const d = designFor({ ...PRESETS.freestyle, partsMode:"generative", whatIf:true, topSpeed:351,
    payload:0, frame:{ n:4, maxPropIn:4, wbMm:180, printG:70 } });
  assert.match(d.binding, /Top speed 351 km\/h is above the 350 km\/h limit/);
  const heavy = designFor({ ...base, partsMode:"generative", whatIf:true, payload:2001, flightTime:61 });
  assert.match(heavy.binding, /above the 2 kg limit/);
  assert.match(heavy.binding, /above the 60 min limit/);
});

test("designFor defaults to real parts when partsMode is omitted (6.3 review m2)", () => {
  const { PRESETS } = require("./solver.js");
  const d = designFor({ ...PRESETS.freestyle });
  assert.ok(d.catalog, "catalog build, not Explorer");
  assert.doesNotMatch(d.label, /WHAT-IF/);
});
