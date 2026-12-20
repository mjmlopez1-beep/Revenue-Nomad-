// Frozen synthetic world, one server start, one first page per account.
import { makeWorld } from "./perf-world.mts";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import { mock } from "node:test";
mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-19T20:00:00Z") });
const w = makeWorld();
try {
  Object.assign(process.env, w.env("http://127.0.0.1:6186"));
  // Optional stress fixture: repeated postings, full-time jobs, multiple
  // functions at a company, and two contacts on the same opening.
  if (process.env.EDGE_ROLES === "1") {
    const path = process.env.RN_INTEL_SEED!;
    const seed = JSON.parse(readFileSync(path, "utf8"));
    for (let i = 0; i < 300; i += 3) {
      const e = seed.engagements.find((r: {id: string}) => r.id === "e_pfo" + i);
      if (i % 9 === 0) Object.assign(e.fields, { type: "Full-time", role: "Full-time Sales Director" });
      seed.engagements.push({ ...e, id: "e_dup" + i }, { ...e, id: "e_other" + i,
        fields: { ...e.fields, function: "Finance", type: "Fractional", role: "Interim CFO" } });
      for (const j of [1,2]) seed.contacts.push({ id: "p_extra" + i + "_" + j, engagementId: e.id,
        fields: { name: "Example " + i + " " + j, title: "Owner" } });
    }
    writeFileSync(path, JSON.stringify(seed));
  }
  const { firstPage } = await import("../lib/firstPage");
  const { warmTables } = await import("../lib/table");
  const start = performance.now();
  await warmTables();
  console.log("warm", Math.round(performance.now() - start));
  for (const member of w.ACTIVE.slice(0, 12)) {
    for (const address of ["?v=hiring&t=seats&af=1&f=-", "?v=hiring&t=seats"]) {
      const t = performance.now();
      let built = t;
      const a = await firstPage(member.token, address, { hiring: true, built: () => { built = performance.now(); } });
      const end = performance.now();
      if (!a || !("view" in a) || !a.first.rolePage) throw Error("missing page");
      console.log("read", member.id, address.includes("af") ? "all" : "mine", Math.round(built-t), Math.round(end-built));
      if (process.env.CHECK_FIRST === "1") {
        // Same state and frozen date. Check every field, including sidebar
        // counts, locks and ordering. Also rank independently of cursor cache.
        const { deriveAll, rowsFor, hireCounts, decodeFilters } = await import("../app/post/model");
        const { sortRoles } = await import("../app/post/hiring/hiringModel");
        const { buildView } = await import("../lib/table");
        const full = await buildView(member.token);
        const q = new URLSearchParams(a.first.rolePage.query);
        const h = hireCounts(rowsFor("engagements", deriveAll(full.companies)), decodeFilters(q.get("f") ?? ""), full.me!);
        const keys = sortRoles(q.get("scope") === "all" ? h.all : h.mine, "newest", full.me!).map(r => r.key);
        assert.deepEqual(a.first.rolePage.keys, keys.slice(0, 50));
        assert.equal(a.first.rolePage.more, keys.length > 50);
        process.env.RN_HIRING_INDEX = "off";
        const reference = await firstPage(member.token, address, { hiring: true });
        delete process.env.RN_HIRING_INDEX;
        assert(JSON.stringify(a) === JSON.stringify(reference), member.id + " " + address);
      }
    }
  }
} finally {
  mock.timers.reset();
  rmSync(w.dir, { recursive: true, force: true });
}
