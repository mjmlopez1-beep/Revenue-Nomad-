/**
 * People moves (lib/people/moves.ts, RN_PEOPLE_MOVES=1): the people a member worked with at their own seats (team pages
 * now and before, people on file, their own connections file, contacts CSV and Google contacts, with overlap when both
 * spans are known), their moves three ways (the connections file upload to upload for any title, a team page naming a
 * known person at a new company, a Google contact saved at a seat company writing from another company), the member-only
 * Crystal Ball signal shown outside the ideal client and tagged, the "Someone you worked with works here now" warm path,
 * California names hidden, counts-only logs, and the switch off: nothing new kept or shown. Every person and company is
 * made up. No network.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const out = console.log;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  out(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const dir = mkdtempSync(path.join(tmpdir(), "rn-pmoves-"));
const seed = {
  builtAt: "2026-10-01T00:00:00.000Z",
  members: [
    { id: "m1", name: "Rita Revops", email: "rita@example.com", title: "Fractional VP RevOps", token: "tok-rita" },
    { id: "m2", name: "Nate Other", email: "nate@example.com", title: "Fractional VP RevOps", token: "tok-nate" },
  ],
  companies: [
    { id: "c_quill", fields: { name: "Quillfeather Analytics", website: "quillfeather.example", hq: "Austin, TX", industry: "SaaS" } },
    { id: "c_lark", fields: { name: "Larkspur Freight", website: "larkspurfreight.example", hq: "Memphis, TN", industry: "Logistics" } },
    { id: "c_birch", fields: { name: "Birchmoor Health", website: "birchmoorhealth.example", hq: "Raleigh, NC", industry: "Health Care" } },
    { id: "c_tern", fields: { name: "Ternwick Foods", website: "ternwick.example", hq: "Omaha, NE", industry: "Food" } },
  ],
  engagements: [
    { id: "e_quill", companyId: "c_quill", fields: { source: "Published engagement", operator: "Rita Revops", function: "RevOps", type: "Fractional", start: "2025-01", status: "Ended", end: "2026-06" } },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "seed.json"), JSON.stringify(seed));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1" });
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_INVESTORS", "RN_INVESTOR_GRAPH", "RN_INVESTOR_HISTORY", "RN_PEOPLE_MOVES"]) delete process.env[k];
const logged: string[] = [];
console.log = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
console.error = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
console.warn = () => {};

const mv = await import("../lib/people/moves");
const fromState = await import("../lib/people/fromState");
const wave1 = await import("../lib/radar/wave1");
const t = await import("../lib/table");
const sig = await import("../lib/radar/signals");
const match = await import("../lib/radar/match");
const ways = await import("../lib/paths/graphWays");
const waysState = await import("../lib/paths/graphWaysState");

const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const on = (k: string) => (process.env[k] = "1");
const off = (k: string) => delete process.env[k];
const NAMES = ["Dana Kestrel", "Omar Vell", "Priya Lantern", "Cal Ifornia", "Jo Marsh", "Lee Brook"];

/* ---------- 1. worked with ---------- */

