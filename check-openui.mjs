import {library,parse} from "./library.mjs";
import design from "./design.js";
import {generate} from "./api/design.mjs";
import assert from "node:assert/strict";
import test from "node:test";
test("OpenUI spec contains only approved, argument-free cards",()=>{
  const defs=library.toSpec().schema.$defs;
  for(const name of design.names) assert.deepEqual(defs[name].properties,{});
  assert.deepEqual(Object.keys(library.components).sort(),[...design.names].sort());
});
test("lang-core parses every local generator output",async()=>{
  const found=new Set();
  for(const question of ["overview","compare costs, parts, battery, speed, payload and risk"]){
    for await(const line of generate({question},null)) found.add(parse(line));
  }
  assert.deepEqual(found,new Set(design.names));
});
