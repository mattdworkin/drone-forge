"use strict";
const $ = id => document.getElementById(id);
const form = $("mission");
const number = n => n.toFixed(1);
const usd = n => "$" + n.toFixed(2);
const fields = [...form.elements].filter(el=>el.name);
let missionState, builds = [], selected, raw;
const params = new URLSearchParams(location.search);
for (const el of fields) if (params.has(el.name)) el.value = params.get(el.name);

for (const field of fields) {
  if (field.name !== "video") field.required = true;
  const error = document.createElement("small");
  error.id = field.name + "-error";
  error.className = "field-error";
  error.setAttribute("aria-live", "polite");
  field.setAttribute("aria-describedby", error.id);
  const label = field.closest("label");
  field.setAttribute("aria-label", label.firstChild.textContent.trim());
  label.append(error);
}

function update(index=0) {
  const input=Object.fromEntries(fields.map(el=>[el.name,
    el.type==="number"||["rank","cells","propClass","motor","stack"].includes(el.name)?Number(el.value):el.value]));
  const invalid=fields.find(el=>!el.validity.valid || !el.value && el.name!=="video");
  const {errors,builds:results}=invalid?{errors:["Check "+invalid.name+" in the mission or print studio."],builds:[]}:Dreamforge.search(input,Planner.search);
  const modeChanged=missionState?.mode!==input.mode;
  missionState=input;
  $("approach").textContent={
    printed:"Design the load-bearing plates. The kit price drops out, and stiffness, fatigue and prop clearance need testing.",
    hybrid:"Keep the commercial frame and add the weight of four printed accessories. Check attachment points on the kit.",
    commercial:"Use the listed frame weight and price. Printed parts remain preview-only."
  }[input.mode]||"Choose a frame type.";
  if(modeChanged)$("studio").open=input.mode!=="commercial";
  for (const field of fields) {
    const error = $(field.name + "-error");
    const message = field.validationMessage;
    if (message === error.textContent) continue;
    error.textContent = message;
    field.setAttribute("aria-invalid", String(Boolean(message)));
  }
  if (invalid?.closest("details")) invalid.closest("details").open = true;
  builds = errors.length ? [] : results;
  const count = builds.filter(r=>r.fits).length;
  $("ranking").innerHTML = builds.length ? `
    <h2>${count ? count+" estimated matches":"Closest options"}</h2>
    <p>${builds.length} eligible builds · ${builds.filter(x=>x.front).length} on the Pareto frontier. Estimates only.</p>
    <div id="list">${builds.map((r,i)=>`<button data-index="${i}">
    <span class="row"><b>#${i+1} · ${r.cfg.dIn}″ / ${r.cfg.cells}S</b>${usd(r.cost)}</span>
    ${r.combo.F?.name||"Printed X"}
    <small>${r.combo.M.name} · ${r.combo.B.mah} mAh</small>
    <small>${r.combo.S.name}</small>
    <small>${number(r.estFlightMin)} min · ${number(r.cfg.vmax)} km/h ${r.fits?"":"· Miss"}</small></button>`).join("")}</div>`
    : "<h2>No results</h2>";
  if (!builds.length) {
    selected = null;
    window.dispatchEvent(new Event("forgechange"));
    renderProducts();
    $("saved").replaceChildren();
    $("sheet").innerHTML="<section><h2>Mission unavailable</h2><p class='warn'></p></section>";
    $("sheet").querySelector("p").textContent=errors.join(" ") || "No build passed fit, load and current checks. Try a lighter payload or any size.";
    if (!errors.length && input.propClass) {
      const other = Dreamforge.search({...input,propClass:0}).builds[0];
      if(other) {
        const button=document.createElement("button");
        button.textContent="Try "+other.cfg.dIn+"″ at "+usd(other.cost)+" with the same payload";
        button.onclick=()=>{
          form.elements.propClass.value=String(other.cfg.dIn>=5 ? Math.floor(other.cfg.dIn) : other.cfg.dIn);
          update();
        };
        $("sheet").firstChild.append(button);
      }
    }
    history.replaceState(null,"",location.pathname);
    inspect();
    return;
  }
  select(Number.isInteger(index)&&builds[index]?index:0);
  if(Number.isInteger(index) && index && builds[index]) $("list").scrollTop=$("list").children[index].offsetTop-$("list").children[0].offsetTop;
}

