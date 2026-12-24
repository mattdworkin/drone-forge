"use strict";
/* Shareable build links: a build encoded in the URL hash — mission inputs
   plus, when a frame is loaded, the frame's read constraints (not the model
   file itself). DOM-free so the round trip is testable under `node --test`;
   app.js supplies the form-option check decode needs. */
(function () {
  function encodeShareLink(payload) {
    return btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  /* A link is untrusted text. Decode it and check every field before any of
     it reaches the form; returns null if any of it doesn't hold up.
     isOption(id, value) reports whether value is one of that form field's
     current options. */
  function decodeShareLink(hash, isOption) {
    try {
      const enc = /^#b=([A-Za-z0-9\-_]+)$/.exec(hash)[1];
      const s = JSON.parse(decodeURIComponent(escape(atob(enc.replace(/-/g, "+").replace(/_/g, "/")))));
      const isNum = (v, min) => typeof v === "number" && Number.isFinite(v) && v >= min;
      const ok = s.v === 1 && isNum(s.ts, 1) && isNum(s.ft, 1) && isNum(s.pl, 0) &&
        isOption("style", s.st) && isOption("body", s.bd) && isOption("partsMode", s.pm) &&
        (s.pc === undefined || (isNum(s.pc, 0) && isOption("propClass", String(s.pc)))) &&
        (s.vid === undefined || isOption("video", s.vid));
      if (!ok) return null;
      s.bg = isNum(s.bg, 0) ? s.bg : 0;
      if (s.fr) {
        const f = s.fr;
        if (!isNum(f.wb, 1) || !isNum(f.mp, 0.1)) return null;
        s.fr = { n: [3, 4, 6, 8].includes(f.n) ? f.n : null, wb: f.wb, mp: f.mp,
                 pg: isNum(f.pg, 0) ? f.pg : 0, source: ["print", "scale", "wheelbase", "solid"].includes(f.source) ? f.source : null, nm: String(f.nm || "shared frame").slice(0, 120) };
      }
      return s;
    } catch (e) { return null; }
  }

  const api = { encodeShareLink, decodeShareLink };
  if (typeof window !== "undefined") window.ShareLink = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