out("\n1. The people a member worked with, at their own seats");
const byName: Record<string, string> = { "quillfeather analytics": "c_quill", "larkspur freight": "c_lark", "birchmoor health": "c_birch", "ternwick foods": "c_tern" };
const base = (o: Partial<import("../lib/people/moves").MovesInput> = {}): import("../lib/people/moves").MovesInput => ({
  seats: [{ companyId: "c_quill", from: "2025-01", to: "2026-06" }],
  leaders: [],
  seen: [],
  people: [],
  connections: [],
  moved: [],
  movedKey: wave1.movedKeyOf,
  csv: [],
  google: [],
  companyByName: (n) => byName[n.toLowerCase().trim()] ?? null,
  nameOf: (id) => ({ c_quill: "Quillfeather Analytics", c_lark: "Larkspur Freight", c_birch: "Birchmoor Health", c_tern: "Ternwick Foods" })[id] ?? "",
  nowMs: NOW,
  ...o,
});
const ww = mv.workedWith(
  base({
    leaders: [
      { companyId: "c_quill", name: "Omar Vell", title: "CFO", since: "2020-03", seenAt: iso(NOW - 5 * DAY) },
      { companyId: "c_quill", name: "Jo Marsh", title: "VP Sales", since: "2026-10", seenAt: iso(NOW - 5 * DAY) },
      { companyId: "c_lark", name: "Lee Brook", title: "CEO", seenAt: iso(NOW - 5 * DAY) },
    ],
    seen: [{ k: "dana kestrel", n: "Dana Kestrel", companyId: "c_quill", title: "VP Sales", seenAt: "2025-03-01T00:00:00.000Z", goneAt: iso(NOW - 40 * DAY) }],
    people: [{ companyId: "c_quill", name: "Cal Ifornia", title: "Controller", location: "San Diego, CA" }],
    connections: [{ f: "Priya", l: "Lantern", c: "Quillfeather Analytics", p: "Account Executive" }],
    csv: [{ n: "Sam Pebble", c: "Quillfeather Analytics", t: "SDR" }],
    google: [{ companyId: "c_tern", name: "Ana Thistle", org: "Quillfeather Analytics", at: iso(NOW - DAY) }],
  }),
);
const k = (n: string) => ww.find((w) => w.key === mv.personKey(n));
eq("everyone at the seat company, from each source", ww.map((w) => [w.name, w.src]).sort(), [["Ana Thistle", "google"], ["Cal Ifornia", "people"], ["Dana Kestrel", "team-page"], ["Jo Marsh", "team-page"], ["Omar Vell", "team-page"], ["Priya Lantern", "connections"], ["Sam Pebble", "csv"]]);
check("  never anyone at a company where the member held no seat", !k("Lee Brook"));
eq("  overlap: there since 2020 (yes), arrived after the seat ended (no), on the page in 2025 (yes), unknown otherwise", [k("Omar Vell")?.overlap, k("Jo Marsh")?.overlap, k("Dana Kestrel")?.overlap, k("Priya Lantern")?.overlap], [true, false, true, null]);
check("  a person in California is kept hidden", k("Cal Ifornia")?.hidden === true && k("Omar Vell")?.hidden === false);
eq("no seats: nobody", mv.workedWith(base({ seats: [], leaders: [{ companyId: "c_quill", name: "Omar Vell", seenAt: iso(NOW) }] })), []);
eq("personKey: two words at least, titles and accents aside", [mv.personKey("Dr. Dána  Kestrel, MBA"), mv.personKey("Cher")], ["dana kestrel", ""]);

/* ---------- 2. moves ---------- */