function drawing(p,diameter,B,kit) {
  const half = Math.max(...p.pads.map(a=>Math.abs(a.x))) + diameter/2 + 20;
  return `<figure><svg role="img" aria-label="Main plate with prop swept areas" viewBox="${-half} ${-half} ${half*2} ${half*2}">
  ${p.pads.map(a=>`<circle cx="${a.x}" cy="${a.y}" r="${diameter/2}" fill="#ff742318" stroke="#f0763c" stroke-dasharray="4 2"/>`).join("")}
  <g fill="#233c4d">
  ${p.arms.map(a=>`<rect transform="rotate(${a.angle*180/Math.PI})" x="${a.start}" y="${-a.width/2}" width="${a.length}" height="${a.width}" rx="${a.corner}"/>`).join("")}
  <rect x="${-p.plateSide/2}" y="${-p.plateSide/2}" width="${p.plateSide}" height="${p.plateSide}" rx="${p.plateCorner}"/>
  ${p.pads.map(a=>`<circle cx="${a.x}" cy="${a.y}" r="${a.r}"/>`).join("")}</g>
  ${p.holes.filter(h=>h.plate!=="top").map(h=>`<circle cx="${h.x}" cy="${h.y}" r="${h.r}" fill="white"/>`).join("")}
  <g fill="#177a69" stroke="#e4fff7" stroke-width="1">
  ${p.pads.map(a=>`<circle cx="${a.x}" cy="${a.y}" r="${a.r*.74}"/><circle cx="${a.x}" cy="${a.y}" r="3" fill="#16323a"/>`).join("")}
  <rect x="${-B.footprintMm[1]/2}" y="${-B.footprintMm[0]/2}" width="${B.footprintMm[1]}" height="${B.footprintMm[0]}" rx="4"/>
  <rect x="-10" y="${-B.footprintMm[0]/2-12}" width="20" height="12" rx="3" fill="#ff854d"/></g>
  ${missionState.mode==="commercial"?"":`<rect fill="none" stroke="#ff8648" stroke-width="2" stroke-dasharray="4 2" x="${-kit.parts[0].w/2}" y="${-kit.parts[0].l/2}" width="${kit.parts[0].w}" height="${kit.parts[0].l}"/>`}
  <g stroke="#355565" stroke-width=".8" fill="none">
  <path d="M${-p.pads[0].x} ${half-12}v7m0 -3.5h${p.pads[0].x*2}m0 -3.5v7"/>
  </g><text x="0" y="${half-13}" text-anchor="middle" font-size="${half*.065}" font-weight="600" fill="#284b5a">${number(p.wb/Math.SQRT2)} mm</text>
  </svg><figcaption>X layout · ${p.wb} mm diagonal · Ø ${diameter} mm<br>Pack ${B.footprintMm.join(" × ")} mm · illustrative placement</figcaption></figure>`;
}

