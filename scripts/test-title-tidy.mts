/**
 * A person's title reads clean everywhere (owner, Dec 23, 2026: ", President & CEO" on a card; lib/titleTidy.ts): no comma,
 * dash, pipe, bullet or space left at its ends, saved or new; punctuation inside stays; nothing left is no title.
 * Every person and company is invented.
 *
 *   npx tsx scripts/test-title-tidy.mts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok && got !== undefined) console.log("      got", JSON.stringify(got)?.slice(0, 900));
};
const { tidyTitle } = await import("../lib/titleTidy");
const { cleanValue, fieldDef } = await import("../lib/tableFields");

console.log("The rule");
const pairs: [string, string][] = [[", President & CEO", "President & CEO"], ["President & CEO,", "President & CEO"], [" - VP Sales", "VP Sales"], ["\u2013 VP Sales \u2014", "VP Sales"], ["| CRO |", "CRO"], ["\u2022 CFO", "CFO"], ["\u00b7 COO \u00b7 ", "COO"], [",, ; CEO ;", "CEO"], ["\u00a0Owner\u200b", "Owner"], [". Founder", "Founder"], ["/ Head of People", "Head of People"]];
check("a comma, dash, pipe, bullet, slash or space at either end goes", pairs.every(([a, b]) => tidyTitle(a) === b), pairs.filter(([a, b]) => tidyTitle(a) !== b).map(([a]) => [a, tidyTitle(a)]));
const kept = ["VP, Sales", "Co-Founder & CEO", "President, CEO and Chairman", "CMO | Advisor", "Sales Mgr.", "Head of R&D (EMEA)", "VP Sales - West", "CFO/COO", "営業", ".NET Lead", "C-Suite Advisor", "Director \u2013 Finance"];
check("real punctuation inside a title stays", kept.every((x) => tidyTitle(x) === x), kept.filter((x) => tidyTitle(x) !== x));
const none = ["", ",", " - ", "|", "\u2022", "...", " , | - ", "\u200b", "&"];
check("nothing left is no title", none.every((x) => tidyTitle(x) === "") && tidyTitle(null) === "" && tidyTitle(undefined) === "");
const f = (k: "title" | "role") => fieldDef(k === "title" ? "contact" : "engagement", k)!;
check("a title a member types is saved clean, and one with nothing in it is asked for again", cleanValue(f("title"), ", President & CEO").value === "President & CEO" && cleanValue(f("role"), "- Fractional VP Sales,").value === "Fractional VP Sales" && !!cleanValue(f("title"), " , - ").error);
const csv = await import("../lib/paths/csv");
const li = csv.parseConnections("First Name,Last Name,URL,Email Address,Company,Position,Connected On\nAda,Tarnlow,,,Larkspur Tools,\", CEO\",02 Jan 2024\nBea,Tarnlow,,,Larkspur Tools,\"-\",02 Jan 2024");
check("a connections file's titles are read clean", li.ok && li.rows[0].p === "CEO" && li.rows[1].p === undefined, li);

/* ---------- saved ones ---------- */