out("\n2. Moves, three ways");
const PRIYA_URL = "https://www.linkedin.com/in/priya-lantern-0000";
const moves = mv.detectMoves(
  base({
    connections: [{ f: "Priya", l: "Lantern", c: "Larkspur Freight", p: "Senior Account Executive", u: PRIYA_URL }],
    moved: [{ k: wave1.movedKeyOf(PRIYA_URL), c: "Larkspur Freight", p: "Senior Account Executive", at: iso(NOW - 3 * DAY), w: "Quillfeather Analytics" }],
    seen: [{ k: "dana kestrel", n: "Dana Kestrel", companyId: "c_quill", title: "VP Sales", seenAt: "2025-03-01T00:00:00.000Z", goneAt: iso(NOW - 40 * DAY) }],
    leaders: [{ companyId: "c_birch", name: "Dana Kestrel", title: "VP Sales", since: iso(NOW - 20 * DAY).slice(0, 7), seenAt: iso(NOW - 10 * DAY) }],
    google: [{ companyId: "c_tern", name: "Ana Thistle", title: "Controller", org: "Quillfeather Analytics", at: iso(NOW - DAY) }],
  }),
);
eq(
  "the connections file (any title), a team page, a Google contact: each person once, newest first",
  moves.map((m) => [m.name, m.fromCompanyId, m.toCompanyId, m.title ?? null, m.how]),
  [
    ["Ana Thistle", "c_quill", "c_tern", "Controller", "contacts"],
    ["Priya Lantern", "c_quill", "c_lark", "Senior Account Executive", "connections"],
    ["Dana Kestrel", "c_quill", "c_birch", "VP Sales", "team-page"],
  ],
);
check(
  "  a connection moving with no old company kept (the switch was off at that upload) is no move",
  mv.detectMoves(base({ moved: [{ k: "x", c: "Larkspur Freight", p: "AE", at: iso(NOW - DAY) }] })).length === 0,
);
check(
  "  a move older than 90 days is no news",
  mv.detectMoves(base({ google: [{ companyId: "c_tern", name: "Ana Thistle", org: "Quillfeather Analytics", at: iso(NOW - 100 * DAY) }] })).length === 0,
);
check(
  "  a person still listed at the seat company is no move (the same name at two companies)",
  mv.detectMoves(
    base({
      leaders: [
        { companyId: "c_quill", name: "Omar Vell", title: "CFO", seenAt: iso(NOW - DAY) },
        { companyId: "c_birch", name: "Omar Vell", title: "CFO", seenAt: iso(NOW - DAY) },
      ],
    }),
  ).length === 0,
);
check(
  "  a leader the page says has been there for years is no move",
  mv.detectMoves(base({ seen: [{ k: "dana kestrel", n: "Dana Kestrel", companyId: "c_quill", seenAt: "2025-03-01T00:00:00.000Z", goneAt: iso(NOW - 40 * DAY) }], leaders: [{ companyId: "c_birch", name: "Dana Kestrel", since: "2019-01", seenAt: iso(NOW - DAY) }] })).length === 0,
);
{
  const left = [{ k: "dana kestrel", n: "Dana Kestrel", companyId: "c_quill", seenAt: "2025-03-01T00:00:00.000Z", goneAt: iso(NOW - 40 * DAY) }];
  const there = { companyId: "c_birch", name: "Dana Kestrel", seenAt: iso(NOW - DAY) };
  const many = (o: object, more: object[] = []) => mv.detectMoves(base({ seen: left, leaders: [{ ...there, ...o }, ...more] as never })).length;
  eq("  nor one who joined years ago and moved up there since", [many({}), many({ joined: "2012" })], [1, 0]);
  eq("  nor one the seat company's page still names, though no longer in a leader's seat", many({}, [{ companyId: "c_quill", name: "Dana Kestrel", seenAt: iso(NOW - DAY), still: true }]), 0);
}
check(
  "  never a move to one of the member's own seat companies",
  mv.detectMoves(base({ seats: [{ companyId: "c_quill" }, { companyId: "c_tern" }], google: [{ companyId: "c_tern", name: "Ana Thistle", org: "Quillfeather Analytics", at: iso(NOW - DAY) }] })).length === 0,
);
const caMove = mv.detectMoves(
  base({
    seen: [{ k: "cal ifornia", n: "Cal Ifornia", companyId: "c_quill", seenAt: "2025-02-01T00:00:00.000Z", goneAt: iso(NOW - 30 * DAY), ca: true }],
    leaders: [{ companyId: "c_birch", name: "Cal Ifornia", title: "Controller", seenAt: iso(NOW - 5 * DAY) }],
  }),
);
check("  a person in California moves unnamed", caMove.length === 1 && caMove[0].name === null, caMove);

/* ---------- 3. words ---------- */

out("\n3. The words");
eq("named", mv.moveWords({ name: "Dana Kestrel", title: "VP Sales" }, "Quillfeather Analytics", "Birchmoor Health"), "Dana Kestrel, who you worked with at Quillfeather Analytics, joined Birchmoor Health as VP Sales.");
eq("unnamed", mv.moveWords({ name: null }, "Quillfeather Analytics", "Birchmoor Health"), "Someone you worked with at Quillfeather Analytics joined Birchmoor Health.");
eq("the warm path's label", mv.WORKED_WITH_HERE, "Someone you worked with works here now");
eq("  the same label on the warm path type", ways.GRAPH_WAY_WORDS["worked-with"], mv.WORKED_WITH_HERE);
check("  no em dash anywhere", ![mv.moveWords({ name: "A B", title: "X" }, "Q", "R"), mv.WORKED_WITH_HERE].some((x) => /\u2014/.test(x)));

/* ---------- 4. team pages: who left ---------- */