function select(index) {
  const r = selected = builds[index];
  window.dispatchEvent(new Event("forgechange"));
  const query = new URLSearchParams(new FormData(form));
  query.set("build",index);
  history.replaceState(null,"","?"+query);
  for(const [i,btn] of [...$("list").children].entries()) btn.setAttribute("aria-pressed",i===index);
  const {cfg:c,bat,combo:{F,M,B,S,P,bench},flight,lines,margins}=r;
  const {design,p:plan,parts,grams,span,warnings}=r.kit;
  const i=missionState;
  const video=lines.find(l=>l.product.system).product.system;
  const groups=Dreamforge.vendors(lines);
  const margin=bat.auwKg*1000*(Math.min(c.tw/2.5,35/c.diskLoading)-1);
  const options=key=>[...new Set(builds.map(b=>b.combo[key]))];
  const checklist=["ELRS 2.4 GHz transmitter + power",video+" compatible goggles + antennas",B.cells+"S balance charger, supply and "+B.connector+" lead","Soldering tools, multimeter, drivers and fasteners","Spare prop sets and two packs (in basket)","Payload retention, power, standoffs and wiring","Applicable Remote ID equipment",...(i.mode==="commercial"?[]:["Filament and mount fittings"])];
  const settings=[i.material+" · "+i.density+" g/cm³ assumed · solid fill · 0.2 mm trial layers · use spool temperatures",
    "Separate plates in slicer. Lay trays flat and canopy roof down. No unsupported roofs in these orientations. Check first layer and holes on coupons.",
    "PLA can soften with heat. PETG can creep. TPU flexes and is unsuitable for rigid arms. CF-nylon needs drying and abrasion-resistant tooling.",
    "Prototype only. Check vibration, layer adhesion, fatigue, wiring, attachment and prop clearance. No validated load rating.",
    ...parts.map(a=>a.name+" "+[a.w,a.l,a.h].join(" × ")+" mm, wall "+i.wall+" mm"),...warnings];
  const range = f => number(f.min)+"–"+number(f.max)+" min";
  const delta = (i,unit) => {
    const m=margins[i];
    const value=i===2?usd(Math.abs(m)):number(Math.abs(m));
    return (m<0?"−":"+")+value+unit;
  };
  const relax = [
    margins[0]<0 && "lower speed and route pace targets to at most "+Math.floor(c.vmax*10)/10+" km/h",
    margins[1]<0 && "shorten required cruise to "+Math.floor(r.estFlightMin*10)/10+" min",
    i.distance*60/i.pace>r.estFlightMin && "reduce the route to "+Math.floor(r.estFlightMin*i.pace/60*100)/100+" km or less at the entered pace",
    margins[2]<0 && "raise budget to "+usd(r.cost)
  ].filter(Boolean);
  const metrics = [
    ["Cruise time",number(r.estFlightMin)+" min",range(flight.cruise)],
    ["Top speed",number(c.vmax)+" km/h",c.speedRange.map(number).join("–")+" km/h"],
    ["All-up weight",Math.round(bat.auwKg*1000)+" g","One pack + payload"],
    ["Basket",usd(r.cost),"Two packs + spares"],
    ["Hover throttle",number(c.hoverThrottle*100)+"%",range(flight.hover)+" hover"],
    ["Thrust / weight",c.tw.toFixed(2)+"×",number(c.diskLoading)+" kg/m²"]
  ];
  $("sheet").innerHTML=`
  <section>
  <div class="row"><span class="tag ${r.fits?"":"warn"}">${r.fits?"Central estimates fit":builds[0].fits?"Outside targets":"No feasible match"} · #${index+1}</span><button id="share">Copy build link</button></div>
  <h1>${F?.name||"Printed X · "+i.wb+" mm"}</h1>
  <p>${M.name} × 4 · ${B.name} · ${video} · ${i.mode}</p>
  ${relax.length?`<p class="warn">For this option, ${relax.join(" and ")}.</p>`:""}
  ${!r.preferred?'<p class="warn">This pack differs from your preferred cell count.</p>':""}
  ${+form.elements.payload.value>0?'<p class="warn">Payload mass is modeled. Verify attachment, balance, drag and frame load capacity separately.</p>':""}
  ${!r.fits?`<p>Across eligible builds · lowest parts cost ${usd(Math.min(...builds.map(b=>b.cost)))} · longest cruise ${number(Math.max(...builds.map(b=>b.estFlightMin)))} min. These may be different builds.</p>`:""}
  <div class="overview">${drawing(plan,P.diameterMm,B,r.kit)}<div class="metrics">
  ${metrics.map(([title,value,hint])=>`<div><small>${title}</small><b>${value}</b><small>${hint}</small></div>`).join("")}
  </div></div>
  <b>Margins</b> &nbsp; ${delta(1," min")} · ${delta(0," km/h")} · ${delta(2,"")}
  ${i.mode!=="commercial"?`<p class="warn">Printing and fittings excluded from price. ${warnings.join(" ")}</p>`:""}
  <p>Time varies usable energy 70–80%. Speed varies slip 10–25%. These are scenarios only. No flight testing.</p>
  <p>Speed and endurance are separate estimates. Sustained high speed reduces endurance. Speed prediction is especially uncertain.</p>
  ${r.fits && (flight.cruise.min<Math.max(i.flightTime,60*i.distance/i.pace) || c.speedRange[0]<Math.max(i.topSpeed,i.distance?i.pace:0))?'<p class="warn">The low end of the modeled range misses a target.</p>':""}
  <p id="feedback" role="status"></p></section>
  ${controls(r,options,margin,i)}
  <section><h2>Electrical checks</h2>
  <p>Peak per motor <b>${bench.peakA} A</b> against ${S.escA} A ESC per channel (20% headroom required).</p>
  <p>Four motors <b>${number(bat.discharge.totalPeakA)} A</b> against ${number(bat.discharge.packAh*bat.discharge.deratedC)} A at 55% of the pack’s ${B.cRate}C label. Auxiliary loads excluded.</p>
  <p>At ±10% around bench current, four motors would draw ${number(bat.discharge.totalPeakA*.9)}–${number(bat.discharge.totalPeakA*1.1)} A. Hover throttle ${number(c.hoverThrottle*100*Math.sqrt(.9))}–${number(c.hoverThrottle*100*Math.sqrt(1.1))}% at ±10% mass.</p>
  <p>Confirm connector ratings, cooling, mounting clearance and power rails before ordering.</p></section>
  <section id="fabricate"><h2>Fabrication · ${i.mode==="commercial"?"preview only":number(grams)+" g added"}</h2>
  <p>${i.mode==="printed"?"Replaces commercial frame. Main plate span ≈ "+span+" mm.":"Commercial frame retained."} ${i.mode==="commercial"?"Accessories excluded.":"Solid plastic mass sensitivity ±10% · "+number(.9*grams)+"–"+number(1.1*grams)+" g. Weigh sliced parts."}</p>
  <p>Open channels for strap or adhesive fitting. The canopy is a separate cover. Attachment, ventilation and cable openings require finishing.</p>
  ${settings.slice(0,4).map(t=>`<p>${t}</p>`).join("")}
  ${warnings.map(t=>`<p class="warn">${t}</p>`).join("")}
  ${parts.map((a,j)=>`<div class="row"><p>${settings[4+j]}</p><div><button data-piece="${j}" data-format="stl">STL</button> <button data-piece="${j}" data-format="step">STEP</button></div></div>`).join("")}
  <button id="settings">Print settings sheet</button>
  <h2>Frame plates</h2>
  <p>Adjacent prop gap on square layout ${number(r.kit.gap)} mm · Motor ${plan.motorPatterns.join("/")} mm · Stack ${plan.stackPatterns.join("/")} mm · Plates ${plan.plateT} / ${plan.topT} mm · Arm ${number(plan.armW)} mm</p>
  <p>${plan.notes.join(" ")} ${i.mode==="printed"?"":"Concept only. Excluded from mass."}</p>
  <button id="step">Download STEP</button> <button id="stl">Download STL</button><p id="status" role="status"></p></section>
  <section id="buy"><h2>Shopping list <span>${usd(r.cost)}</span></h2>
  <p>USD before tax and shipping. Stock and prices checked 14 Dec 2026. Verify before buying. All links unverified live. Check exact variants. Printing, fittings and ground equipment excluded.</p>
  <div class="scroll" tabindex="0" role="region" aria-label="Parts and prices"><table><thead><tr><th>Item / source</th><th>Stock</th><th>Mass each</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead><tbody>
  ${groups.map(group=>`<tr><th colspan="6">${group.name} · ${usd(group.cents/100)}</th></tr>${group.lines.map(({part,product:p,qty,unit,total})=>`<tr><td><span>${part}</span><a href="${p.source_url}" target="_blank" rel="noopener">${p.name}</a></td><td data-field="Stock">In · Unverified</td><td data-field="Mass each">${p.massG?p.massG+" g":"Unknown"}</td><td data-field="Qty">${qty}</td><td data-field="Unit">${usd(unit)}</td><td data-field="Total">${usd(total)}</td></tr>`).join("")}`).join("")}
  </tbody></table></div>
  <p>AUW uses frame, four motors, one pack, payload and a combined ${c.dIn<4?68:187} g allowance for remaining installed items. Unknown weights need verification. Radio, goggles, charger and payload cost excluded.</p>
  <div class="actions"><button class="primary" id="csv">Download CSV</button><button id="copy">Copy list</button></div><p id="copied" role="status"></p></section>
  <section><h2>Ready to source?</h2><p>Confirm ownership or source separately. Check each item before ordering.</p>
  ${checklist.map(t=>`<label><input type="checkbox">${t}</label>`).join("")}
  <p>US · Weigh the assembled aircraft including payload. The FAA registration exception for aircraft under 250 g (e.g. 249 g) applies only to qualifying recreational flights. Registered aircraft and those requiring registration must comply with Remote ID rules. Check FRIA conditions, airspace and local rules.</p>
  <a href="https://www.faa.gov/uas/getting_started/register_drone">FAA registration</a> · <a href="https://www.faa.gov/uas/getting_started/remote_id">Remote ID</a></section>`;
  bindControls(r,options);
  $("settings").onclick=()=>download("print.txt",[...settings,"Wheelbase "+plan.wb+" mm · arm "+plan.armW+" mm · main "+plan.plateT+" mm · top "+plan.topT+" mm"].join("\n"));
  for(const b of document.querySelectorAll("[data-piece]")){
    const part=parts[b.dataset.piece],fmt=b.dataset.format;
    b.setAttribute("aria-label",part.name+" "+fmt);
    b.onclick=()=>download(part.name+"."+fmt,accessoryFile(part,fmt));
  }
  $("share").onclick=()=>copy(location.href,$("feedback"));
  const rows=[["Mission",i.mode,i.payload+" g payload",r.fits?"Central estimates fit":"TARGETS MISSED",number(r.estFlightMin)+" min cruise",range(flight.cruise),"Unverified links","2026-12-14","Verify before buying. Printing, fittings and ground gear excluded."],["Item","Product","Qty","Unit USD","Total USD","Mass each g","Stock","Checked","Source"],
    ...groups.flatMap(g=>[...g.lines.map(l=>[l.part,l.product.name,l.qty,l.unit,l.total.toFixed(2),l.product.massG??"Unknown","In stock · verify before buying",l.product.verified_date,l.product.source_url]),[g.name,"Subtotal","","",(g.cents/100).toFixed(2)]]),
    ["Total","2026-12-14 · verify before buying","","",r.cost.toFixed(2)],...checklist.map(t=>["Confirm",t])];
  $("copy").onclick=()=>copy(rows.map(row=>row.join("\t")).join("\n"),$("copied"));
  $("csv").onclick=()=>{
    const csv=rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(",")).join("\r\n");
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));
    a.download="droneforge.csv";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  };
  $("step").onclick=$("stl").onclick=async e=>{
    const button=e.currentTarget, status=$("status");
    button.disabled=true;
    try {
      const mod=await import("./step-export.js?v=5");
      const result=await mod.exportFrameSTEP(design,t=>status.textContent=t,button.id);
      status.textContent=result.filename+" · Solid plates at entered density ≈ "+number(result.massG*i.density/1.55)+" g";
    } catch(err){status.textContent="Export failed. Check CDN access. "+err.message;}
    finally{button.disabled=false;}
  };
  inspect();
}
async function copy(value,node){
  try{await navigator.clipboard.writeText(value);node.textContent="Copied.";}
  catch{const area=document.createElement("textarea");area.setAttribute("aria-label","Copy manually");area.value=value;node.replaceChildren(area);area.select();}
}

