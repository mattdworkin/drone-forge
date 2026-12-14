#!/usr/bin/env node
"use strict";
const catalog = require("./parts.js");

// A successful HTTP response alone cannot renew a price or a stock check.
async function verifyParts(db, { now = Date.now(), maxDays = 30, request = fetch } = {}) {
  const issues = [], sources = new Map();
  for (const p of Object.values(db).flat()) {
    const stamp = Date.parse(p.verified_date);
    if (p.stale || !/^\d{4}-\d\d-\d\d$/.test(p.verified_date) || !Number.isFinite(stamp)
        || new Date(stamp).toISOString().slice(0,10) !== p.verified_date || stamp > now
        || now - stamp >= (maxDays + 1) * 86400000) issues.push(`STALE ${p.name} (${p.verified_date})`);
    if (!(Number.isFinite(p.price) && p.price > 0) || typeof p.in_stock !== "boolean")
      issues.push(`MISSING price or stock for ${p.name}`);
    for (const url of [p.source_url, ...(p.bench || []).map(t => t.source_url)]) {
      if (!/^https?:\/\//.test(url)) { issues.push(`MISSING source for ${p.name}`); continue; }
      if (!sources.has(url)) sources.set(url, new Set());
      sources.get(url).add(p.name);
    }
  }
  const jobs = sources.entries();
  async function worker() {
    for (const [url, names] of jobs) {
      let flag;
      try {
        const res = await request(url, { signal:AbortSignal.timeout(20000) });
        if (!res.ok) flag = [404,410].includes(res.status) ? "DEAD" : "UNCHECKED";
        else if (/^text\/html/i.test(res.headers.get("content-type") || "")) {
          const title = (await res.text()).match(/<title[^>]*>([^<]*)/i)?.[1] || "";
          if (/page not found|404 not found|product not found/i.test(title)) flag = "DEAD";
          else if (/just a moment|access denied|captcha/i.test(title)) flag = "UNCHECKED";
        }
        if (flag) flag += " HTTP " + res.status;
        await res.body?.cancel().catch(() => {});
      } catch (e) { flag = "UNCHECKED " + (e.cause?.code || e.message); }
      if (flag) issues.push(`${flag} ${[...names].join(", ")} ${url}`);
    }
  }
  await Promise.all(Array.from({ length:5 }, worker));
  return { count:sources.size, issues:issues.sort() };
}
module.exports = { verifyParts };
if (require.main === module) {
  verifyParts(catalog).then(({ count, issues }) => {
    for (const issue of issues) console.warn(issue);
    console.log(`${count} unique product and bench URLs, ${issues.length} flags. Review prices and stock manually.`);
    if (issues.length) process.exitCode = 1;
  });
}