out("\n4. A team page's leavers are remembered");
const seen1 = mv.noteLeftPage([], "c_quill", [{ name: "Dana Kestrel", title: "VP Sales", seenAt: "2025-03-01T00:00:00.000Z" }, { name: "Omar Vell" }], [{ name: "Omar Vell" }], iso(NOW));
eq("only the one no longer listed", seen1.map((r) => [r.k, r.companyId, r.title ?? null]), [["dana kestrel", "c_quill", "VP Sales"]]);
const seen2 = mv.noteLeftPage([{ k: "old one", n: "Old One", companyId: "c_quill", seenAt: "2020-01-01T00:00:00.000Z", goneAt: iso(NOW - 800 * DAY) }, ...seen1], "c_quill", [{ name: "Dana Kestrel" }], [], iso(NOW + DAY));
check("  a later read replaces the row; rows past two years are let go", seen2.length === 1 && seen2[0].goneAt === iso(NOW + DAY), seen2);
check("  California kept as a flag, never a place", mv.noteLeftPage([], "c_quill", [{ name: "Cal Ifornia", california: true }], [], iso(NOW))[0].ca === true);

/* ---------- 5. the connections file keeps the old company only with the switch on ---------- */

out("\n5. The connections file, upload to upload");
const oldRows = [{ u: PRIYA_URL, c: "Quillfeather Analytics", p: "Account Executive" }];
const newRows = [{ u: PRIYA_URL, c: "Larkspur Freight", p: "Senior Account Executive" }];
const offRows = wave1.movedBetween(oldRows, newRows, iso(NOW));
const onRows = wave1.movedBetween(oldRows, newRows, iso(NOW), [], { was: true });
check("off: the row is as before (no old company)", offRows.length === 1 && !("w" in offRows[0]), offRows);
check("on: the old company is kept", onRows.length === 1 && onRows[0].w === "Quillfeather Analytics", onRows);
check("  never the profile link itself (a one-way key)", !JSON.stringify(onRows).includes("linkedin.com"));

/* ---------- 6. the switch off ---------- */

out("\n6. With RN_PEOPLE_MOVES off, nothing new is kept or shown");
const T = t.tableInternals;
const MEMBER_ROWS = [{ f: "Priya", l: "Lantern", c: "Larkspur Freight", p: "Senior Account Executive", u: PRIYA_URL }];
await T.mutate((s) => {
  const x = s as typeof s & { paths?: Record<string, unknown> };
  (x.paths ??= {}).m1 = { linkedin: { at: iso(NOW - 3 * DAY), rows: MEMBER_ROWS, moved: onRows.map((r) => ({ ...r, at: iso(NOW - 3 * DAY) })) } };
  s.profiles.m1 = { ...(s.profiles.m1 ?? {}), icp: { industries: ["Health Care"], employees: [], revenue: [], countries: [] } } as never;
  s.peopleSeen = [{ k: "dana kestrel", n: "Dana Kestrel", companyId: "c_quill", title: "VP Sales", seenAt: "2025-03-01T00:00:00.000Z", goneAt: iso(NOW - 40 * DAY) }];
  s.leaders = {
    c_birch: { status: "found", checkedAt: iso(NOW - 10 * DAY), ok: true, functions: { Sales: { level: "VP", kind: "full-time", how: "team page", url: "https://birchmoorhealth.example/team", seenAt: iso(NOW - 10 * DAY), name: "Dana Kestrel", title: "VP Sales", since: iso(NOW - 20 * DAY).slice(0, 7) } } },
  } as never;
});
// A leaders read that drops a named leader keeps no peopleSeen row while the switch is off.
const teamRead = (companyId: string, names: string[], at: string) => ({
  companyId,
  status: "found" as const,
  functions: Object.fromEntries(names.map((n, i) => [["Sales", "Finance", "Marketing"][i], { level: "VP" as const, kind: "full-time" as const, how: "team page" as const, url: `https://ternwick.example/team`, page: `https://ternwick.example/team`, seenAt: at, name: n, title: `VP ${["Sales", "Finance", "Marketing"][i]}` }])),
  pages: 1,
  team: true,
  press: false,
  robots: 0,
  teamUrl: `https://ternwick.example/team`,
  shown: ["ternwick.example/team"],
});
let s = await t.loadState();
const sd = await t.loadSeed();
check("no people-move signal", !sig.detectSignals(sd, s, NOW - 31 * DAY, NOW).some((x) => x.kind === "people-move"));
eq("no worked-with way", waysState.graphWaysIn(sd, s, "m1", NOW), []);

