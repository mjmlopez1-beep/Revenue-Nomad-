/**
 * The first day with nothing in the news (RN_FIRSTDAY, lib/firstdayPage.ts), for every function, ideal client and plan of the made-up
 * world of scripts/neverEmptyWorld.mts: five companies, each with a reason, the first with someone who decides when anyone does.
 *
 *   npx tsx scripts/test-first-day-quiet.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { neverEnv, WHO, writeNever } from "./neverEmptyWorld.mts";

const t0 = Date.now();
const dir = mkdtempSync(path.join(tmpdir(), "rn-firstquiet-"));
writeNever(dir, t0);
const file = path.join(dir, "intel.json");
const s = JSON.parse(readFileSync(file, "utf8"));
for (const w of WHO) s.profiles[w.id].firstday = { at: new Date(t0 - 60_000).toISOString(), ...(w.plan === "free" ? {} : { done: new Date(t0).toISOString() }) };
writeFileSync(file, JSON.stringify(s));
Object.assign(process.env, neverEnv(dir), { RN_FIRSTDAY: "1", RN_STARTER_CREDITS: "25" });

let failures = 0;
let passes = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)?.slice(0, 900)})`}`);
};
const T = await import("../lib/table");
const { firstdayStep, firstdayHome } = await import("../lib/firstdayPage");

const seed = JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8")) as { companies: { id: string; fields: { name: string } }[]; contacts: { companyId: string }[] };
const cos = new Map(seed.companies.map((c) => [c.id, c.fields.name] as const));
const names = [...cos.values()];
const bad: Record<string, string[]> = { three: [], named: [], reason: [], five: [], lead: [], decides: [], note: [], tiles: [], free: [] };
const put = (k: string, w: string, v: unknown = "") => bad[k].push(`${w} ${JSON.stringify(v)}`.slice(0, 260));
const members = WHO.filter((w) => w.plan !== "pro");
for (const w of members) {
  if (w.plan === "free") {
    const f = await firstdayStep(w.token);
    if (!f || f.skip || f.picks.length !== 3) put("three", w.id, f);
    else {
      // Their own client is the one name they may read here.
      const own = cos.get(w.own);
      if (names.some((n) => n !== own && JSON.stringify(f).includes(n))) put("named", w.id, f.picks);
      if (f.picks.some((p) => p.name !== null || !/^This company/.test(p.head) || !p.facts)) put("reason", w.id, f.picks);
      await T.perform(w.token, { type: "unlock", entity: "company", id: f.picks[0].id, field: "identity", setup: "firstday" } as never);
    }
    await T.perform(w.token, { type: "firstday", op: "done" } as never);
  }
  const h = await firstdayHome(w.token, null, w.plan === "free" ? Date.now() : t0);
  if (!h?.lead || h.more.length !== 4 || new Set([h.lead, ...h.more].map((c) => c.id)).size !== 5) {
    put("five", w.id, h);
    continue;
  }
  if (!h.lead.name || (h.lead.head.match(/\bThis company\b/) ?? []).length) put("lead", w.id, h.lead);
  if (!h.lead.who) put("decides", w.id, [h.lead.head, h.more.map((c) => c.who?.title ?? c.head)]);
  if (!h.lead.note || !h.lead.note.body.includes(h.lead.who?.name.split(" ")[0] ?? "Hi")) put("note", w.id, h.lead);
  if (!h.lead.why) put("tiles", w.id, h.lead);
  const shut = h.more.filter((c) => c.name === null);
  // A trial names them all; on the plan they had before set-up only what they opened.
  if (w.plan === "trial" ? shut.length : shut.some((c) => names.some((n) => n !== cos.get(w.own) && JSON.stringify(c).includes(n)) || c.who || c.find)) put("free", w.id, h.more);
}
const n = members.length;
const free = members.filter((w) => w.plan === "free").length;
check(`three companies to choose from on the step (${free} members)`, !bad.three.length, bad.three.slice(0, 2));
check("none of them named", !bad.named.length, bad.named.slice(0, 2));
check("each says why, as \"This company\", with its facts", !bad.reason.length, bad.reason.slice(0, 2));
check(`five companies on the first Home (${n} members)`, !bad.five.length, bad.five.slice(0, 2));
check("the first is named", !bad.lead.length, bad.lead.slice(0, 2));
check("the first has someone who decides", !bad.decides.length, [bad.decides.length, ...bad.decides.slice(0, 2)]);
check("and a note to them", !bad.note.length, [bad.note.length, ...bad.note.slice(0, 3)]);
check("and why it is theirs", !bad.tiles.length, [bad.tiles.length, ...bad.tiles.slice(0, 2)]);
check("the others: named in the trial, described on Free", !bad.free.length, bad.free.slice(0, 2));
const one = await firstdayHome(members[0].token);
if (process.env.SHOW) console.log(JSON.stringify(one, null, 1));
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
