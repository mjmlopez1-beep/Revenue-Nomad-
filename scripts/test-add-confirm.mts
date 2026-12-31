/**
 * "Add them" opens a confirm sheet prefilled with what the member already sees (owner beta 2026-12-05: "What am I
 * adding? ... Why doesn't it push the information I can see privately into the next screen so I can accept").
 * app/post/ui3/addConfirmModel.ts runs here, then its request runs through lib/table.ts in process on a made-up
 * seed in a temporary data dir, with fetch replaced, so nothing leaves the machine.
 *
 *   npx tsx scripts/test-add-confirm.mts      exits 1 on any failure
 *
 * Covered:
 *   1. Prefill: name, title, relationship from what the page shows (Decides is Decision maker, the hiring leader is
 *      Hiring for the seat), the member's own profile link; each prefill checked, the rest empty and unchecked.
 *   2. Clay (owner decision 2026-12-05): an email found with the member's Clay is prefilled, ticked, labeled "Found
 *      with your Clay" and counted; unticked, it is not sent. It enters shared state only on the tap, as a typed fact
 *      earning exactly 1 credit (the email box's one tap, Add to Merlin with a +1 credit coin), and is nowhere before it. An
 *      email from the member's own Google contacts is prefilled, checked, labeled "From your Google contacts", and
 *      wins the one slot over a Clay find.
 *   3. The credit total: one "+1" a checked fact, never past the day's cap, nothing once it is reached, "once it's
 *      checked" where the member's seat waits; unticking takes it off; the server pays what the button said.
 *   4. Already on Merlin: only what the record is missing, sent as a fill per fact on that record (no second
 *      record); a record whose name the member doesn't see opens the plain form instead.
 *   5. Every "Add them" for a known person opens it (the company page's people and person card, My Network's
 *      bubble, the old company page), the sheet's words, and the people row's subtitle reads in full.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-addconfirm-"));
const DAY = 86_400_000;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const CLAY = "dana.harlow@larkspur.example";
const GOOGLE = "dana@harlow-home.example";
const seed = {
  builtAt: ago(30 * DAY),
  members: [
    { id: "mem_a", name: "Avery Adder", email: "avery.ac@example.org", title: "Fractional CRO", token: "tok-a-ac" },
    { id: "mem_b", name: "Blair Other", email: "blair.ac@example.org", title: "Fractional CMO", token: "tok-b-ac" },
  ],
  companies: [{ id: "c_lark", fields: { name: "Larkspur Analytics", website: "larkspur.example", industry: "SaaS", employees: "51–200", hq: "Austin, TX" } }],
  engagements: [],
  contacts: [{ id: "p_ex", companyId: "c_lark", engagementId: null, source: "Member", fields: { name: "Exa Existing", title: "VP Marketing" } }],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_lark.identity": ["mem_a", "mem_b"], "p_ex.name": ["mem_a"], "p_ex.title": ["mem_a"] },
    seen: { mem_a: ago(3_600_000), mem_b: ago(3_600_000) },
    profiles: { mem_a: { function: "Sales", onboarded: true }, mem_b: { function: "Marketing", onboarded: true } },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_ID_SECRET: "test-id-secret-not-real",
});
for (const k of ["RN_CLAY", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY"]) delete process.env[k];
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
const state = () => readFileSync(path.join(dir, "intel.json"), "utf8");

async function main() {
  const M0 = await import("../app/post/ui3/addConfirmModel.ts");
  const PM = await import("../app/post/ui3/personModel.ts");
  // Owner 2026-12-05: "Instead of earn 1 credit it should just show +1 credit". A label is the action's words and the
  // amount (the coin reads +N credits); spoken, it is the words then "plus N credits" (withPlus). The checks read that.
  type L = { words: string; amt: { credits: number; later?: boolean } | null } | null;
  const say = (l: L) => (l ? PM.withPlus(l.words, l.amt) : null);
  const M = {
    ...M0,
    confirmButton: (t: Parameters<typeof M0.confirmButton>[0]) => say(M0.confirmButton(t))!,
    addThemLabel: (...a: Parameters<typeof M0.addThemLabel>) => say(M0.addThemLabel(...a))!,
    addThemWords: (...a: Parameters<typeof M0.addThemWords>) => say(M0.addThemWords(...a)),
  };
  const T = await import("../lib/table.ts");
  const LARK = T.tableInternals.pubId("c_lark");
  const me = { earned24h: 0, earnCap: 25, earnResetsAt: null, sellEarnLeft: 5, waitCos: [] as string[] };

  /* 1. Prefill */
  const darcey = M.addWhoOf({
    companyId: LARK,
    company: "Larkspur Analytics",
    name: "Dana Harlow",
    title: "Chief Revenue Officer (CRO)",
    tags: ["known", "decides"],
    known: { title: "Chief Revenue Officer (CRO)", email: null, profile: "https://www.linkedin.com/in/dana-harlow-example", src: ["linkedin"] },
    clayEmail: CLAY,
  })!;
  check("a known person: who the sheet is about, on the company", darcey?.name === "Dana Harlow" && darcey.company === "Larkspur Analytics" && !darcey.recordId, darcey);
  check("prefill: their title as the page shows it", darcey.pre.title?.v === "Chief Revenue Officer (CRO)");
  check("prefill: Decides is Decision maker", darcey.pre.relationship?.v === "Decision maker", darcey.pre.relationship);
  check("prefill: the hiring leader is Hiring for the seat, the top of the company decides", M.relOf(null, ["hiring"]) === "Hiring for the seat" && M.relOf(null, ["top"]) === "Decision maker" && M.relOf("Worked with", ["decides"]) === "Worked with" && M.relOf(null, ["known"]) === null);
  check("prefill: their profile link from the member's own file, labeled as theirs", darcey.pre.linkedin?.v === "https://www.linkedin.com/in/dana-harlow-example" && darcey.pre.linkedin.src === "own" && M.SRC_WORDS.own === "From your own contacts");
  const rows = M.confirmRows(darcey);
  const row = (rs: typeof rows, f: string) => rs.find((r) => r.field === f)!;
  check("rows: name, title, relationship, email, LinkedIn, in that order", rows.map((r) => r.field).join(",") === "name,title,relationship,email,linkedin", rows.map((r) => r.field));
  check("rows: the name is always added (fixed, checked)", row(rows, "name").fixed === true && row(rows, "name").on && row(rows, "name").v === "Dana Harlow");
  check("rows: each prefill checked", row(rows, "title").on && row(rows, "relationship").on && row(rows, "linkedin").on && row(rows, "email").on);

  /* 2. Clay: private to the member until they add it */
  check("Clay: the find is prefilled, ticked and labeled Found with your Clay", darcey.pre.email?.v === CLAY && darcey.pre.email.src === "clay" && row(rows, "email").on && row(rows, "email").v === CLAY && M.SRC_WORDS.clay === "Found with your Clay");
  check("Clay: no locked line and no refusal left in the model or the sheet", !("privateEmail" in darcey) && !("clayLockWords" in M) && !("CLAY_TYPED" in M) && !/ac-lock|data-clay-private|stays private/.test(read("app/post/ui3/AddConfirm.tsx")));
  const req = M.confirmRequest(darcey, rows);
  const person = "actions" in req && req.actions.length === 1 && req.actions[0].type === "addPerson" ? (req.actions[0] as { person: Record<string, string> }).person : null;
  check("the request: one addPerson with name, title, relationship, the Clay email and profile", !!person && person.name === "Dana Harlow" && person.title === "Chief Revenue Officer (CRO)" && person.relationship === "Decision maker" && person.email === CLAY && person.linkedin === "https://www.linkedin.com/in/dana-harlow-example" && Object.keys(person).length === 5, req);
  const noClay = rows.map((r) => (r.field === "email" ? { ...r, on: false } : r));
  const reqNoClay = M.confirmRequest(darcey, noClay);
  check("Clay: unticked, it is not sent", "actions" in reqNoClay && !JSON.stringify(reqNoClay).includes(CLAY), reqNoClay);
  const ownTyped = rows.map((r) => (r.field === "email" ? { ...r, v: "dana.h@personal.example", on: true } : r));
  const ownReq = M.confirmRequest(darcey, ownTyped);
  check("an address the member types over it is taken", "actions" in ownReq && (ownReq.actions[0] as { person: Record<string, string> }).person.email === "dana.h@personal.example");
  const retyped = rows.map((r) => (r.field === "email" ? { ...r, v: ` ${CLAY.toUpperCase()} ` } : r));
  check("Clay: retyped by hand, taken (no refusal)", "actions" in M.confirmRequest(darcey, retyped));

  const google = M.addWhoOf({ companyId: LARK, company: "Larkspur Analytics", name: "Gale Google", tags: [], known: { title: "COO", email: GOOGLE, profile: null, src: ["google"] }, clayEmail: CLAY })!;
  const gRows = M.confirmRows(google);
  check("Google: their email from the member's Google contacts is prefilled and checked", google.pre.email?.v === GOOGLE && google.pre.email.src === "google" && row(gRows, "email").on && row(gRows, "email").v === GOOGLE);
  check("Google: labeled From your Google contacts", M.SRC_WORDS.google === "From your Google contacts");
  const gReq = M.confirmRequest(google, gRows);
  check("Google: wins the one email slot over a Clay find", "actions" in gReq && JSON.stringify(gReq).includes(GOOGLE) && !JSON.stringify(gReq).includes(CLAY));

  // The email box's one tap for someone not on Merlin yet: their name and the Clay email, nothing else.
  const quick = M.clayQuickAdd(me, darcey)!;
  check("one tap from the Clay box: name and the Clay email only, the sheet's own total", !!quick && quick.actions.length === 1 && JSON.stringify((quick.actions[0] as { person: unknown }).person) === JSON.stringify({ name: "Dana Harlow", email: CLAY }) && quick.credits === 4 && quick.label.words === "Add to Merlin" && say(quick.label) === "Add to Merlin, plus 4 credits", quick);
  check("one tap: none without a Clay email, none for a record (that is a single fill)", M.clayQuickAdd(me, google) === null && M.clayQuickAdd(me, { ...darcey, recordId: "p_x" }) === null);
  check("the toast after: Added. +1 credit", M.addedWords(1, false) === "Added. +1 credit" && M.addedWords(2, false) === "Added. +2 credits" && M.addedWords(0, false) === "Added to Merlin.");
  const clayUi = read("app/post/clay/Clay.tsx");
  check("the Clay box's button: one tap, a typed fill, Add to Merlin with its credit coin, and Added with what it earned", /export function ClayAdd/.test(clayUi) && /ui\.act\(\{ type: "fill", \.\.\.fact, value \}/.test(clayUi) && /: "\+ Add to Merlin"\}\n\s*\{!busy && <Plus n=\{amt\?\.credits\} \/>\}/.test(clayUi) && /const amt = earnAmt\(earn, fact\.field, ui\.me\)/.test(clayUi) && /earnMark\(amt, `Add/.test(clayUi) && /Added\. \+\$\{creditsWord\(amt\.credits\)\}/.test(clayUi));
  check("the Clay box says only you see it until you add it", /Only you see it until you add it/.test(read("lib/clay/types.ts")) && /You found this with your Clay\. Only you see it until you add it\./.test(read("app/post/ui3/personModel.ts")));
  const noName = M.addWhoOf({ companyId: LARK, company: "Larkspur Analytics", name: null, tags: ["decides"] });
  check("no name to add them by: the plain form", noName === null);

  /* 3. The credit total */
  const t4 = M.confirmTotal(me, darcey, rows);
  check("total: one credit a checked fact, 3 for the Clay email", t4.n === 5 && t4.credits === 7 && M.confirmButton(t4) === "Add to Merlin, plus 7 credits", t4);
  const off = rows.map((r) => (r.field === "linkedin" ? { ...r, on: false } : r));
  check("total: unticking takes it off", M.confirmTotal(me, darcey, off).credits === 6 && M.confirmButton(M.confirmTotal(me, darcey, off)) === "Add to Merlin, plus 6 credits");
  const near = M.confirmTotal({ ...me, earned24h: 23 }, darcey, rows);
  check("total: never past the day's cap", near.credits === 2 && near.room === 2 && near.n === 5, near);
  const full = M.confirmTotal({ ...me, earned24h: 25 }, darcey, rows);
  check("total: nothing once the cap is reached, and it still adds", full.credits === 0 && M.confirmButton(full) === "Add to Merlin");
  const wait = M.confirmTotal({ ...me, waitCos: [LARK] }, darcey, rows);
  check("total: once it's checked where the member's seat waits", M.confirmButton(wait) === "Add to Merlin, plus 7 credits once it's checked", M.confirmButton(wait));
  // The row's Add them button: the sheet's own total, by the same function, so the two can't drift.
  check("Add them's words are the sheet's opening total", M.addThemLabel(me, darcey) === "Add them, plus 7 credits" && M.addThemLabel(me, darcey) === M.confirmButton(M.confirmTotal(me, darcey, M.confirmRows(darcey))).replace("Add to Merlin", "Add them"), M.addThemLabel(me, darcey));
  check("Add them: capped by what is left today", M.addThemLabel({ ...me, earned24h: 24 }, darcey) === "Add them, plus 1 credit" && M.addThemLabel({ ...me, earned24h: 22 }, darcey) === "Add them, plus 3 credits");
  check("Add them: nothing earnable today reads Add them to Merlin", M.addThemLabel({ ...me, earned24h: 25 }, darcey) === "Add them to Merlin" && M.addThemLabel({ ...me, earnResetsAt: "2026-12-06T00:00:00Z" } as never, darcey) === "Add them to Merlin");
  check("Add them: once it's checked where the member's seat waits", M.addThemLabel({ ...me, waitCos: [LARK] }, darcey) === "Add them, plus 7 credits once it's checked");
  check("Add them: a name-only add earns 1", M.addThemWords(me, { companyId: LARK, company: "Larkspur Analytics", name: "Nia Nameonly" }) === "Add them, plus 1 credit" && M.addThemWords(me, { companyId: LARK, company: "Larkspur Analytics", name: null }) === null);
  check("every Add them button words itself with the sheet's total (addThemWords)", /addThem\.words\(addIn\)/.test(read("app/post/ui3/PersonCard.tsx")) && /addWords=\{addThem\.words\(addIn\(whoRow\)\)\}/.test(read("app/post/people/People.tsx")) && /addThem\.words\(addIn\(k\)\)/.test(read("app/post/company/CompanyPage.tsx")) && /addWords\?\.words \?\? "Add them"/.test(read("app/post/PersonBubble.tsx")) && /addThemLabel\(/.test(read("app/post/ui3/AddConfirm.tsx")));
  check("the button reads 1 credit in the singular", M.confirmButton({ n: 1, credits: 1, later: false }) === "Add to Merlin, plus 1 credit");

  // The server: the tap's request as it is (the Clay email unticked here), paid what the button said, and the Clay
  // find nowhere in shared state until its own tap.
  check("before any tap: the Clay find is nowhere in Merlin's shared state", !state().includes(CLAY));
  const before = (await T.buildView("tok-a-ac", { asMember: true, fresh: true })).me.credits;
  if (!("actions" in reqNoClay)) throw new Error("no request");
  check("the button said 4 with the Clay email unticked", M.confirmButton(M.confirmTotal(me, darcey, noClay)) === "Add to Merlin, plus 4 credits");
  const r1 = await T.perform("tok-a-ac", reqNoClay.actions[0] as never);
  const after = (await T.buildView("tok-a-ac", { asMember: true, fresh: true })).me.credits;
  check("server: Dana is added", /Added Dana Harlow at Larkspur Analytics/.test(r1.message), r1.message);
  check("server: paid what the button said (4 credits)", after - before === 4, { before, after });
  check("server: the Clay find still nowhere in shared state (not tapped)", !state().includes(CLAY));
  const view = await T.buildView("tok-a-ac", { asMember: true, fresh: true });
  const dana = view.companies.find((c) => c.id === LARK)?.people.find((p) => p.cells.name?.s === "value" && p.cells.name.v === "Dana Harlow");
  check("server: her title, relationship and profile are on the record", dana?.cells.title?.s === "value" && dana.cells.relationship?.s === "value" && dana.cells.relationship.v === "Decision maker" && dana.cells.linkedin?.s === "value", dana?.cells);

  /* 4. Already on Merlin */
  const exa = view.companies.find((c) => c.id === LARK)?.people.find((p) => p.cells.name?.s === "value" && p.cells.name.v === "Exa Existing")!;
  const exWho = M.addWhoOf({ companyId: LARK, company: "Larkspur Analytics", name: "Exa Existing", rec: exa, tags: ["decides"], known: { title: "SVP Marketing", email: "exa@exa-home.example", profile: null, src: ["google"] }, clayEmail: CLAY })!;
  const exRows = M.confirmRows(exWho);
  check("on Merlin: only what the record is missing (no name, no title already there)", !!exWho.recordId && exRows.map((r) => r.field).join(",") === "relationship,email,linkedin", exRows);
  check("on Merlin: the title on file is not offered again, even with the member's own differing", !exWho.pre.title);
  check("on Merlin: their Google email is prefilled into the missing slot", row(exRows, "email").v === "exa@exa-home.example" && row(exRows, "email").on);
  const exReq = M.confirmRequest(exWho, exRows);
  check("on Merlin: a fill per fact on that record, no second record", "actions" in exReq && exReq.actions.every((a) => a.type === "fill" && (a as { id: string }).id === exa.id) && exReq.actions.length === 2, exReq);
  const b2 = (await T.buildView("tok-a-ac", { asMember: true, fresh: true })).me.credits;
  if ("actions" in exReq) for (const a of exReq.actions) await T.perform("tok-a-ac", a as never);
  const v2 = await T.buildView("tok-a-ac", { asMember: true, fresh: true });
  const exAfter = v2.companies.find((c) => c.id === LARK)?.people.filter((p) => p.cells.name?.s === "value" && p.cells.name.v === "Exa Existing") ?? [];
  check("server: the facts land on Exa's one record", exAfter.length === 1 && exAfter[0].cells.email?.s === "value" && exAfter[0].cells.relationship?.s === "value", exAfter.map((p) => p.cells));
  check("server: paid one credit a fact, 3 for the email", v2.me.credits - b2 === 4, { b2, after: v2.me.credits });
  check("server: the Google address took the slot, the Clay find still not in shared state", !state().includes(CLAY) && !JSON.stringify(exReq).includes(CLAY));

  // The Clay box's one tap on Dana's record: the same typed fill ClayAdd sends. Exactly 1 credit, and only now shared.
  const danaWho = M.addWhoOf({ companyId: LARK, company: "Larkspur Analytics", name: "Dana Harlow", rec: dana!, tags: ["decides"], clayEmail: CLAY })!;
  check("on Merlin: the record misses its email, prefilled from Clay and ticked", danaWho.recordId === dana!.id && danaWho.pre.email?.src === "clay" && M.confirmRows(danaWho).find((r) => r.field === "email")?.on === true);
  const b3 = (await T.buildView("tok-a-ac", { asMember: true, fresh: true })).me.credits;
  await T.perform("tok-a-ac", { type: "fill", entity: "contact", id: dana!.id, field: "email", value: CLAY } as never);
  const v3 = await T.buildView("tok-a-ac", { asMember: true, fresh: true });
  check("the tap: the Clay email enters shared state", state().includes(CLAY));
  check("the tap: exactly 3 credits", v3.me.credits - b3 === 3, { b3, after: v3.me.credits });
  const danaAfter = v3.companies.find((c) => c.id === LARK)?.people.find((p) => p.id === dana!.id);
  check("the tap: on Merlin, on her record", danaAfter?.cells.email?.s === "value" && danaAfter.cells.email.v === CLAY, danaAfter?.cells.email);
  // Someone new, from the Clay box: name and email in one addPerson, the credits the button said.
  const quinn = M.addWhoOf({ companyId: LARK, company: "Larkspur Analytics", name: "Quinn Quickly", clayEmail: "quinn.q@larkspur.example" })!;
  const qq = M.clayQuickAdd(me, quinn)!;
  const b4 = v3.me.credits;
  await T.perform("tok-a-ac", qq.actions[0] as never);
  const v4 = await T.buildView("tok-a-ac", { asMember: true, fresh: true });
  check("one tap for someone new: added with the email, paid what the button said", v4.me.credits - b4 === qq.credits && qq.credits === 4 && state().includes("quinn.q@larkspur.example"), { b4, after: v4.me.credits, qq });
  const blairView = await T.buildView("tok-b-ac", { asMember: true, fresh: true });
  const exaForB = blairView.companies.find((c) => c.id === LARK)?.people.find((p) => p.id === exa.id);
  check("a record whose name the member doesn't see: the plain form (nothing of another member's prefilled)", !!exaForB && exaForB.cells.name?.s !== "value" && M.addWhoOf({ companyId: LARK, company: "Larkspur Analytics", name: "Exa Existing", rec: exaForB }) === null, exaForB?.cells.name);

  /* 5. The entry points and words */
  const people = read("app/post/ui3/CompanyPeople.tsx");
  const card = read("app/post/ui3/PersonCard.tsx");
  const network = read("app/post/people/People.tsx");
  const oldCo = read("app/post/company/CompanyPage.tsx");
  const sheet = read("app/post/ui3/AddConfirm.tsx");
  const tp = read("app/post/TradingPost.tsx");
  const model = read("app/post/ui3/addConfirmModel.ts");
  check("the company page's people: a name opens their card, whose Add them opens the confirm sheet; a row with no name offers it itself (owner, Dec 22, 2026)", /addThem\.open\(add\)/.test(read("app/post/ui3/company/People.tsx")) && /addInOf\(card, pref/.test(read("app/post/ui3/company/People.tsx")) && /addThem\.open\(addIn!\)/.test(read("app/post/ui3/PersonCard.tsx")));
  check("the company page's Clay box (an email Clay found for a holder): the one-tap add", /<ClayAdd fact=\{\{ entity: "contact", id: fact\.id, field: "email" \}\}/.test(people));
  check("the person card: Add them opens the confirm sheet", /addInOf = \(card: Card/.test(card) && /addThem\.open\(addIn!\)/.test(card) && /data-clay-add="person"/.test(card) && /<ClayAdd /.test(card) && !/ui\.openAdd\(\{ companyId: card\.co!\.id, mode: "person" \}\)/.test(card));
  check("My Network's bubble: Add them opens the confirm sheet", /addThem\.open\(addIn\(whoRow\)\)/.test(network) && /addIn = \(r: PeopleRow\) => \(\{ companyId: r\.i\.c\.id/.test(network));
  check("the old company page's own contacts: Add them opens the confirm sheet", /addThem\.open\(addIn\(k\)\)/.test(oldCo));
  check("TradingPost renders the confirm sheet for AddOpts.who", /addOpts\.who \? <AddConfirm who=\{addOpts\.who\}/.test(tp));
  check("the sheet: the header names who, where, and on Merlin", /`Add \$\{who\.name\} to \$\{who\.company\} on Merlin`/.test(sheet));
  check("the sheet: a checkbox and +1 a row, its source labeled, nothing sent until the tap", /type="checkbox"/.test(sheet) && /ac-plus/.test(sheet) && /SRC_WORDS/.test(sheet) && /Nothing is sent until you tap Add/.test(sheet));
  check("the sheet: its LinkedIn field names the exact thing", /Their LinkedIn profile link/.test(sheet));
  check("no em dashes in the sheet's words", !/—/.test(sheet) && !/—/.test(model.replace(/\/\*[\s\S]*?\*\//g, "")));
  check("the people row: title and how they know them on one line that wraps", /p\.k\.why \|\| "you know them"/.test(read("app/post/ui3/company/pageModel.ts")) && /\.cop-why \{[^}]*overflow-wrap: anywhere/.test(read("app/post/ui3/company/page.css")));

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
