/**
 * Checks of Hiring now's pure parts (app/post/hiring/hireList.ts, hireClient.ts) and its page's source:
 *
 *   npx tsx scripts/test-hiring.mts      exits 1 on any failure
 *
 * Pure: no server, no network, no seed. Every record is made up here (member Jordan Avery; companies Northwind Clinics,
 * Cedar and Pine, Halcyon Freight).
 *
 * Covered:
 *   - every old Hiring now address (the table listing seats on the "hiring" view) is the page hiring2;
 *   - the ask: cleaned, as an address and back, its key; every function on Merlin in its order, the six sorts and the
 *     three quick filters with today's labels;
 *   - the words: a locked company described ("A fintech company", "This company"), its role by its function, warm paths,
 *     the count, "Showing 50 of N", the function button, the empty list, rates, hours, the posted day;
 *   - the quick filters' tests and the sorts (Newest first by the day listed);
 *   - Save as alert: its title, name and chips, the save body (a list of open roles, alert on by email, Slack when asked),
 *     the server's cleaner and savedViewAction keep it, the weekly email's matcher, the other saved lists;
 *   - Back: what the page keeps in the tab for a member and an ask, and the drawer's details per company;
 *   - the page's source: placeholders, never "Loading" or "couldn't", "Try again", the drawer's three buttons and its
 *     "In your network" (never LinkedIn), the old Hiring now gone (no second page, no flag).
 */
import { existsSync, readFileSync } from "node:fs";
import type { Cell, EngagementRec, Me, SavedViewRec } from "../lib/tableTypes";