function inspect(){
  const canvas=document.querySelector("canvas"), output=$("measurement");
  canvas.hidden=true;
  if(!raw)return;
  try{
    const m=STLMeasure.measure(raw,$("units").value);
    if(!m.pos){output.textContent="Select export units to resolve the scale.";return;}
    const {x,y,z}=m.sizeMm;
    const gap=selected && STLMeasure.clearance(m.mounts,selected.combo.P.diameterMm);
    output.textContent=[`Span ${number(x)} × ${number(z)} mm, height ${number(y)} mm (${m.units.unit})`,
      m.mesh.volumeCm3?number(m.mesh.volumeCm3)+" cm³":"Volume unavailable",
      m.holes.length+" detected holes",
      m.mounts ? m.mounts.wheelbaseMm+" mm estimated wheelbase" : "Wheelbase unknown",
      m.minWallMm ? number(m.minWallMm)+" mm estimated minimum wall" : "Wall unknown",
      gap?`Estimated prop gap ${number(gap.gapMm)} mm (${gap.confidence} confidence)`:"Spacing unknown"].join(" · ");
    canvas.hidden=false;
    const ctx=canvas.getContext("2d"), scale=Math.min(780/x,400/z);
    ctx.clearRect(0,0,800,420);
    ctx.fillStyle="#233c4d";
    for(let i=0;i<m.pos.length;i+=9){
      ctx.beginPath();
      for(let j=i;j<i+9;j+=3)ctx.lineTo(400+scale*m.pos[j],210+scale*m.pos[j+2]);
      ctx.fill();
    }
  }catch(err){output.textContent=err.message;}
}
$("file").onchange=async e=>{
  raw=null;inspect();$("measurement").textContent="";
  const file=e.target.files[0];
  if(!file)return;
  try{raw=STLMeasure.parseSTL(await file.arrayBuffer());inspect();}
  catch(err){$("measurement").textContent=err.message;}
};
$("units").onchange=inspect;
$("ranking").onkeydown = e => {
  const button = e.target.closest("[data-index]");
  if (!button) return;
  const index = Number(button.dataset.index);
  const next = {ArrowUp:index-1, ArrowDown:index+1, Home:0, End:builds.length-1}[e.key];
  if (!Number.isInteger(next)) return;
  e.preventDefault();
  $("list").children[next]?.focus();
};
$("ranking").onclick=e=>{
  const button=e.target.closest("button");
  if(button) select(+button.dataset.index);
};
$("example").onclick=()=>{
  for(const el of fields)el.value=el.tagName==="SELECT"?([...el.options].find(o=>o.defaultSelected)||el.options[0]).value:el.defaultValue;
  for(const [k,v] of Object.entries({cargo:"Camera",propClass:0,flightTime:15,topSpeed:50,payload:500,budget:400,printer:"Own printer",mode:"printed"}))
    form.elements[k].value=v;
  update();
  $("sheet").focus({preventScroll:true});
  $("sheet").scrollIntoView?.();
};
form.oninput=()=>update();
form.onreset=()=>queueMicrotask(()=>update());
form.onsubmit=e=>e.preventDefault();
$("filter").oninput=renderProducts;
update(Number(params.get("build")));
renderProducts();

