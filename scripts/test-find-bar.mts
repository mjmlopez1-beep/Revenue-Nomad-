/**
 * The screen-by-screen audit of the find area (2026-12-04): Target Companies, Following, People,
 * Seats, Hiring now, Find and saved views, against docs/QUALITY-BAR.md. In process: the copy rules
 * run on the real functions; the rest reads the pages' source and styles.
 *
 *   npx tsx scripts/test-find-bar.mts      exits 1 on any failure
 *
 * Covered:
 *   1. Find: every example Merlin offers reads in full with Ask's own words (no "Skipped ..."), for
 *      every function; each plan reads its own rule (no upsell or credit price on Pro and Close); a
 *      company not opened yet is described by its industry, never "Locked company".
 *   2. People: the strip says each plan's own rule.
 *   3. Saved views: the toast and the saved-search card name only the channels that work now.
 *   4. Target Companies: the Watching tab (?v=following), an empty state with a button for every case,
 *      My ideal client scrolls to the profile's section, and header and rows share one grid.
 *   5. Seats: the new look's Seats opens every seat; Your seats asks nothing of Evidence Bank while it
 *      is Coming soon (no 403); the role drawer names a company the find way.
 *   6. "Connect your network" (owner wording) wherever who-you-know is the point.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && detail !== undefined ? `\n        ${JSON.stringify(detail)}` : ""}`);
};
const read = (f: string) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8");

/* ---------- 1. Find ---------- */
console.log("\n1. Find: examples, notes per plan, a company not opened yet");
{
  const FM = await import("../app/post/find/findModel.ts");
  const { ask } = await import("../lib/ask.ts");
  const fns = ["Sales", "Marketing", "RevOps", "Finance", "Customer Success", "Technology", "Operations", "Other", "Executive", null];
  const bad: unknown[] = [];
  for (const fn of fns)
    for (const first of [true, false])
      for (const ex of FM.examples({ function: fn }, first)) {
        const p = ask(ex.t);
        if (p.unknown.length || !p.chips.length) bad.push({ fn, t: ex.t, unknown: p.unknown });
      }
  check("every example reads in full: chips set, no word skipped, for every function", !bad.length, bad);
  check("no example says three months (Ask reads 90 days)", !fns.some((fn) => [true, false].some((f) => FM.examples({ function: fn }, f).some((e) => /three months/.test(e.t)))));
  const sell = /upgrade|Pro opens|credits? to open|\b2 credits\b|for 1 credit/i;
  for (const k of ["companies", "people", "seats"] as const)
    for (const plan of ["pro", "close"] as const) check(`${k} on ${plan}: no upsell, no price for what the plan opens`, !sell.test(FM.NOTES[k](false, plan)) && !sell.test(FM.NOTES[k](true, plan)), FM.NOTES[k](false, plan));
  check("trial notes speak of the trial", /trial/.test(FM.NOTES.people(false, "trial")) && /trial/.test(FM.NOTES.seats(false, "trial")));
  const co = (hidden: boolean, industry: string | null) => ({ c: { id: "c1", hidden, name: hidden ? "" : "Driftwood Labs", cells: { industry: industry ? { s: "value", v: industry, ver: 1 } : { s: "empty" }, employees: { s: "empty" } } }, engs: [], people: [] }) as unknown as Parameters<typeof FM.coLine>[0];
  check("a company not opened yet: A/An <industry> company", FM.coLine(co(true, "Analytics")).name === "An Analytics company" && FM.coLine(co(true, "SaaS")).name === "A SaaS company", FM.coLine(co(true, "Analytics")));
  check("with no industry: A company not opened yet, never Locked company", FM.coLine(co(true, null)).name === "A company not opened yet");
  check("an open company keeps its name", FM.coLine(co(false, "SaaS")).name === "Driftwood Labs");
  const find = read("app/post/find/Find.tsx");
  check("the locked tile is a lock, not a question mark", /<IconLock size=\{13\} \/>/.test(find));
  check("the empty preview has one button: Clear filters", /fd-empty[\s\S]{0,300}onClear[\s\S]{0,200}Clear filters/.test(find));
  check("no AI words in Find's copy", !/agent you connect|your agent|\bAI\b|\bLLM\b/i.test(find.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));
}

