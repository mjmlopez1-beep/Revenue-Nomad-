/**
 * Phase 3, part b (the readiness audit's Delight and retention): three things, checked in process on a
 * made-up seed in a temporary data dir, with fetch replaced, so nothing leaves the machine.
 *
 *   npx tsx scripts/test-phase3b.mts      exits 1 on any failure
 *
 *   1. Warm Paths before any import (app/post/ui3/Warm.tsx, coIntel.ts beforeImportWays): with no
 *      connections file and no Google, real ways in already: fellow fractionals who held seats at
 *      companies that fit the member's ideal client ("Talk to <name>, who was their fractional CMO
 *      until 2025."), by the name rules (a United States seat's public name, never a Californian,
 *      never the member's own seat or a current fractional in their own function, a Free member's
 *      locked company described and nobody named), with the import invitation kept below, saying
 *      what more it adds.
 *   2. One drafted note per person (lib/personDrafts.ts, app/post/personDraftStore.ts): Warm Paths,
 *      the company page and the person card open the same note for the same person, kept per member
 *      per person, in the member's voice; private (never another member's, never the export, purged
 *      with the account); never sent by itself.
 *   3. Onboarding with Not now (AutoSetup, Setup, app/Root.tsx, Home's FinishSetup): at any step the
 *      app opens and set-up waits; nothing skipped is assumed (no function, no ideal client); the
 *      answers so far are kept and Finish setting up on Home brings set-up back where it was.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-phase3b-"));
const DAY = 86_400_000;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const ADMIN = "owner-p3b@example.com";
const BASE = "https://post.example.com";
const seed = {
  builtAt: ago(30 * DAY),
  members: [
    { id: "mem_own", name: "Olive Ownerqa", email: ADMIN, title: "Fractional CFO", token: "tok-own-p3b" },
    { id: "mem_free", name: "Fran Freeqa", email: "fran.p3b@example.org", title: "Fractional CFO", token: "tok-free-p3b" },
    { id: "mem_new", name: "Nell Newqa", email: "nell.p3b@example.org", title: "", token: "tok-new-p3b" },
    { id: "mem_done", name: "Dora Doneqa", email: "dora.p3b@example.org", title: "Fractional CMO", token: "tok-done-p3b" },
  ],
  companies: [
    { id: "c_fit", fields: { name: "Brightlineqa Cloud", website: "brightline.example", industry: "SaaS", employees: "11–50", revenue: "$5M–$20M", hq: "Austin, TX" } },
    { id: "c_fit2", fields: { name: "Copperqa Systems", website: "copper.example", industry: "SaaS", employees: "51–200", hq: "Columbus, OH" } },
    { id: "c_ca", fields: { name: "Golden Bayqa Labs", website: "goldenbay.example", industry: "SaaS", employees: "51–200", hq: "San Francisco, CA" } },
    { id: "c_off", fields: { name: "Quiet Millqa", website: "quietmill.example", industry: "Manufacturing", employees: "201–500", hq: "Dayton, OH" } },
  ],
  engagements: [
    // A past fractional CMO at a company that fits, named from public profiles (a United States seat).
    { id: "e_fit_cmo", companyId: "c_fit", verified: false, holderFrom: "public profile", fields: { source: "Seat scan", function: "Marketing", role: "Fractional CMO", type: "Fractional", status: "Ended", start: "2023-04", end: "2025-02", operator: "Ana Pastqa" } },
    // A current fractional CFO: the member's own function, their client, never a way in. A past one in the same function is.
    { id: "e_fit2_cfo", companyId: "c_fit2", verified: false, holderFrom: "public profile", fields: { source: "Seat scan", function: "Finance", role: "Fractional CFO", type: "Fractional", status: "Active", start: "2025-05", end: "Ongoing", operator: "Rex Rivalqa" } },
    { id: "e_fit2_old", companyId: "c_fit2", verified: false, holderFrom: "public profile", fields: { source: "Seat scan", function: "Finance", role: "Fractional CFO", type: "Fractional", status: "Ended", start: "2022-01", end: "2024-06", operator: "Pia Formerqa" } },
    // California: the importer never names a Californian.
    { id: "e_ca", companyId: "c_ca", verified: false, fields: { source: "Seat scan", function: "Marketing", role: "Fractional CMO", type: "Fractional", status: "Ended", start: "2023-01", end: "2024-12" } },
    // Outside the ideal client.
    { id: "e_off", companyId: "c_off", verified: false, holderFrom: "public profile", fields: { source: "Seat scan", function: "Sales", role: "Fractional VP Sales", type: "Fractional", status: "Ended", start: "2023-01", end: "2025-01", operator: "Otto Offfitqa" } },
  ],
  contacts: [{ id: "p_fit_ceo", companyId: "c_fit", engagementId: null, source: "Member", fields: { name: "Cara Chiefqa", title: "CEO", relationship: "Decision maker" } }],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const unlocks: Record<string, string[]> = {};
for (const c of ["c_fit", "c_fit2", "c_ca", "c_off"]) unlocks[`${c}.identity`] = ["mem_own"];
for (const f of ["name", "title"]) unlocks[`p_fit_ceo.${f}`] = ["mem_own"];
for (const e of ["e_fit_cmo", "e_fit2_old", "e_ca", "e_off"]) unlocks[`${e}.end`] = ["mem_own"];
const ICP = { industries: ["SaaS"], employees: ["11–50", "51–200"], revenue: [], countries: ["United States"] };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks,
    seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(3_600_000)])),
    profiles: {
      mem_own: { function: "Finance", onboarded: true, icp: ICP },
      mem_free: { function: "Finance", onboarded: true, icp: ICP },
      mem_done: { function: "Marketing", onboarded: true },
    },
    voice: { mem_own: { greeting: "Hey", signoff: "Cheers", length: "short", contractions: true, phrases: [], at: ago(DAY), by: "you" } },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: BASE,
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_ADMIN_EMAILS: ADMIN,
  RN_ID_SECRET: "test-id-secret-not-real",
});
for (const k of ["RN_CLAY", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_SEND"]) delete process.env[k];
globalThis.fetch = (async () => {
  throw new Error("no network in this test");
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
/** Source with its comments out, for the words a member reads. */
const words = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

