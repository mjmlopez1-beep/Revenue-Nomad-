/**
 * The warm note (owner, 2026-12-13): "A note to <name>" from a Paths card for someone in the member's own contacts.
 *
 *   npx tsx scripts/test-warmnote.mts      exits 1 on any failure
 *
 *   - the source line names the exact source the member knows (LinkedIn connections, contacts file, Google contacts,
 *     Gmail, Google Calendar, messages on Merlin), never "From your imported contacts";
 *   - before "No email yet": an address the member already has, from their own Google metadata (addresses only), their
 *     contacts file or their connections file, for the same full name; never a guess between two addresses;
 *   - with truly none: one plain line saying why ("Your LinkedIn connections file didn't include Casey's email."), then
 *     the options as real buttons in order: find the email (with its cost), Enrich with Clay (only once connected),
 *     Copy note, and their LinkedIn (a real button);
 *   - the note is warm and built from facts on file only: when they connected, where each was then (only when the dates
 *     overlap), the company's signal, the member's work and recent work, a soft ask; clauses whose facts are missing are
 *     dropped; with no history at all "It's been a while since we connected" only where a connection record exists;
 *   - nothing invented, and the copy rules (no em dash, no AI words, Merlin never "we").
 *
 * No server and no network: lib/table.ts runs in process on a made-up seed in a temporary data folder, removed at the
 * end. Every person and company is made up.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AI_WORD, EM_DASH, MODEL_WORDS, TIRED, WE } from "./copyRules.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};
const src = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(NOW + ms).toISOString();
/** The day `d` days from now (negative: ago), YYYY-MM-DD. */
const day = (d: number) => iso(d * DAY).slice(0, 10);
const ym = (monthsAgo: number) => {
  const d = new Date(NOW);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - monthsAgo);
  return d.toISOString().slice(0, 7);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-warmnote-"));

/* ---------- a made-up world: one member, their seat, their LinkedIn file and Google metadata ---------- */

const co = (id: string, name: string, site: string, hq = "Austin, TX") => ({ id, fields: { name, website: site, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq } });
const companies = [
  co("c_mine", "Larkfield Robotics", "larkfield.example"),
  co("c_now", "Copperleaf Analytics", "copperleaf.example"),
  co("c_then", "Saltmarsh Payments", "saltmarsh.example"),
  co("c_cold", "Ironbark Freight", "ironbark.example"),
  co("c_two", "Foxglove Health", "foxglove.example"),
];
const members = [{ id: "mem_nia", name: "Nia Fieldqa", email: "nia.fieldqa@example.com", title: "Fractional VP Sales", token: "tok-nia-warm" }];
// The member's own seat at Larkfield, from 10 months ago to 4 months ago: a LinkedIn connection 6 months ago overlaps it.
const engagements = [{ id: "e_mine", companyId: "c_mine", verified: true, fields: { operator: "Nia Fieldqa", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: ym(10), end: ym(4), status: "Ended" } }];
const seed = { builtAt: iso(-60 * DAY), members, companies, engagements, contacts: [] };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

const connectedJordan = day(-182);
const gPerson = (email: string, name: string, first: string, last: string, src: string[], meetings = 0) => ({ key: email, email, name, first, last, meetings, sent: 2, received: 2, both: true, src });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: Object.fromEntries(["c_now", "c_then", "c_cold", "c_two"].map((c) => [`${c}.identity`, ["mem_nia"]])),
    seen: { mem_nia: iso(-DAY) },
    profiles: { mem_nia: { function: "Sales", onboarded: true, icp: { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [] } } },
    paths: {
      mem_nia: {
        linkedin: {
          at: iso(-DAY),
          skipped: 0,
          rows: [
            // Jordan: a connection with a date, now at Copperleaf; their address only in the member's Gmail, at Saltmarsh then.
            { f: "Jordan", l: "Testwellqa", c: "Copperleaf Analytics", p: "CEO", d: connectedJordan, u: "jordan-testwellqa" },
            // Casey: a connection with no email anywhere the member has.
            { f: "Casey", l: "Brightqa", c: "Ironbark Freight", p: "Founder and CEO", d: "2023-03-02", u: "casey-brightqa" },
            // Robin: two different addresses for the same name in the member's Google: never a guess.
            { f: "Robin", l: "Twiceqa", c: "Foxglove Health", p: "COO", d: "2022-05-10", u: "robin-twiceqa" },
          ],
        },
      },
    },
    network: {
      mem_nia: {
        google: { token: "not-a-real-token", email: "nia.fieldqa@example.com", scopes: ["contacts"], connectedAt: iso(-DAY), status: "ok", syncedAt: iso(-DAY) },
        gm: {
          at: iso(-DAY),
          unmatched: 0,
          real: 1,
          companies: {
            c_then: { domain: "saltmarsh.example", emails: 4, first: day(-240), last: day(-120), people: [gPerson("jordan@saltmarsh.example", "Jordan Testwellqa", day(-240), day(-120), ["gmail"])] },
          },
          loose: [gPerson("robin.one@personal.example", "Robin Twiceqa", day(-400), day(-300), ["gmail"]), gPerson("robin.two@personal.example", "Robin Twiceqa", day(-500), day(-450), ["gmail"])],
        },
      },
    },
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_GOOGLE: "1",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_BILLING", "RN_DIGEST", "RN_PATHS", "RN_LOCKED_MATCHES"]) delete process.env[k];

