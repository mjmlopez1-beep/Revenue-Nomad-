// Fixed synthetic member views. Run with node --import tsx scripts/test-role-pages.mts
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { makeWorld } from "./perf-world.mts";
const world = makeWorld();
try {
  Object.assign(process.env, world.env("http://127.0.0.1:6186"));
  const { firstPage } = await import("../lib/firstPage");
  const { roleAnswer, readRoleWindow } = await import("../lib/rolePage");
  const { roleQuery } = await import("../app/post/hiring/roleQuery");
  const { sortRoles, chipRows, HIRE_SORTS } = await import("../app/post/hiring/hiringModel");
  const { deriveAll, rowsFor, hireCounts, EMPTY_FILTERS, isOpenRole } = await import("../app/post/model");
  const { packCompany } = await import("../lib/viewWire");
  for (const member of world.ACTIVE.slice(0, 3)) {
    let initialView!: import("../lib/tableTypes").View;
    const answer = await firstPage(member.token, "?v=hiring&t=seats&af=1&f=-", {
      hiring: true,
      built: (v) => {
        initialView = v;
      },
    });
    assert(answer && "view" in answer && answer.first.rolePage && !answer.first.hiringComplete);
    const { buildView } = await import("../lib/table");
    const full = await buildView(member.token);
    assert(initialView.companies.length < full.companies.length, "first screen assembled unrelated companies");
    const me = full.me!;
    const source = new Map(full.companies.map((c) => [c.id, c]));
    const h = hireCounts(rowsFor("engagements", deriveAll(full.companies)), EMPTY_FILTERS, me);
    assert(h.all.length > 300);
    const expected = sortRoles(h.all, "newest", me).map((r) => r.key);
    assert.deepEqual(answer.first.rolePage.keys, expected.slice(0, 50));
    const { hiringView } = await import("../lib/firstPage");
    assert(!initialView.benchmarks);
    assert(JSON.stringify(hiringView(initialView)) === JSON.stringify(hiringView(full)), "skipping rates changed the initial hiring view");
    const snapshot = hiringView(await buildView(member.token, { hiring: "only" }));
    assert(JSON.stringify(snapshot) === JSON.stringify(hiringView(full)), "indexed snapshot must match the complete view");
    assert(snapshot.companies.length < full.companies.length);
    const { packedViewBytes } = await import("../lib/viewBytes");
    const { unpackView } = await import("../lib/viewWire");
    const packed = await packedViewBytes(snapshot, () => {});
    const decoded = unpackView(JSON.parse(packed.body.toString()));
    assert.equal(decoded.me?.id, me.id);
    assert.deepEqual(decoded.companies.map(packCompany), snapshot.companies.map(packCompany));
    const eligible = new Set(full.companies.filter(c => c.engagements.some(e => e.opened || isOpenRole(e))).map(c => c.id));
    for (const c of snapshot.companies) {
      eligible.delete(c.id);
      assert.deepEqual(packCompany(c), packCompany(source.get(c.id)!));
    }
    assert.equal(eligible.size, 0);
    const scoped = hireCounts(rowsFor("engagements", deriveAll(snapshot.companies)), EMPTY_FILTERS, me);
    assert.deepEqual(scoped.all.map(r => r.key), h.all.map(r => r.key));
    assert.deepEqual(scoped.mine.map(r => r.key), h.mine.map(r => r.key));
    console.log(me.id, snapshot.companies.length, "hiring companies out of", full.companies.length);
    const query = roleQuery(EMPTY_FILTERS, true, "newest");
    const visible = await firstPage(member.token, "?v=hiring&t=seats&af=1&f=-", { hiring: true, visibleOnly: true });
    assert(visible && "view" in visible && visible.first.rolePage);
    assert.deepEqual(visible.first, answer.first);
    assert.deepEqual(visible.view.companies, roleAnswer(snapshot, query, "").companies);
    assert(visible.view.companies.length <= 50);
    console.log("initial company count", member.id, answer.view.companies.length, visible.view.companies.length);
    const actual: string[] = [];
    let pages = 0;
    do {
      const part = roleAnswer(snapshot, query, actual.at(-1) ?? "");
      if (pages === 1 || pages === 5 || !part.page.more) {
        const cursor = actual.at(-1)!;
        const then = performance.now();
        const fast = await readRoleWindow(member.token, query, cursor);
        const ms = performance.now() - then;
        assert(fast, "expected a ranked cursor hit");
        assert.deepEqual(fast, part);
        console.log("verified page", pages + 1, "records", fast.companies.length, "ms", Math.round(ms));
        assert.equal(await readRoleWindow(member.token, query + "&chips=rate", cursor), null);
        assert.equal(await readRoleWindow("unknown", query, cursor), null);
      }
      assert.equal(part.member, me.id);
      assert(!part.reset && part.page.keys.length <= 50 && part.page.keys.length > 0);
      for (const c of part.companies) assert.deepEqual(c, packCompany(source.get(c.id)!));
      actual.push(...part.page.keys);
      assert(actual.length <= expected.length);
      pages++;
      if (!part.page.more) break;
    } while (true);
    assert.deepEqual(actual, expected);
    if (process.env.PERF_WINDOWS === "1") {
      // Alternate order and compare the complete packed payload every time.
      const timing = { direct: [] as number[], rebuild: [] as number[] };
      for (let i = 0; i < 12; i++) {
        const after = expected[49 + 50 * i];
        const reference = roleAnswer(snapshot, query, after);
        for (const direct of [i % 2 === 0, i % 2 !== 0]) {
          const start = performance.now();
          const result = direct ? await readRoleWindow(member.token, query, after)
            : roleAnswer(await buildView(member.token, { hiring: "only" }), query, after);
          timing[direct ? "direct" : "rebuild"].push(performance.now() - start);
          assert.deepEqual(result, reference);
        }
      }
      console.log("cursor timings", me.id, JSON.stringify(timing));
    }
    const reset = roleAnswer(snapshot, query, "not-a-role");
    assert(reset.reset);
    assert.deepEqual(reset.page.keys, expected.slice(0, 50));
    for (const sort of HIRE_SORTS) {
      for (const chips of [[], ["fresh"], ["rate"], ["icp"]] as const) {
        const page = roleAnswer(snapshot, roleQuery(EMPTY_FILTERS, false, sort.key, chips), "");
        const first = sortRoles(chipRows(h.mine, chips, { ways: null, me }), sort.key, me).slice(0, 50);
        assert.deepEqual(
          page.page.keys,
          first.map((r) => r.key),
        );
      }
    }
    console.log(me.id, actual.length, "roles", pages, "pages, 24 sort/filter combinations, exact records and key order");
  }
  // Two free members ask for the same page. A synthetic unlock changes
  // the next answer for one member, without opening that company to the other.
  const { buildView, perform, saved } = await import("../lib/table");
  const query = roleQuery(EMPTY_FILTERS, true, "newest");
  const [a, b] = [world.ACTIVE[0], world.ACTIVE[3]];
  const read = async (token: string) => roleAnswer(await buildView(token, { hiring: "only" }), query, "").companies;
  const left = await read(a.token);
  const right = await read(b.token);
  const beforeWrite = roleAnswer(await buildView(a.token, { hiring: "only" }), query, "").page.keys.at(-1)!;
  assert(await readRoleWindow(a.token, query, beforeWrite));
  assert.equal(await readRoleWindow(world.ACTIVE[5].token, query, beforeWrite), null);
  const locked = left.find((c) => c.hidden && right.some((r) => r.id === c.id && r.hidden));
  assert(locked, "fixture needs one shared lock");
  await perform(a.token, { type: "unlock", entity: "company", id: locked.id, field: "identity" }, "http://127.0.0.1:6186");
  assert.equal(await readRoleWindow(a.token, query, beforeWrite), null, "unlock invalidates rank");
  const mine = (await read(a.token)).find((c) => c.id === locked.id);
  const theirs = (await read(b.token)).find((c) => c.id === locked.id);
  assert(mine && !mine.hidden && mine.name);
  const { HIDDEN_COMPANY } = await import("../lib/tableFields");
  assert(theirs && theirs.hidden && theirs.name === HIDDEN_COMPANY);
  assert.notEqual(mine.name, HIDDEN_COMPANY);
  assert.deepEqual(
    theirs,
    right.find((c) => c.id === locked.id),
  );
  // Warm both views before a second unlock. A write must invalidate the
  // buyer's projected counts without changing the other member's locks.
  const address = "?v=hiring&t=seats&af=1&f=-";
  const next = left.find(c => c.id !== locked.id && c.hidden && right.some(r => r.id === c.id && r.hidden));
  assert(next);
  for (const m of [a, b]) await firstPage(m.token, address, { hiring: true });
  await perform(a.token, { type: "unlock", entity: "company", id: next.id, field: "identity" }, "http://127.0.0.1:6186");
  for (const m of [a, b]) {
    const indexed = await firstPage(m.token, address, { hiring: true });
    assert(indexed && "view" in indexed);
    const record = indexed.view.companies.find(c => c.id === next.id);
    assert(record && !!record.hidden === (m === b));
    process.env.RN_HIRING_INDEX = "off";
    const reference = await firstPage(m.token, address, { hiring: true });
    delete process.env.RN_HIRING_INDEX;
    assert(JSON.stringify(indexed) === JSON.stringify(reference), "stale projected view after a write");
  }
  await saved();
  console.log("Next page read reflects the unlock for its owner only");
} finally {
  // The backup snapshot can finish after saved() resolves.
  process.once("exit", () => rmSync(world.dir, { recursive: true, force: true }));
}
