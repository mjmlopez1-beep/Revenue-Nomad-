/**
 * RN_CASES=1 while Evidence Bank is "Coming soon" (RN_SOON=evidence) and before Privacy 1.12's day (lib/cases/who.ts; Dec 31, 2026): what
 * the switch does goes member by member. 1.11, which holds until that day for members from before, says Merlin does not take the reviews.
 *
 *  1. Who: an admin; a member it is not soon for and 1.12 holds for. Nobody else.
 *  2. The number of reviews on a Revenue Nomad profile is kept for them alone, and one kept before goes at a start, with a count in the log.
 *  3. The rest of the switch the same way: the menu, the page's routes, a client added to Merlin, a link's page, a sent proposal, the agent.
 *
 *   npx tsx scripts/test-reviews-count.mts
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  process.stdout.write(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}\n`);
};
const logged: string[] = [];
for (const k of ["log", "info", "warn", "error"] as const) console[k] = (...a: unknown[]) => void logged.push(a.map(String).join(" "));

/* The clock: the evening before 1.12's day, then after noon UTC on it. */
const realNow = Date.now;
const setNow = (iso: string) => ((at, from) => (Date.now = () => at + (realNow() - from)))(Date.parse(iso), realNow());
setNow("2026-12-31T18:00:00Z");
const AT = new Date(Date.now()).toISOString();

const answer = (name: string) => ({
  found: true,
  profile: { role_category: "revenue_operations", headline: null, industries: [], hourly_rate: null, availability: null, reputation_index: null, profile_url: `https://revenuenomad.com/operators/${name}-made-up` },
  engagements: [{ company: "Kitebright", role: "Fractional Head of RevOps", start_date: "2025-01-01", end_date: null, is_current: true }],
  review_summary: { count: 3 },
});
const mock = createServer((req, res) => {
  const email = new URL(req.url!, "http://x").searchParams.get("email") ?? "";
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(answer(email.split("@")[0])));
});
await new Promise<void>((ok) => mock.listen(0, "127.0.0.1", ok));

