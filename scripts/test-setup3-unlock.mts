/**
 * What the shorter set-up's two unlocks charge (RN_SETUP3; owner, Dec 30, 2026): "Unlock company" on Free, and "Unlock email" where
 * companies open free. In process, on the made-up world of scripts/homeLoopWorld.mts.
 *
 *   npx tsx scripts/test-setup3-unlock.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";

let failures = 0;
let passes = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)?.slice(0, 600)})`}`);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-setup3u-"));
writeWorld(dir);
const file = path.join(dir, "intel.json");
const s0 = JSON.parse(readFileSync(file, "utf8"));
const FREE: Who[] = ["FREE", "CAL", "CALM", "AWAY", "LONG"];
for (const k of [...FREE, "TRIAL", "NEW", "DAY1", "AWAY"] as Who[]) {
  delete s0.profiles[ID[k]];
  delete s0.pipeline[ID[k]];
}
for (const k of FREE) s0.billing.members[ID[k]] = s0.billing.members[ID.FREE];
// AWAY is on the trial too, and knows nobody at these companies.
for (const at of ["network", "paths"]) delete s0[at]?.[ID.AWAY];
s0.billing.members[ID.AWAY] = s0.billing.members[ID.TRIAL];
const past = new Date(Date.now() - 86_400_000 * 9).toISOString();
// CALM has 2 credits left. Pro member DAY1 has Tom's email in what Google showed them.
s0.ledger.push({ memberId: ID.CALM, delta: -23, reason: "adjust", ref: "made-up", at: past });
s0.network[ID.DAY1] = { found: past, google: { email: "sky.loop@example.com", status: "ok", scopes: [], at: past, connectedAt: past }, con: { at: past, companies: {}, unmatched: 0, real: 0, loose: [{ key: "tom@northwindlabs.example", email: "Tom@NorthwindLabs.example", src: ["contacts"], name: "Tom Marshmade" }] } };
writeFileSync(file, JSON.stringify(s0));
const seedFile = path.join(dir, "intel-seed.json");
const seed = JSON.parse(readFileSync(seedFile, "utf8"));
const mail = (id: string, companyId: string, name: string, title: string, email: string | null, more = {}) => ({ id, companyId, fields: { source: "Research", name, title, ...(email ? { email } : {}), ...more } });
seed.contacts = [
  ...seed.contacts.filter((c: { companyId: string }) => !["c_lpnorthwind", "c_lpbrightline", "c_lpcobaltrob", "c_lpfernhill", "c_lpmapleton"].includes(c.companyId)),
  mail("p_tom", "c_lpnorthwind", "Tom Marshmade", "CEO", "tom@northwindlabs.example"),
  mail("p_cal", "c_lpbrightline", "Cali Shoremade", "CEO", "cali@brightlinehealth.example", { person_location: "San Diego, California" }),
  mail("p_far", "c_lptidewater", "Farah Yondermade", "CEO", "farah@tidewaterapps.example"),
  mail("p_none", "c_lpfernhill", "Nora Blankmade", "CEO", null),
];
writeFileSync(seedFile, JSON.stringify(seed));
Object.assign(process.env, worldEnv(dir), { RN_SETUP3: "1" });
for (const k of [...WORLD_UNSET, "RN_FIRST_REPLY"]) delete process.env[k];

const T = await import("../lib/table");
const { firstPicks } = await import("../lib/firstPicks");
const { movesFor } = await import("../lib/movesView");
const { performPipeline } = await import("../lib/pipelineActions");
const { ICP } = await import("./homeLoopWorld.mts");
const act = async (k: Who, a: Record<string, unknown>): Promise<string> => {
  try {
    return (await T.perform(TOK[k], a as never)).message;
  } catch (e) {
    return `refused: ${(e as Error).message}`;
  }
};
const credits = async (k: Who) => (await T.buildView(TOK[k])).me!.credits;
const lines = async (k: Who, end: string) => (await T.loadState()).ledger.filter((l) => l.memberId === ID[k] && l.reason === "unlock" && l.ref.endsWith(end));
const ready = (k: Who) => act(k, { type: "profile", function: "Sales", icp: ICP, onboarded: true, setup3: true });
const unlock = (id: string, setup: string) => ({ type: "unlock", entity: "company", id, field: "identity", setup });
const pin = async (k: Who) => ((await movesFor(TOK[k])) as { me: { freeMove?: string } } | null)?.me.freeMove;

console.log("\n1. Free: one company, one charge");
{
  await ready("FREE");
  const f = (await firstPicks(TOK.FREE))!;
  const free = await pin("FREE");
  check("today has a free company", !!free);
  check("the free one is not on the screen", f.picks.length > 1 && !f.picks.some((p) => p.id === free) && f.picks[0].can === "unlock", f.picks.map((p) => [p.id === free, p.can]));
  check("the price and what they have are the real ones", f.unlock?.price === 3 && f.unlock.credits === 25, f.unlock);
  const day = f.unlock!.day;
  check("the free one is refused, whatever a page sends", /^refused/.test(await act("FREE", unlock(free!, day))) && (await credits("FREE")) === 25);
  check("a page from yesterday is refused", /^refused/.test(await act("FREE", unlock(f.picks[0].id, "2026-01-01"))) && (await credits("FREE")) === 25);
  await Promise.all([act("FREE", unlock(f.picks[0].id, day)), act("FREE", unlock(f.picks[0].id, day))]);
  check("a double tap is one charge", (await credits("FREE")) === 22 && (await lines("FREE", ".identity")).length === 1, await credits("FREE"));
  await act("FREE", unlock(f.picks[1].id, day));
  check("a retry on another company charges nothing", (await credits("FREE")) === 22 && (await lines("FREE", ".identity")).length === 1);
  const o = (await firstPicks(TOK.FREE))!.opened;
  check("the payoff: its real name, 3 spent, 22 left, not in the pipeline yet", !!o?.name && o.id === f.picks[0].id && o.spent === 3 && o.left === 22 && !o.added, o);
  await performPipeline(TOK.FREE, { type: "pipeline.add", companyIds: [o!.id] } as never);
  check("then in the pipeline", (await firstPicks(TOK.FREE))!.opened?.added === true);
  check("Home still has today's free company", !!(await pin("FREE")) && (await pin("FREE")) !== o!.id);
  await act("FREE", { type: "profile", function: "Sales", onboarded: true, setup3: true });
  await act("FREE", unlock(f.picks[1].id, day));
  check("set-up saved twice is still one charge", (await credits("FREE")) === 22, await credits("FREE"));
}

console.log("\n2. Too few credits, and who may not use it");
{
  await ready("CALM");
  const f = (await firstPicks(TOK.CALM))!;
  check("2 credits are said", f.unlock?.credits === 2 && f.picks[0]?.can === "unlock", f.unlock);
  await act("CALM", unlock(f.picks[0].id, f.unlock!.day));
  check("the server charges nothing", (await credits("CALM")) === 2 && (await lines("CALM", ".identity")).length === 0);
  await act("CAL", { type: "profile", function: "Sales", icp: ICP, onboarded: true });
  check("a member of the old set-up is refused", /^refused/.test(await act("CAL", unlock(f.picks[0].id, f.unlock!.day))) && (await credits("CAL")) === 25);
}

console.log("\n3. The trial and Pro: one email, one charge");
const three = async (k: Who) => {
  await ready(k);
  const f = (await firstPicks(TOK[k]))!;
  check(`${k}: no email is offered before a company is added`, !f.email && !f.unlock);
  const ids = f.picks.filter((p) => p.can === "add" || p.can === "open-add").map((p) => p.id);
  const north = T.tableInternals.pubId("c_lpnorthwind");
  const add = [north, ...ids.filter((x) => x !== north)].slice(0, 3);
  for (const id of add) await act(k, { type: "unlock", entity: "company", id, field: "identity", from: "crystal", free: true });
  await performPipeline(TOK[k], { type: "pipeline.add", companyIds: add, from: "crystal" } as never);
  return (await firstPicks(TOK[k]))!.email;
};
const email = (id: string) => ({ type: "unlock", entity: "contact", id, field: "email", setup: "email" });
{
  process.env.RN_FIRST_REPLY = "1";
  const was = await credits("TRIAL");
  const m = await three("TRIAL");
  check("the trial: Tom, who can hire at Northwind, for 3 credits", m?.name === "Tom Marshmade" && m.title === "CEO" && m.co.name === "Northwind Labs" && m.price === 3 && !m.open, m);
  check("the address is not in the answer before it is paid", !JSON.stringify(m).includes("@"));
  await Promise.all([act("TRIAL", email(m!.id)), act("TRIAL", email(m!.id))]);
  const l = await lines("TRIAL", ".email");
  check("a double tap is one charge of 3, with free first emails switched on too", l.length === 1 && l[0].delta === -3 && (await credits("TRIAL")) === was - 3, l);
  const o = (await firstPicks(TOK.TRIAL))!.email;
  check("then the email, 3 spent and the real number left", o?.open === "tom@northwindlabs.example" && o.price === 3 && o.left === was - 3, o);
  const { planPeople } = await import("../lib/firstReplyServer");
  check("the email they bought is not on Home's free list", !(await planPeople(TOK.TRIAL)).has(m!.id));
  // The same offer, left without buying: that person is never free on Home afterwards. The others there still are.
  const n = await three("AWAY");
  for (const e of (await T.loadState()).pipeline![ID.AWAY]!.entries) await performPipeline(TOK.AWAY, { type: "pipeline.remove", id: e.id } as never);
  const { homeDay } = await import("../lib/dayList");
  const day = await homeDay(TOK.AWAY);
  const free = await planPeople(TOK.AWAY);
  check("Home's plan asks them to write to that same person", !!day?.reply?.picks.some((p) => /Write to Tom/.test(p.sub)), day?.reply?.picks.map((p) => p.co.name));
  check("offered for 3 credits in set-up: not free on Home", n?.name === "Tom Marshmade" && !free.has(n.id) && !day?.reply?.free.people.includes(n.id), { free: [...free], n: n?.id });
  const had = await credits("AWAY");
  await act("AWAY", { type: "unlock", entity: "contact", id: n!.id, field: "email", contactPrice: 3 });
  check("bought from Home later, it is 3 credits", (await credits("AWAY")) === had - 3, { had, now: await credits("AWAY") });
  delete process.env.RN_FIRST_REPLY;
}
{
  const m = await three("DAY1");
  check("an email in their own contacts is never offered, nor someone in California, nor one with no email", !m, m);
}
{
  const m = await three("NEW");
  check("Pro: the same screen", m?.name === "Tom Marshmade" && m.price === 3, m);
  const far = T.tableInternals.pubId("p_far");
  await act("NEW", { type: "unlock", entity: "company", id: T.tableInternals.pubId("c_lptidewater"), field: "identity" });
  check("a person at a company they did not add is refused", /^refused: Merlin has new/.test(await act("NEW", email(far))));
  check("nothing went before the tap", !(await T.loadState()).ledger.some((l) => l.memberId === ID.NEW && l.delta < 0));
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
