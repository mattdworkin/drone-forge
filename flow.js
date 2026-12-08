/* DroneForge guided flow — turns the one-page stack of panels into a
   four-step build journey: Mission -> Workshop -> The Machine -> Build Sheet.
   Pure presentation layer: the solver in app.js is untouched, and every
   control still drives it through the same input events. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const NAMES = { 1: "Mission", 2: "Workshop", 3: "The Machine", 4: "Build Sheet" };
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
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
      node.disabled = i > maxReached;
      node.querySelector(".n").textContent = i < step ? "✓" : String(i);
      node.setAttribute("aria-label", `Step ${i}: ${NAMES[i]}${i < step ? " (done)" : ""}`);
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
    window.scrollTo({ top: 0, behavior: reducedMotion.matches ? "auto" : "smooth" });
    // The panel that held focus is hidden now — hand focus to the new one.
    const heading = panels[step].querySelector("h2");
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    if (step === 3) {
      // The 3D canvas was sized while hidden — force a fresh render pass
      // now that it has real dimensions. Re-render through designBtn, not
      // a slider event: sliders stop at 600 km/h and snap to steps of 5,
      // so firing one would overwrite the exact number the user typed.
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event("resize"));
        $("designBtn").click();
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
    }, reducedMotion.matches ? 300 : 1250);
  }

  $("nextBtn").addEventListener("click", () => {
    if (step === 2) forge();
    else if (step === 4) go(1);
    else go(step + 1);
  });
  $("backBtn").addEventListener("click", () => go(step - 1));
  // Steps not reached yet are disabled in paint(), so any click is a valid move.
  for (const node of Object.values(nodes))
    node.addEventListener("click", () => go(+node.dataset.goto));

  /* Choice cards proxy the real <select>s — app.js keeps reading the
     selects, the cards just set them and fire the same input event. */
  function proxyCards(containerId, selectId, attr) {
    const box = $(containerId);
    const sel = $(selectId);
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

  /* app.js loads a preset's numbers; here we mark which one is loaded and
     keep the step 2 choice cards honest about its body style. */
  const presetsEl = $("presets");
  function markPreset(btn) {
    presetsEl.querySelectorAll("button").forEach((b) => {
      b.classList.toggle("sel", b === btn);
      b.setAttribute("aria-pressed", b === btn);
    });
  }
  presetsEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-p]");
    if (!btn) return;
    markPreset(btn);
    syncBody();
  });
  // Edit anything a preset sets and the build is no longer that preset.
  for (const id of ["topSpeed", "topSpeedNum", "flightTime", "flightTimeNum", "payload", "payloadNum", "style", "body", "fpv", "gps"])
    $(id).addEventListener("input", () => markPreset(null));
  markPreset(null);

  // A shared build link lands on the machine it describes, not step 1. app.js
  // has already validated and applied it; a bad link stays put and says why.
  function openSharedBuild() {
    syncBody();
    syncParts();
    if (!window.__dfShareApplied) return;
    markPreset(null);
    go(3);
  }

  paint();
  openSharedBuild();
  window.addEventListener("hashchange", openSharedBuild);
})();
