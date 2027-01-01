/**
 * The shorter set-up (RN_SETUP3, lib/setup3.ts; owner, Dec 30, 2026): what you do, your best client, your first 3
 * companies, then Home's own path. In process on a made-up seed: every person and company here is invented.
 *
 *   npx tsx scripts/test-setup3.mts      exits 1 on any failure
 *
 *  1. Who has it: off, the owner and the test members the owner made, or everyone. Who finished the old set-up never sees it.
 *  2. The path after it: CLAUDE.md's order with Slack last, a first company only when set-up ended with none, and a fact
 *     counted only when it was added after set-up. Every other member's path is as it was.
 *  3. "Your first 3 companies": what "Add" takes and says, so nothing opens for a credit nobody was told about.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let failures = 0;
let passes = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)?.slice(0, 600)})`}`);
};
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-setup3-"));
const member = (k: string, name: string) => ({ id: `mem_${k}`, name, email: `${k}.s3@example.com`, title: "Fractional VP Sales", token: `tok-${k}-setup3` });
const members = [member("own", "Vera Tran"), member("new", "Marcus Bell"), member("old", "Renee Oduya"), member("adm", "Dana Whitfield")];
const co = (id: string, name: string) => ({ id, fields: { name, website: `${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`, industry: "SaaS", employees: "51-200", hq: "Denver, CO" } });
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies: [co("c_alder", "Alderbrook Labs"), co("c_birch", "Birchwell Software")], engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: { mem_own: { function: "Sales", onboarded: true }, mem_old: { function: "Sales", onboarded: true }, mem_adm: { function: "Sales", onboarded: true } } }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "test-id-secret-setup3", RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_FREE_COMPANY: "off",
  RN_DIGEST: "0", RN_SCHEDULER: "0", RN_ADMIN_EMAILS: "own.s3@example.com,adm.s3@example.com",
});
for (const k of ["RN_SETUP3", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_GOOGLE", "RN_AI_DRAFTS", "RN_INTEL_SEED_KEY", "RESEND_API_KEY"]) delete process.env[k];

const T = await import("../lib/table");
const J = await import("../app/post/journey");
const A = await import("../app/post/stepAsks");
type M = Record<string, unknown> & { setup3?: string; started?: Record<string, unknown> };
const tok = (k: string) => (k.length > 5 ? k : `tok-${k}-setup3`);
const meOf = async (k: string) => (await T.buildView(tok(k))).me as unknown as M;
const act = (k: string, a: Record<string, unknown>) => T.perform(tok(k), a as never);

/* ---------- 1. who has it ---------- */
console.log("\n1. Who has it");
check("off: Me says nothing of it, set-up not done included", (await meOf("new")).setup3 === undefined && !("setup3" in (await meOf("new"))));
process.env.RN_SETUP3 = "owner";
const { createTestMember } = await import("../lib/testMembers");
const mk = async (by: string, plan: string) => {
  await createTestMember(by, { plan });
  return (await T.loadState()).members.at(-1)!.token;
};
check("owner: a member who is not the owner's does not have it", (await meOf("new")).setup3 === undefined);
check("owner: who finished the old set-up never sees it, the owner included", (await meOf("own")).setup3 === undefined && (await meOf("old")).setup3 === undefined);
const mine = await mk("tok-own-setup3", "free");
const theirs = await mk("tok-adm-setup3", "free");
check("owner: a test member the owner made has it", (await meOf(mine)).setup3 === "new", await meOf(mine).then((m) => m.setup3));
check("owner: another admin's test member does not", (await meOf(theirs)).setup3 === undefined);
process.env.RN_SETUP3 = "1";
check("everyone: a new member has it", (await meOf("new")).setup3 === "new");
check("everyone: who finished the old set-up never sees it", (await meOf("old")).setup3 === undefined);

/* ---------- 2. the path after it ---------- */
console.log("\n2. The path after it");
const keys = (j: ReturnType<typeof J.journeySteps>) => j.steps.map((s) => s.key).join(" ");
const base = { started: { note: false, network: false, filesOn: true, emailOn: true }, added: 2, invited: 0, contactsUnlocked: 0, plan: { tier: "free" } };
const me = (o: Record<string, unknown> = {}, st: Record<string, unknown> = {}) => ({ ...base, ...o, started: { ...base.started, ...st } }) as never;
const with1 = J.journeySteps(me({ setup3: "done" }), new Set(), { targets: 3 });
check("a company picked: network, invite, a fact, an email, the note, the send, then Slack", keys(with1) === "network invite enrich unlock draft sent slack", keys(with1));
check("the first ask is the network, though they have a target", with1.next?.key === "network", with1.next?.key);
check("numbered 1 to 7, none of set-up's", with1.of === 7 && with1.steps.every((s, k) => s.n === k + 1));
const none = J.journeySteps(me({ setup3: "done" }), new Set(), { targets: 0 });
check("no company picked: that comes first", keys(none).startsWith("pipeline network") && none.next?.key === "pipeline", keys(none));
check("the seats set-up saved are not a fact shared", !with1.steps.find((s) => s.key === "enrich")!.done);
check("a fact added since is", J.journeySteps(me({ setup3: "done" }, { shared: true }), new Set(), { targets: 3 }).steps.find((s) => s.key === "enrich")!.done);
const plain = J.journeySteps(me(), new Set(), { targets: 3 });
check("every other member: the path as it was", keys(plain).startsWith("start work check slack network") && !keys(plain).includes("enrich"), keys(plain));
check("a note opened marks the draft before its turn after the shorter set-up alone", J.draftOpen(with1) && J.draftOpen(plain) === (plain.next?.key === "draft"));
check("Share one fact can be put off for good", (await import("../lib/visitors/asks")).isOffer("enrich"));
check("its words are on file", A.STEP_ASK.enrich.head === "Share one fact");

