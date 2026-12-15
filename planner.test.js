const {test} = require("node:test");
const assert = require("node:assert/strict");
const {search} = require("./planner");
const mission = {propClass:5,topSpeed:90,flightTime:6,payload:0,budget:500};
test("invalid lower bounds reject before ranking",()=>{
  for(const change of [{payload:-1},{topSpeed:0},{flightTime:.9},{payload:NaN},{budget:0}]){
    const r=search({...mission,...change});
    assert.ok(r.errors.length);
    assert.equal(r.builds.length,0);
  }
});
test("all priced matches precede misses and include spares",()=>{
  const b=search(mission).builds;
  assert.equal(b.length,30);
  assert.ok(b[0].fits);
  for(const [i,r] of b.entries()){
    assert.equal(r.fits,r.margins.every(m=>m>=0));
    assert.ok(!i || b[i-1].penalty<=r.penalty);
    assert.equal(r.cost,+r.lines.reduce((s,l)=>s+l.total,0).toFixed(2));
  }
});
test("impossible targets retain honest alternatives",()=>{
  const b=search({...mission,budget:100,flightTime:60,topSpeed:350}).builds;
  assert.ok(b.length && b.every(r=>!r.fits && r.margins.every(m=>m<0)));
});
test("both cell preferences and all covered classes are searchable",()=>{
  for(const propClass of [3.5,4,5,7]) for(const cells of [4,6]){
    const b=search({...mission,propClass,cells,budget:2000,flightTime:1,topSpeed:1}).builds;
    assert.ok(b.length);
    assert.equal(b[0].preferred,b.some(r=>r.preferred));
  }
});
test("every offered frame passes the plate audit with primary mounts and prop clearance",()=>{
  const geometry=require("./frame-geometry");
  for(const r of search({...mission,propClass:0}).builds){
    const p=geometry.plan(geometry.fromSolution({...r,catalog:r}));
    assert.deepEqual(geometry.audit(p).problems,[]);
    assert.ok(p.motorPatterns.includes(r.combo.M.mountMm));
    assert.ok(p.stackPatterns.includes(r.combo.S.mountMm));
    assert.ok(p.wb/Math.SQRT2>r.combo.P.diameterMm);
  }
});
