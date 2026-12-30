/**
 * The people to target on a company, and every Open in Gmail (owner request, branch people): the company
 * page groups who could be a way in, each name opens a person view that says who they are, how long they
 * have been there, why they matter, and the contact status as one of three explicit states with its one
 * action; Open in Gmail appears only with the person's email on file for the member and always carries To,
 * the subject and the note. Clay is email only. Pure checks and source checks: nothing runs a server and
 * nothing leaves the machine. Every person, company and address here is made up.
 *
 *   npx tsx scripts/test-people.mts      exits 1 on any failure
 *
 * Covered:
 *   1. Contact states (personModel.ts contactState, contactHead, contactSub): "You have their email" (the
 *      record, the member's own contacts, found with their Clay), "Merlin has their email" (1 credit; after
 *      the name; with the company), "No email yet" with Enrich with Clay as the rules allow (ready,
 *      Connect Clay in Settings, California, outside the US, no HQ on file, no website, Clay off), and
 *      "No phone yet" with no Clay (email only).
 *   2. The tenure line: from a start date on file, "Start date not on file" otherwise (never a guess).
 *   3. Why they matter, and the grouping (coIntel.ts pathsIn): warm paths in (people the member knows,
 *      fellow fractionals who held seats there), direct paths in (who decides, the hiring leader, who the
 *      role reports to), the rest.
 *   4. Every Open in Gmail: the compose link (lib/moveNote.ts gmailLink) is null without an address and
 *      always carries to, su and body with one; every call site in the app renders Open in Gmail only
 *      with an address and says "No email on file for <first name>" otherwise, with Copy note beside it.
 *   5. The page: both views of the company show the same grouped people, and every name opens the person
 *      view; Clay's pending lookups are shared, so progress shows and a found email lands without a reload.
 *   6. Clay email only: no phone is ever asked of Clay (server, client and the button).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) {
    passed++;
    console.log(`ok   ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}`);
    if (detail !== undefined) console.log("     ", typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 600));
  }
};
const ROOT = path.resolve(new URL(".", import.meta.url).pathname, "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

const PM = await import("../app/post/ui3/personModel.ts");
const CI = await import("../app/post/ui3/coIntel.ts");
const MN = await import("../lib/moveNote.ts");
const PL = await import("../app/post/ui3/work/workflows/plan.ts");

/* ---------- made-up people ---------- */
const me = { credits: 3, earned24h: 0, earnCap: 25, earnResetsAt: null, sellEarnLeft: 5, waitCos: [] } as never;
const TX = { id: "c_qa_tx", words: "Lattice Freightqa", locked: false, country: "United States", region: "Texas" };
const cell = (v: string) => ({ s: "value" as const, v, ver: 0 });
const rec = (id: string, cells: Record<string, unknown>) => ({ id, engagementId: null, source: "Member", cells }) as never;
const dana = rec("p_qa_dana", { name: cell("Dana Northqa"), title: cell("CEO"), relationship: cell("Decision maker"), email: cell("dana@latticefreight.example"), phone: { s: "empty" } });
const omar = rec("p_qa_omar", { name: cell("Omar Opsqa"), title: cell("Operations Manager"), email: { s: "locked" }, phone: { s: "locked" } });
const hidden = rec("p_qa_hid", { name: { s: "locked" }, title: { s: "locked" }, email: { s: "locked" }, phone: { s: "empty" } });
const tess = rec("p_qa_tess", { name: cell("Tess Techqa"), title: cell("VP Engineering"), email: { s: "empty" }, phone: { s: "empty" } });
const clayOn = { on: true, connected: true };