/* ---------- 2. People ---------- */
console.log("\n2. People: the strip per plan");
{
  const PM = await import("../app/post/people/peopleModel.ts");
  const pro = PM.peopleStripWords("pro", 116);
  check("Pro: every name open, contacts 1 credit, never locked", /Every name and title is open/.test(pro) && !/locked|Open a name for 1 credit/i.test(pro), pro);
  check("trial: free with the company", /free on your trial/.test(PM.peopleStripWords("trial", 3)));
  check("Free: 1 credit once the company is open", /Once a company is open, a name and title open together for 1 credit/.test(PM.peopleStripWords("free", 3)));
  check("off: no prices", !/credit/.test(PM.peopleStripWords("off", 3)));
  check("one person is", /1 person is on file/.test(PM.peopleStripWords("pro", 1)));
  check("People draws the strip from peopleStripWords(planKind(me), ...)", /peopleStripWords\(planKind\(me\), merlin\.length\)/.test(read("app/post/people/People.tsx")));
}

/* ---------- 3. Saved views ---------- */
console.log("\n3. Saved views: only the channels that work now");
{
  const H = await import("../lib/hunt.ts");
  const L = await import("../app/post/find/lists.ts");
  const alert = { on: true, every: "weekly", email: true, slack: true, bell: true, triggers: [] } as unknown as Parameters<typeof H.howWords>[0];
  check("nothing live: only the bell", H.howWords(alert, { email: false, slack: false }) === "in the bell", H.howWords(alert, { email: false, slack: false }));
  check("email live: email and the bell, no Slack", /by email/.test(H.howWords(alert, { email: true, slack: false })) && !/Slack/.test(H.howWords(alert, { email: true, slack: false })));
  check("Slack connected: Slack named", /in Slack/.test(H.howWords(alert, { email: false, slack: true })));
  const card = L.alertWords({ on: true, email: true, slack: true } as never, { email: false });
  check("the saved-search card with email off and Slack unknown: in the bell", card === "On · in the bell", card);
  check("the card with email on: weekly email", L.alertWords({ on: true, email: true, slack: false } as never, { email: true }) === "On · weekly email");
  const list = [{ id: "v1", name: "Audit", place: "/?t=people", criteria: {}, email: false, createdAt: "2026-12-01T00:00:00Z" }] as never;
  const m = H.savedViewAction(list, { op: "email", id: "v1", on: true } as never, () => "n1", "2026-12-04T00:00:00Z", { live: { email: false, slack: false } }).message;
  check("turning the weekly email on while email is off says when it starts", !/^Merlin emails you/.test(m) && /starts once email is switched on/.test(m), m);
  const table = read("lib/table.ts");
  check("the server passes what is live to the saved-view message", /const live = \{ email: emailEnabled\(\), slack:/.test(table) && /savedViewAction\([\s\S]{0,200}\{ free[\s\S]{0,40}live \}/.test(table));
  const find = read("app/post/find/Find.tsx");
  check("Find's saved searches read the email switch", /alertWords\(v\.alert, \{ email: emailOn \}\)/.test(find) && /emailOn=\{!!c\.view\.email\}/.test(read("app/post/shell/pages.tsx")));
  const hunt = read("app/post/Hunt.tsx");
  check("no AI words on the save sheet", !/connect your own agent/i.test(hunt) && !/An agent you connect/.test(find) && !/saved by your agent/.test(find));
}

/* ---------- 4. Target Companies ---------- */
console.log("\n4. Target Companies: Watching, empty states, the grid");
{
  const tg = read("app/post/ui3/Targets.tsx");
  check("a Watching tab, and ?v=following opens it", /"watching"/.test(tg) && /c\.table\.tab === "following"/.test(tg) && /setTab\("following"\)/.test(tg));
  // The tabs' scopes and the empty states live in the model since the QA audit's FUNC-6 fix (targetsWords): same rule, new home.
  const tm = read("app/post/ui3/targetsModel.ts");
  check("the watched list comes from following", /watching: \(r\) => !!r\.i\.c\.following/.test(tm));
  const empties = (tm.match(/\{ kind: "(?:icp|filter|tab)", b: [^,]+, s: .+, l: [^}]+\}/g) ?? []).length;
  check("every empty case has words and a button (6 cases)", empties >= 6 && /go: words\.empty\.kind === "icp" \? openIcp/.test(tg), empties);
  check("no ideal client: the tile opens the profile at its ideal client section", /function openIcp\(\)|const openIcp = /.test(tg) && /hunt-icp/.test(tg) && /id="hunt-icp"/.test(read("app/post/Hunt.tsx")));
  check("no run-together words (Nothing here yet.Try)", !/yet\.Try/.test(tg));
  const css = read("app/post/ui3/auditPages.css");
  check("header and rows share one grid (subgrid), so columns line up", /grid-template-columns: subgrid/.test(css) && /--cols/.test(css) && /"--cols": cols/.test(tg));
}

/* ---------- 5. Seats ---------- */
console.log("\n5. Seats, Your seats, the role drawer");
{
  const sp = read("app/post/seatsPage/SeatsPage.tsx");
  check("the new look's Seats opens every seat, never lands on Your seats", /t\.filters\.endedWithin > 0 \|\| c\.me\.ui3\) return/.test(sp));
  const SE = read("app/post/evidence/SeatEvidence.tsx");
  check("Evidence Bank Coming soon: no seat column, no API call", /export const evidenceSoon/.test(SE) && /evidenceOpen\(plan\) && !evidenceSoon\(soon\)/.test(SE));
  const ys = read("app/post/seatsPage/YourSeats.tsx");
  check("Your seats passes me.soon and hides the column while soon", /seatEvidenceOn\(c\.ui2, me\.plan, me\.soon\)/.test(ys) && /evCol \? 8 : 7/.test(ys));
  check("the phone seat card passes me.soon too", /seatEvidenceOn\(!!me\.ui2, me\.plan, me\.soon\)/.test(read("app/post/Seats.tsx")));
  const rd = read("app/post/hiring/RoleDrawer.tsx");
  check("the role drawer: a lock tile and the find way of naming", /IconLock/.test(rd) && /coLine\(i\)\.name/.test(rd) && !/Locked company/.test(rd));
}

