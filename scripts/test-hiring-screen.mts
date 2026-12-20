// Rolling windows, function-specific counts and compact first-screen context.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { mock } from "node:test";
import { makeWorld } from "./perf-world.mts";

const now = Date.parse("2026-12-19T12:00:00Z");
const day = 86400000;
mock.timers.enable({ apis: ["Date"], now });
const world = makeWorld({ companies: 1800 });
try {
  const env = world.env("http://127.0.0.1:6186");
  Object.assign(process.env, env);
  const seed = JSON.parse(readFileSync(env.RN_INTEL_SEED, "utf8"));
  const state = join(env.RN_DATA_DIR, "intel.json");
  const data = JSON.parse(readFileSync(state, "utf8"));
  const iso = (delta: number) => new Date(now + delta).toISOString();
  seed.builtAt = iso(-7 * day + 30);
  const demand = seed.engagements.filter((e: { fields: { source: string } }) => e.fields.source === "Demand scan");
  const roles: Record<string, unknown> = {};
  for (const [index, e] of demand.slice(0, 120).entries()) {
    roles["seed:" + e.id] = {
      engagementId: e.id, companyId: e.companyId, source: "seed", url: e.fields.posting,
      firstSeen: iso(index % 2 ? -day : -40 * day), lastSeen: iso(-day),
      closedAt: index % 2 ? null : iso(-30 * day + 20), postedAt: iso(-14 * day + 10),
    };
  }
  data.scan = { lastRunAt: null, sources: [], roles };
  writeFileSync(env.RN_INTEL_SEED, JSON.stringify(seed));
  writeFileSync(state, JSON.stringify(data));
  const { buildView } = await import("../lib/table");
  const { firstPage } = await import("../lib/firstPage");
  const read = async (i = 0) => {
    const token = world.ACTIVE[i].token;
    const { scan } = await buildView(token);
    process.env.RN_HIRING_SCREEN = "off";
    const reference = await buildView(token);
    delete process.env.RN_HIRING_SCREEN;
    assert.deepEqual(scan, reference.scan);
    return scan!;
  };
  const start = await read();
  assert(start.opened7! > 0 && start.closed30! > 0);
  for (const i of [1, 2, 3]) await read(i);
  mock.timers.tick(10);
  assert.equal((await read()).opened7, start.opened7);
  mock.timers.tick(1);
  const afterPosting = await read();
  assert(afterPosting.opened7! < start.opened7!);
  mock.timers.tick(9);
  assert.equal((await read()).closed30, 0);
  mock.timers.tick(10);
  assert.equal((await read()).opened7, 0);
  console.log("Posted, closed and first-seen cutoffs and four member summaries passed");
  for (const member of world.ACTIVE.slice(0,3)) {
    for (const tail of ["&f=-&af=1", "", "&s=best", "&q=Sales", "&f=rateKnown", "&t=people"]) {
      const address = "?v=hiring" + (tail.includes("t=people") ? "" : "&t=seats") + tail;
      const options = { hiring: true, since: iso(-60 * day) };
      const a = await firstPage(member.token, address, options);
      process.env.RN_HIRING_SCREEN = "off";
      const b = await firstPage(member.token, address, options);
      delete process.env.RN_HIRING_SCREEN;
      assert(a && b && JSON.stringify(a) === JSON.stringify(b), address);
    }
  }
  console.log("18 first screens matched across default, personalized and fallback routes");
} finally {
  mock.timers.reset();
  rmSync(world.dir, { recursive: true, force: true });
}
