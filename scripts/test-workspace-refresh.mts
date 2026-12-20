// Run with node --require ./scripts/loopback-only.cjs --import tsx scripts/test-workspace-refresh.mts
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { makeWorld } from "./perf-world.mts";

const site = "http://127.0.0.1:6170";
const w = makeWorld({ companies: 7400, history: true });
process.once("exit", () => rmSync(w.dir, { recursive: true, force: true }));
for (const k of Object.keys(process.env)) if (/^(RN_|STRIPE_|GOOGLE_|ANTHROPIC_|RESEND_)/.test(k)) delete process.env[k];
Object.assign(process.env, w.env(site), { RN_HIRING_FEED: "1" });
const t = await import("../lib/table");
const { worldOf } = await import("../lib/paths/world");
const seed = await t.loadSeed();
const [a, , , b] = w.ACTIVE;
const feed = async (member: typeof a) => (await t.readHiringFeed(member.token, ""))!.items;
const row = (await feed(a)).find(i => i.locked)!;
const T = t.tableInternals;
const id = w.companies.find(c => T.pubId(c.id) === row.company)!.id;
const start = await t.loadState();
const original = worldOf(seed, start);
const follow = (companyId: string) => t.perform(a.token, { type: "follow", companyId, on: true }, site);
await assert.rejects(follow(row.id)); // Opening ids are not company ids.
await follow(row.company);
const followed = await t.loadState();
assert.equal(T.graph(seed, followed), T.graph(seed, start));
assert(followed.follows[a.id].includes(id));
assert(!followed.follows[b.id]?.includes(id));
const before = followed.ledger.length;
const unlock = () => t.perform(a.token, { type: "unlock", entity: "company", id: row.company, field: "identity" }, site);
const fact = (value: string) => ({ value, status: "live" as const, at: new Date().toISOString(), by: w.WRITER.id });
const [purchases, , reads] = await Promise.all([
  Promise.allSettled([unlock(), unlock()]),
  T.mutate(s => {
    s.values[id + ".industry"] = fact("Audit agency");
    s.values[id + ".hq"] = fact("Newtown, CT");
  }),
  Promise.all(w.ACTIVE.map(feed)),
]);
assert.equal(reads.length, 25);
assert.equal(purchases.filter(p => p.status === "fulfilled").length, 1);
const after = await t.loadState();
assert.deepEqual(after.ledger.slice(before).filter(l => l.memberId === a.id && l.reason === "unlock").map(l => l.delta), [-3]);
assert.notEqual(worldOf(seed, after), original);
assert.equal(worldOf(seed, after).companies.get(id)?.kind, "Audit agency");
for (const m of [a, b]) {
  const current = (await feed(m)).find(i => i.id === row.id)!;
  const detail = await t.hiringCompany(m.token, row.company, row.id);
  assert.equal(current.locked, m === b);
  assert.equal(detail?.locked, m === b);
  if (m === a) assert.equal(current.location, "Newtown, CT");
  const view = await t.buildView(m.token);
  const rec = view.companies.find(c => c.id === row.company)!;
  assert.equal(!!rec.hidden, m === b);
  assert.equal(rec.following, m === a);
}
await t.saved();
console.log("PASS 25 concurrent readers, graph refresh, member-only follow and single unlock debit");