const dir = mkdtempSync(path.join(tmpdir(), "rn-title-"));
// Merlin is loaded before its files are written: a leader's record id is made from their name.
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "title-test" });
const t = await import("../lib/table");
const FAY = t.tableInternals.leaderPersonId("c_a", "Fay Drummond");
const iso = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
const file = path.join(dir, "intel.json");
const person = (id: string, companyId: string, name: string, title: string) => ({ id, companyId, source: "Published engagement", fields: { name, title, relationship: "Decision maker" } });
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: iso(30),
    members: [{ id: "m1", name: "Sal Seller", email: "sal@example.com", title: "Fractional VP Sales", token: "tok-sal" }],
    companies: [
      { id: "c_a", fields: { name: "Larkspur Tools", website: "larkspur.test", industry: "SaaS", employees: "51–200", hq: "Austin, TX" } },
      { id: "c_b", fields: { name: "Quillmoor Labs", website: "quillmoor.test", industry: "SaaS", employees: "51–200", hq: "Austin, TX" } },
    ],
    engagements: [{ id: "e_a", companyId: "c_a", fields: { type: "Fractional", status: "Ended", function: "Marketing", role: "- Fractional CMO,", start: "2024-01", end: "2024-09" } }],
    contacts: [person("p_a", "c_a", "Ada Tarnlow", ", President & CEO"), person("p_b", "c_b", "Bea Wexcombe", "VP, Sales"), person("p_c", "c_b", "Cal Overbeck", " , ")],
  }),
);
const live = (value: string) => ({ value, by: "m1", at: iso(1), status: "live" });
writeFileSync(
  file,
  JSON.stringify({
    ledger: [], conversations: [], names: {}, connector: { alerts: {}, grants: [] }, seen: { m1: iso(1) },
    contacts: [{ id: "p_d", engagementId: null, companyId: "c_b", by: "m1", at: iso(1) }, { id: "p_e", engagementId: null, companyId: "c_b", by: "m1", at: iso(1) }],
    values: { "p_d.name": live("Dov Halloway"), "p_d.title": live("\u2022 Co-Founder & CTO |"), "p_e.name": live("Eli Marchbank"), "p_e.title": live("|") },
    unlocks: Object.fromEntries(["c_a.identity", "c_b.identity", "p_a.name", "p_a.title", "p_b.name", "p_b.title", "p_c.name", "p_d.name", "p_d.title", "p_e.name", `${FAY}.name`, `${FAY}.title`].map((k) => [k, ["m1"]])),
    profiles: { m1: { function: "Sales", title: "Fractional VP Sales |", onboarded: true } },
    leaders: { c_a: { status: "found", checkedAt: iso(2), readAt: iso(2), ok: true, v: 5, by: 5, functions: { Finance: { name: "Fay Drummond", title: "- Chief Financial Officer", level: "C-level", kind: "full-time", how: "team page", url: "https://larkspur.test/team", page: "https://larkspur.test/team", seenAt: iso(2), us: true } } } },
    paths: { m1: { linkedin: { at: iso(1), rows: [{ f: "Gus", l: "Pemberline", c: "Larkspur Tools", p: ", Controller", d: "2024-02-02" }] } } },
    network: { m1: { con: { at: iso(1), companies: { c_b: { domain: "quillmoor.test", meetings: 0, people: [{ key: "ivy@quillmoor.test", email: "ivy@quillmoor.test", name: "Ivy Stanmore", title: "| Head of Sales", src: ["contacts"] }] } }, unmatched: 0, real: 1 } } },
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "title-test", RN_LOGO_LOOKUP: "off", RN_DIGEST: "0", RN_GOOGLE: "1" });
for (const k of ["RESEND_API_KEY", "RN_SCAN", "RN_BILLING", "RN_INTEL_SEED_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const said: string[] = [];
const log = console.log;
console.log = (...a: unknown[]) => void said.push(a.join(" "));
const seed = await t.loadSeed();
const s = await t.loadState();
console.log = log;
console.log("\nWhat is saved already");
const lines = said.filter((x) => x.startsWith("leaders: "));
// Seed: Ada, Cal and the seat's role. State: Dov, the member's own, the leader, the connection, the Google contact. Eli's holds nothing and stays in the file.
check("the start-up line counts them, and only counts", lines.length === 1 && /titles tidied 8$/.test(lines[0]) && !/Ada|Dov|CEO/.test(lines[0]), lines);
const m = (await t.memberById("m1"))!;
const { memberView } = await import("../lib/mcp/view");
const mv = await memberView(m);
const pub = (id: string) => t.tableInternals.pubId(id);
const titles = Object.fromEntries(["c_a", "c_b"].flatMap((c) => mv.byId.get(pub(c))!.people.map(({ p }) => [(p.cells.name as { v?: string }).v, [p.cells.title?.s, (p.cells.title as { v?: string })?.v]])));
check("on every person's record", JSON.stringify([titles["Ada Tarnlow"], titles["Bea Wexcombe"], titles["Dov Halloway"], titles["Fay Drummond"]]) === JSON.stringify([["value", "President & CEO"], ["value", "VP, Sales"], ["value", "Co-Founder & CTO"], ["value", "Chief Financial Officer"]]), titles);
check("  one with nothing left is a title nobody has added yet", titles["Cal Overbeck"][0] === "empty" && titles["Eli Marchbank"][0] === "empty", [titles["Cal Overbeck"], titles["Eli Marchbank"]]);
const O = { member: m, origin: "https://post.example.com" };
const { waysIn } = await import("../lib/mcp/ways");
const { getCompany } = await import("../lib/mcp/tools");
const W = await import("../lib/paths/ways");
const P = await import("../lib/paths/index");
const out = {
  "the member's own data": mv.view,
  "the paths": ["c_a", "c_b"].map((id) => W.routesOf(seed, s, m, id)),
  "the people they know": await P.knownView("tok-sal"),
  "the connector's answers": [await getCompany(O as never, { company: pub("c_a") } as never), await getCompany(O as never, { company: pub("c_b") } as never), await waysIn(O as never, { company_id: pub("c_a") })],
};
const DIRTY = /"\s*[,|\u2022\u00b7\u2013-]\s*(President|Co-Founder|Chief|Controller|Head of|Fractional)|(CTO|CMO|VP Sales)\s*[|,]\s*"/;
for (const [k, v] of Object.entries(out)) {
  const j = JSON.stringify(v);
  check(`${k}: no title starts or ends with punctuation`, !DIRTY.test(j), j.match(/.{40}"\s*[,|\u2022\u2013-]\s*(President|Co-Founder|Chief|Controller|Head of|Fractional).{20}/)?.[0]);
}
check("  and they do have them", /President & CEO/.test(JSON.stringify(out["the paths"])) && /Controller/.test(JSON.stringify(out["the people they know"])) && /Head of Sales/.test(JSON.stringify(out["the people they know"])), JSON.stringify(out["the people they know"]).slice(0, 600));
const ownOf = (await import("../lib/memberName")).ownTitle;
check("a member's own title too", ownOf(s.profiles.m1) === "Fractional VP Sales" && ownOf({ title: ", CRO" }) === "CRO");
const add = await t.perform("tok-sal", { type: "fill", entity: "contact", id: pub("p_e"), field: "title", value: ", Head of Product" } as never, "").then(() => "ok", (e: Error) => e.message);
const now = await t.loadState();
check("a member can add the title where nothing was left, and it is saved clean", now.values["p_e.title"].value === "Head of Product", [add, now.values["p_e.title"]]);
rmSync(dir, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "OK"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
