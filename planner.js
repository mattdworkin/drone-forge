"use strict";
(function (solver) {
  const {checkEnvelope, solveCatalog, MIN_TW, MAX_DISK_LOADING} = solver;
  function search(input) {
    const errors = checkEnvelope(input).map(v => v.message);
    if (!(Number.isFinite(input.budget) && input.budget > 0)) errors.push("Enter a positive budget in USD.");
    if (errors.length) return {errors, builds:[]};
    const builds = [];
    for (const body of ["open","ducted"]) solveCatalog({...input, style:"freestyle", fpv:true, gps:false, body}, r => {
      const {cfg, combo, bat} = r;
      if (cfg.tw < MIN_TW || cfg.diskLoading > MAX_DISK_LOADING || bat.frac > .52) return;
      const cost = Math.round(r.cost * 100) / 100;
      const margins = [cfg.vmax-input.topSpeed, r.estFlightMin-input.flightTime, input.budget-cost];
      const penalty = margins.reduce((sum, m, i) => sum + Math.max(0,-m) /
        [input.topSpeed,input.flightTime,input.budget][i], 0);
      const preferred = !input.cells || combo.B.cells === input.cells;
      builds.push({...r, cost, margins, penalty, preferred, fits:penalty === 0});
    });
    builds.sort((a,b) => a.penalty-b.penalty || b.preferred-a.preferred || a.cost-b.cost || a.bat.auwKg-b.bat.auwKg);
    return {errors, builds};
  }
  if (typeof module !== "undefined") module.exports = {search};
  else globalThis.Planner = {search};
})(typeof module !== "undefined" ? require("./solver.js") : DroneSolver);