/* ---------- 7. the switch on ---------- */

out("\n7. With RN_PEOPLE_MOVES on: the signal, for that member alone, and the warm path");
on("RN_PEOPLE_MOVES");
// A running app reads each switch at start-up, and works its signals out once for these records and this hour, every window from
// that one pass (lib/radar/signals.ts). It was worked out above with the switch off; a fact written now is new records: a pass of its own.
await T.mutate((d) => void (d.values["c_quill.about"] = { value: "Analytics for clinics.", by: "m2", at: iso(NOW - 1000), status: "live" } as never));
s = await t.loadState();
const wws = fromState.workedWithOf(sd, s, "m1", NOW);
check("Rita worked with Dana at Quillfeather (her seat), from the team page before", wws.some((w) => w.name === "Dana Kestrel" && w.companyId === "c_quill" && w.overlap === true), wws);
eq("Nate held no seat: he worked with nobody here", fromState.workedWithOf(sd, s, "m2", NOW), []);
const sigs = sig.detectSignals(sd, s, NOW - 30 * DAY, NOW).filter((x) => x.kind === "people-move");
eq("a people-move signal for each move, both for Rita alone", sigs.map((x) => [x.companyId, x.onlyFor]).sort(), [["c_birch", "m1"], ["c_lark", "m1"]]);
const dana = sigs.find((x) => x.companyId === "c_birch")!;
if (!dana) {
  out(`\n${passed} passed, ${failed} failed`);
  process.exit(1);
}
check("  the sentence names the person and the seat company", !!dana && /^Dana Kestrel, who you worked with at Quillfeather Analytics, joined/.test(dana.w?.what ?? ""), dana?.w);
check("  never the profile link", !JSON.stringify(sigs).includes("linkedin.com"));
const icp = { industries: ["Health Care"], employees: [], revenue: [], countries: [] };
const p1 = { ...match.profileOf(sd, s, "m1", "RevOps"), icp };
const lark = sigs.find((x) => x.companyId === "c_lark")!;
eq("  inside her ideal client: the reason", match.matchWhy(dana, p1), "Someone you worked with is there now, at a company that fits your ideal client");
eq("  outside it: shown anyway", match.matchWhy(lark, p1), "Someone you worked with is there now");
const sc = match.scoreFor(lark, p1, { nowMs: NOW });
check("  tagged outside, and left out of the fit counts", !!sc && sc.outside === true && match.fitsOnly([sc]).length === 0, sc && { outside: sc.outside });
const scIn = match.scoreFor(dana, p1, { nowMs: NOW });
check("  the one inside is not tagged", !!scIn && !scIn.outside);
const p2 = { ...match.profileOf(sd, s, "m2", "RevOps"), icp };
check("Nate never sees Rita's moves", match.matchWhy(dana, p2) === null && match.matchWhy(lark, p2) === null);
const gw = waysState.graphWaysIn(sd, s, "m1", NOW);
eq("Rita's warm paths: 'Someone you worked with works here now' at both, outside tagged", gw.map((w) => [w.companyId, w.kind, w.outside, w.via]).sort(), [["c_birch", "worked-with", false, ["c_quill"]], ["c_lark", "worked-with", true, ["c_quill"]]]);
eq("  fitsOnly counts the one inside", ways.fitsOnly(gw).map((w) => w.companyId), ["c_birch"]);
eq("Nate has none", waysState.graphWaysIn(sd, s, "m2", NOW), []);

