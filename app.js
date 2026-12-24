"use strict";
const $ = id => document.getElementById(id);
const form = $("mission");
const number = n => n.toFixed(1);
const usd = n => "$" + n.toFixed(2);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl = u => /^https:\/\//.test(u) ? esc(u) : "#";
const fields = [...form.elements].filter(el=>el.name);
let builds = [], selected, raw;
const params = new URLSearchParams(location.search);
for (const el of fields) if (params.has(el.name)) el.value = params.get(el.name);

function update(index=0) {
  const input = Object.fromEntries(fields.map(el=>[el.name,el.value===""?NaN:Number(el.value)]));
  const {errors,builds:results} = Planner.search(input);
  if (!Number.isFinite(input.cells) || !Number.isFinite(input.propClass)) errors.push("Choose a listed size and battery preference.");
  builds = errors.length ? [] : results;
  const count = builds.filter(r=>r.fits).length;
  $("ranking").innerHTML = builds.length ? `
    <h2>${count ? count+" estimated matches":"Closest options"}</h2>
    <p>${builds.length} eligible builds ranked by relative shortfall, battery preference, then price.</p>
    <div id="list">${builds.map((r,i)=>`<button data-index="${i}">
    <span class="row"><b>#${i+1} · ${r.cfg.dIn}″ / ${r.cfg.cells}S</b>${usd(r.cost)}</span>
    ${esc(r.combo.F.name)}
    <small>${esc(r.combo.M.name)} · ${r.combo.B.mah} mAh</small>
    <small>${esc(r.combo.S.name)}</small>
    <small>${number(r.estFlightMin)} min · ${number(r.cfg.vmax)} km/h ${r.fits?"":"· Miss"}</small></button>`).join("")}</div>`
    : "<h2>No results</h2>";
  if (!builds.length) {
    selected = null;
    $("sheet").innerHTML="<section><h2>Mission unavailable</h2><p class='warn'></p></section>";
    $("sheet").querySelector("p").textContent=errors.join(" ") || "No build passed fit, load and current checks. Try a lighter payload or any size.";
    if (!errors.length && input.propClass) {
      const other = Planner.search({...input,propClass:0}).builds[0];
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
  select(builds[index]?index:0);
  if(index && builds[index]) $("list").scrollTop=$("list").children[index].offsetTop-$("list").children[0].offsetTop;
}

function drawing(p,diameter) {
  const half = Math.max(...p.pads.map(a=>Math.abs(a.x))) + diameter/2 + 5;
  return `<figure><svg role="img" aria-label="Main plate with prop swept areas" viewBox="${-half} ${-half} ${half*2} ${half*2}">
  ${p.pads.map(a=>`<circle cx="${a.x}" cy="${a.y}" r="${diameter/2}" fill="#ff742318" stroke="#f0763c" stroke-dasharray="4 2"/>`).join("")}
  <g fill="#233c4d">
  ${p.arms.map(a=>`<rect transform="rotate(${a.angle*180/Math.PI})" x="${a.start}" y="${-a.width/2}" width="${a.length}" height="${a.width}" rx="${a.corner}"/>`).join("")}
  <rect x="${-p.plateSide/2}" y="${-p.plateSide/2}" width="${p.plateSide}" height="${p.plateSide}" rx="${p.plateCorner}"/>
  ${p.pads.map(a=>`<circle cx="${a.x}" cy="${a.y}" r="${a.r}"/>`).join("")}</g>
  ${p.holes.filter(h=>h.plate!=="top").map(h=>`<circle cx="${h.x}" cy="${h.y}" r="${h.r}" fill="white"/>`).join("")}
  </svg><figcaption>Plate concept · ${p.wb} mm diagonal</figcaption></figure>`;
}

function select(index) {
  const r = selected = builds[index];
  const query = new URLSearchParams(new FormData(form));
  query.set("build",index);
  history.replaceState(null,"","?"+query);
  for(const [i,btn] of [...$("list").children].entries()) btn.setAttribute("aria-pressed",i===index);
  const {cfg:c,bat,combo:{F,M,B,S,P,bench},flight,lines,margins}=r;
  const design=FrameGeometry.fromSolution({...r,catalog:r});
  const plan=FrameGeometry.plan(design);
  const range = f => number(f.min)+"–"+number(f.max)+" min";
  const delta = (i,unit) => {
    const m=margins[i];
    const value=i===2?usd(Math.abs(m)):number(Math.abs(m));
    return (m<0?"−":"+")+value+unit;
  };
  const relax = [
    margins[0]<0 && "lower speed to "+Math.floor(c.vmax*10)/10+" km/h",
    margins[1]<0 && "shorten cruise to "+Math.floor(r.estFlightMin*10)/10+" min",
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
  <h1>${esc(F.name)}</h1>
  <p>${esc(M.name)} × 4 · ${esc(B.name)} · ${esc(lines[5].product.system)}</p>
  ${relax.length?`<p class="warn">For this option, ${relax.join(" and ")}.</p>`:""}
  ${!r.preferred?'<p class="warn">This pack differs from your preferred cell count.</p>':""}
  ${+form.elements.payload.value>0?'<p class="warn">Payload mass is modeled. Verify attachment, balance, drag and frame load capacity separately.</p>':""}
  <div class="overview">${drawing(plan,P.diameterMm)}<div class="metrics">
  ${metrics.map(([title,value,hint])=>`<div><small>${title}</small><b>${value}</b><small>${hint}</small></div>`).join("")}
  </div></div>
  <b>Margins</b> &nbsp; ${delta(1," min")} · ${delta(0," km/h")} · ${delta(2,"")}
  <p>Speed and endurance are separate estimates. Sustained high speed reduces endurance. Speed prediction is especially uncertain.</p>
  ${r.fits && (flight.cruise.min<+form.elements.flightTime.value || c.speedRange[0]<+form.elements.topSpeed.value)?'<p class="warn">The low end of the modeled range misses a target.</p>':""}
  <p id="feedback" role="status"></p></section>
  <section><h2>Electrical checks</h2>
  <p>Peak per motor <b>${bench.peakA} A</b> against ${S.escA} A ESC per channel (20% headroom required).</p>
  <p>Four motors <b>${number(bat.discharge.totalPeakA)} A</b> against ${number(bat.discharge.packAh*bat.discharge.deratedC)} A at 55% of the pack’s ${B.cRate}C label. Auxiliary loads excluded.</p>
  <p>Confirm connector ratings, cooling, mounting clearance and power rails before ordering.</p></section>
  <section><h2>Shopping list <span>${usd(r.cost)}</span></h2>
  <p>USD before tax and shipping. Stock and prices checked 14 Dec 2026. Follow product links to reconfirm.</p>
  <div class="scroll"><table><thead><tr><th>Item / source</th><th>Stock</th><th>Mass each</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead><tbody>
  ${lines.map(({part,product:p,qty,unit,total})=>`<tr><td><span>${esc(part)}</span><a href="${safeUrl(p.source_url)}" target="_blank" rel="noopener">${esc(p.name)}</a></td><td>${p.in_stock?"In":"Out"}</td><td>${p.massG?p.massG+" g":"Unknown"}</td><td>${qty}</td><td>${usd(unit)}</td><td>${usd(total)}</td></tr>`).join("")}
  </tbody></table></div>
  <p>AUW uses frame, four motors, one pack, payload and a combined ${c.dIn<4?68:187} g allowance for remaining installed items. Unknown weights need verification. Radio, goggles, charger and payload cost excluded.</p>
  <div class="actions"><button class="primary" id="csv">Download CSV</button><button id="copy">Copy list</button></div><p id="copied" role="status"></p></section>
  <section><h2>Frame plates</h2>
  <p>Motor patterns ${plan.motorPatterns.join(" / ")} mm · Stack ${plan.stackPatterns.join(" / ")} mm · Main plate ${plan.plateT} mm · Top ${plan.topT} mm</p>
  <p>${esc(plan.notes.join(" "))}</p>
  <p class="warn">Custom geometry, separate from the priced frame. No ducts. Thickness is a rule of thumb. Recheck mass, fit and strength before fabrication.</p>
  <button id="step">Download STEP</button> <button id="stl">Download STL</button><p id="status" role="status"></p></section>`;
  $("share").onclick=()=>copy(location.href,$("feedback"));
  const rows=[["Item","Product","Qty","Unit USD","Total USD","Mass each g","Stock","Checked","Source"],
    ...lines.map(l=>[l.part,l.product.name,l.qty,l.unit,l.total.toFixed(2),l.product.massG??"Unknown",l.product.in_stock?"In stock":"Out of stock",l.product.verified_date,l.product.source_url]),
    ["Total","","","",r.cost.toFixed(2)]];
  // Catalog strings are data, not spreadsheet formulas or extra columns:
  // neutralize a leading = + - @ (formula injection when the export is
  // opened/pasted into a spreadsheet) and flatten tabs/newlines in the
  // tab-separated copy so a name cannot shift the columns.
  const flat = v => String(v).replace(/[\t\r\n]+/g," ");
  const cell = v => { const s=flat(v); return '"'+(/^[=+\-@]/.test(s.trimStart())?"'"+s:s).replaceAll('"','""')+'"'; };
  $("copy").onclick=()=>copy(rows.map(row=>row.map(v=>{const s=flat(v);return /^[=+\-@]/.test(s.trimStart())?"'"+s:s;}).join("\t")).join("\n"),$("copied"));
  $("csv").onclick=()=>{
    const csv=rows.map(row=>row.map(cell).join(",")).join("\r\n");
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
      status.textContent=result.filename+" · Estimated carbon plate mass "+result.massG+" g";
    } catch(err){status.textContent="Export failed. Check CDN access. "+err.message;}
    finally{button.disabled=false;}
  };
  inspect();
}
async function copy(value,node){
  try{await navigator.clipboard.writeText(value);node.textContent="Copied.";}
  catch{const area=document.createElement("textarea");area.value=value;node.replaceChildren(area);area.select();}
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
$("ranking").onclick=e=>{
  const button=e.target.closest("button");
  if(button) select(+button.dataset.index);
};
form.oninput=()=>update();
form.onreset=()=>queueMicrotask(()=>update());
form.onsubmit=e=>e.preventDefault();
update(Number(params.get("build")));
