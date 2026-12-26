"use strict";
// Subdivide at each wall and emit only exposed faces, sharing grid vertices.
// Open saddles are U channels. The canopy prints roof-down as an open box.
function accessoryMesh({w,l,h,wall,closed}){
  const xs=[0,wall,w-wall,w],ys=closed?[0,wall,l-wall,l]:[0,l],zs=[0,wall,h];
  const cells=new Set(),faces=[];
  for(let x=0;x<3;x++)for(let y=0;y<ys.length-1;y++)for(let z=0;z<2;z++)
    if(!z||x!==1||closed&&y!==1)cells.add([x,y,z].join());
  const axes=[xs,ys,zs];
  for(const key of cells){
    const at=key.split(",").map(Number);
    for(let d=0;d<3;d++)for(const sign of [-1,1]){
      const next=at.slice();
      next[d]+=sign;
      if(cells.has(next.join()))continue;
      const normal=[0,0,0];
      normal[d]=sign;
      const points=[[0,0],[1,0],[1,1],[0,1]].map(([a,b])=>{
        const ijk=at.slice();
        if(sign>0)ijk[d]++;
        ijk[(d+1)%3]+=a;
        ijk[(d+2)%3]+=b;
        return ijk.map((v,j)=>axes[j][v]);
      });
      faces.push({normal,points:sign>0?points:points.reverse()});
    }
  }
  return faces;
}
function accessoryFile(part,format){
  const faces=accessoryMesh(part);
  if(format==="stl"){
    const triangles=faces.flatMap(({normal,points:p})=>[[0,1,2],[0,2,3]].map(ids=>
      'facet normal '+normal.join(' ')+'\nouter loop\n'+ids.map(j=>'vertex '+p[j].join(' ')).join('\n')+'\nendloop\nendfacet'));
    return 'solid mount\n'+triangles.join('\n')+'\nendsolid mount\n';
  }
  const entities=[],vertices=new Map();
  function add(line){
    const id='#'+(entities.length+1);
    entities.push(id+'='+line+';');
    return id;
  }
  const ids=faces.map(({points})=>{
    const refs=points.map(p=>{
      const key=p.join();
      if(!vertices.has(key))vertices.set(key,add("CARTESIAN_POINT('',("+p.map(v=>v.toFixed(6)).join()+"))"));
      return vertices.get(key);
    });
    const loop=add("POLY_LOOP('',("+refs.join()+"))");
    const bound=add("FACE_OUTER_BOUND('',"+loop+",.T.)");
    return add("FACE('',("+bound+"))");
  });
  const shell=add("CLOSED_SHELL('',("+ids.join()+"))");
  const solid=add("FACETED_BREP('"+part.name+"',"+shell+")");
  const mm=add("(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))");
  const rad=add("(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))");
  const sr=add("(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())");
  const tol=add("UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.00001),"+mm+",'distance_accuracy_value','')");
  const ctx=add("(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT(("+tol+")) GLOBAL_UNIT_ASSIGNED_CONTEXT(("+[mm,rad,sr].join()+")) REPRESENTATION_CONTEXT('','3D'))");
  const rep=add("FACETED_BREP_SHAPE_REPRESENTATION('',("+solid+"),"+ctx+")");
  const app=add("APPLICATION_CONTEXT('automotive design')");
  const pc=add("PRODUCT_CONTEXT('',"+app+",'mechanical')");
  const product=add("PRODUCT('DF','DroneForge','',("+pc+"))");
  const formation=add("PRODUCT_DEFINITION_FORMATION('1','',"+product+")");
  const context=add("PRODUCT_DEFINITION_CONTEXT('part definition',"+app+",'design')");
  const def=add("PRODUCT_DEFINITION('design','',"+formation+","+context+")");
  const shape=add("PRODUCT_DEFINITION_SHAPE('','',"+def+")");
  add("SHAPE_DEFINITION_REPRESENTATION("+shape+","+rep+")");
  return "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Mount'),'2;1');\nFILE_NAME('mount.step','"+new Date().toISOString()+"',('DroneForge'),('DroneForge'),'DroneForge','DroneForge','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\n"+entities.join('\n')+"\nENDSEC;\nEND-ISO-10303-21;\n";
}
if(typeof module!=="undefined")module.exports={accessoryMesh,accessoryFile};