/* ---------- 1. contact states ---------- */
console.log("\nContact states");
{
  const c1 = PM.cardOf({ me, co: TX, p: dana, clay: { on: true } });
  const s1 = PM.contactState(c1, "email", { clay: clayOn, site: true });
  check("1. on the record and open: \"You have their email\", the value", s1.k === "have" && s1.src === "record" && s1.v === "dana@latticefreight.example" && PM.contactHead(s1) === "You have their email", s1);
  const known = { key: "k1", name: "Tess Techqa", title: "VP Engineering", company: TX.id, src: ["csv"], warmth: null, why: "In your contacts file", last: null, lastKind: null, email: "tess@latticefreight.example", profile: null, record: "p_qa_tess", member: null, away: false } as never;
  const c1b = PM.cardOf({ me, co: TX, p: tess, known, clay: { on: true } });
  const s1b = PM.contactState(c1b, "email", { clay: clayOn, site: true });
  check("1. in the member's own contacts: \"In your own contacts\" (theirs alone), with Add it to Merlin for a credit into the empty slot", s1b.k === "have" && s1b.src === "yours" && PM.contactHead(s1b) === "In your own contacts" && /Only you see it/.test(PM.contactSub(s1b, "Tess")) && s1b.add === "credit", s1b);
  const c1c = PM.cardOf({ me, co: TX, p: tess, clay: { on: true } });
  const s1c = PM.contactState(c1c, "email", { clay: clayOn, site: true, clayValue: "tess@latticefreight.example" });
  check("1. found with the member's Clay: \"You have their email\", private to them", s1c.k === "have" && s1c.src === "clay" && /Only you see it/.test(PM.contactSub(s1c, "Tess")), s1c);

  const c2 = PM.cardOf({ me, co: TX, p: omar, clay: { on: true } });
  const s2 = PM.contactState(c2, "email", { clay: clayOn, site: true });
  check("2. on Merlin, locked: \"Merlin has their email\", 3 credits, Merlin asks first", s2.k === "unlock" && s2.via === "self" && s2.price === 3 && PM.contactHead(s2) === "Merlin has their email" && /3 credits to open it\. Merlin asks before it spends/.test(PM.contactSub(s2, "Omar")), s2);
  const s2p = PM.contactState(c2, "phone", { clay: clayOn, site: true });
  check("2. a locked phone: the same state", s2p.k === "unlock" && PM.contactHead(s2p) === "Merlin has their phone number");
  const c2b = PM.cardOf({ me, co: TX, p: hidden, clay: { on: true } });
  const s2b = PM.contactState(c2b, "email", { clay: clayOn, site: true });
  check("2. their name still locked: it opens after the name (1 credit opens name and title)", s2b.k === "unlock" && s2b.via === "name" && /1 credit opens their name and title first/.test(PM.contactSub(s2b, null)), s2b);
  const c2c = PM.cardOf({ me, co: { ...TX, locked: true, words: "A logistics company" }, p: hidden, clay: { on: true } });
  const s2c = PM.contactState(c2c, "email", { clay: clayOn });
  check("2. at a locked company: it opens with the company (described, never named)", s2c.k === "unlock" && s2c.via === "company" && c2c.label.includes("a locked company") && !c2c.label.includes("Lattice"), { s2c, label: c2c.label });
  // Owner 2026-12-08 (rel18): the email and phone at a locked company read "Opens with the company" alone, never beside "Merlin has their email".
  const s2cp = PM.contactState(c2c, "phone", { clay: clayOn });
  check("2. at a locked company, email and phone: the head is \"Opens with the company\" and nothing else (no \"Merlin has their email\", no line under it)", [s2c, s2cp].every((x) => x.k === "unlock" && x.via === "company" && PM.contactHead(x) === "Opens with the company" && PM.contactSub(x, "Tess") === "" && !/unlock it/i.test(PM.contactHead(x))), { s2c, s2cp });

  const c3 = PM.cardOf({ me, co: TX, p: tess, clay: { on: true } });
  const ready = PM.contactState(c3, "email", { clay: clayOn, site: true });
  check("3. nobody has it, Clay connected: \"No email yet\" with Find Tess's email", ready.k === "missing" && ready.clay === "ready" && PM.contactHead(ready) === "No email yet" && /Find Tess's email looks it up with your own Clay/.test(PM.contactSub(ready, "Tess")), ready);
  const conn = PM.contactState(c3, "email", { clay: { on: true, connected: false }, site: true });
  check("3. Clay not connected: the find-email button still shows (it opens the connect sheet)", conn.k === "missing" && conn.clay === "connect" && !!conn.target && /Find Tess's work email with your own Clay/.test(PM.contactSub(conn, "Tess")), conn);
  const broken = PM.contactState(c3, "email", { clay: { on: true, connected: true, broken: true }, site: true });
  check("3. Clay stopped answering: the same connect state", broken.k === "missing" && broken.clay === "connect");
  const ca = PM.contactState(PM.cardOf({ me, co: { ...TX, region: "California" }, p: tess, clay: { on: true } }), "email", { clay: clayOn, site: true });
  check("3. a company in California: the button shows switched off, with the reason", ca.k === "missing" && ca.clay === "never" && ca.never === "california" && /never sends people in California to Clay/.test(PM.CLAY_NEVER_WORDS[ca.never!]), ca);
  const uk = PM.contactState(PM.cardOf({ me, co: { ...TX, country: "United Kingdom", region: null }, p: tess, clay: { on: true } }), "email", { clay: clayOn, site: true });
  check("3. outside the US: the button shows switched off, with the reason", uk.k === "missing" && uk.clay === "never" && uk.never === "abroad" && /only looks up people in the United States/.test(PM.CLAY_NEVER_WORDS[uk.never!]), uk);
  const nohq = PM.contactState(PM.cardOf({ me, co: { ...TX, country: null, region: null }, p: tess, clay: { on: true } }), "email", { clay: clayOn, site: true });
  check("3. no HQ on file: switched off, with the reason (only people known to be in the US go to Clay)", nohq.k === "missing" && nohq.clay === "never" && nohq.never === "no_hq" && /HQ isn't on file/.test(PM.CLAY_NEVER_WORDS[nohq.never!]), nohq);
  const nosite = PM.contactState(c3, "email", { clay: clayOn, site: false });
  check("3. no website on file: Clay needs it, offer to add it", nosite.k === "missing" && nosite.clay === "no_site" && /Clay needs the company's website/.test(PM.contactSub(nosite, "Tess")), nosite);
  const off = PM.contactState(c3, "email", { clay: { on: false, connected: false }, site: true });
  check("3. Clay off for the member: \"No email yet\", Add it for a credit, and the find-email button that says how to connect Clay", off.k === "missing" && off.clay === "connect" && off.earn === "credit" && !!off.target, off);
  const ph = PM.contactState(c3, "phone", { clay: clayOn, site: true });
  check("3. a missing phone: \"No phone yet\", never a Clay button (Clay finds emails only)", ph.k === "missing" && ph.clay === "off" && PM.contactHead(ph) === "No phone yet" && /Clay finds work emails only/.test(PM.contactSub(ph, "Tess")) && !c3.clay.phone, ph);
  const card = src("app/post/ui3/PersonCard.tsx");
  check("the person view draws each state with its one action: Unlock, Unlock name and title, Opens with the company (words, never a button: owner 2026-12-08), the find-email button (ClayEnrich: ready, connect or never), Add the company's website or HQ, Add it, Use it and Add it to Merlin", /<ContactUnlock id=\{fact\.id\} field=\{s\.field\}/.test(card) && /Open name and title/.test(card) && /data-opens-with>\s*<Ic n="lock" \/>\s*\{contactHead\(s\)\}/.test(card) && /<ClayEnrich /.test(card) && /s\.clay === "ready" \|\| s\.clay === "connect" \|\| s\.clay === "never"/.test(card) && /Add the company's website/.test(card) && /Add the company's HQ/.test(card) && /<AddToMerlin /.test(card) && /data-use-it/.test(card));
  // Owner 2026-12-08: a locked company's person cards repeated "See what opens the company" on every email and phone.
  check("a locked company's email and phone say it opens with the company in words, with the lock, in the head alone: no action, no line under it, never a button of their own", /s\.k === "unlock" && s\.via === "company" \? \(\s*<b className="pc-st-note" data-opens-with>\s*<Ic n="lock" \/>/.test(card) && /contactSub\(s, first\) && <small>/.test(card) && !/s\.via === "company"\)\s*act = /.test(card));
  const cp = src("app/post/ui3/CompanyPeople.tsx");
  check("a seat holder's email at a locked company: \"Opens with the company\" with the lock, never \"Merlin has their email\" beside it", /w\.act === "company" \? \(\s*<b className="pc-st-note" data-opens-with>\s*<Ic n="lock" \/>\s*Opens with the company/.test(cp) && !/w\.act === "see" \|\| w\.act === "company" \? "Merlin has their email"/.test(cp) && !/Who held this seat opens with the company\./.test(cp));
  check("an unlock is the record's own unlock (it quotes, asks first, offers Undo): ui.unlock, never a spend of its own", /<ContactUnlock id=\{fact\.id\}/.test(card) && /void ui\.unlock\(\{ entity: "contact", id, field \}/.test(readFileSync("app/post/ui.tsx", "utf8")) && !/fetch\(/.test(card));
}

/* ---------- 2. tenure ---------- */
console.log("\nHow long they have been there");
{
  const now = Date.parse("2026-12-02T12:00:00Z");
  check("a start date on file: since when, and how long", PM.tenureLine("2024-03", null, now) === "Since Mar 2024 · 2 years 9 months", PM.tenureLine("2024-03", null, now));
  check("a seat that ended: from, to, and how long", PM.tenureLine("2024-02", "2026-03", now) === "Feb 2024 to Mar 2026 · 2 years 1 month", PM.tenureLine("2024-02", "2026-03", now));
  check("under a month", PM.tenureLine("2026-12", null, now) === "Since Dec 2026 · under a month");
  check("no start date: \"Start date not on file\", never a guess", PM.tenureLine(null, null, now) === "Start date not on file" && PM.tenureLine("", "2026-01", now) === "Start date not on file" && PM.tenureLine("soon", null, now) === "Start date not on file");
  const card = src("app/post/ui3/PersonCard.tsx");
  const people = src("app/post/ui3/CompanyPeople.tsx");
  check("the person view shows it under How long; a seat holder's from their seat's dates", /<dt>How long<\/dt>/.test(card) && /tenureLine\(p\?\.cells\.start/.test(card) && /tenureLine\(s\.start, s\.active \? null : s\.end\)/.test(people));
}

/* ---------- 3. why they matter, and the grouping ---------- */
console.log("\nWhy they matter, and warm and direct paths in");
{
  const w1 = PM.whyTheyMatter({ known: { why: "4 meetings, last in March" } });
  check("someone the member knows: a warm path in, and how", w1[0] === "A warm path in: you know them (4 meetings, last in March).", w1);
  const w2 = PM.whyTheyMatter({ seat: { what: "fractional CTO", active: false, member: true } });
  check("a fellow fractional who held a seat: a warm path in, why", /^A warm path in: a fellow fractional, once their fractional CTO\. They may know who decides and how the company buys, and they're on Merlin\.$/.test(w2[0]), w2);
  const w3 = PM.whyTheyMatter({ reportsTo: { role: "fractional CTO", why: "the top of the company, at 11–50 people" }, top: true, title: "CEO", leader: true });
  check("who the role reports to: a direct path in, and why", w3[0] === "A direct path in: a fractional CTO here would report to them (the top of the company, at 11–50 people)." && w3.length === 1, w3);
  check("the hiring leader", PM.whyTheyMatter({ rel: "Hiring for the seat" })[0] === "A direct path in: the hiring leader for the fractional seat.");
  check("a decision maker", PM.whyTheyMatter({ rel: "Decision maker" })[0] === "A direct path in: a decision maker here.");
  check("someone else on file: what they can do, from facts only", PM.whyTheyMatter({ title: "Operations Manager" })[0] === "On file here as Operations Manager. Not a decision maker by title, but they can tell you who is.");

  const P = (key: string, o: Partial<ReturnType<typeof CI.coPeople>[number]>) => ({ key, p: null, e: null, k: null, name: null, title: null, rel: null, leader: false, ...o }) as ReturnType<typeof CI.coPeople>[number];
  const ceo = P("r:ceo", { name: "Cara Chiefqa", title: "CEO", rel: "Decision maker", leader: true, p: dana });
  const vp = P("r:vp", { name: "Tess Techqa", title: "VP Engineering", leader: true, p: tess });
  const hire = P("r:hire", { name: "Hugo Hireqa", title: "Director", rel: "Hiring for the seat", leader: true, p: omar });
  const ops = P("r:ops", { name: "Omar Opsqa", title: "Operations Manager", p: omar });
  const pal = P("k:pal", { name: "Pat Palqa", title: "CFO", leader: true, k: { key: "pal", why: "2 meetings" } as never });
  const list = [ops, hire, vp, ceo, pal];
  const line = CI.reportLine(list, "Technology", "Fractional CTO", "201–500");
  const seat = { s: { id: "e1", name: "Stefan Oldseatqa", active: false } as never, line: "Talk to Stefan Oldseatqa, who was their fractional CTO until 2026.", act: "profile" as const };
  const g = CI.pathsIn(list, line, [seat], "Finance");
  // Outside test 2026-12-12: someone only in the member's own contacts (no record) is "You know them", never Decides: an
  // imported connection never fills a decision-maker slot on its own.
  check("warm paths in: people the member knows (someone only in their own contacts never tagged Decides), then fellow fractionals who held seats", g.warm.map((x) => x.x.key).join() === "k:pal" && g.warm[0].tags.includes("known") && !g.warm[0].tags.includes("decides") && g.seats.length === 1, g.warm);
  // Owner release gate 2026-12-04: someone the member knows decides only by Merlin's own rule (lib/decidesTitle.ts), the
  // one Warm Paths' routes use: a CFO they know, for a Sales fractional, or a Head of Operations, is a way in, not Decides.
  const opsPal = P("k:ops", { name: "Pat Testerqa", title: "Head of Operations", leader: true, k: { key: "ops", why: "From your LinkedIn" } as never });
  const gs = CI.pathsIn([pal, opsPal], line, [], "Sales");
  check("someone the member knows who isn't the top or the head of their function is never tagged Decides", gs.warm.length === 2 && gs.warm.every((x) => !x.tags.includes("decides")), gs.warm.map((x) => [x.x.key, x.tags]));
  const DT = await import("../lib/decidesTitle");
  check("the shared rule: the top of the company or the head of the member's function decides, a Vice President is no president", DT.decidesByTitle("CEO", null) && DT.decidesByTitle("VP of Sales", "Sales") && !DT.decidesByTitle("Head of Operations", "Sales") && !DT.decidesByTitle("Vice President, Operations", null) && !DT.decidesByTitle("Fractional CEO", null));
  check("direct paths in: who the role reports to first (a C-level fractional reports to the CEO), the hiring leader; the head of another function (a VP Engineering, for Finance) is not who decides", g.direct.map((x) => x.x.key).join() === "r:ceo,r:hire" && g.direct[0].tags.includes("reports") && g.direct[0].tags.includes("top") && g.direct[1].tags.includes("hiring"), g.direct.map((x) => [x.x.key, x.tags]));
  const lineHead = CI.reportLine(list, "Technology", "Fractional Engineering Lead", "201–500");
  const g2 = CI.pathsIn(list, lineHead, []);
  check("not a C-level seat at a bigger company: the head of the member's function is who the role reports to", g2.direct[0].x.key === "r:vp" && g2.direct[0].tags.includes("reports") && g2.direct[1].x.key === "r:ceo", g2.direct.map((x) => [x.x.key, x.tags]));
  check("everyone else on file is listed after them", g.rest.map((x) => x.key).join() === "r:ops,r:vp");
  const people = src("app/post/ui3/CompanyPeople.tsx");
  // Owner beta 2026-12-03: the panel is "Who decides here": the likely hiring manager, decision makers, people the member knows,
  // fellow fractionals who held seats, then others on file.
  check("one list, in order: who decides, who can introduce them, who the member knows, fractionals now and before, then the rest (owner, Dec 22, 2026)", ((m) => m.indexOf("if (x.decides) put") < m.indexOf("// Who can introduce them") && m.indexOf("// Who can introduce them") < m.indexOf("// Someone the member knows there") && m.indexOf("// Someone the member knows there") < m.indexOf("// Fractionals there now, then before"))(src("app/post/ui3/company/pageModel.ts")));
  check("nobody on file says so honestly, never a guess, and ends in its buttons", /Nobody is on file at \$\{at\} yet\./.test(src("app/post/ui3/company/pageModel.ts")) && /data-connect-contacts[\s\S]{0,80}?<Ic n="plus" \/>\s*Connect your network\s*</.test(people) && /earnMark\(plus, "Add a person"\)/.test(src("app/post/ui3/company/People.tsx")));
}

/* ---------- 4. every Open in Gmail ---------- */
console.log("\nEvery Open in Gmail");
{
  check("no address: no compose link at all (never a bare Gmail, never an empty To)", MN.gmailLink(null, "s", "b") === null && MN.gmailLink("", "s", "b") === null && MN.gmailLink("not an address", "s", "b") === null && MN.gmailLink("a@b.co, c@d.co", "s", "b") === null && PL.gmailComposeUrl(null, "s", "b") === null);
  const g = MN.gmailLink("dana@latticefreight.example", "A fractional CTO for Lattice", "Hi Dana,\n\nLine two.")!;
  const u = new URL(g);
  check("with their address: Gmail's compose window with to, su and body filled in", u.origin === "https://mail.google.com" && u.searchParams.get("view") === "cm" && u.searchParams.get("to") === "dana@latticefreight.example" && u.searchParams.get("su") === "A fractional CTO for Lattice" && u.searchParams.get("body") === "Hi Dana,\n\nLine two.", g);
  check("the workflows' link is the same link", PL.gmailComposeUrl("dana@latticefreight.example", "S", "B") === MN.gmailLink("dana@latticefreight.example", "S", "B"));

  // Every file under app/ that says Open in Gmail, and lib/ that builds a compose link.
  const walk = (d: string): string[] =>
    readdirSync(path.join(ROOT, d)).flatMap((f) => {
      const p = path.join(d, f);
      return statSync(path.join(ROOT, p)).isDirectory() ? (f === "node_modules" || f.startsWith(".") ? [] : walk(p)) : /\.(tsx?|mts)$/.test(f) ? [p] : [];
    });
  const files = [...walk("app"), ...walk("lib")];
  const composeHere = files.filter((f) => /mail\.google\.com/.test(src(f)));
  check("one place builds Gmail's compose link (lib/moveNote.ts gmailLink); every other page and the server call it", composeHere.join() === "lib/moveNote.ts", composeHere);
  check("nothing asks for a compose link with no address", files.every((f) => !/gmailLink\(null|gmailComposeUrl\(null|gmailLink\(""|gmailComposeUrl\(""/.test(src(f))), files.filter((f) => /gmailLink\(null|gmailComposeUrl\(null/.test(src(f))));
  const sites = files.filter((f) => /Open in Gmail/.test(src(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")) && f.startsWith("app/"));
  const expected = ["app/post/MoveNote.tsx", "app/post/FollowUpSheet.tsx", "app/post/send/Send.tsx", "app/post/Activity.tsx", "app/post/ui3/Warm.tsx", "app/post/ui3/ActNow.tsx", "app/post/ui3/PersonCard.tsx", "app/post/ui3/CompanyPeople.tsx", "app/post/ui3/work/workflows/WorkflowsPage.tsx", "app/post/network/WarmPaths.tsx", "app/post/PeerSheets.tsx", "app/post/ui3/JourneyInvite.tsx", "app/post/ui3/warm2/Notes.tsx", "app/post/ui3/work/evidence/cases/Use.tsx"];
  check("the call sites are the ones audited (no new Open in Gmail without this check)", expected.every((f) => sites.includes(f)) && sites.every((f) => expected.includes(f)), { sites, expected });
  for (const f of sites) {
    const s = src(f);
    // Each Open in Gmail renders only behind a non-null compose link, and the file says "No email on file" otherwise.
    const guarded = /\{gmail \?|const g = who\.email && !onMerlin \? gmailLink\([^\n]*\) : null;[\s\S]*\{g \? \(\s*<a [^>]*data-w2-send="open"|\{live \? null : gmail \? \(|\{gmail &&|gmailLink\(.*\) \? \(|gmailComposeUrl\(.*\) \? \(|\{v\.gmail \?|\|\| gmailLink\(/.test(s);
    const honest = /<NoEmail\b|noEmailWords\(/.test(s); // owner audit 2026-12-03: NoEmail now takes its props on several lines
    // The invite step asks for the address there and then (Merlin sends the invite to it), which says more than "No email on file".
    // A case study's follow-up has the address in a box of its own: Gmail opens only with one in it.
    const box = f === "app/post/ui3/work/evidence/cases/Use.tsx" && /const g = gmailLink\(mail, note\.subject, note\.body\);[\s\S]*<input [^>]*type="email" value=\{mail\}[\s\S]*\{g \? \(\s*<a [^>]*href=\{g\}/.test(s);
    const asks = box || (f === "app/post/ui3/JourneyInvite.tsx" && /\{asks && !sent && \(\s*<>\s*<EmailInvite /.test(s));
    check(`${f}: Open in Gmail only with an address, "No email on file" otherwise`, (guarded || box) && (honest || asks), { guarded, honest, asks });
  }
  check("Copy note stays on every drafted note: the note sheet, the follow-up, the send sheet, Warm Paths, Act now, the person view", ["app/post/MoveNote.tsx", "app/post/FollowUpSheet.tsx", "app/post/send/Send.tsx", "app/post/ui3/Warm.tsx", "app/post/ui3/ActNow.tsx", "app/post/ui3/PersonCard.tsx", "app/post/network/WarmPaths.tsx", "app/post/ui3/CompanyPeople.tsx"].every((f) => /Copy note/.test(src(f))));
  const ways = src("app/post/network/Ways.tsx");
  check("a way in's note with no address: the note is copied and the page says no email is on file (never a bare Gmail)", /const link = gmailLink\(n\.email, n\.subject, body\);[\s\S]{0,240}if \(link\) window\.open/.test(ways) && /noEmailWords\(n\.to/.test(ways) && !/alt === "Open in Gmail"/.test(ways) && /<NudgeCopy /.test(ways));
  check("the plan's words: Open in Gmail with the note only with an address, else Copy the note; no bare Open in Gmail step", /mailWords = \(email: string \| null\) => \(email \? "Open in Gmail with the note" : "Copy the note"\)/.test(src("lib/paths/ways.ts")) && !/alt: "Open in Gmail"/.test(src("lib/paths/ways.ts")));
  check("Close's follow-up link (Activity) is the same compose link, only with the signer's address", /base\.gmail = gmailLink\(base\.signer\.email, `Re: \$\{base\.title\}`, base\.suggestion\.draft\)/.test(src("lib/close/server.ts")));
  const card = src("app/post/ui3/PersonCard.tsx");
  check("the person view: Open in Gmail with the drafted note (the member's own version when they changed it), only when the email state is \"have\"", /const gmail = email && text \? gmailLink\(email, text\.subject, text\.body\) : null;/.test(card) && /const email = emailS\.k === "have" \? emailS\.v : null;/.test(card) && /usePersonDraft\(key\)/.test(card));
  const note = src("app/post/MoveNote.tsx");
  check("the note sheet: an email the member has from any source (Clay included) becomes To, and with none Open in Gmail is \"No email on file\" with unlock or Enrich with Clay", /useRecipientEmail\(/.test(note) && (/<NoEmail\s+(look="sheet"\s+)?first=\{first\}\s+personId=\{buyer\?\.personId \?\? (knownRec\?\.id \?\? )?null\}\s+locked=\{buyer\?\.email === "locked"( \|\| knownRec\?\.cells\.email\?\.s === "locked")?\}/.test(note) || /<NoEmail\s+look="sheet"\s+first=\{first\}\s+personId=\{ways\.personId\}\s+locked=\{ways\.locked\}/.test(note)) /* Dec 21: the ways from useEmailWays (recipient.ts) */ /* 2026-12-13 warm note: the sheet look, and a known person's own record (unlock it the same way) */ /* owner audit 2026-12-03: plus LinkedIn with the note copied, and add their email */);

  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const NE = await import("../app/post/NoEmail.tsx");
  const html = renderToStaticMarkup(React.createElement(NE.NoEmail, { first: "Dana" }));
  check("\"No email on file for Dana.\" in words, as a status", /No email yet for Dana\./.test(html) && /role="status"/.test(html) && !/mail\.google/.test(html), html);
  check("with no first name: \"No email yet.\"", NE.noEmailWords(null) === "No email yet.");
}

/* ---------- 5. the page ---------- */
console.log("\nThe company page");
{
  const company = src("app/post/ui3/Company.tsx");
  const page = src("app/post/company/CompanyPage.tsx");
  const people = src("app/post/ui3/CompanyPeople.tsx");
  check("the company page: People after why now and the ideal client", company.indexOf("<PeopleCard ") > company.indexOf("<IdealClient ") && company.indexOf("<WhyNow ") > 0);
  check("one people list only: the old look's is never drawn on the new page", !/RecordPeople|PeoplePanel/.test(page + people + company));
  check("Full record: a name in its People table opens the same person view (PersonCard), not the old bubble", /ui3 \? \(\s*<PersonCard at=\{o\.anchor\}/.test(page));
  check("every name is a button that opens the person view: people (PersonBtn), fellow fractionals (HolderBtn)", /<PersonBtn r=\{ref\} className="cop-who">/.test(src("app/post/ui3/company/People.tsx")) && /<HolderBtn i=\{i\} w=\{way\}/.test(src("app/post/ui3/company/People.tsx")) && /<HolderCard /.test(people));
  check("a fellow fractional's view: who, how long (the seat's dates), why, and on Merlin, their email, or no email with the one way there is", /On Merlin: message them/.test(people) && /You have their email/.test(people) && /noEmailWords\(firstName\)/.test(people) && /<HolderAct /.test(people));
  const card = src("app/post/ui3/PersonCard.tsx");
  check("the person view: What they do, How long, Why they matter, How to reach them", /<dt>What they do<\/dt>/.test(card) && /Why they matter/.test(card) && /How to reach them/.test(card) && /<ContactBlock s=\{emailS\}/.test(card) && /<ContactBlock s=\{phoneS\}/.test(card));
  const cc = src("app/post/clayClient.ts");
  const clay = src("app/post/clay/Clay.tsx");
  check("a pending Clay lookup is shared: the view shows Finding in your Clay until Clay answers, wherever it is opened", /finding: Record<string, true>/.test(cc) && /clayFinding\(snapNow, kind, id, field\)/.test(clay) && /line \?\? \(finding \? \{ kind: "finding"/.test(clay));
  check("a found email lands in the view without a reload (the shared results; the state becomes \"You have their email\")", /const clayValue = p \? clayValueOf\(clay\.mine, "p", p\.id, field\)/.test(card) && /keep\(b\)/.test(cc));
  const css = src("app/post/ui3/pages.css");
  check("phone width: the states stack in one column, the actions are 40 px to tap", /@media \(max-width: 760px\) \{\s*\.ui3 \.pc-inline\.pc-sts \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(css) && /min-height: 40px/.test(css));
}

/* ---------- 6. Clay is email only ---------- */
console.log("\nClay, email only");
{
  const TY = await import("../lib/clay/types.ts");
  check("Clay is asked for a work email only", JSON.stringify(TY.CLAY_FIELDS) === '["email"]' && TY.clayFinds("email") && !TY.clayFinds("phone"));
  check("the button says Find their email (one label, button audit #16)", TY.CLAY_WORDS.tip === "Find their email" && !/phone/i.test(TY.CLAY_WORDS.tapOnly) && !/phone/i.test(TY.CLAY_WORDS.connected));
  const en = src("lib/clay/enrich.ts");
  check("no Custom phone data point anywhere in the lookup: the Email data point only", !/type: "Custom"|dataPointName:/.test(en) && /const dataPoints = \[\{ type: "Email" \}\];/.test(en) && /if \(field !== "email"\) throw new ClayError\("no_tool"\)/.test(en));
  check("the server refuses a phone in words before anything", /if \(raw\.field === "phone"\) throw new ClayProblem\(W\.emailOnly, 400, "email_only"\)/.test(src("lib/clay/index.ts")));
  const CC = await import("../app/post/clayClient.ts");
  const real = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = (async () => (asked++, new Response("{}"))) as typeof fetch;
  const a = await CC.findWithClay("p", "p_qa_tess", "phone");
  globalThis.fetch = real;
  check("the page never asks for a phone: answered in words, nothing fetched", a.state === "error" && a.code === "email_only" && asked === 0, { a, asked });
  const card = src("app/post/ui3/PersonCard.tsx");
  check("the person view never offers Clay for a phone", /&& s\.target\) parts\.push\(<ClayEnrich/.test(card) && /if \(field !== "email" \|\| !target\) return \{ k: "missing", field, clay: "off"/.test(src("app/post/ui3/personModel.ts")));
}

/* ---------- 7. whose address a note goes to: one lookup, every source, every entry point ---------- */
console.log("\nA note's To: the member's own address for that person, from any source");
{
  const RM = await import("../app/post/recipientModel.ts");
  const CO = "c_qa_tx";
  const kv = (o: Record<string, unknown>) => ({ key: "k", name: "Finley Dunmoreqa", title: "CEO", company: CO, src: ["linkedin"], warmth: null, why: "LinkedIn connection since 2025", last: null, lastKind: null, email: null, profile: null, record: null, member: null, away: false, ...o }) as never;
  const finley = (cells: Record<string, unknown> = {}) => ({ p: rec("p_qa_fin", { name: cell("Finley Dunmoreqa"), title: cell("CEO"), email: { s: "locked" }, ...cells }) });
  const base = { companyId: CO, name: "Finley Dunmoreqa", people: [finley()] };
  const R = (x: Record<string, unknown>) => RM.recipientEmail({ ...base, ...x } as never);
  check("the note's own address wins", R({ given: "finley@quill.example", known: [kv({ email: "other@quill.example" })] })?.from === "given");
  check("their connections file: the member's own address, though the record's email is locked", (() => { const r = R({ known: [kv({ email: "finley@quill.example", src: ["linkedin"] })] }); return r?.email === "finley@quill.example" && r.from === "yours"; })());
  check("their Google contacts: the same", R({ known: [kv({ email: "finley@quill.example", src: ["google"] })] })?.from === "yours");
  check("a contact Merlin couldn't place at a company still matches by name there (the Warm Paths gap)", R({ known: [kv({ email: "finley@quill.example", company: null })] })?.email === "finley@quill.example");
  check("names match loosely (case, accents, spacing)", R({ name: "finley  DUNMOREQA", known: [kv({ email: "finley@quill.example" })] })?.email === "finley@quill.example");
  check("matched by record too, whatever the name says", R({ name: null, record: finley().p, known: [kv({ email: "finley@quill.example", record: "p_qa_fin", name: "F. D." })] })?.email === "finley@quill.example");
  check("an email the member added themselves", (() => { const r = R({ people: [finley({ email: { s: "value", v: "fin@quill.example", ver: 0, mine: true } })] }); return r?.email === "fin@quill.example" && r.from === "added"; })());
  check("an email the member unlocked", R({ people: [finley({ email: cell("fin@quill.example") })] })?.from === "unlocked");
  check("an email the member's Clay found", (() => { const r = R({ clay: (id: string) => (id === "p_qa_fin" ? "fin@quill.example" : null) }); return r?.email === "fin@quill.example" && r.from === "clay"; })());
  check("the order: their own contacts, then added or unlocked, then Clay", R({ known: [kv({ email: "own@quill.example" })], people: [finley({ email: cell("rec@quill.example") })], clay: () => "clay@quill.example" })?.email === "own@quill.example" && R({ people: [finley({ email: cell("rec@quill.example") })], clay: () => "clay@quill.example" })?.email === "rec@quill.example");
  check("none of them has one: null (only then \"No email on file\")", R({ known: [kv({ email: null })] }) === null);
  check("a contact the member set aside is never used", R({ known: [kv({ email: "finley@quill.example", away: true })] }) === null);
  check("someone of that name at another company is never used", R({ known: [kv({ email: "finley@elsewhere.example", company: "c_other" })] }) === null);
  check("a note that names them by first name: the one person by that name there", R({ name: "Finley", known: [kv({ email: "finley@quill.example" })] })?.email === "finley@quill.example");
  check("two people by that first name there: no guess", R({ name: "Finley", people: [], known: [kv({ email: "a@quill.example" }), kv({ key: "k2", name: "Finley Otherqa", email: "b@quill.example" })] }) === null);
  check("never an address that isn't one", R({ known: [kv({ email: "not an address" })] }) === null);

  const uses = (f: string, re: RegExp) => re.test(src(f));
  check("the note sheet (every entry point: the company page, the person view, Warm Paths, Home's first move, Moves, Companies, Crystal Ball, People) looks the address up with the one lookup", uses("app/post/MoveNote.tsx", /const own = useRecipientEmail\(\{ companyId: m\.id, name: facts\?\.to\?\.name \?\? null, personId: m\.way\.kind === "buyer" \? m\.way\.personId : (m\.way\.kind === "know" \? m\.way\.person\.record \?\? null : )?(null|ways\.personId), clayAt \}\)/) /* 2026-12-13: a known person's record too */ && uses("app/post/MoveNote.tsx", /const mailTo = sendable \? toAddr\.trim\(\) : to\?\.email \?\? ownEmail \?\? ""/));
  check("the pages that open it all go through the note sheet", ["app/post/Moves.tsx", "app/post/ui3/HomeLoop.tsx", "app/post/ui3/Warm.tsx", "app/post/ui3/Targets.tsx", "app/post/ui3/CompanyPeople.tsx", "app/post/ui3/PersonCard.tsx"].every((f) => /NoteSheet|DraftSheet|DraftBtn|NextStepSheet/.test(src(f)))); // Home: the daily loop (Dec 21, 2026)
  check("the person view's Draft a note and Warm Paths' Discuss opportunity: the same lookup feeds the note", (src("app/post/ui3/PersonCard.tsx").match(/useRecipientEmail\(\{ companyId: i\?\.c\.id \?\? null, name: card\.named \? card\.label : null, personId: p\?\.id \?\? null \}\)/g) ?? []).length === 2);
  check("Warm Paths' route note, the old look's Warm Paths and ways in, the send sheet and the follow-up: the same lookup", uses("app/post/ui3/Warm.tsx", /useRecipientEmail\(\{ given: routeNote\?\.email/) && uses("app/post/network/WarmPaths.tsx", /useRecipientEmail\(\{ given: ask0\?\.note\?\.email/) && uses("app/post/network/Ways.tsx", /useRecipientEmail\(\{ given: st0\.note\?\.email/) && uses("app/post/send/Send.tsx", /useRecipientEmail\(\{ given: d\.to/) && uses("app/post/FollowUpSheet.tsx", /useRecipientEmail\(\{ companyId: rec\.company, name: to0, personId: ways\.personId, clayAt: ways\.clayAt \}\)/));
  check("the person view finds the member's own contact by name loosely, and one Merlin couldn't place", uses("app/post/ui3/PersonCard.tsx", /people\.find\(\(x\) => same\(x\) && \(!r\.companyId \|\| !x\.company\)\)/));
  check("contacts read before a company opened are read again: after Warm Paths opens companies, and once for a named person a note can't find", /void loadKnown\(true\);/.test(src("app/post/ui3/Warm.tsx")) && /if \(!ask \|\| asked\.has\(ask\)\) return;\s*asked\.add\(ask\);[\s\S]{0,200}?if \(Date\.now\(\) - askedAt < ASK_AGAIN_MS\) return;\s*askedAt = Date\.now\(\);\s*void loadKnown\(true\);/.test(src("app/post/recipient.ts")));
  check("persona 2 walks the note drafted where value was reached (Warm Paths) and needs Open in Gmail to the CEO's own address", /has no Open in Gmail to the CEO's own address/.test(src("scripts/test-personas.mjs")) && /mustHave && !have\) r\.deadEnd/.test(src("scripts/test-personas.mjs")) && /In your own contacts\|In your Google contacts/.test(src("scripts/test-personas.mjs")));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
