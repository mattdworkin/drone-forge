"use strict";
/* Share-link round trip: what buildShareURL encodes, decodeShareLink must
   rebuild — and a tampered link must be rejected, not applied. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { encodeShareLink, decodeShareLink } = require("./share-link.js");

// the option values index.html offers for each field decode checks
const OPTIONS = {
  style: ["speed", "race", "freestyle", "longrange"],
  body: ["open", "bullet", "ducted"],
  partsMode: ["catalog", "generative"],
  propClass: ["0", "3.5", "4", "5", "7"],
  video: ["", "analog", "O4", "O4 Pro", "Walksnail"],
};
const isOption = (id, v) => OPTIONS[id].includes(v);
const decode = payload => decodeShareLink("#b=" + encodeShareLink(payload), isOption);

const build = { v: 1, ts: 150, ft: 6, pl: 250, st: "freestyle", bd: "open",
  pm: "catalog", wi: 0, pc: 5, vid: "O4", fpv: 1, gps: 0, bg: 800, fr: null };

test("a build survives the encode/decode round trip", () => {
  assert.deepEqual(decode(build), build);
  // older links without prop class / video still decode
  const { pc, vid, ...older } = build;
  assert.deepEqual(decode(older), older);
});

test("a shared frame's constraints round-trip, unicode name included", () => {
  const withFrame = { ...build, fr: { n: 4, wb: 225, mp: 5.1, pg: 118.5,
    source: "print", nm: "cadre \u2014 5\u2033 \u00e9dition" } };
  assert.deepEqual(decode(withFrame), withFrame);
});

test("links that don't hold up are rejected whole", () => {
  assert.equal(decodeShareLink("#b=not!base64", isOption), null);
  assert.equal(decodeShareLink("#other", isOption), null);
  // trailing junk after a valid payload is not part of the link — reject whole
  const good = "#b=" + encodeShareLink(build);
  assert.equal(decodeShareLink(good + "!junk", isOption), null);
  assert.equal(decodeShareLink(good + "&admin=1", isOption), null);
  assert.equal(decode({ ...build, v: 2 }), null);            // unknown version
  assert.equal(decode({ ...build, ts: 0 }), null);           // below minimum
  assert.equal(decode({ ...build, pl: -1 }), null);
  assert.equal(decode({ ...build, st: "hover" }), null);     // not a form option
  assert.equal(decode({ ...build, pc: 6 }), null);           // not a prop class
  assert.equal(decode({ ...build, fr: { wb: 0, mp: 5 } }), null);
});

test("untrusted frame/budget fields are sanitised, not trusted", () => {
  const s = decode({ ...build, bg: "lots",
    fr: { n: 5, wb: 225, mp: 5, pg: -3, source: "guess", nm: "x".repeat(200) } });
  assert.equal(s.bg, 0);
  assert.deepEqual(s.fr, { n: null, wb: 225, mp: 5, pg: 0, source: null,
    nm: "x".repeat(120) });
});
