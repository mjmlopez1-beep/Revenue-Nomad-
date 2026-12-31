/**
 * Finding a person's email (owner beta, Dec 2026): the find-email button wherever a person has no email, and the
 * member's own Google contacts shown on the person.
 *
 *   npx tsx scripts/test-find-email.mts      exits 1 on any failure
 *
 *  1. The button shows without Clay connected, and with Clay off for Merlin: "Find email with Clay" opens a short
 *     sheet (one line, Connect Clay to Connections, the tap remembered). Connected: Enrich with Clay runs it.
 *  2. Never sent to Clay (California, outside the US, no HQ on file): the button shows switched off, with the reason.
 *     The server refuses them too, the seat holder's kind ("s") included.
 *  3. On every surface: the person card and its lines on the company record (decision makers, people the member
 *     knows), the fractionals who held seats there, the note sheets' No email on file, the full record's rows.
 *  4. Google already knows: an email in the member's own Google contacts shows on the person ("In your Google
 *     contacts"), with Use it and Add it to Merlin. Only that member's answers carry it: never another member's
 *     view, their contacts, or the exchange, until the member taps Add it to Merlin. Then it is a typed fact: it
 *     earns 3 credits and other members see it locked, as any fact.
 *  5. A fellow fractional who held a seat there, whom the member knows from Google: listed apart (holders), with
 *     their email, for that member alone.
 *
 * In process, on a made-up seed in a temporary folder, removed at the end. Nothing leaves the machine.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
};
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const text = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-find-email-"));

/* ---------- the made-up seed ---------- */
const JOHN_EMAIL = "john.doe@acmeworks.example";
const JOHN_F_EMAIL = "john@fraserpartners.example";
const CARA_EMAIL = "cara@bayline.example";
const co = (id: string, name: string, site: string, hq: string) => ({ id, fields: { name, website: site, industry: "SaaS", employees: "51–200", hq } });
const person = (id: string, companyId: string, name: string, title: string) => ({ id, companyId, engagementId: null, source: "Member", fields: { name, title, relationship: "Decision maker" } });
const seed = {
  builtAt: iso(NOW - 30 * DAY),
  members: [
    { id: "mem_ann", name: "Ann Avery", email: "ann@averyadvisory.example", title: "Fractional CRO", token: "tok-ann-find-0001" },
    { id: "mem_ben", name: "Ben Other", email: "ben.other@example.org", title: "Fractional CMO", token: "tok-ben-find-0001" },
  ],
  companies: [co("c_acme", "Acme Works", "https://www.acmeworks.example", "Austin, TX"), co("c_bay", "Bayline Robotics", "bayline.example", "San Jose, CA")],
  engagements: [
    { id: "e_fraser", companyId: "c_acme", verified: false, fields: { source: "Member", operator: "John Fraser", role: "Fractional CRO", function: "Sales", type: "Fractional", start: "2024-03", status: "Ended", end: "2025-06" } },
    { id: "e_bay", companyId: "c_bay", verified: false, fields: { source: "Member", operator: "Dana Bright", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2024-01", status: "Ended", end: "2024-12" } },
  ],
  contacts: [person("p_acme_john", "c_acme", "John Doe", "VP Sales"), person("p_acme_mia", "c_acme", "Mia Moss", "CEO"), person("p_bay_cara", "c_bay", "Cara Coast", "CEO")],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const open = (ref: string, who = ["mem_ann", "mem_ben"]) => ({ [ref]: who });
// Ann's own Google network: John Doe saved in her contacts at Acme (by his work email's domain), Cara at Bayline (California),
// and John Fraser, the fractional who held Acme's sales seat, at his own firm (no company on Merlin).
const saved = (email: string, name: string, title: string) => ({ key: email, email, name, title, saved: true, src: ["contacts"] });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: Object.assign(
      {},
      open("c_acme.identity"),
      open("c_bay.identity"),
      ...["p_acme_john", "p_acme_mia", "p_bay_cara"].flatMap((p) => [open(`${p}.name`), open(`${p}.title`)]),
      open("e_fraser.operator"),
      open("e_bay.operator"),
    ),
    seen: { mem_ann: iso(NOW - DAY), mem_ben: iso(NOW - DAY) },
    profiles: { mem_ann: { function: "Sales", onboarded: true }, mem_ben: { function: "Marketing", onboarded: true } },
    network: {
      mem_ann: {
        con: {
          at: iso(NOW - DAY),
          companies: { c_acme: { domain: "acmeworks.example", contacts: 1, people: [saved(JOHN_EMAIL, "John Doe", "VP Sales")] }, c_bay: { domain: "bayline.example", contacts: 1, people: [saved(CARA_EMAIL, "Cara Coast", "CEO")] } },
          unmatched: 1,
          real: 0,
          loose: [{ ...saved(JOHN_F_EMAIL, "John Fraser", "Fractional CRO"), domain: "fraserpartners.example" }],
        },
      },
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_GOOGLE: "1",
  RN_ID_SECRET: "test-id-secret-not-real",
});
for (const k of ["RN_CLAY", "RN_BILLING", "RN_SCAN", "RN_PATHS", "RN_ADMIN_EMAILS", "RESEND_API_KEY", "RN_BACKUP_S3_ENDPOINT", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 404 })) as typeof fetch;

const ANN = "tok-ann-find-0001";
const BEN = "tok-ben-find-0001";

async function main() {
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const CC = await import("../app/post/clayClient.ts");
  const CL = await import("../app/post/clay/Clay.tsx");
  const NE = await import("../app/post/NoEmail.tsx");
  const PM = await import("../app/post/ui3/personModel.ts");
  const TY = await import("../lib/clay/types.ts");
  const realFetch = globalThis.fetch;
  const statusAs = async (status: Record<string, unknown>, mine: Record<string, unknown> = {}) => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ status, mine }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
    await CC.loadClay(true);
    globalThis.fetch = realFetch;
  };
  const f0 = { on: false, value: null, line: null, finding: false, code: null, run: () => {} };
  const button = (props: Record<string, unknown>) => renderToStaticMarkup(React.createElement(CL.ClayButton, { f: f0, kind: "p", id: "p_x", field: "email", who: "John", ...props } as never));
  const fill = () => renderToStaticMarkup(React.createElement(CL.ClayFill, { kind: "p", id: "p_x", field: "email", label: "Email", who: "John", cell: { s: "empty" } } as never, React.createElement("span", { className: "add-it" }, "Add it")));

  /* ---------- 1. the button without Clay connected, and the connect sheet ---------- */
  console.log("\nThe button without Clay connected");
  await statusAs({ on: true, connected: false, ready: true });
  const notConn = button({});
  check("Clay on, not connected: the button shows, says Find John's email (one label, button audit #16), and opens a sheet", />Find John&#x27;s email</.test(notConn) && /aria-haspopup="dialog"/.test(notConn) && /data-clay-connect/.test(notConn) && !/disabled/.test(notConn), notConn);
  await statusAs({ on: false, connected: false });
  const off = button({});
  check("RN_CLAY off for Merlin: the button still shows, the same way", />Find John&#x27;s email</.test(off) && /data-clay-connect/.test(off), off);
  const offFill = fill();
  check("a missing email slot keeps Add their email beside the button (Clay off)", /class="add-it">Add it</.test(offFill) && />Find John&#x27;s email</.test(offFill), offFill);
  await statusAs({ on: true, connected: true, connectedAt: iso(NOW) });
  check("connected: the same words, Find John's email, run the lookup (no sheet)", />Find John&#x27;s email</.test(button({})) && !/data-clay-connect/.test(button({})));
  await statusAs({ on: true, connected: true, broken: true });
  check("Clay stopped answering: the same button, its sheet says Reconnect", /data-clay-connect/.test(button({})));
  const body = renderToStaticMarkup(React.createElement(CL.ClayConnectBody, { kind: "p", id: "p_x", field: "email", broken: false, off: false, onClose: () => {} } as never));
  check("the connect sheet: what it does in one line, Connect Clay to Connections, Not now", text(body).includes(CL.CLAY_CONNECT_LINE) && /href="\/\?p=settings&amp;sec=conn&amp;open=clay"/.test(body) && />Connect Clay</.test(body) && />Not now</.test(body), body);
  check("the one line: no em dash, says what it finds is private until they add it", !/—/.test(CL.CLAY_CONNECT_LINE) && /Only you see it until you add it/.test(CL.CLAY_CONNECT_LINE) && CL.CLAY_CONNECT_LINE.split(". ").length <= 2);
  const offBody = renderToStaticMarkup(React.createElement(CL.ClayConnectBody, { kind: "p", id: "p_x", field: "email", broken: false, off: true, onClose: () => {} } as never));
  check("Clay off for Merlin: the sheet says so plainly", text(offBody).includes(TY.CLAY_WORDS.off));
  const clayTsx = src("app/post/clay/Clay.tsx");
  check("Connect Clay remembers the tap (it runs once by itself on the way back)", /data-clay-go onClick=\{\(\) => rememberTap\(kind, id, field\)\}/.test(clayTsx));
  check("the sheet sits over the page (a dialog on wide screens, a sheet on phones)", /onClose=\{onClose\} dialog className="cy-sheet">/.test(clayTsx));

  /* ---------- 2. never sent: switched off, with the reason ---------- */
  console.log("\nNever sent to Clay: the button switched off, with why");
  await statusAs({ on: true, connected: true, connectedAt: iso(NOW) });
  const ca = button({ never: "california" });
  check("California: the button shows disabled, with the reason beside it, even with Clay connected", /<button[^>]*disabled=""[^>]*>/.test(ca) && />Find John&#x27;s email</.test(ca) && text(ca).includes(PM.CLAY_NEVER_WORDS.california) && !/Enrich with Clay</.test(ca), ca);
  check("outside the US and no HQ on file: the same, each with its reason", text(button({ never: "abroad" })).includes(PM.CLAY_NEVER_WORDS.abroad) && text(button({ never: "no_hq" })).includes(PM.CLAY_NEVER_WORDS.no_hq));
  const me = { credits: 5 } as never;
  const caCard = PM.cardOf({ me, co: { id: "c1", words: "Bayline Robotics", locked: false, country: "United States", region: "California" }, p: { id: "p1", cells: { name: { s: "value", v: "Cara Coast", ver: 0 }, email: { s: "empty" }, phone: { s: "empty" } } } as never, clay: { on: false } });
  const caS = PM.contactState(caCard, "email", { clay: { on: false, connected: false }, site: true });
  check("the person view's state: never, california, with the button's target (Clay off or on)", caS.k === "missing" && caS.clay === "never" && caS.never === "california" && !!caS.target, caS);
  const ne = renderToStaticMarkup(React.createElement(NE.NoEmail, { first: "Cara", clayAt: { kind: "p", id: "p1", never: "california" } } as never));
  check("the note sheets' No email on file: the button switched off with the reason", /No email yet for Cara\./.test(ne) && /disabled=""/.test(ne) && text(ne).includes(PM.CLAY_NEVER_WORDS.california), ne);
  check("useClayTarget keeps someone never sent as a target with never (not null), so the button shows", /return never \? \{ \.\.\.x, never \} : x;/.test(src("app/post/recipient.ts")));

  /* ---------- 3. every surface ---------- */
  console.log("\nEvery surface where a person has no email");
  const card = src("app/post/ui3/PersonCard.tsx");
  const people = src("app/post/ui3/CompanyPeople.tsx") + src("app/post/ui3/personNote.ts");
  check("the person card: the button for ready, connect and never alike (ClayEnrich with the target and never)", /\(s\.clay === "ready" \|\| s\.clay === "connect" \|\| s\.clay === "never"\) && s\.target\) parts\.push\(<ClayEnrich key="clay" kind=\{s\.target\.kind\} id=\{s\.target\.id\} first=\{first\} never=\{s\.never\}/.test(card));
  check("the company page's people: a name opens the card with the same contact lines; a row's button finds their email (ENRICH_EMAIL)", /<PersonBtn r=\{pref\} className="m-btn m-btn-secondary m-btn-sm">\s*\{s\.clay === "off" \|\| s\.clay === "never" \? `Reach \$\{f\}` : ENRICH_EMAIL\}/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")));
  // Owner, Dec 18, 2026: a past fractional's row is one line with Connect (it goes through Merlin, no email needed); the
  // holder's email line, with the find-email button, is in their person view.
  check("Fractionals who held seats here: the person view carries the holder's email line (HolderReach); the rows don't", !/<HolderReach i=\{i\} s=\{w\.s\}/.test(people) && /<HolderReach i=\{i\} s=\{s\} gmail=\{gmail\} \/>/.test(people));
  check("a seat holder not on Merlin: the find-email button by the seat (kind s), Enrich email, switched off with why where never", /<ClayButton f=\{f\} kind="s" id=\{s\.id\} field="email" who=\{firstName\} never=\{clayNeverOf\(cardCo\(i\)\)\} label=\{ENRICH_EMAIL\} \/>/.test(people));
  check("beside it, Add their email where Merlin holds their record", /^\s*\+ Add their email$/m.test(people) && /data-add-email \{\.\.\.earnMark\(earnAmt\(earn, "email", ui\.me\), "Add their email"\)\} onClick=\{\(e\) => ui\.edit\(e\.currentTarget, fact\)\}/.test(people));
  check("the full record's rows and Each person: the button whether or not Clay is on", /const clayOn = !!clay && entity === "contact";/.test(src("app/post/company/sections/Facts.tsx")));
  check("the note sheets (and Home's Find their email step, which opens the target's record): No email on file always has the button for a target", !/if \(!status\?\.on\) return null;/.test(src("app/post/NoEmail.tsx").split("function NoEmailClay")[1] ?? "x"));
  const css = src("app/post/clay/clay.css");
  check("the sheet's buttons are 44 px to tap", /\.cy-sheet-a \.btn \{ min-height: 44px;/.test(css));

  /* ---------- 4. Google already knows ---------- */
  console.log("\nGoogle already knows: shown to its owner only, added only on a tap");
  const T = await import("../lib/table.ts");
  const P = await import("../lib/paths/index.ts");
  const C = await import("../lib/clay/index.ts");
  const pub = T.tableInternals.pubId;
  const JOHN = pub("p_acme_john");
  const kvA = await P.knownView(ANN);
  const kvB = await P.knownView(BEN);
  const annJohn = kvA && "people" in kvA ? kvA.people.find((x) => x.name === "John Doe") : undefined;
  check("Ann's own contacts: John Doe at Acme with his email, from Google, matched to his record", !!annJohn && annJohn.email === JOHN_EMAIL && annJohn.src.includes("google") && annJohn.record === JOHN && annJohn.company === pub("c_acme"), annJohn);
  check("Ben's own contacts: nothing of Ann's", !!kvB && "people" in kvB && !JSON.stringify(kvB).includes(JOHN_EMAIL) && !JSON.stringify(kvB).includes(JOHN_F_EMAIL));
  const viewB0 = JSON.stringify(await T.buildView(BEN));
  const viewA0 = JSON.stringify(await T.buildView(ANN));
  check("never in Ben's view of the table", !viewB0.includes(JOHN_EMAIL) && !viewB0.includes(JOHN_F_EMAIL) && !viewB0.includes(CARA_EMAIL));
  check("not in the exchange either: Ann's own table view doesn't carry it (only her contacts do)", !viewA0.includes(JOHN_EMAIL));
  const coAcme = { id: pub("c_acme"), words: "Acme Works", locked: false, country: "United States", region: "Texas" };
  const rec = (JSON.parse(viewA0) as { companies: { id: string; people: { id: string; cells: Record<string, unknown> }[] }[] }).companies.find((x) => x.id === pub("c_acme"))!.people.find((x) => x.id === JOHN)!;
  const meA = (JSON.parse(viewA0) as { me: unknown }).me as never;
  const cJ = PM.cardOf({ me: meA, co: coAcme, p: rec as never, known: annJohn as never, clay: { on: false } });
  const sJ = PM.contactState(cJ, "email", { clay: { on: false, connected: false }, site: true });
  check("on John's person view: \"In your Google contacts\", his email, only Ann sees it, Add it to Merlin earns 1 credit", sJ.k === "have" && sJ.src === "yours" && sJ.v === JOHN_EMAIL && PM.contactHead(sJ) === "In your Google contacts" && /Only you see it/.test(PM.contactSub(sJ, "John")) && sJ.add === "credit", sJ);
  check("the view draws Use it (the drafted note to it) and Add it to Merlin on that state", /s\.k === "have" && s\.src === "yours"/.test(card) && /<AddToMerlin key="add" fact=\{fact\} value=\{s\.v\}/.test(card) && /use=\{note \? <UseIt onClick=\{draftIt\}( who=\{first\})? \/> : null\}/.test(card));
  check("Add it to Merlin is a typed fact (perform fill), only on its tap: never added on its own", /await ui\.act\(\{ type: "fill", \.\.\.fact, value \}\);/.test(card) && (card.match(/type: "fill"/g) ?? []).length === 1);
  const creditsOf = async (tok: string) => (await T.buildView(tok)).me!.credits;
  const before = await creditsOf(ANN);
  const r = await T.perform(ANN, { type: "fill", entity: "contact", id: JOHN, field: "email", value: JOHN_EMAIL });
  const after = await creditsOf(ANN);
  check("Ann taps Add it to Merlin: it is added, and earns her 3 credits", after === before + 3, { before, after, r });
  const viewB1 = await T.buildView(BEN);
  const cellB = viewB1.companies.find((x) => x.id === pub("c_acme"))!.people.find((x) => x.id === JOHN)!.cells.email;
  check("now Ben sees a fact on Merlin as any other: locked until he opens it (never the value for free)", cellB?.s === "locked" && !JSON.stringify(viewB1).includes(JOHN_EMAIL), cellB);
  const cellA = (await T.buildView(ANN)).companies.find((x) => x.id === pub("c_acme"))!.people.find((x) => x.id === JOHN)!.cells.email;
  check("Ann's view: her own fact, open to her", cellA?.s === "value" && cellA.v === JOHN_EMAIL && !!cellA.mine, cellA);

  /* ---------- 5. a fellow fractional who held a seat there ---------- */
  console.log("\nA fellow fractional Ann knows, who held a seat at Acme");
  const holders = kvA && "people" in kvA ? kvA.holders ?? [] : [];
  const fraser = holders.find((x) => x.name === "John Fraser");
  check("John Fraser: listed apart as a seat holder Ann knows, with the seat's public id and his email", !!fraser && fraser.email === JOHN_F_EMAIL && (fraser.seats ?? []).includes(pub("e_fraser")) && fraser.company === null, holders);
  check("not one of Acme's people (he doesn't work there)", !(kvA && "people" in kvA && kvA.people.some((x) => x.name === "John Fraser")));
  check("Ben's answer has no holders of Ann's", !(kvB && "people" in kvB && (kvB.holders ?? []).length));
  check("the seat holder's card reads him by the seat, else by name at the company", /all\.find\(\(x\) => x\.seats\?\.includes\(s\.id\)\)/.test(people) && /In your Google contacts/.test(people));
  const ann = (await T.memberForToken(ANN))!;
  const rs = await C.resolveTarget(ann, "s", pub("e_fraser"));
  check("Clay's seat kind: his name and Acme's website, nothing else", "ok" in rs && rs.ok.name === "John Fraser" && rs.ok.company === "Acme Works" && /acmeworks\.example/.test(rs.ok.website ?? ""), rs);
  check("a seat id that isn't one: no such person", "problem" in (await C.resolveTarget(ann, "s", "e_nothing")));
  const rca = await C.resolveTarget(ann, "s", pub("e_bay"));
  check("a seat holder at a California company: never sent to Clay (the server refuses it too)", "never" in rca && rca.never === "california", rca);
  check("the seat kind's key is accepted (s:<id>), nothing else is", TY.CLAY_KEY.test(TY.clayKey("s", pub("e_fraser"))) && !TY.CLAY_KEY.test("x:abc"));
}

try {
  await main();
} catch (e) {
  failed++;
  console.log("FAIL the run threw", e instanceof Error ? e.stack : e);
}
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