let failures = 0;
let passes = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) {
    passes++;
    console.log(`PASS ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 400)}`}`);
  }
};
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const v = (x: string): Cell => ({ s: "value", v: x, ver: 0 }) as Cell;
const locked: Cell = { s: "locked", ver: 0 };
const empty: Cell = { s: "empty" };
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 21, 15);
const dayAgo = (n: number) => new Date(NOW - n * DAY).toISOString().slice(0, 10);
const isoAgo = (n: number) => new Date(NOW - n * DAY).toISOString();

function role(id: string, fn: string, more: Partial<EngagementRec> = {}, cells: Record<string, Cell> = {}): EngagementRec {
  return {
    id,
    source: "Demand scan",
    verified: false,
    people: [],
    updatedAt: null,
    yours: false,
    opened: dayAgo(3),
    openedAt: isoAgo(3),
    closed: null,
    cells: { function: v(fn), role: v(`Fractional ${fn} Lead`), status: v("Open role"), type: v("Fractional"), rate: empty, hours: empty, posting: locked, operator: empty, ...cells },
    ...more,
  } as EngagementRec;
}
function co(id: string, name: string, engs: EngagementRec[], o: { hidden?: boolean; industry?: string; employees?: string; hq?: string } = {}) {
  const cells: Record<string, Cell> = {};
  if (o.industry) cells.industry = v(o.industry);
  if (o.employees) cells.employees = v(o.employees);
  if (o.hq) cells.hq = v(o.hq);
  const c = { id, name: o.hidden ? "Locked company" : name, hidden: !!o.hidden, iconDomain: null, cells, engagements: engs, people: [], friendly: { score: 50, tier: "Medium", fractional: 0, open: engs.length, functions: [], operators: 0, recent: 0 }, following: false, updatedAt: null };
  return { c, engs, people: [], domain: null, fns: [], fnState: { hired: [], hiring: [], story: [] }, latest: engs[0] ?? null, locked: [], unlockedByMe: false, teaser: "", hay: "", nameHay: "", leads: [] } as never;
}
const rowOf = (i: { engs: EngagementRec[] }, k = 0) => ({ key: i.engs[k].id, i, e: i.engs[k] }) as never;

const ICP = { industries: ["Health Care"], employees: ["51-200"], revenue: ["$5M-$20M"], countries: [] };
const me = { id: "mem_jordan", function: "Sales", icp: ICP, clients: [] } as unknown as Me;

async function main() {
  const SL = await import("../app/post/shell/slots");
  const L = await import("../app/post/hiring/hireList");
  const C = await import("../app/post/hiring/hireClient");
  const A = await import("../lib/mcp/alerts");
  const HU = await import("../lib/hunt");
  const P = await import("../app/post/place");
  const { FUNCTIONS, RATES_PRO } = await import("../lib/tableFields");

  /* ----- the registry ----- */
  check("every old Hiring now address (seats on the hiring view) is the page hiring2", SL.tableSlotOf("engagements", "hiring") === "hiring2");
  check("seats on any other view stay the Seats page; companies and people their pages", SL.tableSlotOf("engagements", "all") === "seats2" && SL.tableSlotOf("companies", "hiring") === "companies2" && SL.tableSlotOf("people", "hiring") === "people2");
  const pm = { ...me, goal: "friendly", savedViews: [], firstView: null } as unknown as Me;
  const p1 = P.parsePlace(pm, "?v=hiring", new Set(), undefined, { ui2: true });
  check("Slack's ?v=hiring opens Hiring now", p1.t === "engagements" && p1.v === "hiring" && SL.tableSlotOf(p1.t, p1.v) === "hiring2");

  /* ----- the ask ----- */
  check("every function on Merlin, in its order (the function sheet's buttons)", JSON.stringify(L.HIRE_FUNCTIONS) === JSON.stringify(FUNCTIONS) && L.HIRE_FUNCTIONS.length === 17 && L.HIRE_FUNCTIONS[0] === "Sales" && L.HIRE_FUNCTIONS[16] === "Other");
  check("today's six sorts", JSON.stringify(L.HIRE_SORTS.map((s) => s.label)) === JSON.stringify(["Newest first", "Best fit first", "Function, A to Z", "Most people first", "Highest revenue first", "HQ, A to Z"]));
  check("today's quick filters", JSON.stringify(L.HIRE_CHIPS.map((s) => s.label)) === JSON.stringify(["New this week", "Rate posted", "Warm path"]));
  const a = L.cleanAsk({ q: "  health   care ", fns: ["RevOps", "Sales", "Nope"], sort: "hq", chips: ["warm", "fresh", "x"] });
  check("an ask cleaned: the search trimmed, functions and filters in their own order, unknowns dropped", JSON.stringify(a) === JSON.stringify({ q: "health care", fns: ["Sales", "RevOps"], sort: "hq", chips: ["fresh", "warm"] }), a);
  check("an unknown sort is Newest first", L.cleanAsk({ sort: "zzz" }).sort === "newest");
  check("the ask as an address and back", JSON.stringify(L.askOf(L.askQuery(a))) === JSON.stringify(a) && L.askQuery(L.NO_ASK).toString() === "");
  check("the ask's key ignores the search's case", L.askKey({ ...a, q: "Health Care" }) === L.askKey(a));
  check("the table's filters for an ask: the functions only, the ideal client off", JSON.stringify(L.filtersOf(a).fn) === JSON.stringify(["Sales", "RevOps"]) && L.filtersOf(a).icp === false);

  /* ----- the words ----- */
  check("a locked company is described, never named", L.lockedName("Fintech") === "A fintech company" && L.lockedName("Insurance") === "An insurance company" && L.lockedName("SaaS") === "A SaaS company" && L.lockedName(null) === "This company");
  check("a locked company's role, by its function", L.lockedTitle("RevOps") === "Fractional RevOps role" && L.lockedTitle(null) === "Fractional role");
  check("warm paths in words", L.warmWords(3) === "3 warm paths" && L.warmWords(1) === "1 warm path" && L.warmWords(0) === "No warm path yet");
  check("the count, the foot and the function button", L.rolesWords(412) === "412 open roles" && L.rolesWords(1) === "1 open role" && L.showingWords(50, 1412) === "Showing 50 of 1,412" && L.fnPickWords([]) === "All" && L.fnPickWords(["Legal"]) === "Legal" && L.fnPickWords(["Sales", "RevOps"]) === "2 picked");
  check("the empty list names what was asked", L.emptyWords({ q: "biotech", fns: ["Legal"], chips: [] }) === "No Legal roles match \u201cbiotech\u201d" && L.emptyWords({ q: "", fns: [], chips: ["fresh"] }) === "No roles match these filters" && L.emptyWords({ q: "", fns: [], chips: [] }) === "No open roles right now");
  check("rates in words", L.rateWords("$175/hr") === "$175 an hour" && L.rateWords("$12,000 a month") === "$12,000 a month");
  check("hours in words", L.hoursWords(role("e1", "Sales", {}, { hours: v("20") })) === "20 hrs a week" && L.hoursWords(role("e2", "Sales")) === null);
  check("the posted day", L.postedWords(role("e3", "Sales", { opened: dayAgo(0), openedAt: isoAgo(0) }), NOW) === "Today" && L.postedWords(role("e4", "Sales", { opened: dayAgo(1), openedAt: isoAgo(1) }), NOW) === "Yesterday" && L.postedWords(role("e5", "Sales", { opened: "2026-12-18", openedAt: "2026-12-18T10:00:00Z" }), NOW) === "Dec 18");
  check("Free's rate words are the plan's", RATES_PRO === "Rates are on Pro");

  /* ----- quick filters and sorts ----- */
  const nw = co("c_nw", "Northwind Clinics", [role("e_nw", "Sales", { opened: dayAgo(2), openedAt: isoAgo(2) }, { rate: v("$9,500 a month") })], { industry: "Health Care", employees: "51-200", hq: "Ohio" });
  const cp = co("c_cp", "Cedar and Pine", [role("e_cp", "Marketing", { opened: dayAgo(20), openedAt: isoAgo(20) })], { industry: "Health Care", employees: "11-50", hq: "Texas" });
  const hf = co("c_hf", "Halcyon Freight", [role("e_hf", "RevOps", { opened: dayAgo(5), openedAt: isoAgo(5) }, { rate: locked })], { hidden: true, industry: "Freight", employees: "201-500" });
  const rows = [rowOf(nw), rowOf(cp), rowOf(hf)];
  const warm = (id: string) => (id === "c_cp" ? 2 : 0);
  check("New this week: first seen in the last 7 days", JSON.stringify(rows.filter((r) => L.chipTest("fresh", r, warm, NOW)).map((r: { key: string }) => r.key)) === JSON.stringify(["e_nw", "e_hf"]));
  check("Rate posted: a rate on file, open or not", JSON.stringify(rows.filter((r) => L.chipTest("rate", r, warm, NOW)).map((r: { key: string }) => r.key)) === JSON.stringify(["e_nw", "e_hf"]));
  check("Warm path: the row's own warm count", JSON.stringify(rows.filter((r) => L.chipTest("warm", r, warm, NOW)).map((r: { key: string }) => r.key)) === JSON.stringify(["e_cp"]));
  check("Newest first: by the day listed", JSON.stringify(L.sortRoles(rows, "newest", me).map((r: { key: string }) => r.key)) === JSON.stringify(["e_nw", "e_hf", "e_cp"]));
  check("Best fit first: the member's function first", (L.sortRoles(rows, "best", me)[0] as { key: string }).key === "e_nw");
  check("every sort keeps every row", L.HIRE_SORTS.every((s) => L.sortRoles(rows, s.key, me).length === 3));
  check("a locked row's rate state never shows a figure", L.rateOf(rowOf(hf)) !== "value");

  /* ----- Save as alert ----- */
  check("the alert's title from the functions", L.alertTitle(["Sales"]) === "Tell me when a Sales role is posted" && L.alertTitle([]) === "Tell me when any role is posted" && L.alertTitle(["Sales", "RevOps", "Finance"]) === "Tell me when a Sales, RevOps or Finance role is posted");
  check("the list's name and what it keeps", L.alertName(["Finance"]) === "Finance roles" && L.alertName([]) === "All open roles" && JSON.stringify(L.alertKeeps(["Sales"])) === JSON.stringify(["Function: Sales"]) && JSON.stringify(L.alertKeeps([])) === JSON.stringify(["Every function"]));
  const body = L.alertSaveBody({ ask: { fns: ["Sales"], sort: "best" }, icp: ICP as never, name: "Sales roles", slack: false });
  check("the save: a list of open roles, alert on by weekly email, Slack off", body.type === "savedView" && body.op === "save" && body.list.kind === "roles" && body.list.alert.on && body.list.alert.email && !body.list.alert.slack && body.email === true);
  check("its place is Hiring now, every function apart (af=1), with the sort", /(^|&)v=hiring(&|$)/.test(body.place) && /t=seats/.test(body.place) && /s=best/.test(body.place) && /af=1/.test(body.place));
  check("the same ask is the same place (the button says Alert on)", L.hirePlace({ fns: ["Sales"], sort: "best" }) === body.place && L.hirePlace({ fns: [], sort: "newest" }) !== body.place);
  check("its criteria: the function picked", JSON.stringify(body.criteria.function ?? (body.criteria as { fn?: string[] }).fn) !== undefined && /Sales/.test(JSON.stringify(body.criteria)));
  const clean = A.cleanListFields(body.list);
  check("the server's cleaner keeps the list's kind and alert", clean.kind === "roles" && !!clean.alert?.on && clean.alert.email && !clean.alert.slack);
  const saved = HU.savedViewAction([], { op: "save", name: body.name, place: body.place, criteria: body.criteria, email: body.email, list: body.list }, () => "al_test1", new Date(NOW).toISOString());
  const s0 = saved.list[0];
  check("savedViewAction stores it as a list of roles with its alert on", saved.list.length === 1 && s0.kind === "roles" && !!s0.alert?.on && s0.email === true, s0);
  const facts = (fn: string) => ({ function: fn, industry: "Health Care", employees: "51-200", revenue: "$5M-$20M", hq: "Ohio", pastHires: 0 });
  check("the weekly email's matcher: a Sales role matches, a Marketing role does not", A.alertMatches(s0, facts("Sales")) && !A.alertMatches(s0, facts("Marketing")));
  const off = HU.savedViewAction(saved.list, { op: "alert", id: s0.id, list: { alert: { on: false } } }, () => "x", new Date(NOW).toISOString());
  check("turning the alert off keeps the list and stops the weekly email", off.list.length === 1 && !off.list[0].alert?.on && off.list[0].email === false);
  const views: SavedViewRec[] = [
    { id: "a", name: "Sales roles", place: body.place, criteria: {}, email: true, createdAt: "" } as SavedViewRec,
    { id: "b", name: "Fintech roles", place: "v=hiring&t=seats&f=-", criteria: {}, email: true, createdAt: "" } as SavedViewRec,
    { id: "c", name: "Repeat hirers", place: "v=repeat&t=companies&f=-", criteria: {}, email: true, createdAt: "" } as SavedViewRec,
    { id: "d", name: "From my agent", place: null, criteria: {}, email: true, createdAt: "", kind: "roles" } as SavedViewRec,
  ];
  check("the other saved lists of roles: Hiring now places and role lists, not this one, not companies", JSON.stringify(L.roleLists(views, body.place).map((x) => x.id)) === JSON.stringify(["b", "d"]));

  /* ----- Back: what the tab keeps ----- */
  C.forgetKept();
  const ans = { key: L.askKey(a), from: 0, next: 50, total: 120, byFn: {}, all: 300, every: 412, rows: [], free: false, paths: true, version: "1" } as never;
  C.keep("mem_jordan", { ask: a, ans, rows: [], scroll: 1840 });
  check("Back: the page kept for the member and the ask, with its scroll", C.keptFor("mem_jordan", a)?.scroll === 1840 && C.keptFor("mem_jordan", L.NO_ASK) === null && C.keptFor("mem_other", a) === null);
  check("Back: the member's last ask comes back with the page", L.askKey(C.lastAskOf("mem_jordan")!) === L.askKey(a) && C.lastAskOf("mem_other") === null);
  for (let i = 0; i < 20; i++) C.keep("mem_jordan", { ask: { ...a, q: `q${i}` }, ans, rows: [], scroll: i });
  check("Back: at most 16 pages kept, the newest", C.keptFor("mem_jordan", a) === null && C.keptFor("mem_jordan", { ...a, q: "q19" })?.scroll === 19);
  C.keepCompany("mem_jordan", { id: "c_nw" } as never);
  check("the drawer's details kept per member and company", C.keptCompany("mem_jordan", "c_nw")?.id === "c_nw" && C.keptCompany("mem_other", "c_nw") === null);
  check("the read addresses", C.hireUrl(L.NO_ASK) === "/api/hiring" && C.hireUrl(a, 50, 0) === `/api/hiring?${L.askQuery(a)}&from=50&n=0`);

  /* ----- the page's source ----- */
  const page = read("app/post/hiring/HiringNow.tsx");
  const bones = read("app/post/hiring/HireBones.tsx");
  const strings = (src: string) => [...src.matchAll(/>([^<>{}]+)</g), ...src.matchAll(/"([^"\n]{3,})"/g), ...src.matchAll(/`([^`\n]{3,})`/g)].map((m) => m[1]);
  const said = [...strings(page), ...strings(bones)].join("\n");
  check("never 'Loading' or 'couldn't' on Hiring now", !/Loading|couldn['\u2019]t|could not/i.test(said), said.match(/Loading|couldn['\u2019]t|could not/i)?.[0]);
  check("no spinner on Hiring now", !/spinner|Spinner/.test(page + bones));
  check("placeholder rows while the list loads, and for the drawer's details", /<HireBones/.test(page) && /BoneRows/.test(page));
  check("the error card: a headline naming the page, and Try again", /Hiring now did not load/.test(page) && /Try again/.test(page) && /details did not load/.test(page));
  check("the drawer's three buttons", /Draft outreach/.test(page) && /Open company/.test(page) && /Refer a peer/.test(page));
  check("the drawer reuses today's flows", /<NoteSheet/.test(page) && /buildMove\(/.test(page) && /<PassSheet/.test(page) && /c\.openCompany\(/.test(page));
  check("the drawer, the note and the refer sheet never share a React key (one role's key on each once left a second drawer)", /key=\{`drawer:\$\{open\.key\}`\}/.test(page) && /key=\{`note:\$\{note\.roleKey\}`\}/.test(page) && /key=\{`pass:\$\{pass\.roleKey\}`\}/.test(page));
  check("the first visit opens on the member's own function, every function when the address asks (af=1) or theirs has none", /const mine = namedFn\(me\.function\)/.test(page) && /c\.table\?\.allFns/.test(page) && /byDefault\.current && ans\.total === 0/.test(page));
  check("Save as alert's panel is a dialog: Escape closes it and focus goes back", /function AlertScrim[\s\S]{0,200}useDialog\(onClose\)/.test(page) && /role="dialog" aria-modal="true" aria-label="Save as alert"/.test(page));
  check("Save as alert reuses today's alert panel and save", /<AlertPanel/.test(page) && /alertSaveBody\(/.test(page) && /Save as alert/.test(page));
  const srv = read("lib/hiringNow.ts");
  check("ways in say In your network, never LinkedIn", /In your network/.test(srv) && !/"[^"]*LinkedIn[^"]*"/.test(srv) && !/LinkedIn/.test(said));
  check("the Free upgrade card", /Free plan/.test(page) && /Company names and rates are on Pro/.test(page) && /Upgrade to Pro/.test(page));
  check("the old Hiring now is gone: no second page, no flag", !existsSync(new URL("../app/post/hiring/hiringModel.ts", import.meta.url)) && !existsSync(new URL("../app/post/hiring/RoleDrawer.tsx", import.meta.url)) && !/hiringModel|RoleDrawer/.test(read("app/post/shell/pages.tsx")));
  check("the shell's wait for the page is its placeholders", /loading: HiringWait/.test(read("app/post/shell/pages.tsx")));

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}
void main();
