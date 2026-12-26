"use strict";
(function(){
  const descriptions={
    BuildCard:"Selected build and mission fit",
    TradeoffTable:"Compare selection, lowest basket cost and longest cruise",
    BomTable:"Shopping list with quantities and extended prices",
    SimStats:"Estimated speed, mass and endurance",
    PartCard:"Selected motor and battery",
    WarningNote:"Explain missed targets and caveats",
    WhatIfSlider:"Re-run search with a different payload"
  };
  const names=Object.keys(descriptions);
  const program=name=>"root = "+name+"()";
  function allowed(line){
    return names.find(name=>program(name)===line.trim());
  }
  function local(question){
    const cards=[];
    if(/compar|cheap|cost|trade|budget/i.test(question)) cards.push("TradeoffTable");
    if(/basket|bom|parts|buy|shopping/i.test(question)) cards.push("BomTable");
    if(/motor|battery|pack/i.test(question)) cards.push("PartCard");
    if(/speed|flight|time|range|cruise|weight/i.test(question)) cards.push("SimStats");
    if(/payload|load|what if/i.test(question)) cards.push("WhatIfSlider");
    if(/miss|why|risk|warning/i.test(question)) cards.push("WarningNote");
    return (cards.length?cards:["BuildCard","WarningNote"]).map(program);
  }
  function bind(selected,builds){
    const cheapest=builds.reduce((a,b)=>a.cost<=b.cost?a:b);
    const longest=builds.reduce((a,b)=>a.estFlightMin>=b.estFlightMin?a:b);
    return {
      choices:[["Selected",selected],["Lowest cost",cheapest],["Longest cruise",longest]].map(([label,b])=>({
        label,motor:b.combo.M.name,battery:b.combo.B.name,frame:b.combo.F?.name||"Printed X",cost:b.cost,minutes:b.estFlightMin,fits:b.fits
      })),
      speed:selected.cfg.vmax, grams:selected.bat.auwKg*1000,
      margins:selected.margins, warnings:selected.kit.warnings,
      parts:selected.lines.map(({product,qty,total})=>({name:product.name,qty,total,
        featured:[selected.combo.M,selected.combo.B].includes(product)}))
    };
  }
  const api={descriptions,names,program,allowed,local,bind};
  if(typeof module!=="undefined") module.exports=api;
  else globalThis.ForgeDesign=api;
})();