const WHO = ["ada", "second", "old", "early", "fresh", "anew"];
const dir = mkdtempSync(path.join(tmpdir(), "rn-reviews-"));
const members = WHO.map((k) => ({ id: `mem_${k}`, name: `${k[0].toUpperCase()}${k.slice(1)} Madeup`, email: `${k}@example.com`, title: "Fractional RevOps", token: `tok-${k}-reviews-0001` }));
const tok = (k: string) => `tok-${k}-reviews-0001`;
const kept = (n: string) => ({ at: AT, found: true, data: { headline: null, fn: null, industries: [], rate: null, availability: null, reputation: null, profileUrl: `https://revenuenomad.com/operators/${n}-made-up`, reviews: 3, engagements: [] }, read: { at: AT, keys: ["k1"], reviews: 3 } });
const aCase = (client: string) => ({
  id: "ev_1", title: "Win rate up", clientNamed: true, clientName: client, clientLabel: "A software company", role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "2025-09", hours: "", size: "", revenue: "", motion: "", industry: "", soldTo: "", problems: [], workType: [],
  outcomes: [{ k: "Win rate", before: "18%", after: "31%" }], workedWith: [], answers: { problem: "The founders closed every deal and the forecast was a guess each month.", did: "Wrote the sales playbook and ran the weekly deal review with the team.", numbers: "" }, text: "Win rate went from 18% to 31%.", textBy: "template", showOnCard: false, usedIn: [], status: "ready", createdAt: AT, updatedAt: AT,
});
const SHARE = (k: string) => ({ id: `cs_${k}aaaaaaaa`, token: k.padEnd(32, "x"), caseId: "ev_1", to: { name: "Marcus Bell" }, hideClient: false, on: true, createdAt: AT, opens: [], readers: [], secs: 0, reached: [] });
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: AT, members, companies: [{ id: "c_one", fields: { name: "Kitebright" } }], engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    flags: { rnSignIn: true }, members: [], billing: { members: Object.fromEntries(members.map((m) => [m.id, { proUntil: "2027-03-01T00:00:00.000Z", paidSince: "2026-10-01T00:00:00.000Z", subscriptionId: "sub_made_up", interval: "month" }])), events: [], payments: [], ended: [] }, ledger: [], values: {}, unlocks: {}, seen: {},
    // old: from before any version was agreed to. early: joined with 1.11. fresh and anew: joined with 1.12.
    grow: { agreed: { mem_early: { v: "1.11", at: AT, how: "join" }, mem_fresh: { v: "1.12", at: AT, how: "join" }, mem_anew: { v: "1.12", at: AT, how: "join" }, mem_second: { v: "1.9", at: AT, how: "join" } } },
    profiles: Object.fromEntries(members.map((m) => [m.id, { onboarded: true, function: "RevOps" }])),
    rnlink: { mem_ada: kept("ada"), mem_old: kept("old"), mem_early: kept("early"), mem_fresh: kept("fresh") },
    evidence: { mem_ada: [aCase("Alderbrook Labs")], mem_early: [aCase("Birchwell Software")], mem_fresh: [aCase("Copperline Tools")] },
    caseShare: { mem_ada: [SHARE("ada")], mem_early: [SHARE("early")] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ADMIN_EMAILS: "ada@example.com,second@example.com", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_DIGEST: "0", RN_ID_SECRET: "reviews-id-secret-made-up", RN_SCHEDULER: "0",
  RN_PLATFORM: "1", REVENUE_NOMAD_API_KEY: "0123456789abcdef".repeat(4), RN_PLATFORM_BASE: `http://127.0.0.1:${(mock.address() as AddressInfo).port}`, RN_UI2: "on", RN_UI3: "on",
  RN_CASES: "1", RN_SOON: "evidence",
});
for (const k of ["RN_SCAN_TEST", "RN_CASE_PAGES", "RN_PULSE_CASE", "RN_BILLING", "RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "DATABASE_URL"]) delete process.env[k];

const T = await import("../lib/table");
const L = await import("../lib/rnlink");
const X = (await import("../lib/rnlink/expire")) as typeof import("../lib/rnlink/expire") & Record<string, unknown>;
const R = await import("../app/api/cases/route");
const PDF = await import("../app/api/cases/pdf/route");
const AG = await import("../app/api/agent/route");
const CS = await import("../lib/caseShare/store");
const NM = await import("../lib/cases/named");
const J = await import("../lib/jobs");
const req = (k: string, body?: unknown) => new NextRequest("https://post.example.com/api/x", { method: body ? "POST" : "GET", headers: { cookie: `rn_table=${tok(k)}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
const counts = async () => ((s) => Object.fromEntries(WHO.map((k) => [k, s.rnlink?.[`mem_${k}`]?.data?.reviews ?? null])))(await T.loadState());
const has = async (k: string) => JSON.stringify((await T.buildView(tok(k))).me ?? {}).includes('"cases":true');
const status = async (k: string) => (await R.GET(req(k), undefined as never)).status;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const each = async <V,>(f: (k: string) => Promise<V>) => Object.fromEntries(await Promise.all(WHO.map(async (k) => [k, await f(k)] as const)));

await T.loadSeed();
process.stdout.write("\n1. The evening before, Evidence Bank Coming soon for members\n");
check("the numbers are on file as the first evening left them", same(await counts(), { ada: 3, second: null, old: 3, early: 3, fresh: 3, anew: null }));
await J.schedulerTick(Date.now()).catch(() => null);
check("a start takes them off everyone but the admin", same(await counts(), { ada: 3, second: null, old: null, early: null, fresh: null, anew: null }), await counts());
{
  const s = await T.loadState();
  check("...the rest of the answer stays, the read marks too", s.rnlink!.mem_early.found === true && !!s.rnlink!.mem_early.data?.profileUrl && same(s.rnlink!.mem_early.read, { at: AT, keys: ["k1"] }) && s.rnlink!.mem_ada.read?.reviews === 3, s.rnlink!.mem_early);
  const line = logged.filter((l) => /number of reviews/.test(l));
  check("...and the log says how many, and no one", line.length === 1 && /off 3 kept answers/.test(line[0]) && !/mem_|example\.com|early|fresh/i.test(line[0]), line);
  check("a second look writes nothing", typeof X.dropReviewCounts === "function" && (await X.dropReviewCounts()) === 0);
}
for (const k of WHO) await L.rnLinkFor(tok(k), { again: true });
check("a new lookup keeps the number for the two admins alone", same(await counts(), { ada: 3, second: 3, old: null, early: null, fresh: null, anew: null }), await counts());
check("...and everyone's profile was found", WHO.every((k) => (logged.filter((l) => l === "rnlink outcome=found").length >= WHO.length) && !!k));
check("Evidence Bank is in the menu for the admins alone: a member's stays in Settings, Coming soon", same(await each(has), { ada: true, second: true, old: false, early: false, fresh: false, anew: false }), await each(has));
check("its page answers the admins, and refuses a member as before", same(await each(status), { ada: 200, second: 200, old: 403, early: 403, fresh: 403, anew: 403 }), await each(status));
{
  const tools = await each(async (k) => JSON.stringify(await (await AG.GET(req(k), undefined as never)).json()).includes("case_study_steps"));
  check("the connector's page names the new tool to the admins alone", tools.ada === true && !tools.early && !tools.fresh, tools);
}
const name = async (k: string, client: string) => T.tableInternals.mutate((s, seed) => (NM.nameTyped(seed, s, `mem_${k}`, null, { ...aCase(client), companyId: null, seatId: null } as never, Date.now()), s.companies.some((c) => c.name === client)));
check("a client on a finished case goes on Merlin for an admin, not for a member", (await name("ada", "Alderbrook Labs")) && !(await name("early", "Birchwell Software")) && !(await name("fresh", "Copperline Tools")));
{
  const tk = (k: string) => SHARE(k).token;
  const [a, e] = [await CS.casePage(tk("ada")), await CS.casePage(tk("early"))];
  check("a link a member sent before reads as it did: no new page, no Talk, no time on each part", a.status === "ok" && !!a.case?.kit && e.status === "ok" && !!e.case && !e.case.kit, { a: a.status, e: e.status });
}

{
  const { makeServer } = await import("../lib/mcp/server");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const ask = async (k: string) => {
    const [x, y] = InMemoryTransport.createLinkedPair();
    // As app/api/mcp/route.ts makes it: whose tools they are, and what this request calls.
    await makeServer({ member: (await T.memberById(`mem_${k}`))!, origin: "https://post.example.com", app: "Claude", cases: T.casesFor(await T.loadState(), `mem_${k}`), calls: ["case_study_steps"] } as never).connect(y);
    const client = new Client({ name: "qa", version: "1" });
    await client.connect(x);
    const r = (await client.callTool({ name: "case_study_steps", arguments: {} }).catch((e: Error) => ({ isError: true, content: [{ text: e.message }] }))) as { isError?: boolean; content: { text: string }[] };
    return { error: !!r.isError, said: r.content[0].text };
  };
  const [a, e] = [await ask("ada"), await ask("early")];
  check("an app that asks for the steps gets them for an admin", !a.error && /"can_use":true/.test(a.said), a);
  check("...and for a member one plain answer, never an error", !e.error && /"can_use":false/.test(e.said) && /coming soon/.test(e.said) && !/save_evidence_case/.test(e.said), e);
}
{
  // Hidden after it was sent. Hiding a name waits for nobody's date.
  const E = await import("../lib/evidence/store");
  const { docAsPrinted } = await import("../lib/evidence/printed");
  const sent = { title: "Proposal", version: 1, company: "Millbrook AI", from: { name: "Early Madeup", title: "" }, to: { name: "Dana Whitfield", title: "", email: "" }, preparedAt: AT, blocks: [{ title: "Proof", kind: "proof", text: "Birchwell Software: win rate went from 18% to 31%." }] };
  const reads = async () => JSON.stringify(docAsPrinted(await T.loadSeed(), await T.loadState(), "mem_early", structuredClone(sent) as never, { name: "Millbrook AI" }));
  await T.tableInternals.mutate((s) => {
    s.caseShare!.mem_early.push({ ...SHARE("early"), id: "cs_earlypaper", token: "earlypaper".padEnd(32, "x"), short: "abcd2345efgh", paper: true } as never);
    s.evidence!.mem_early[0].page = { brand: { domain: "birchwell.example", c: "#1f5f4a", a: "#f2d08a", at: AT } } as never;
  });
  check("a sent proposal names the client while the case does", (await reads()).includes("Birchwell"));
  await E.saveCase(tok("early"), { id: "ev_1", clientNamed: false });
  const s = await T.loadState();
  const links = s.caseShare!.mem_early;
  check("the member hides the client: the sent proposal's reader sees no name", s.evidence!.mem_early[0].clientNamed === false && !(await reads()).includes("Birchwell"), await reads());
  check("...nor does anyone with a link sent before, and the address that named them ends", links.every((l) => l.hideClient || l.paper) && links.find((l) => l.paper)!.short !== "abcd2345efgh" && !JSON.stringify([await CS.casePage(links[0].token), await CS.casePage(links[1].token)]).includes("Birchwell"), links);
  check("...and the client's color and logo are gone", !s.evidence!.mem_early[0].page?.brand);
  await T.tableInternals.mutate((d) => void ((d.caseShare!.mem_early = [SHARE("early")] as never), (d.evidence!.mem_early = [aCase("Birchwell Software")] as never)));
}

{
  // The spelling put right is the same company: what was sent keeps working, and keeps its look. Another company is not.
  const E = await import("../lib/evidence/store");
  const S = await import("../lib/cases/store");
  const shared = async (k: string, clientName: string) => {
    await T.tableInternals.mutate((d) => {
      d.caseShare![`mem_${k}`] = [SHARE(k), { ...SHARE(k), id: `cs_${k}paper`, token: `${k}paper`.padEnd(32, "x"), short: "abcd2345efgh", paper: true }] as never;
      d.evidence![`mem_${k}`] = [{ ...aCase(clientName), page: { brand: { domain: "birchwell.example", c: "#1f5f4a", a: "#f2d08a", at: AT } } }] as never;
    });
  };
  const links = async (k: string) => (await T.loadState()).caseShare![`mem_${k}`];
  const opens = async () => (await CS.casePage("birchwel-marcus-abcd2345efgh")).status;
  const drafts = async (id: string) => JSON.stringify((await T.loadState()).proposals?.filter((p) => p.memberId === id));
  const draft = (id: string) => T.tableInternals.mutate((d) => void (d.proposals = [{ id: "pr_1", memberId: id, p3: { proof: [{ id: "ev_1", title: "Win rate up at Birchwel Software", client: "Birchwel Software", named: true, story: "Birchwel Software grew.", outs: [], why: "" }] } }] as never));
  // The member's own answer to "Is this the same company?", which only a name this far off asks.
  const other = (name: string) => (name.startsWith("Copperline") ? { sameClient: false } : {});
  for (const [how, k, save] of [
    ["the old editor", "early", (name: string) => E.saveCase(tok("early"), { id: "ev_1", clientName: name, ...other(name) })],
    ["the case study page", "ada", (name: string) => S.saveStudy(tok("ada"), { id: "ev_1", client: { name }, ...other(name) })],
  ] as const) {
    await shared(k, "Birchwel Software");
    await draft(`mem_${k}`);
    await save("Birchwell Software");
    const l = await links(k);
    check(`${how}: a spelling put right leaves an older link naming the client`, !l[0].hideClient && JSON.stringify(await CS.casePage(l[0].token)).includes("Birchwell Software"), l[0]);
    check("...a two-page link opens at the address the buyer has", l[1].short === "abcd2345efgh" && !l[1].movedAt && (await opens()) === "ok", l[1]);
    check("...the color and logo stay, and a proposal in progress has the new spelling", !!(await T.loadState()).evidence![`mem_${k}`][0].page?.brand && /Birchwell Software/.test(await drafts(`mem_${k}`)) && !/Birchwel S/.test(await drafts(`mem_${k}`)), await drafts(`mem_${k}`));
    await save("Copperline Tools");
    const m = await links(k);
    check("...another company ends that address, and an older link is not hidden for good", m[1].short !== "abcd2345efgh" && (await opens()) === "off" && !m[0].hideClient, m);
    await shared(k, "Birchwell Software");
    await E.saveCase(tok(k), { id: "ev_1", clientNamed: false });
    const h = await links(k);
    check("...hidden ends both", h[0].hideClient && h[1].short !== "abcd2345efgh", h);
  }
  const { docAsPrinted } = await import("../lib/evidence/printed");
  await shared("early", "Birchwel Software");
  const doc = { title: "Proposal", version: 1, company: "Millbrook AI", from: { name: "Early Madeup", title: "" }, to: { name: "Dana Whitfield", title: "", email: "" }, preparedAt: AT, blocks: [], p3: { proof: [{ id: "ev_1", title: "Win rate up at Birchwel Software", client: "Birchwel Software", named: true, story: "Birchwel Software grew.", outs: [], why: "" }], blocks: [] } };
  await E.saveCase(tok("early"), { id: "ev_1", clientName: "Birchwell Software" });
  await E.saveCase(tok("early"), { id: "ev_1", clientNamed: false });
  const said = JSON.stringify(docAsPrinted(await T.loadSeed(), await T.loadState(), "mem_early", doc as never, { name: "Millbrook AI" }));
  check("a sent proposal with the old spelling loses it too when the client is hidden", !/Birchwel/.test(said), said);
  await T.tableInternals.mutate((d) => void ((d.caseShare!.mem_early = [SHARE("early")] as never), (d.evidence!.mem_early = [aCase("Birchwell Software")] as never), (d.caseShare!.mem_ada = [SHARE("ada")] as never), (d.evidence!.mem_ada = [aCase("Alderbrook Labs")] as never), delete d.proposals));
}

process.stdout.write("\n2. The evening before, Evidence Bank open to members\n");
process.env.RN_SOON = "";
check("only who joined with 1.12 has it, beside the admins", same(await each(has), { ada: true, second: true, old: false, early: false, fresh: true, anew: true }), await each(has));
check("...and for the rest the page is not there, as with the switch off", same(await each(status), { ada: 200, second: 200, old: 404, early: 404, fresh: 200, anew: 200 }), await each(status));
check("...nor the PDF", (await PDF.POST(req("early", { id: "ev_1" }), undefined as never)).status === 404);
await T.tableInternals.mutate((s) => void Object.values(s.rnlink ?? {}).forEach((r) => (delete r.manualAt, (r.at = "2026-12-01T00:00:00.000Z"))));
for (const k of WHO) await L.rnLinkFor(tok(k), { again: true });
check("the number is kept for the same four", same(await counts(), { ada: 3, second: 3, old: null, early: null, fresh: 3, anew: 3 }), await counts());

process.stdout.write("\n3. After noon UTC on January 1\n");
setNow("2027-01-01T11:59:00Z");
check("a minute before noon a member from before still waits", !(await has("early")) && !(await has("old")));
setNow("2027-01-01T12:01:00Z");
check("from noon everyone has it", Object.values(await each(has)).every(Boolean), await each(has));
await T.tableInternals.mutate((s) => void Object.values(s.rnlink ?? {}).forEach((r) => (delete r.manualAt, (r.at = "2026-12-01T00:00:00.000Z"))));
for (const k of WHO) await L.rnLinkFor(tok(k), { again: true });
check("...and the number is kept", Object.values(await counts()).every((n) => n === 3), await counts());
process.env.RN_SOON = "evidence";
check("Coming soon again: the members' are held whatever the day", same(await each(has), { ada: true, second: true, old: false, early: false, fresh: false, anew: false }));
process.env.RN_CASES = "";
check("off: nobody", !Object.values(await each(has)).some(Boolean) && !Object.values(await each(status)).some((x) => x === 200));

mock.close();
process.stdout.write(`\n${passes} passed, ${failures} failed\n`);
process.exit(failures ? 1 : 0);