function download(name,content){
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([content],{type:"text/plain"}));
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
function controls(r,options,margin,i){
  const {M,B,S,P,bench}=r.combo;
  const context=[
    i.cargo==="Camera"?"Include lens, battery and isolation mount in payload. Check field of view.":"Include housing and retention hardware in payload.",
    i.environment==="Wind exposure"?"Wind is unmodeled. Allow extra return reserve.":i.environment==="Indoors"?"Review guarded 3.5″ options. Open props are exposed.":"Estimate assumes still air at sea level.",
    i.skill==="Beginner"?"Start with simulator practice and an experienced builder’s assembly review. Commercial frames reduce fabrication unknowns.":"",
    i.distance?"Route needs "+number(i.distance*60/i.pace)+" min at "+i.pace+" km/h. No link, terrain or pace-specific power model.":""
  ];
  return `<section><h2>What if? <button id="save">Save &amp; compare</button></h2>
    <p>${context.join(" ")}</p>
    <p>Extra mass to the first T/W or disk limit ≈ ${Math.floor(margin)} g. With 10% less thrust ≈ ${Math.floor(Math.min(margin,r.bat.auwKg*1000*(.9*r.cfg.tw/2.5-1)))} g. Ignores structure, balance and endurance. No certified payload or flight safety.</p>
    <label>Payload · ${i.payload} g<input id="load" type="range" min="0" max="2000" value="${i.payload}"></label>
    <p>Change one part to find the highest ranked eligible build using it. Other parts may change too.</p>
    <div class="pair">${Object.entries({B:"Battery",P:"Propeller",M:"Motor",S:"Stack",...(r.combo.F?{F:"Frame"}:{})}).map(([k,t])=>{
      const list=options(k),idx=list.indexOf(r.combo[k]);
      return `<div><label>${t}<select data-swap="${k}">${list.map((p,j)=>`<option value="${j}" ${j===idx?"selected":""}>${p.name}</option>`).join("")}</select></label>
      ${["B","P"].includes(k)?`<input aria-label="${t} option" type="range" data-swap="${k}" max="${list.length-1}" value="${idx}" ${list.length===1?"disabled":""}>`:""}</div>`;
    }).join("")}</div>
    <p id="changes" role="status"></p>
    <details><summary>Why these parts?</summary>
    <p>${r.front?"Pareto frontier · no eligible option improves cost, time, speed or weight without losing elsewhere.":"Another option equals or improves all four metrics and wins on at least one."} Relative shortfall ${number(100*r.penalty)}% sums speed, duration and budget misses. Matches come first, then the selected priority, shortfall, cell preference, frontier and cost.</p>
    <p>${M.mountMm} mm motor · ${P.boreMm} mm prop bore · <a href="${bench.source_url}">${bench.source}</a>. Bench codes may represent geometry proxies. Other props without a matched full-power test are excluded.</p>
    <p>${S.mountMm} mm stack · ${B.cells}S · ${B.connector} lead. Video and receiver use the first compatible stocked listings. Unknown dimensions remain unchecked.</p>
    ${r.combo.F?.suppliedConnector&&r.combo.F.suppliedConnector!==B.connector?`<p class="warn">Supplied ${r.combo.F.suppliedConnector} differs. Verify bypass and solder pad routing for the listed ${B.connector} lead.</p>`:""}
    <p>Weight sensitivity ±10% · ${Math.round(r.bat.auwKg*900)}–${Math.round(r.bat.auwKg*1100)} g. T/W ${number(r.cfg.tw/1.1)}–${number(r.cfg.tw/.9)}×. Disk loading ${number(.9*r.cfg.diskLoading)}–${number(1.1*r.cfg.diskLoading)} kg/m².</p></details></section>`;
}
function bindControls(r,options){
  const delta=focus=>{
    const next=selected;
    if(!next)return;
    const changed=Object.keys(r.combo).filter(k=>k!=="bench"&&r.combo[k]!==next.combo[k]);
    $("changes").textContent="Change from prior design · "+usd(next.cost-r.cost)+" · "+number(next.estFlightMin-r.estFlightMin)+" min · "+number(next.cfg.vmax-r.cfg.vmax)+" km/h · "+Math.round(1000*(next.bat.auwKg-r.bat.auwKg))+" g. "+changed.map(k=>next.combo[k]?.name).join(", ");
    document.querySelector(focus)?.focus({preventScroll:true});
  };
  // Keep the active slider mounted throughout a drag. Preview the new
  // metrics on input and refresh the rest of the sheet on release.
  const preview=b=>{
    $("changes").textContent=b?"Preview · "+number(b.estFlightMin)+" min · "+number(b.cfg.vmax)+" km/h · "+Math.round(b.bat.auwKg*1000)+" g · "+usd(b.cost):"No eligible design at this load.";
  };
  $("load").oninput=e=>preview(Dreamforge.search({...missionState,payload:+e.target.value}).builds[0]);
  for(const el of document.querySelectorAll("input[data-swap]"))el.oninput=()=>{
    const k=el.dataset.swap;
    preview(builds.find(b=>b.combo[k]===options(k)[+el.value]));
  };
  $("load").onchange=e=>{
    form.elements.payload.value=e.target.value;
    update();
    delta("#load");
  };
  for(const el of document.querySelectorAll("[data-swap]"))el.onchange=()=>{
    const k=el.dataset.swap,part=options(k)[+el.value];
    select(builds.findIndex(b=>b.combo[k]===part));
    delta(el.tagName+'[data-swap="'+k+'"]');
  };
  $("save").onclick=()=>{
    try{
      const list=JSON.parse(localStorage.getItem("df1")||"[]");
      localStorage.setItem("df1",JSON.stringify([location.search,...list.filter(q=>q!==location.search)].slice(0,6)));
      showSaved();
    }catch{$("changes").textContent="Storage unavailable. Copy your build link instead.";}
  };
  showSaved();
  renderProducts();
}
function showSaved(){
  const host=$("saved");
  host.replaceChildren();
  let list;
  try{list=JSON.parse(localStorage.getItem("df1")||"[]");}catch{return;}
  if(!Array.isArray(list)||!list.length)return;
  const items=[location.search,...list.filter(q=>q!==location.search&&typeof q==="string"&&q.startsWith("?"))];
  const columns=items.slice(0,7).map((q,j)=>{
    const values=new URLSearchParams(q);
    const input={...missionState};
    for(const k in input)input[k]=typeof input[k]==="number"?Number(values.get(k)):values.get(k);
    const b=j?Dreamforge.search(input,Planner.search).builds[Number(values.get("build"))]:selected;
    if(!b)return null;
    return [j?`<a href="?${values}">Open ${j}</a>`:"Current",b.combo.F?.name||"Printed X",b.combo.F?(b.kit.grams?"Hybrid":"Commercial"):"Printed",b.combo.B.mah+" mAh",b.combo.P.name,input.payload+" g",usd(b.cost),number(b.estFlightMin)+" min",number(b.cfg.vmax)+" km/h",Math.round(b.bat.auwKg*1000)+" g"];
  }).filter(Boolean);
  host.innerHTML=`<section><details open><summary>Compare · saved on this device (${list.length})</summary><div class="scroll" tabindex="0" role="region" aria-label="Saved design comparison"><table>${["Design","Frame","Construction","Pack","Prop","Payload","Basket","Cruise","Speed","Weight"].map((t,k)=>`<tr><th>${t}</th>${columns.map(c=>`<td>${c[k]}</td>`).join("")}</tr>`).join("")}</table></div><button id="clear">Clear saved builds</button></details></section>`;
  $("clear").onclick=()=>{localStorage.removeItem("df1");showSaved();};
}

