"use strict";
(function(s,g){
  // All dimensions are mm. Trays and shell are separate, flat-bed solids.
  function studio(r,i){
    const {S,B,P}=r.combo;
    const design={...g.fromSolution({...r,catalog:r}),armWidth:i.arm,thickness:i.thick};
    const p=g.plan(design);
    const camera=r.lines.find(l=>l.product.system).product;
    const wall=i.wall;
    const tray=(name,w,l,h,closed=false)=>({name,w:w+2*wall,l:l+2*wall,h:h+wall,wall,closed});
    const parts=[
      tray("Payload cradle",i.bay,i.depth,i.lip),
      tray("Camera saddle",camera.widthMm+1,26,12),
      tray("Battery tray",B.footprintMm[1]+2,B.footprintMm[0]+2,6),
      tray("Stack canopy",Math.max(S.minWidthMm||0,S.mountMm)+6,48,i.roof,true)
    ];
    const volume=parts.reduce((sum,{w,l,h,closed})=>sum+w*l*h-(w-2*wall)*(l-(closed?2*wall:0))*(h-wall),0);
    // Approximate union area by sampling the outline, cached per geometry.
    const plateVolume=i.mode==="printed"?plateSize(p):0;
    const plastic=i.mode==="printed"?plateVolume+volume:i.mode==="hybrid"?volume:0;
    const grams=plastic*i.density/1000;
    const span=Math.ceil(p.wb/Math.SQRT2+2*Math.max(p.padR,p.armW/2));
    const warnings=[];
    if(i.mode==="printed" && span>i.bed || parts.some(a=>Math.max(a.w,a.l)>i.bed)) warnings.push("Exceeds the square bed. Increase bed size or resize parts.");
    if(wall<1.6) warnings.push("Thin walls below the 1.6 mm screening threshold.");
    if(S.heightMm>=i.roof) warnings.push("Canopy height leaves no stack clearance.");

    const gap=p.wb/Math.SQRT2-P.diameterMm;
    if(parts.some(a=>Math.hypot(a.w,a.l)>p.wb-P.diameterMm)) warnings.push("A centered accessory may overlap a prop sweep. Check installed height and routing.");
    return {design,p,parts,grams,span,warnings,gap};
  }
  const cache=new Map(), audits=new Map();
  function passes(p){
    const k=JSON.stringify([p.wb,p.armW,p.motorPatterns,p.stackPatterns,p.dIn]);
    if(audits.size>300)audits.clear();
    if(!audits.has(k))audits.set(k,g.audit(p).ok);
    return audits.get(k);
  }
  function plateSize(p){
    const key=JSON.stringify([p.wb,p.armW,p.plateT,p.motorPatterns,p.stackPatterns,p.dIn]);
    if(cache.has(key))return cache.get(key);
    let area=0;
    for(let x=.5;x<p.Rring+p.padR;x++)for(let y=.5;y<p.Rring+p.padR;y++)
      if(g.insideMain(p,x,y))area+=4;
    const holes=plate=>p.holes.filter(h=>h.plate===plate||h.plate==="both").reduce((v,h)=>v+Math.PI*h.r*h.r,0);
    const volume=(area-holes("main"))*p.plateT+(p.topSide**2-(4-Math.PI)*p.topCorner**2-holes("top"))*p.topT;
    if(cache.size>300)cache.clear();
    cache.set(key,volume);
    return volume;
  }
  function search(i,commercialSearch){
    const errors=s.checkEnvelope(i).map(v=>v.message),builds=[];
    if(!(i.budget>0))errors.push("Enter a positive budget.");
    if(!(i.wb>=160&&i.wb<=500&&i.arm>=10&&i.arm<=36&&i.thick>=2&&i.thick<=12&&i.wall>=1&&i.wall<=6&&i.density>=.2&&i.density<=3))
      errors.push("Check plate dimensions, wall and density.");
    const printed=i.mode==="printed";
    if(i.mode!=="commercial" && i.printer==="None")errors.push("Choose printer access or switch to commercial.");
    if(printed && i.propClass===3.5)errors.push("Printed frames have no ducts. Choose an open prop class.");
    if(errors.length)return {errors,builds};
    for(const body of printed?["open"]:["open","ducted"]){
      const input={...i,body,style:"freestyle",fpv:true,gps:false,
        frame:printed?{wbMm:i.wb,printG:0,maxPropIn:(i.wb/Math.SQRT2-5)/25.4}:null};
      const collect=base=>{
        const {F,M,P,B,S,bench}=base.combo;
        if(printed && (P.dIn<4 || i.motor && i.motor!==M.mountMm || i.stack && i.stack!==S.mountMm))return;
        const kit=studio(base,i);
        if(printed&&!passes(kit.p))return;
        const model=printed?{...input,frame:{...input.frame,printG:kit.grams}}:{...input,payload:i.payload+kit.grams};
        const {cfg,bat,flight,estFlightMin}=s.catalogDesign(F,M,P,B,model,bench);
        if(cfg.tw<s.MIN_TW||cfg.diskLoading>s.MAX_DISK_LOADING||bat.frac>.52||!bat.closed)return;
        const cost=Math.round(base.cost*100)/100;
        const target=Math.max(i.flightTime,60*i.distance/i.pace);
        const margins=[cfg.vmax-i.topSpeed,estFlightMin-target,i.budget-cost];
        if(i.distance && i.pace>i.topSpeed)margins[0]=cfg.vmax-i.pace;
        const penalty=margins.reduce((v,m,j)=>v+Math.max(0,-m)/[Math.max(i.topSpeed,i.distance?i.pace:0),target,i.budget][j],0);
        const objectives=[cost,-estFlightMin,-cfg.vmax,bat.auwKg];
        builds.push({...base,cfg,bat,flight,estFlightMin,cost,margins,penalty,objectives,kit,
          fits:penalty===0,preferred:!i.cells||i.cells===B.cells});
      };
      if(i.mode==="commercial"&&commercialSearch){
        // The original planner already searches both body types.
        for(const base of commercialSearch(i).builds){
          input.body=base.combo.F.ducted?"ducted":"open";
          collect(base);
        }
        break;
      }
      s.solveCatalog(input,collect);
    }
    for(const r of builds)r.front=!builds.some(b=>b.objectives.every((v,j)=>v<=r.objectives[j])&&b.objectives.some((v,j)=>v<r.objectives[j]));
    builds.sort((a,b)=>b.fits-a.fits || (i.rank>=0?a.objectives[i.rank]-b.objectives[i.rank]:0)
      ||a.penalty-b.penalty||b.preferred-a.preferred||b.front-a.front||a.cost-b.cost||a.bat.auwKg-b.bat.auwKg);
    return {errors,builds};
  }
  function vendors(lines){
    const groups=new Map();
    for(const line of lines){
      const name=new URL(line.product.source_url).hostname.replace(/^www\./,"");
      if(!groups.has(name))groups.set(name,{name,lines:[],cents:0});
      const group=groups.get(name);
      group.lines.push(line);
      group.cents+=Math.round(line.total*100);
    }
    return [...groups.values()];
  }
  const api={search,vendors,studio};
  if(typeof module!=="undefined")module.exports=api;
  else globalThis.Dreamforge=api;
})(typeof module!=="undefined"?require("./solver"):DroneSolver,typeof module!=="undefined"?require("./frame-geometry"):FrameGeometry);