async function main() {
  const T = await import("../lib/table.ts");
  const { deriveAll } = await import("../app/post/model.ts");
  const CI = await import("../app/post/ui3/coIntel.ts");
  const UM = await import("../app/post/ui3/model.ts");
  const PD = await import("../lib/personDrafts.ts");
  const pub = T.tableInternals.pubId;
  const FIT = pub("c_fit");
  const FIT2 = pub("c_fit2");
  const OWN = "tok-own-p3b";
  const FREE = "tok-free-p3b";
  const NEW = "tok-new-p3b";
  const DONE = "tok-done-p3b";
  const act = async (token: string, a: Parameters<typeof T.perform>[1]) => {
    try {
      return { ok: true as const, r: await T.perform(token, a, BASE) };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  };

  /* ---------- 1. Warm Paths before any import ---------- */
  console.log("\n1. Warm Paths shows past-fractional routes before any import");
  const own = await T.buildView(OWN, { asMember: true });
  const me = own.me!;
  const infos = deriveAll(own.companies);
  const rows = infos.map((i) => ({ i, fit: UM.fitFor(i, me) })).sort((a, b) => b.fit.order - a.fit.order);
  const fits = rows.filter((r) => UM.isGoodFit(r.fit) && !r.fit.client);
  check("the member has imported nothing (no network on file)", !(await T.loadState()).network?.mem_own);
  const ways = CI.beforeImportWays(fits.map((r) => r.i), "Finance", 5);
  const lines = ways.map((w) => w.way.line);
  check("a named past fractional at a company that fits: \"Ana was their Fractional CMO\"", lines.includes("Ana was their Fractional CMO"), lines);
  check("a past fractional in the member's own function is a way in", lines.includes("Pia was their Fractional CFO"), lines);
  check("never a current fractional in the member's own function (their client)", !JSON.stringify(lines).includes("Rival"), lines);
  check("one way in a company", new Set(ways.map((w) => w.i.c.id)).size === ways.length && ways.length === 2, ways.map((w) => w.i.c.id));
  check("only companies that fit the ideal client (Manufacturing is out)", !ways.some((w) => w.i.c.id === pub("c_off")) && fits.every((r) => r.i.c.id !== pub("c_off")), fits.map((r) => r.i.c.name));
  check("California: nobody named there, so no named way in", !ways.some((w) => w.i.c.id === pub("c_ca")) && !JSON.stringify(own).match(/Golden Bayqa Labs[^"]*"[^"]*operator/));
  check("never the member's own seat", CI.beforeImportWays([{ ...fits[0].i, engs: fits[0].i.engs.map((e) => ({ ...e, yours: true })) }], "Finance", 5).length === 0);
  check("each named one is a way to act on: Message on Merlin, Invite to connect or a public profile", ways.every((w) => !w.locked && ["merlin", "invite", "profile"].includes(w.way.act)), ways.map((w) => w.way.act));
  // Free: every company locked, described, nobody named.
  const free = await T.buildView(FREE, { asMember: true });
  const finfos = deriveAll(free.companies);
  const fways = CI.beforeImportWays(finfos.map((i) => ({ i, fit: UM.fitFor(i, free.me!) })).filter((r) => UM.isGoodFit(r.fit)).map((r) => r.i), "Finance", 5);
  check("Free: ways in at locked companies too, described and never named", fways.length > 0 && fways.every((w) => w.locked && !w.way.s.name && w.way.act === "company" && /^Their former .+ may know who decides\.$/.test(w.way.line)), fways.map((w) => [w.way.line, w.locked]));
  check("Free: the company described by its facts, never its name", fways.every((w) => !/Brightlineqa|Copperqa/.test(UM.coTitle(w.i))), fways.map((w) => UM.coTitle(w.i)));
  check("Free: no holder's name anywhere in what Warm Paths reads", !JSON.stringify(finfos.map((i) => i.engs)).match(/Pastqa|Formerqa|Rivalqa/));
  check("Free: not a current fractional in their function either", !fways.some((w) => w.way.s.active && w.way.s.fn === "Finance"));
  const warm = read("app/post/ui3/Warm.tsx");
  check("Warm Paths reads them before any import (no warm path through anyone yet, none waiting at a locked company either: those are the member's own), fits first", /beforeImportWays\(fits\.map\(\(r\) => r\.i\), myFn, 5\)/.test(warm) && /if \(rows\.length\) return \{ ways: \[\], tier: "fit" as const \}/.test(warm) && /!lockedN && pastRoutes\.length > 0/.test(warm) && /\{noPaths && past\}/.test(read("app/post/ui3/Network.tsx")) && /const emptyNode = noPaths \?/.test(read("app/post/ui3/Network.tsx"))); // one Warm Paths page (owner, 2026-12-11): its list (Network.tsx WarmHome) shows them only with no warm path
  check("with no ideal client set, the best fits Merlin can tell, said so; with one set and no fit holding a past fractional, the nearest, said so", /Set your ideal client and this list follows it\./.test(warm) && /These are the nearest fits\./.test(warm) && /data-past-tier=\{past\.tier\}/.test(warm));
  check("each row: the company (described when locked), the line, the note to them (HolderAct) and See the way in", /<b>\{locked \? coTitle\(pi\) : coName\(pi\)\}<\/b>/.test(warm) && /<HolderAct i=\{pi\} w=\{pw\}/.test(warm) && /See the way in/.test(warm) && /See the company/.test(warm) && !/See what opens it/.test(warm));
  check("the import invitation stays below, saying who is missing and what more it adds, with Connect your network", warm.indexOf("Connect your network", warm.indexOf("data-past-routes")) > 0 && /Your own contacts aren't here yet\./.test(warm) && /CONNECT_WHAT/.test(warm) && /to see who you know\./.test(read("app/post/ui3/importModel.ts")) && !/Import contacts/.test(warm));
  // Short cards (owner, Dec 6, 2026): the lede is one short line; the past fractionals card under it says who knows who decides.
  check("the lede says it before any import", /"Connect your network to see who can introduce you\."/.test(warm) && /They may know who decides there\./.test(warm));
  check("nothing goes out from the list: the note opens first, and the page says so", /Nothing goes out until you send it yourself\./.test(warm) && !/startSeatMessage|type: "invite"/.test(warm));

  /* ---------- 2. One drafted note per person ---------- */
  console.log("\n2. One drafted note per person, shared");
  const k1 = PD.personDraftKey(FIT, "Ana Pastqa");
  check("one key for one person at one company, whatever the spelling", !!k1 && k1 === PD.personDraftKey(FIT, "  ana   PASTQA ") && k1 !== PD.personDraftKey(FIT2, "Ana Pastqa") && PD.personDraftKey(FIT, "") === null && PD.personDraftKey("not an id", "Ana") === null, k1);
  const saved = await act(OWN, { type: "personDraft", op: "save", key: k1!, subject: "Brightlineqa", body: "Hey Ana,\n\nQuick one about Brightlineqa.\n\nCheers" });
  check("the member's version is kept", saved.ok && saved.r.personDraft?.body.startsWith("Hey Ana") === true, saved);
  const mine = await T.personDraftsFor(OWN);
  check("and read back for every page (GET ?drafts=1)", mine?.drafts[k1!]?.subject === "Brightlineqa", mine);
  check("only ever the member's own: another member has none", JSON.stringify((await T.personDraftsFor(FREE))?.drafts) === "{}");
  check("signed out: nothing", (await T.personDraftsFor("tok-nobody")) === null);
  const long = await act(OWN, { type: "personDraft", op: "save", key: PD.personDraftKey(FIT2, "Pia Formerqa")!, subject: "x".repeat(400), body: "y".repeat(5000) });
  check("cut at the note's own limits (a subject of 160, a note of 2000)", long.ok && long.r.personDraft?.subject.length === 160 && long.r.personDraft?.body.length === 2000);
  check("a key that names nobody is refused in plain words", !(await act(OWN, { type: "personDraft", op: "save", key: "../../etc", body: "x" })).ok);
  const cleared = await act(OWN, { type: "personDraft", op: "clear", key: PD.personDraftKey(FIT2, "Pia Formerqa")! });
  check("Use Merlin's draft again clears it", cleared.ok && cleared.r.personDraft === null && !(await T.personDraftsFor(OWN))!.drafts[PD.personDraftKey(FIT2, "Pia Formerqa")!]);
  const ex = await T.exportState();
  check("the admin export leaves them out", !("personDrafts" in ex) && !JSON.stringify(ex).includes("Quick one about Brightlineqa"));
  check("never in another member's view or their own table", !JSON.stringify(await T.buildView(FREE)).includes("Quick one") && !JSON.stringify(await T.buildView(OWN)).includes("Quick one"));
  const note = read("app/post/MoveNote.tsx");
  const card = read("app/post/ui3/PersonCard.tsx");
  const people = read("app/post/ui3/CompanyPeople.tsx");
  const store = read("app/post/personDraftStore.ts");
  check("the note sheet opens the kept version, and keeps every change for that person", /const kept = usePersonDraft\(personKey\);/.test(note) && /useState\(kept\.draft\?\.subject \?\? draft\?\.subject/.test(note) && /keepPersonDraft\(personKey, s, b\)/.test(note) && /onChange=\{\(e\) => change\(subject, e\.target\.value\)\}/.test(note));
  check("one key on every page: the person card, the company page's people and past fractionals (DraftSheet), Discuss opportunity on Warm Paths (PersonDraftSheet)", /personKey=\{to \? personDraftKey\(draft\.m\.id, to\.name\) : null\}/.test(card) && /<DraftSheet draft=\{n\}/.test(card) && /<DraftSheet draft=\{draft\} to=\{\{ name, role: s\.what \}\}/.test(people) && /<PersonDraftSheet r=\{nodeRef\(target\)\}/.test(warm));
  check("Request an intro on Warm Paths: the same store, keyed the same way", /const key = note \? personDraftKey\(companyId, note\.to\) : null;/.test(warm) && /usePersonDraft\(key\)/.test(warm) && /keepPersonDraft\(key, s, b\)/.test(warm));
  check("written in the member's voice (the template draft with their saved voice), the member's words never rewritten by it", /draftNote\(facts, voice\)/.test(note) && /if \(body === drafted\.current\.body\) setBody\(draft\.body\)/.test(note));
  check("the store only keeps and reads drafts: it sends nothing", !/\/api\/send|gmail|send\(\{|approve/i.test(store.replace(/async function send\(key: string\)/, "")) && /type: "personDraft", op: "save"/.test(store));
  check("Merlin's draft can come back in one tap", /Use Merlin&apos;s draft again/.test(note) && /Use Merlin&apos;s draft again/.test(warm));
  // Purge: closing the account deletes them 30 days on.
  await act("tok-done-p3b", { type: "personDraft", op: "save", key: PD.personDraftKey(FIT, "Cara Chiefqa")!, body: "Dora's own." });
  const A = await import("../lib/account");
  await A.closeAccount("tok-done-p3b", { origin: BASE });
  const closedAt = Date.parse((await T.loadState()).closures!.mem_done.at);
  await A.purgeDue(closedAt + 30 * DAY + 60_000);
  const s1 = await T.loadState();
  check("closing an account deletes its drafts (purgeMember); another member's stay", !s1.personDrafts?.mem_done && !!s1.personDrafts?.mem_own?.[k1!], Object.keys(s1.personDrafts ?? {}));

  /* ---------- 3. Onboarding with Not now ---------- */
  console.log("\n3. Onboarding with Not now");
  const before = await T.buildView(NEW, { asMember: true });
  check("a new member starts in set-up", before.me?.onboarded === false && !before.me?.setupLater);
  const d1 = await act(NEW, { type: "onboardDraft", draft: { step: 2, function: "Marketing", icp: ICP, at: new Date().toISOString() } as never });
  check("their answers so far go in as the draft", d1.ok);
  const nn = await act(NEW, { type: "profile", setupLater: true });
  const after = await T.buildView(NEW, { asMember: true });
  check("Not now: the app opens (onboarded) and set-up waits (setupLater)", nn.ok && after.me?.onboarded === true && after.me?.setupLater === true, after.me && { onboarded: after.me.onboarded, later: after.me.setupLater });
  check("nothing skipped is assumed: no function, no ideal client", !after.me?.function && UM.fitCount(UM.fitFor(deriveAll(after.companies)[0], after.me!)) === "Set your ideal client to see fit", { fn: after.me?.function, icp: after.me?.icp });
  check("progress kept: the draft is still theirs, at the step they were on", after.me?.draft?.step === 2 && after.me?.draft?.function === "Marketing", after.me?.draft);
  const d2 = await act(NEW, { type: "onboardDraft", draft: { step: 3, function: "Marketing", icp: ICP, at: new Date().toISOString() } as never });
  check("back in set-up from Home, each step is kept as before", d2.ok && (await T.buildView(NEW, { asMember: true })).me?.draft?.step === 3);
  const again = await act(NEW, { type: "profile", setupLater: true });
  check("Not now a second time keeps it waiting", again.ok && (await T.buildView(NEW, { asMember: true })).me?.setupLater === true);
  const fin = await act(NEW, { type: "profile", function: "Marketing", icp: ICP, setupLater: false });
  const done = await T.buildView(NEW, { asMember: true });
  check("finishing set-up ends it: no Finish setting up, the draft goes, the answers apply", fin.ok && !done.me?.setupLater && !done.me?.draft && done.me?.function === "Marketing");
  {
    // Stress test (Dec 21, 2026): Home briefly offered Finish setting up after set-up finished. The page patches Me with
    // the answer's Me (app/ui/shared.tsx patchView), so the wait must be said as false, never left out.
    const { patchView } = await import("../app/ui/shared");
    const page = { ...after, me: { ...after.me!, setupLater: true } };
    const patched = patchView(page as never, { me: done.me } as never) as typeof after;
    check("finished: Me says setupLater false outright, so the page's copy drops Finish setting up at once", done.me?.setupLater === false && patched.me?.setupLater === false);
  }
  const late = await act(NEW, { type: "profile", setupLater: true });
  check("a member who finished never gets set-up back as unfinished", late.ok && !(await T.buildView(NEW, { asMember: true })).me?.setupLater);
  const settings = await act(OWN, { type: "profile", title: "Fractional CFO" });
  check("a profile change in Settings never starts it", settings.ok && !(await T.buildView(OWN, { asMember: true })).me?.setupLater);
  const auto = read("app/onboard/AutoSetup.tsx");
  const rootSrc = read("app/Root.tsx");
  const home = read("app/post/ui3/Home.tsx");
  // One onboarding (owner, Dec 21, 2026): Home's Finish setting up card is gone; the path card's one step Finish set-up
  // (Journey.tsx, mockup A3) takes its place, and the old step-by-step screens (Setup.tsx) went with it.
  const fs = read("app/post/ui3/Journey.tsx");
  const tp = read("app/post/TradingPost.tsx");
  const onb = read("app/onboard/Onboarding.tsx");
  // Saved, or on the shorter set-up's last screen (RN_SETUP3), the same button finishes and says "Go to Home".
  check("Not now on every step of Set it up for me (not only the first screen)", /<button type="button" className="as-later" onClick=\{\(\) => void \(home \? finish\(\) : notNow\(\)\)\}/.test(auto) && !/phase === "start" \? \(\s*<button type="button" className="as-later"/.test(auto));
  check("Not now sends nothing but the wait (no function, no ideal client), and keeps the answers on this device", /act\(\{ type: "profile", setupLater: true, \.\.\.\(first3 \? \{ firstday: true \} : \{\}\) \}, \{ quiet: true \}\)/.test(auto) && /if \(k\) keepTyped\("local", KEY, JSON\.stringify\(keepAnswers\(k\)\)\);/.test(auto) && /const KEY = KEPT_KEY;/.test(auto) && /s\.setItem\(key, value\);/.test(read("app/ui/keptText.ts")) && !/const notNow = async \(\) => \{[\s\S]{0,600}writeKept\(null\)/.test(auto));
  check("finishing Set it up for me ends the wait", /\.\.\.plan\.profile\(fvId\), setupLater: false/.test(auto) && /\.\.\.plan\.profile\(null\), setupLater: false/.test(auto));
  check("Finish set-up on Home is one step of the path, only while set-up waits; it opens set-up where they left it (?setup=1)", !/<FinishSetup /.test(home) && /const finish: JourneyStep \| null = setupDone \? null/.test(fs) && /FINISH_SETUP\.label/.test(fs) && /u\.searchParams\.set\("setup", k === "slack" \? "slack" : "1"\)/.test(tp) && /label: "Finish set-up"/.test(read("app/post/journey.ts")));
  check("the app reopens set-up for ?setup=1 only for a member who put it off, and the address goes back", /u\.searchParams\.get\("setup"\) !== "1"/.test(rootSrc) && /if \(view\.me\.setupLater\) setResumeSetup\(true, view\.me\.id\)/.test(rootSrc) && /\(resumeSetup && !!view\.me\.setupLater\)/.test(rootSrc));
  check("back where they were: the one set-up, from the answers kept on this device or the draft on the server", /<AutoSetup \{\.\.\.p\} \/>/.test(onb) && /startFromDraft/.test(auto));

  /* ---------- the words ---------- */
  console.log("\nThe words");
  const all = [warm, note, store, fs, words(auto), read("lib/personDrafts.ts"), read("app/post/ui3/coIntel.ts")].map(words).join("\n");
  check("no em dashes", !/—/.test(all));
  check("no AI words", !/\b(insights?|leverag\w*|seamless\w*|empower\w*|actionable|delve|unlock the power)\b/i.test(all));
  check("Merlin speaks as Merlin, never we", !/["'>][^"'<]*\b(we|we're|we'll|our)\b[^"'<]*["'<]/i.test([warm, fs].map(words).join("\n").replace(/\bweek\b/g, "")), null);
  check("LinkedIn never named in the new words", !/LinkedIn/.test(read("lib/personDrafts.ts")));
}

try {
  await main();
} catch (e) {
  failures++;
  console.log(`FAIL the checks threw: ${e instanceof Error ? e.stack : String(e)}`);
}
// A locked company's way in is promised only when someone is on file for the seat (a locked holder), never for an empty or missing one.
{
  const CIx = await import("../app/post/ui3/coIntel");
  const mk = (op: unknown) => ({ c: { id: "cx", hidden: true }, engs: [{ id: "ex", cells: { operator: op, function: { s: "value", v: "Finance", ver: 1 }, role: { s: "value", v: "Fractional CFO", ver: 1 }, status: { s: "value", v: "Ended", ver: 1 }, end: { s: "value", v: "2025-06", ver: 1 }, start: { s: "value", v: "2024-01", ver: 1 } } }] });
  const n = (op: unknown) => (CIx as any).beforeImportWays([mk(op)], "Marketing", 5).length;
  check("a locked company's 'could open the door' only when a holder is on file (locked: yes; empty or missing: never)", n({ s: "locked", ver: 1 }) === 1 && n({ s: "empty" }) === 0 && n(undefined) === 0);
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