$("products").closest("details").ontoggle=renderProducts;
function renderProducts(){
  if(!$("products").closest("details").open)return;
  const words=$("filter").value.toLowerCase().trim().split(/\s+/);
  const keys={frames:"F",batteries:"B",motors:"M",props:"P",stacks:"S"};
  const rows=[];
  for(const [category,parts] of Object.entries(DroneSolver.CATALOG)){
    if(category==="drones")continue;
    for(const p of parts){
      const text=[category,p.maker,p.name].join(" ").toLowerCase();
      if(!words.every(w=>text.includes(w)))continue;
      const index=builds.findIndex(b=>b.lines.some(l=>l.product===p));
      let reason=keys[category]?"No eligible combination for this mission":"Outside selected kits";
      if(!DroneSolver.available(p))reason="Excluded · unavailable or stale";
      else if(selected&&index<0){
        const {M,P,B,S}=selected.combo;
        if(category==="props"&&!DroneSolver.catalogBench(M,p,B.cells))reason="No matched motor test for this pack and bore";
        if(category==="motors"&&!DroneSolver.catalogBench(p,P,B.cells))reason="No matched prop test for this pack and shaft";
        if(category==="batteries"&&p.cells!==B.cells)reason="Different voltage class";
        if(category==="stacks"&&p.escA<1.2*selected.combo.bench.peakA)reason="Below selected motor ESC headroom";
        if(category==="frames"&&(!p.stackMm.includes(S.mountMm)||!p.motorMountMm.includes(M.mountMm)))reason="Selected stack or motor pattern unlisted";
      }
      rows.push(`<div><a target="_blank" rel="noopener" href="${p.source_url}">${p.name}</a><p>${category} · ${Number.isFinite(p.price)?usd(p.price):"Unpriced"} · ${p.in_stock?"Listed in stock":"Unavailable"} · ${p.verified_date} · link unverified · verify before buying</p>${index<0?reason:`<button data-use="${index}">Use in build #${index+1}</button>`}</div>`);
    }
  }
  $("products").innerHTML=rows.join("")||"<p>No products match. Try a shorter model name.</p>";
}
$("products").onclick=e=>{
  if(e.target.dataset.use){
    select(+e.target.dataset.use);
    $("sheet").focus({preventScroll:true});
  $("sheet").scrollIntoView?.();
  }
};
