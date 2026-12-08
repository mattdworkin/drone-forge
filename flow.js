/* DroneForge guided flow — turns the one-page stack of panels into a
   four-step build journey: Mission -> Workshop -> The Machine -> Build Sheet.
   Pure presentation layer: the solver in app.js is untouched, and every
   control still drives it through the same input events. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const NAMES = { 1: "Mission", 2: "Workshop", 3: "The Machine", 4: "Build Sheet" };
  let step = 1;
  let maxReached = 1;
  let forging = false;

  const panels = {};
  document.querySelectorAll(".step").forEach((s) => (panels[+s.dataset.step] = s));
  const nodes = {};
  document.querySelectorAll(".stepnode").forEach((n) => (nodes[+n.dataset.goto] = n));

  function paint() {
    for (let i = 1; i <= 4; i++) {
      panels[i].hidden = i !== step;
      panels[i].classList.toggle("active", i === step);
      const node = nodes[i];
      node.classList.toggle("current", i === step);
      if (i === step) node.setAttribute("aria-current", "step");
      else node.removeAttribute("aria-current");
      node.classList.toggle("done", i < step);
      node.classList.toggle("visited", i <= maxReached && i !== step);
      node.querySelector(".n").textContent = i < step ? "✓" : String(i);
      const fill = $("fill" + i);
      if (fill) fill.style.width = step > i ? "100%" : "0%";
    }
    $("backBtn").hidden = step === 1;
    $("stepLabel").textContent = `Step ${step} of 4 · ${NAMES[step]}`;
    const next = $("nextBtn");
    next.textContent =
      step === 1 ? "Next · Workshop →" :
      step === 2 ? "⚒ Forge my drone" :
      step === 3 ? "Next · Build Sheet →" :
      "↺ Start a new build";
  }

  function go(n) {
    if (forging || n === step) return;
    step = Math.max(1, Math.min(4, n));
    maxReached = Math.max(maxReached, step);
    paint();
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (step === 3) {
      // The 3D canvas was sized while hidden — force a fresh render pass
      // now that it has real dimensions.
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event("resize"));
        const ts = $("topSpeed");
        if (ts) ts.dispatchEvent(new Event("input"));
      });
    }
  }

  const FORGE_WORDS = ["Sizing motors…", "Bending carbon…", "Winding stators…", "Balancing props…", "Charging the pack…"];
  function forge() {
    if (forging) return;
    forging = true;
    const fx = $("forgeFx");
    const sub = $("forgeSub");
    fx.hidden = false;
    let i = 0;
    sub.textContent = FORGE_WORDS[0];
    const cycler = setInterval(() => {
      i = (i + 1) % FORGE_WORDS.length;
      sub.textContent = FORGE_WORDS[i];
    }, 260);
    // The solver itself is instant and already ran on every input; this
    // beat is the ceremony. Re-run render via the original button so the
    // machine is guaranteed current, then reveal it.
    $("designBtn").click();
    setTimeout(() => {
      clearInterval(cycler);
      fx.hidden = true;
      forging = false;
      go(3);
      const v = $("verdict");
      if (v) {
        v.classList.remove("reveal");
        void v.offsetWidth;
        v.classList.add("reveal");
      }
    }, 1250);
  }

  $("nextBtn").addEventListener("click", () => {
    if (step === 2) forge();
    else if (step === 4) go(1);
    else go(step + 1);
  });
  $("backBtn").addEventListener("click", () => go(step - 1));
  document.querySelectorAll(".stepnode").forEach((n) =>
    n.addEventListener("click", () => {
      const target = +n.dataset.goto;
      if (target <= maxReached) go(target);
    })
  );

  /* Choice cards proxy the real <select>s — app.js keeps reading the
     selects, the cards just set them and fire the same input event. */
  function proxyCards(containerId, selectId, attr) {
    const box = $(containerId);
    const sel = $(selectId);
    if (!box || !sel) return;
    const sync = () =>
      box.querySelectorAll(".choice").forEach((c) => {
        const on = c.dataset[attr] === sel.value;
        c.classList.toggle("sel", on);
        c.setAttribute("aria-pressed", on);
      });
    box.addEventListener("click", (e) => {
      const card = e.target.closest(".choice");
      if (!card) return;
      sel.value = card.dataset[attr];
      sel.dispatchEvent(new Event("input"));
      sync();
    });
    sel.addEventListener("input", sync);
    sync();
    return sync;
  }
  const syncBody = proxyCards("bodyCards", "body", "body");
  const syncParts = proxyCards("partsCards", "partsMode", "parts");

  /* Presets set the number fields but not the sliders (app.js behavior) —
     mirror them here so step 1 always shows the loaded spec, and keep the
     choice cards in step 2 honest about the preset's body style. */
  const presetsEl = $("presets");
  if (presetsEl)
    presetsEl.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-p]");
      presetsEl.querySelectorAll("button").forEach((b) => b.classList.toggle("sel", b === btn));
      requestAnimationFrame(() => {
        for (const [slider, num] of [["topSpeed", "topSpeedNum"], ["flightTime", "flightTimeNum"], ["payload", "payloadNum"]]) {
          const s = $(slider), n = $(num);
          if (s && n) s.value = Math.min(+s.max, +n.value || 0);
        }
        if (syncBody) syncBody();
        if (syncParts) syncParts();
      });
    });

  paint();
  // a shared build link lands on the machine it describes, not step 1
  if (/#b=/.test(location.hash || "")) go(3);
  window.addEventListener("hashchange", () => { if (/#b=/.test(location.hash || "")) go(3); });
})();
