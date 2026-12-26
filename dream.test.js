"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {search,vendors}=require("./dream");
const {accessoryMesh,accessoryFile}=require("./accessory");
const {available}=require("./solver");
const mission={
  payload:500,flightTime:15,budget:400,topSpeed:50,pace:35,distance:0,
  printer:"Own printer",wb:225,arm:18,thick:5,wall:2,bay:48,depth:55,
  lip:8,roof:30,density:1.25,bed:220,rank:-1,mode:"printed"
};
const run=changes=>search({...mission,...changes}).builds;
const printed=run({});
const commercial=run({mode:"commercial"});
test("500 g camera example cannot meet the requested endurance",()=>{
  for(const list of [printed,commercial,run({mode:"hybrid"})]){
    assert.ok(list.length);
    assert.ok(list.every(b=>!b.fits&&b.margins[1]<0));
  }
  assert.equal(printed[0].cost,388.81);
  assert.equal(printed[0].estFlightMin.toFixed(2),"6.23");
  assert.equal(Math.min(...commercial.map(b=>b.cost)),407.8);
});
test("commercial default retains legacy counts",()=>{
  const b=run({mode:"commercial",payload:0,propClass:5,topSpeed:90,flightTime:6,budget:500});
  assert.equal(b.filter(r=>r.fits).length,16);
  assert.equal(b.length,30);
});
test("vendor sums include two batteries, prop spares and only dated offers",()=>{
  for(const r of [...printed,...commercial]){
    assert.equal(vendors(r.lines).reduce((s,g)=>s+g.cents,0),Math.round(r.cost*100));
    assert.ok(r.lines.every(l=>available(l.product)));
    assert.equal(r.lines.find(l=>l.product===r.combo.B).qty,2);
    assert.ok(r.lines.find(l=>l.product===r.combo.P).qty*r.combo.P.setsPerUnit>=3);
    assert.equal(r.lines.some(l=>l.part==="Airframe"),!!r.combo.F);
  }
});
test("all-up mass counts frame or printed replacement exactly once",()=>{
  for(const r of [...printed,...commercial,...run({mode:"hybrid"})]){
    const {B,F,M,P}=r.combo;
    const mass=B.massG+(F?.massG||0)+4*M.massG+500+(P.dIn<4?68:187)+r.kit.grams;
    assert.ok(Math.abs(1000*r.bat.auwKg-mass)<1e-6);
  }
  assert.ok(run({thick:7})[0].kit.grams>printed[0].kit.grams);
});
test("ranking exposes extrema and respects dominance",()=>{
  for(let rank=0;rank<4;rank++){
    const list=run({rank});
    assert.equal(list[0].objectives[rank],Math.min(...list.map(r=>r.objectives[rank])));
  }
  assert.ok(printed.some(b=>b.front));
  for(const r of printed.filter(r=>!r.front)){
    assert.ok(printed.some(b=>b.front&&b.objectives.every((v,j)=>v<=r.objectives[j])));
  }
});
test("printed filters, route, material and video",()=>{
  assert.equal(run({printer:"None"}).length,0);
  assert.equal(run({wb:160,propClass:7}).length,0);
  assert.equal(run({propClass:3.5}).length,0);
  assert.equal(run({density:-2}).length,0);
  const list=run({distance:10,pace:30,motor:12,stack:25.5,bed:100,video:"O4 Pro"});
  assert.ok(list.length);
  for(const b of list){
    assert.equal(b.margins[1],b.estFlightMin-20);
    assert.ok(b.kit.warnings.some(w=>w.includes("bed")));
    assert.equal(b.combo.M.mountMm,12);
    assert.equal(b.combo.S.mountMm,25.5);
    assert.ok(b.lines.some(l=>l.product.system==="O4 Pro"));
  }
});
test("accessories have paired oriented edges and analytic volume",()=>{
  for(const part of printed[0].kit.parts){
    const mesh=accessoryMesh(part),edges=new Map();
    let volume=0;
    for(const {normal,points} of mesh){
      points.forEach((a,j)=>{
        const b=points[(j+1)%4];
        const k=a+"|"+b;
        assert.ok(!edges.has(k));
        edges.set(k,true);
      });
      if(normal[0]){
        const [a,,b]=points;
        volume+=normal[0]*a[0]*Math.abs((a[1]-b[1])*(a[2]-b[2]));
      }
    }
    for(const k of edges.keys())assert.ok(edges.has(k.split("|").reverse().join("|")));
    const {w,l,h,wall,closed}=part;
    assert.ok(Math.abs(volume-(w*l*h-(w-2*wall)*(l-(closed?2*wall:0))*(h-wall)))<1e-6);
    assert.equal(accessoryFile(part,"stl").match(/facet normal/g).length,2*mesh.length);
    assert.match(accessoryFile(part,"step"),/FACETED_BREP_SHAPE_REPRESENTATION/);
  }
});