/* ---------- 6. Connect your network ---------- */
console.log("\n6. Connect your network");
{
  const ppl = read("app/post/people/People.tsx");
  check("People: the strip button and the side panel", />\s*Connect your network\s*</.test(ppl) && /<SidePanel className="wb-tools ppl-side" label="Connect your network"/.test(ppl) && !/Bring in who you know/.test(ppl));
  check("the person card", /Not in your network yet\. Connect your network/.test(read("app/post/PersonBubble.tsx")));
  check("the sources panel's title", /cp-title">Connect your network</.test(read("app/post/network/ConnectPanel.tsx")));
  check("the import picker's lede", /<p className="m-sub">\{lede \?\? "Merlin shows how to use your network to get connected to companies\."\}<\/p>/.test(read("app/post/ui3/ImportPicker.tsx")));
  check("Hiring now's first-visit way in", /sub: first \? "Connect your network"/.test(read("app/post/hiring/hiringModel.ts")));
}

/* ---------- copy rules across the files this audit touched ---------- */
console.log("\n7. Copy: no dashes in the touched files");
{
  const files = ["app/post/ui3/Targets.tsx", "app/post/find/Find.tsx", "app/post/find/findModel.ts", "app/post/people/peopleModel.ts", "app/post/find/lists.ts", "lib/hunt.ts", "app/post/hiring/RoleDrawer.tsx"];
  const dashy = files.filter((f) => /[–—]/.test(read(f).replace(/"[$0-9KM]+–[$0-9KM+]+"/g, "").replace(/\/\*\*.*\*\//g, "")));
  check("no en or em dashes", !dashy.length, dashy);
}

console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
