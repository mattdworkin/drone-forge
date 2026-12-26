import test from "node:test";
import assert from "node:assert/strict";
import design from "./design.js";
import dream from "./dream.js";
import catalog from "./parts.js";
import handler,{generate} from "./api/design.mjs";
const question="Compare cost, parts, battery, speed, payload and risk";
const lines=[...design.local(question),...design.local("overview")];
test("strict independent programs cover every component",()=>{
  assert.deepEqual(new Set(lines.map(design.allowed)),new Set(design.names));
  for(const bad of ['root = PartCard("ghost")','root = Query()','root = SimStats(900)','root = BuildCard() // $0']) assert.equal(design.allowed(bad),undefined);
});
test("bindings preserve catalog identities and prices",()=>{
  const products=Object.values(catalog).flat();
  for(const mode of ["printed","commercial","hybrid"]){
    const {builds}=dream.search({mode,payload:500,flightTime:15,budget:400,topSpeed:50,pace:35,distance:0,
      printer:"Own printer",wb:225,arm:18,thick:5,wall:2,bay:48,depth:55,lip:8,roof:30,density:1.25,bed:220,rank:-1});
    const b=builds[0],data=design.bind(b,builds);
    assert.equal(data.parts.filter(p=>p.featured).length,2);
    assert.equal(data.choices[0].minutes,b.estFlightMin);
    assert.equal(data.choices[1].cost,Math.min(...builds.map(x=>x.cost)));
    data.parts.forEach(({name,qty,total},i)=>{
      const product=b.lines[i].product;
      assert.ok(products.includes(product));
      assert.equal(name,product.name);
      assert.equal(total,qty*product.price);
    });
  }
});
test("no-key endpoint writes a program per line",{skip:!!process.env.OPENAI_API_KEY},async()=>{
  const output=[];
  await handler({method:"POST",headers:{"content-type":"application/json"},body:{question}},
    {setHeader(){},write:s=>output.push(s),end(){}});
  assert.deepEqual(output,design.local(question).map(x=>x+"\n"));
});
test("fragmented provider stream, deduplication and rejection",async()=>{
  function run(delta){
    const body=[...delta.map(delta=>({type:"response.output_text.delta",delta})),{type:"response.completed"}]
      .map(x=>"data: "+JSON.stringify(x)+"\n\n").join("");
    const stream=new ReadableStream({start(c){
      for(const ch of body)c.enqueue(new TextEncoder().encode(ch));
      c.close();
    }});
    return Array.fromAsync(generate({question},"fixture",async()=>new Response(stream)));
  }
  assert.deepEqual(await run(["root = Build","Card()\nroot = BuildCard()"]),["root = BuildCard()"]);
  await assert.rejects(run(['root = PartCard("fake")']));
});