await act("new", { type: "profile", function: "Sales", onboarded: true, setup3: true });
const fin = await meOf("new");
check("finished by it: done", fin.setup3 === "done" && !fin.started?.shared, { s: fin.setup3, st: fin.started });
const t = { type: "profile", function: "Sales", onboarded: true };
await act(mine, t);
check("finished by the old road: nothing", (await meOf(mine)).setup3 === undefined);
process.env.RN_SETUP3 = "";
await act(theirs, { ...t, setup3: true });
process.env.RN_SETUP3 = "1";
check("the mark is kept only while it is on for them", (await meOf(theirs)).setup3 === undefined);
{
  const v = await T.buildView("tok-new-setup3");
  const id = (v.companies as { id: string }[])[0]?.id;
  await new Promise((r) => setTimeout(r, 5));
  await act("new", { type: "unlock", entity: "company", id, field: "identity" });
  check("a company opened is not a fact shared", !(await meOf("new")).started?.shared);
  await act("new", { type: "fill", entity: "company", id, field: "revenue", value: "$10M–$50M" }).catch((e) => check("a fact can be added", false, String(e)));
  check("a fact added after it counts", (await meOf("new")).started?.shared === true, (await meOf("new")).started);
}

/* ---------- 3. your first companies ---------- */
console.log("\n3. Your first companies");
{
  const F = await import("../lib/firstPickTypes");
  type P = import("../lib/firstPickTypes").FirstPick;
  const row = (id: string, can: P["can"]): P => ({ id, name: can === "add" ? "Alderbrook Labs" : null, head: "A SaaS company fits you.", sub: "SaaS", can });
  const n = (rows: P[], opens?: { left: number }) => F.addable(rows, opens).length;
  const pro = [row("a", "add"), row("b", "add"), row("c", "add")];
  const trial = [row("a", "open-add"), row("b", "open-add"), row("c", "open-add")];
  const free = [row("a", "open-free"), row("b", "open-page"), row("c", "open-page")];
  check("Pro adds all 3", n(pro) === 3 && F.addWords(3, 3) === "Add all 3");
  check("two on screen: Add both. One: Add this one", F.addWords(2, 2) === "Add both" && F.addWords(1, 1) === "Add this one");
  check("a trial with opens left adds all 3", n(trial, { left: 40 }) === 3);
  check("a trial with 1 open left adds 1 and says why", n(trial, { left: 1 }) === 1 && F.addWords(1, 3) === "Add the first one" && !!F.leftWords(trial, 1, { opens: { left: 1, of: 40 } })?.includes("40 companies a day"));
  check("a trial with none left adds none", n(trial, { left: 0 }) === 0);
  const u = { price: 3, credits: 25, day: "2026-12-30" };
  check("Free says nothing of plans or credits beside the button", F.leftWords(free, 0, { unlock: u }) === null);
  const paid = [row("a", "unlock"), row("b", "unlock")];
  check("Free's button takes the first one at its price", F.unlockAsk(paid, u)?.p.id === "a" && F.unlockAsk(paid, u)?.price === 3 && !F.unlockAsk(paid, u)?.short);
  check("today's free one costs nothing, whatever they have left", F.unlockAsk(free, { ...u, credits: 0 })?.price === 0 && !F.unlockAsk(free, { ...u, credits: 0 })?.short);
  check("2 credits are too few, and it says so", F.unlockAsk(paid, { ...u, credits: 2 })?.short === true && F.shortWords("company", 3, 2) === "This company costs 3 credits. You have 2.");
  check("an open company takes no unlock", F.unlockAsk(pro, u) === null && F.unlockAsk([], u) === null && F.unlockAsk(paid, undefined) === null);
  check("nothing is said when every row is added", F.leftWords(pro, 3, {}) === null);
  check("the headline says the true number", F.firstHead(3) === "Your first 3 companies." && F.firstHead(1) === "Your first company." && F.firstHead(0) === "No company is hiring for you yet.");
  const { firstPicks } = await import("../lib/firstPicks");
  const got = await firstPicks("tok-new-setup3");
  check("the list never names a locked company", !!got && got.picks.every((p) => (p.can === "add") === !!p.name), got);
  process.env.RN_SETUP3 = "";
  check("off: there is no such list", (await firstPicks("tok-new-setup3")) === null);
  const { hireSay } = await import("../lib/roleWork");
  const a = (t: string) => (/^[aeiou]/i.test(t) ? "an" : "a");
  check("one rule for a title in a headline: lower case before it", hireSay("Fractional CRO", "Fractional", a) === "a fractional CRO" && hireSay("Director of Sales", "Fractional", a) === "a fractional Director of Sales" && hireSay("Interim CFO", "Interim", a) === "an interim CFO" && hireSay("Head of Sales", null, a) === "a Head of Sales");
  check("signed out: none", (await firstPicks(null)) === null);
  const { chipSay } = await import("../app/onboard/chipWords");
  check("a suggestion reads as a person says it", chipSay({ k: "employees", v: "51–200" }) === "51 to 200 people" && chipSay({ k: "businessModel", v: "B2B" }) === "Sells to businesses" && chipSay({ k: "industries", v: "SaaS" }) === "SaaS");
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