async function main() {
  const W = await import("../lib/warmNote");
  const { noteFacts, draftNote } = await import("../lib/moveNote");
  const { personNoteMove, knowLine } = await import("../lib/moves");
  const { NEUTRAL_VOICE } = await import("../lib/voice");
  type Tie = import("../lib/warmNote").WarmTie;

  /* ---------- 1. each source label ---------- */
  console.log("\nwhere they came from");
  check("LinkedIn file: From your LinkedIn connections", W.sourceLine(["linkedin"]) === "From your LinkedIn connections");
  check("contacts file: From your contacts file", W.sourceLine(["csv"]) === "From your contacts file");
  check("Google Contacts: From your Google contacts", W.sourceLine(["google"], ["contacts"]) === "From your Google contacts");
  check("Gmail metadata: From your Gmail", W.sourceLine(["google"], ["gmail"]) === "From your Gmail");
  check("Calendar: From your Google Calendar", W.sourceLine(["google"], ["calendar"]) === "From your Google Calendar");
  check("messages on Merlin: From your messages on Merlin", W.sourceLine(["messages"]) === "From your messages on Merlin");
  check("two sources: both named", W.sourceLine(["linkedin", "csv"]) === "From your LinkedIn connections and contacts file", W.sourceLine(["linkedin", "csv"]));
  check("no source: no line", W.sourceLine([]) === null);
  const net = src("app/post/ui3/Network.tsx");
  check("Paths cards: never 'From your imported contacts', the exact source instead", !/From your imported contacts/.test(net) && /sourceLine\(/.test(net));
  const kp = { name: "Casey Brightqa", title: "CEO", email: null, warmth: "Cold" as const, last: null, meetings: 0, emails: 0, dm: true, google: false };
  check("the note's header: 'From your LinkedIn connections', never 'From your contacts'", knowLine({ ...kp, src: ["linkedin"] }) === "From your LinkedIn connections", knowLine({ ...kp, src: ["linkedin"] }));
  const emailed = { ...kp, last: "2026-08-20", warm: { connected: null, first: null, last: { date: "2026-08-20", how: "email" as const }, then: null, record: true } };
  check("the note's header says emailed for a Gmail tie, never met", /^Last emailed /.test(knowLine(emailed, Date.parse("2026-12-13"))) && /^Last met /.test(knowLine({ ...emailed, warm: { ...emailed.warm, last: { date: "2026-08-20", how: "meeting" as const } } }, Date.parse("2026-12-13"))), knowLine(emailed, Date.parse("2026-12-13")));
  check("public pages never name LinkedIn as a source: the source words live in the app only", !/sourceLine|SOURCE_NAMES/.test(["app/page.tsx", "app/landing"].map((p) => { try { return src(p); } catch { return ""; } }).join("")));

  /* ---------- 2. an email from the member's own Google metadata ---------- */
  console.log("\nan email the member already has");
  const { knownView } = await import("../lib/paths/index");
  const kv = await knownView("tok-nia-warm", NOW);
  const people = kv && "people" in kv ? kv.people : [];
  const jordan = people.find((p) => p.name === "Jordan Testwellqa" && p.src.includes("linkedin"));
  const casey = people.find((p) => p.name === "Casey Brightqa");
  const robin = people.find((p) => p.name === "Robin Twiceqa");
  check("the people are listed", !!jordan && !!casey && !!robin, people.map((p) => p.name));
  check("Jordan: no email in the LinkedIn file, found in the member's Gmail metadata", jordan?.email === "jordan@saltmarsh.example" && jordan?.emailFrom === "gmail", jordan);
  check("Jordan: still from the LinkedIn connections (the source line stays exact)", !!jordan && W.sourceLine(jordan.src, jordan.gsrc) === "From your LinkedIn connections");
  check("Jordan: the LinkedIn Connected On day is kept", jordan?.connected === connectedJordan, jordan?.connected);
  check("Jordan: the first and last email days from Gmail metadata (days only)", jordan?.first === day(-240) && jordan?.last === day(-120) && jordan?.lastKind === "Email", { first: jordan?.first, last: jordan?.last, kind: jordan?.lastKind });
  check("Jordan: where each was then, dated on both sides (the member's seat, their Gmail company)", jordan?.then?.me === "Larkfield Robotics" && jordan?.then?.them === "Saltmarsh Payments" && jordan?.then?.at === day(-240), jordan?.then);
  check("Casey: truly none (no address anywhere the member has)", casey?.email === null && !casey?.emailFrom, casey);
  check("Casey: the connection from 2023 overlaps no seat of the member's: no recall", !casey?.then, casey?.then);
  check("Robin: two addresses for one name: no guess", robin?.email === null, robin);
  const gm = src("lib/paths/index.ts");
  check("addresses only: the lookup reads people's addresses and days, never a message", /function ownSightings/.test(gm) && !/snippet|subject|body/i.test(gm.slice(gm.indexOf("function ownSightings"), gm.indexOf("export function ownEmailFor"))));

  /* ---------- 3. no email: why, and the buttons in order ---------- */
  console.log("\nno email: why, and what to do");
  check("LinkedIn file: one plain line naming the file", W.noEmailWhy("Casey", ["linkedin"]) === "Your LinkedIn connections file didn't include Casey's email.", W.noEmailWhy("Casey", ["linkedin"]));
  check("LinkedIn file with Google connected: says Google was looked at too", W.noEmailWhy("Casey", ["linkedin"], true) === "Your LinkedIn connections file didn't include Casey's email, and your Google contacts don't have it either.");
  check("contacts file: names the contacts file", W.noEmailWhy("Dana", ["csv"]) === "Your contacts file didn't include Dana's email.");
  check("Google only: Google contacts", W.noEmailWhy("Dana", ["google"]) === "Your Google contacts don't have Dana's email.");
  check("a record on Merlin (no source of the member's): no made-up reason", W.noEmailWhy("Dana", []) === null);
  const ne = src("app/post/NoEmail.tsx");
  const sheet = ne.slice(ne.indexOf("function NoEmailSheet"), ne.indexOf("export function FindOnLinkedIn"));
  const order = [...sheet.matchAll(/data-ne-opt="(\w+)"/g)].map((x) => x[1]);
  check("the options in order: see or find the email, Enrich with Clay, Add their email, Copy note, LinkedIn", JSON.stringify(order) === JSON.stringify(["see", "find", "clay", "add", "copy"]) && /<FindOnLinkedIn/.test(sheet.slice(sheet.indexOf('data-ne-opt="copy"'))), order);
  check("the cost is on the button: the Unlock pill's 3 credits, 'Find email · free'", /<ContactUnlock id=\{personId!\} field="email" who=\{first\} named \/>/.test(sheet) && /Find email · free/.test(sheet));
  check("Enrich with Clay only once the member connected Clay", /const clayFor = !locked && connected \? clayAt \?\? null : null;/.test(sheet) && /status\.connected && !status\.broken/.test(sheet));
  check("their LinkedIn is a real button: a link styled as one, 'Open <first>'s LinkedIn' with their profile", /data-ne-opt="linkedin"/.test(ne) && /Open \{who\}&apos;s LinkedIn/.test(ne) && /btn=\{`ne-btn/.test(sheet) && /\.ne-btn \{[\s\S]*min-height: 48px/.test(src("app/post/noemail.css")));
  check("no dead end: Copy note and LinkedIn always offered, the line says why", /copy \? \(/.test(sheet) && /find \? <FindOnLinkedIn/.test(sheet) && /why \|\| noEmailWords\(first\)/.test(sheet));
  const mn = src("app/post/MoveNote.tsx");
  check("the note sheet uses it: why from the person's own source, their profile, their record", /look="sheet"/.test(mn) && /noEmailWhy\(first, way\.person\.src, googleOn\)/.test(mn) && /profile: way\.kind === "know" \? way\.person\.profile/.test(mn) && /copy=\{\(\) => void copy\(\)\}/.test(mn));
  check("the sheet's avatar is the illustrated one", /<Avatar name=\{to\.name\} className="mv-av"/.test(mn));

  /* ---------- 4. the warm note: clause selection ---------- */
  console.log("\nthe warm note");
  // The note itself is the outreach engine's (lib/outreachStory.ts, owner 2026-12-14): the dated warm tie leads, then one
  // true reason now and the member's own proof, or no note at all (scripts/test-outreach-story.mts covers the engine).
  const proof = { cases: [{ id: "k1", client: "A SaaS company, $10M to $50M", industry: "SaaS", size: "51-200", revenue: null, fn: "Sales", outcome: { k: "win rate", before: "22%", after: "31%" }, took: null }], seats: [] };
  const me = { name: "Nia Fieldqa", title: "Fractional VP Sales", function: "Sales", icp: { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [] }, proof };
  const story = { name: "Copperleaf Analytics", locked: false, industry: "SaaS", size: "51-200", revenue: null, region: null, shape: null, triggers: [{ id: "t:left:Sales", kind: "leaderLeft" as const, fn: "Sales", day: day(-40).slice(0, 7), from_label: "A leadership change", field: "signal:departure" }] };
  const note = (known: Parameters<typeof personNoteMove>[0]["known"], o: { signal?: string | null; recent?: string | null; role?: boolean; intro?: boolean; bare?: boolean } = {}) => {
    const n = personNoteMove({ company: { id: "c_now", name: "Copperleaf Analytics" }, known, record: null, email: known?.email ?? null, role: o.role ? { seatId: "e1", title: "Fractional VP Sales" } : null, signal: o.signal ?? null, recent: o.recent ?? null, intro: o.intro, ...(o.bare ? {} : { story }) });
    const f = noteFacts(n!.m, n!.row, me as never, "", NOW)!;
    return { f, d: draftNote(f, NEUTRAL_VOICE) };
  };
  const base = { name: "Jordan Testwellqa", title: "CEO", email: null, warmth: null, last: null, google: false, dm: true, src: ["linkedin" as const] };
  const full: Tie = { connected: day(-400), first: { date: day(-400), how: "email" }, last: { date: day(-120), how: "email" }, then: { at: day(-400), me: "Larkfield Robotics", them: "Saltmarsh Payments" }, record: true };
  const signal = W.signalOf("No Sales leader on their team page (checked Nov 2026)");
  check("a card's line as a clause: 'lists no Sales leader on its team page'", signal === "lists no Sales leader on its team page", signal);
  check("a line that isn't a clause is dropped, not guessed", W.signalOf("An emerging Sales opportunity") === null);
  const a = note({ ...base, last: day(-120), warm: full }, { signal });
  const body = a.d.body;
  console.log(`  full history:\n${body.replace(/^/gm, "    | ")}`);
  check("full: greets them by first name", /^Hi Jordan,/.test(body), body);
  check("full: when they last emailed, from the date on file", body.includes("It's been a while since we last spoke.") && !/back in|\b\d+ emails?\b/.test(body), body);
  // 2026-12-14: different companies then is not shared history; only a company both were at is said.
  check("full: no recall of where each was when it isn't shared", !/I think I was|you were at|Saltmarsh/.test(body), body);
  check("full: one true reason now, never surveillance ('team page', 'I noticed')", /Is someone leading sales for you right now\?/.test(body) && !/team page|I noticed|website/i.test(body), body);
  check("full: the member's own result", /I took the win rate from 22% to 31%\./.test(body), body);
  check("full: a specific, low-friction ask", /Do you have 20 minutes this week\?/.test(body), body);
  check("full: never the cold first touch", !/haven't met|came up for me/.test(body));
  check("full: a plain subject", a.d.subject === "Sales at Copperleaf Analytics", a.d.subject);

  const partial: Tie = { connected: "2023-03-02", first: null, last: null, then: null, record: true };
  const roleStory = { ...story, triggers: [{ id: "t:role:e1", kind: "role" as const, fn: "Sales", title: "Fractional VP Sales", day: day(-12), hours: "20", from_label: "An open role", field: "seat:e1" }] };
  const b = (() => {
    const n = personNoteMove({ company: { id: "c_now", name: "Copperleaf Analytics" }, known: { ...base, name: "Casey Brightqa", warm: partial }, record: null, email: null, role: { seatId: "e1", title: "Fractional VP Sales" }, signal: null, recent: null, story: roleStory });
    const f = noteFacts(n!.m, n!.row, me as never, "", NOW)!;
    return { f, d: draftNote(f, NEUTRAL_VOICE) };
  })();
  console.log(`  partial history, an open role:\n${b.d.body.replace(/^/gm, "    | ")}`);
  check("partial: a bare LinkedIn connection opens warm, never its date", b.d.body.includes("We're connected on LinkedIn but have never properly talked, so I wanted to introduce myself.") && !/March 2023|2023/.test(b.d.body), b.d.body);
  check("partial: no recall clause without an overlapping date and role", !/I think I was|you were at/.test(b.d.body));
  check("partial: the open role is the reason now", /I saw you're looking for a fractional VP Sales\./.test(b.d.body), b.d.body);

  const none: Tie = { connected: null, first: null, last: null, then: null, record: true };
  const c = note({ ...base, name: "Dana Brookqa", src: ["csv"] as never, warm: none });
  console.log(`  no history:\n${c.d.body.replace(/^/gm, "    | ")}`);
  check("no history, a contacts file record: the warm opener, no LinkedIn, no date", c.d.body.includes("We've never properly talked, so I wanted to introduce myself.") && !/LinkedIn|It's been a while/.test(c.d.body), c.d.body);
  check("no history: no date, no recall, nothing invented", !/back in|I think|I noticed/.test(c.d.body), c.d.body);
  const noRecord: Tie = { connected: null, first: null, last: null, then: null, record: false };
  const d0 = note({ ...base, name: "Dana Brookqa", src: [] as never, warm: noRecord });
  check("no connection record at all: never 'It's been a while since we connected', never 'We're connected'", !/It's been a while|We're connected/.test(d0.d.body) && /20 minutes this week/.test(d0.d.body), d0.d.body);
  const recentT: Tie = { connected: null, first: null, last: { date: day(-10), how: "meeting" }, then: null, record: true };
  const e = note({ ...base, warm: recentT });
  check("met 10 days ago: never 'a while'", e.d.body.includes("Hope you've been well since we last met.") && !/a while/.test(e.d.body), e.d.body);
  const intro = note({ ...base, last: day(-120), warm: full }, { intro: true });
  check("asking for an introduction: the warm opening and the intro ask", intro.d.body.includes("It's been a while since we last spoke") && /introducing me to whoever leads sales at Copperleaf Analytics\?/.test(intro.d.body) && intro.d.subject === "An introduction at Copperleaf Analytics?", intro.d.body);
  const short = draftNote(a.f, { ...NEUTRAL_VOICE, length: "short" });
  check("a short voice keeps the opening, the reason and the ask", short.body.includes("It's been a while since") && /I'm a fractional VP Sales, in case you need someone to lead sales\./.test(short.body) && /Do you have 20 minutes this week\?/.test(short.body), short.body);
  const gated = note({ ...base, last: day(-120), warm: full }, { bare: true });
  check("nothing to lead with: still a short warm note, never refused", !!gated.d.body && !gated.d.gate && gated.d.body.includes("It's been a while since we last spoke") && (gated.d.improve ?? []).some((f) => f.key === "seat"), gated.d);
  // The tie from the server's entry, as the page builds it (tieOf).
  const tj = W.tieOf(jordan ?? {});
  check("the page's tie from the server's entry: connected, first, last and then", tj.connected === connectedJordan && tj.first?.date === day(-240) && tj.last?.how === "email" && tj.then?.me === "Larkfield Robotics" && tj.record, tj);
  check("the page passes it into the shared note (PersonCard personNote -> lib/moves personNoteMove -> lib/moveNote noteFacts)", /warm: tieOf\(k\)/.test(src("app/post/ui3/PersonCard.tsx")) && /warmFactsOf\(m, base\.saw\)/.test(src("lib/moveNote.ts")) && /\.\.\.\(k\.warm \? \{ warm: k\.warm \} : \{\}\)/.test(src("lib/moves.ts")));
  check("Home's moves and the connector share it: a known person's last touch makes the note warm", (() => {
    const n = personNoteMove({ company: { id: "c1", name: "Copperleaf Analytics" }, known: { ...base, last: day(-200), warmth: "Fading" }, record: null, email: null, role: null, story });
    const f = noteFacts(n!.m, n!.row, me as never, "", NOW)!;
    return !!f.warm && draftNote(f, NEUTRAL_VOICE).body.includes("It's been a while since we last spoke.");
  })());

  /* ---------- 5. nothing invented ---------- */
  console.log("\nnothing invented");
  const allowed = new Set(["Hi", "Jordan", "Casey", "Dana", "It's", "I", "I've", "I'm", "That's", "Larkfield", "Robotics", "Saltmarsh", "Payments", "Copperleaf", "Analytics", "Sales", "SaaS", "VP", "LinkedIn", "Would", "Is", "Do", "Happy", "Recently", "Nia", "Best,", "March", "Hope", "Good", "Open", "In", "Noticed", "Catching", "I'd", "Since", "At", "While", "If", "With", "Once", "We're", "We've", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  for (const m of MONTHS()) allowed.add(m);
  const caps = (t: string) => [...t.matchAll(/(?:^|[\s,(])([A-Z][\w']*)/g)].map((x) => x[1]).filter((w) => !allowed.has(w) && !allowed.has(w.replace(/[,.]$/, "")));
  const bodies = [a.d.body, b.d.body, c.d.body, d0.d.body, e.d.body, intro.d.body, short.body];
  const stray = bodies.flatMap(caps);
  check("every name, company and month in the notes comes from the facts given", stray.length === 0, [...new Set(stray)]);
  check("no number in a note that isn't in its facts (dates and the recent-work line aside)", bodies.every((t) => (t.match(/\d+/g) ?? []).every((n) => ["2023", "10", "50", "22", "31", "51", "200", "30", "20", String(new Date(NOW - 12 * DAY).getUTCDate()), String(new Date(NOW).getUTCFullYear() - 1), String(new Date(NOW).getUTCFullYear() - 2)].includes(n))), bodies.map((t) => t.match(/\d+/g)));
  check("recall only from the server's dated overlap: no 'then' means no recall", !W.recallLine({ ...full, then: null }));
  check("a recent-work line only from a case: none without one", W.recentWorkLine(null) === null && W.recentWorkLine({ client: "A SaaS company, $10M to $50M", outcomes: [] }) === "Recently I worked with a SaaS company, $10M to $50M.");

  /* ---------- 6. the copy rules ---------- */
  console.log("\nthe copy rules");
  const words = [...bodies, a.d.subject, b.d.subject, W.noEmailWhy("Casey", ["linkedin"], true)!, W.noEmailWhy("Dana", ["csv"])!, W.sourceLine(["linkedin", "csv", "google"], ["gmail"])!];
  check("no em dash anywhere", words.every((t) => !EM_DASH.test(t)) && !EM_DASH.test(src("lib/warmNote.ts")));
  check("no AI or machine words, nothing tired", words.every((t) => !AI_WORD.test(t) && !MODEL_WORDS.test(t) && !TIRED.test(t)));
  check("Merlin never 'we': the note is the member's own ('we' is the two of them)", words.every((t) => !WE.test(t)) && !/\bMerlin\b/.test(bodies.join(" ")));
  check("no tool names in the note's words", !/\b(?:Claude|Clay|ChatGPT|Granola)\b/.test(words.join(" ")));
  check("Gmail and LinkedIn messages: never read (the note's facts are days and companies)", !/message text|snippet|body:/i.test(src("lib/warmNote.ts")));
}

function MONTHS() {
  return ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
}

main()
  .catch((e) => {
    failed++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