out("\n7b. The member's view (lib/history/view.ts): cards beside the daily signals, the map, the note");
const hv = await import("../lib/history/view");
const rita = t.memberByToken(sd, "tok-rita", s)!;
const lockedView = hv.historyViewOf(sd, s, rita, NOW);
check("locked companies: never named", lockedView.cards.every((c) => !c.co.name && !/Larkspur|Birchmoor/.test(JSON.stringify(c.co) + c.head)), lockedView.cards.map((c) => c.head));
process.env.RN_ADMIN_EMAILS = "rita@example.com";
const hview = hv.historyViewOf(sd, s, rita, NOW);
eq("a card only for the move outside her ideal client (the one inside is a daily signal)", hview.cards.map((c) => [c.kind, c.co.name, c.outside]), [["people-move", "Larkspur Freight", true]]);
const pc = hview.cards[0];
eq("  the headline and its line", [pc?.head, pc?.line], ["Priya Lantern joined Larkspur Freight as Senior Account Executive.", "You worked together at Quillfeather Analytics."]);
check("  the note: to Priya, in plain words, sent only on her tap (a draft here, nothing sent)", !!pc?.note && pc.note.toName === "Priya Lantern" && pc.note.subject === "Congrats on Larkspur Freight" && /^Hi Priya,/.test(pc.note.body) && !/\u2014/.test(pc.note.body), pc?.note);
eq("the map: both companies, the outside one tagged", hview.ways.map((w) => [w.co.name, w.kinds, w.outside]).sort(), [["Birchmoor Health", ["worked-with"], false], ["Larkspur Freight", ["worked-with"], true]]);
const birch = hv.companyHistoryOf(sd, s, rita, "c_birch", NOW);
eq("the company page row", birch?.way?.rows.map((r) => [r.kind, r.head, r.line]), [["worked-with", "Dana Kestrel works here now", "You worked together at Quillfeather Analytics."]]);
eq("  no backers part while RN_INVESTOR_HISTORY is off", birch?.backers ?? null, null);
eq("Nate sees none of it", hv.historyViewOf(sd, s, t.memberByToken(sd, "tok-nate", s)!, NOW).ways, []);
delete process.env.RN_ADMIN_EMAILS;

/* ---------- 8. team pages read with the switch on ---------- */

out("\n8. A team page read: who left is remembered only with the switch on");
off("RN_PEOPLE_MOVES");
await T.mutate((x) => void (x.peopleSeen = []));
await t.saveLeaders([teamRead("c_tern", ["Jo Marsh", "Lee Brook"], iso(NOW - 2 * DAY)) as never], null, iso(NOW - 2 * DAY));
await t.saveLeaders([teamRead("c_tern", ["Jo Marsh"], iso(NOW - DAY)) as never], null, iso(NOW - DAY));
s = await t.loadState();
eq("off: nothing kept", s.peopleSeen ?? [], []);
on("RN_PEOPLE_MOVES");
await t.saveLeaders([teamRead("c_tern", ["Jo Marsh", "Lee Brook"], iso(NOW - DAY / 2)) as never], null, iso(NOW - DAY / 2));
await t.saveLeaders([teamRead("c_tern", ["Jo Marsh"], iso(NOW)) as never], null, iso(NOW));
s = await t.loadState();
eq("on: the leaver is remembered at that company", (s.peopleSeen ?? []).map((r) => [r.k, r.companyId]), [["lee brook", "c_tern"]]);

/* ---------- 8b. what every member's answer shares ---------- */

out("\n8b. The shared index: public rows only, the same answers, never written to");
{
  const NM = ["Dana Kestrel", "Omar Vell", "Priya Lantern", "Jo Marsh", "Lee Brook", "Ana Thistle"];
  const CO = ["c_quill", "c_lark", "c_birch", "c_tern"];
  const at = (i: number) => iso(NOW - ((i * 7) % 120) * DAY);
  const rows = {
    leaders: Array.from({ length: 40 }, (_, i) => ({ companyId: CO[(i * 3) % 4], name: NM[(i * 5) % 6], title: `VP ${i}`, seenAt: at(i) })),
    seen: Array.from({ length: 12 }, (_, i) => ({ k: mv.personKey(NM[i % 6]), n: NM[i % 6], companyId: CO[i % 4], seenAt: at(i + 60), goneAt: at(i) })),
    people: Array.from({ length: 12 }, (_, i) => ({ companyId: CO[(i + 1) % 4], name: NM[(i + 2) % 6], title: `CFO ${i}` })),
  };
  const pub = mv.publicPeople(rows);
  const plain = (x: unknown): string => JSON.stringify(x, (_, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v));
  const before = plain(pub);
  const RITA = { connections: [{ f: "Secret", l: "Ritason", c: "Quillfeather Analytics", u: "https://www.linkedin.com/in/secret-rita" }], csv: [{ n: "Secret Csvson", c: "Quillfeather Analytics" }], google: [{ companyId: "c_lark", name: "Secret Mailson", org: "Quillfeather Analytics", at: iso(NOW - DAY) }] };
  const seatSets = [["c_quill"], ["c_tern", "c_quill"], ["c_birch", "c_lark"], []].map((ids) => ids.map((companyId) => ({ companyId })));
  let same = true;
  for (const seats of seatSets) for (const mine of [RITA, {}]) {
    const x = base({ ...rows, seats, ...mine });
    same &&= plain([mv.workedWith(x), mv.detectMoves(x)]) === plain([mv.workedWith({ ...x, shared: pub }), mv.detectMoves({ ...x, shared: pub })]);
  }
  check("each answer is the same with the shared index as worked out alone", same);
  check("  reading a member's own files never adds to it", plain(pub) === before && !/Secret/.test(plain(pub)));
  const ritaSees = plain(mv.detectMoves(base({ ...rows, seats: seatSets[0], ...RITA, shared: pub })));
  const nateSees = plain([mv.workedWith(base({ ...rows, seats: seatSets[0], shared: pub })), mv.detectMoves(base({ ...rows, seats: seatSets[0], shared: pub }))]);
  check("  after her, a member at the same seat company sees nobody from her files", /Secret Mailson/.test(ritaSees) && !/Secret/.test(nateSees));
}

