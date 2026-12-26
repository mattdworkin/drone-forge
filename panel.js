"use strict";
(()=>{
  const D=ForgeDesign, ui=window.ForgeUI, cards=$("cards"), ask=$("ask");
  const local="local mode — connect an API key for conversational AI";
  let remote=false, controller, history=[];
  function label(ai){
    $("mode-label").textContent=ai?"OpenAI · sends question and build summary":local+(ui?"":" · native preview");
  }
  label(false);
  if(ui && location.protocol!=="file:") fetch("./api/design").then(r=>r.json()).then(info=>{
    remote=typeof info.ai==="boolean";
    label(info.ai===true);
  }).catch(()=>{});
  function add(parent,tag,value){
    const node=document.createElement(tag);
    node.textContent=value;
    parent.append(node);
    return node;
  }
  function render(line,data){
    const name=ui?ui.parse(line):D.allowed(line);
    if(!name) throw Error();
    const box=add(cards,"div","");
    const [b]=data.choices;
    const summary=x=>usd(x.cost)+" · "+number(x.minutes)+" min · "+(x.fits?"estimated match":"targets missed");
    const title=t=>add(box,"strong",t);
    const row=t=>add(box,"p",t);
    function parts(featured){
      title(featured?"Motor & battery":"Catalog basket · verify before buying");
      for(const p of data.parts) if(!featured||p.featured) row(p.qty+" × "+p.name+" · "+usd(p.total));
    }
    const views={
      BuildCard(){title(b.frame);row(summary(b))},
      TradeoffTable(){
        title("Across eligible builds");
        for(const x of data.choices) row(x.label+" · "+x.frame+" · "+x.motor+" · "+x.battery+" · "+summary(x));
      },
      BomTable(){parts(false)},
      PartCard(){parts(true)},
      SimStats(){
        title("Flight estimates");
        row(number(b.minutes)+" min cruise · "+number(data.speed)+" km/h peak · "+Math.round(data.grams)+" g all-up");
      },
      WarningNote(){
        title(b.fits?"Central estimates meet the targets":"Targets missed");
        data.margins.slice(0,3).forEach((m,i)=>{
          if(m<0) row(["Speed shortfall · "+number(-m)+" km/h","Cruise shortfall · "+number(-m)+" min","Over budget by "+usd(-m)][i]);
        });
        data.warnings.forEach(row);
        row("Estimates only. Check fit, balance and clearance before flight.");
      },
      WhatIfSlider(){
        const field=form.elements.payload;
        title("Re-rank for a different payload");
        const slider=add(box,"input","");
        slider.type="range";
        slider.setAttribute("aria-label","Trial payload in grams");
        slider.max=field.max;
        slider.value=field.value;
        const result=row("");
        slider.oninput=()=>{
          const best=Dreamforge.search({...missionState,payload:+slider.value},Planner.search).builds[0];
          result.textContent=slider.value+" g · "+(best?usd(best.cost)+" · "+number(best.estFlightMin)+" min · "+(best.fits?"estimated match":"targets missed"):"No eligible build");
        };
        slider.oninput();
        add(box,"button","Apply payload").onclick=()=>{field.value=slider.value;update()};
      }
    };
    if(ui) ui.library.components[name].component(views);
    else views[name]();
  }
  function reset(){
    controller?.abort();
    history=[];
    cards.replaceChildren();
    $("design").hidden=!selected;
    if(selected) render(D.program("BuildCard"),D.bind(selected,builds));
  }
  async function send(question){
    if(!selected||!question) return;
    controller?.abort();
    controller=new AbortController();
    const {signal}=controller;
    const data=D.bind(selected,builds);
    cards.replaceChildren();
    add(cards,"p",question).className="turn";
    const pending=add(cards,"small","Checking build…");
    const answer=[];
    function accept(line){
      if(signal.aborted) return;
      render(line,data);
      answer.push(line);
    }
    try{
      if(!remote) D.local(question).forEach(accept);
      else {
        const response=await fetch("./api/design",{method:"POST",signal,headers:{"Content-Type":"application/json"},
          body:JSON.stringify({question,history,data})});
        if(!response.ok || !response.headers.has("X-Design-Mode")) throw Error();
        label(response.headers.get("X-Design-Mode")==="ai");
        let tail="";
        for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
          const lines=(tail+chunk).split("\n");
          tail=lines.pop();
          lines.forEach(accept);
        }
        if(tail||!answer.length) throw Error();
      }
      history=[...history,{question,answer}].slice(-3);
      pending.remove();
    }catch{
      if(!signal.aborted) pending.textContent="Couldn’t complete the response. Try again.";
    }
  }
  ask.onsubmit=e=>{e.preventDefault();send(ask.elements[0].value.trim());ask.reset()};
  $("ideas").onclick=e=>{if(e.target.matches("button")) send(e.target.textContent)};
  window.addEventListener("forgechange",reset);
  reset();
})();