/* ---------- 8b. a member's files at the limit, in steps ---------- */

out("\n8b. A member's files at the limit, in steps");
{
  const { detectMovesSteps, detectMoves: once } = await import("../lib/people/moves");
  const { ROWS_MAX } = await import("../lib/paths/types");
  const { letters } = await import("./dice.mjs");
  const day = (d: number) => new Date(Date.parse("2026-12-20T00:00:00Z") - d * 86_400_000).toISOString();
  const big = base({
    nowMs: Date.parse("2026-12-20T00:00:00Z"),
    seats: [{ companyId: "c_old", from: "2024-01", to: "2025-06" }],
    shared: undefined,
    connections: Array.from({ length: ROWS_MAX }, (_, i) => ({ f: "Hal", l: `Row${letters(i)}`, c: i % 3 ? "Elsewhere" : "Oldplace", p: "Controller", u: `https://www.linkedin.com/in/row-${i}` })),
    moved: [{ k: "k:https://www.linkedin.com/in/row-9", c: "Newplace", p: "CFO", at: day(4), w: "Oldplace" }],
    movedKey: (u) => `k:${u}`,
    google: [{ companyId: "c_new", name: "Gia Mailmade", org: "Oldplace", at: day(2) }],
    companyByName: (n) => (n === "Oldplace" ? "c_old" : n === "Newplace" ? "c_new" : null),
  });
  const g = detectMovesSteps(big);
  let stops = 0;
  let r = g.next();
  for (; !r.done; r = g.next()) stops++;
  // Their file is read three times: who they worked with, whose profile moved, who may be named.
  check("one member's 30,000 rows are read with a stop every 128", stops >= (3 * ROWS_MAX) / 128 - 3, { stops });
  check("the moves in steps are the moves at once: one from the file, one from Google alone", r.value.length === 2 && r.value.filter((m) => m.googleOnly).length === 1 && JSON.stringify(r.value) === JSON.stringify(once(big)), r.value);
}

/* ---------- 9. privacy ---------- */

out("\n9. Privacy");
check("no person or company named in any log", !logged.some((l) => [...NAMES, "Larkspur", "Birchmoor", "Quillfeather", "Ternwick"].some((n) => l.includes(n))), logged.filter((l) => [...NAMES, "Larkspur", "Birchmoor", "Quillfeather"].some((n) => l.includes(n))));
const src = (await import("node:fs")).readFileSync(new URL("../lib/people/moves.ts", import.meta.url), "utf8") + (await import("node:fs")).readFileSync(new URL("../lib/people/fromState.ts", import.meta.url), "utf8");
check("never reads a LinkedIn message or a Sales Navigator id", !/messages\.csv|salesnav|sales_?navigator|leadId|\.messages\b/i.test(src));
check("never logs", !/console\.(log|error|warn|info)/.test(src));

off("RN_PEOPLE_MOVES");
out(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
