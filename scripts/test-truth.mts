/**
 * What Merlin says about a company has to be true (fact check of 50 companies, Dec 2026). One block per kind of mistake
 * found, each on made-up names, with what the rule must never take away beside what it stops.
 *
 *   npx tsx scripts/test-truth.mts      exits 1 on any failure
 *
 * In process, on a made-up world in a temporary folder: no server, nothing leaves the machine.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-truth-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (days: number) => new Date(t0 - days * DAY).toISOString();
const day = (days: number) => iso(days).slice(0, 10);
const co = (id: string, name: string, extra = {}) => ({ id, fields: { name, website: `${id.slice(2)}.test`, industry: "SaaS", employees: "11–50", revenue: "$5M–$20M", hq: "Austin, TX", ...extra } });
const seat = (id: string, companyId: string, fields: object) => ({ id, companyId, verified: false, fields: { source: "Seat scan", type: "Fractional", ...fields } });
const seed = {
  builtAt: iso(200),
  members: [{ id: "m1", name: "Sal Seller", email: "sal@example.com", title: "Fractional VP Sales", token: "tok-sal" }],
  companies: [
    co("c_live", "Larkmere"), co("c_stale", "Oldgate"), co("c_gone", "Unseenly"), co("c_ever", "Evergate"), co("c_cco", "Tidewell"), co("c_seat", "Seatbridge"), co("c_two", "Twoseat"), co("c_full", "Fullford"),
    co("c_ended", "Endmark"), co("c_agency", "Pinewell", { about: "Pinewell is a full-service web agency in Ohio." }), co("c_typed", "Ravenholt"),
  ],
  engagements: [
    seat("e_seat", "c_seat", { function: "Marketing", role: "Fractional CMO", start: "2026-02", status: "Active", end: "Ongoing" }),
    seat("e_two1", "c_two", { function: "Marketing", role: "Fractional CMO", start: "2026-02", status: "Active", end: "Ongoing" }),
    seat("e_two2", "c_two", { function: "Marketing", role: "Fractional CMO", start: "2026-03", status: "Active", end: "Ongoing" }),
    seat("e_full", "c_full", { function: "Marketing", role: "Fractional CMO", start: "2026-02", status: "Active", end: "Ongoing" }),
    seat("e_ended", "c_ended", { function: "Marketing", role: "Fractional CMO", start: "2024-02", status: "Ended", end: day(300).slice(0, 7) }),
  ],
  contacts: [],
};
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "truth-test", RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_LEADERS: "1", RN_BILLING: "1", RN_FREE_COMPANY: "off", STRIPE_SECRET_KEY: "sk_test_np", STRIPE_WEBHOOK_SECRET: "whsec_test_np", STRIPE_PRICE_MONTH: "price_month_np", STRIPE_PRICE_YEAR: "price_year_np" });
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
for (const k of ["RN_ABOUT", "RN_SCAN_TEST", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_SCAN", "RESEND_API_KEY"]) delete process.env[k];
const lead = (id: string, name: string, title: string, level: string, kind = "full-time") => ({ name, title, level, kind, how: "team page", url: `https://${id.slice(2)}.test/team`, page: `https://${id.slice(2)}.test/team`, seenAt: iso(5), us: true });
const rec = (id: string, functions: object) => ({ status: "found", checkedAt: iso(5), readAt: iso(5), ok: true, v: 6, team: true, teamAt: iso(5), teamUrl: `https://${id.slice(2)}.test/team`, functions });
const live = (value: string, by = "m1") => ({ value, by, at: iso(1), status: "live" });
const state = {
  ledger: [], unlocks: Object.fromEntries(seed.companies.map((c) => [`${c.id}.identity`, ["m1"]])), seen: { m1: iso(1) },
  billing: { members: { m1: { trialStartedAt: iso(60), trialEndsAt: iso(39), proUntil: iso(-20), interval: "month", paidSince: iso(39), subscriptionId: "sub_m1", tier: "pro" } }, events: [], payments: [], ended: [] },
  profiles: { m1: { function: "Sales", title: "Fractional VP Sales", onboarded: true } },
  contacts: [{ id: "p_typed", engagementId: null, companyId: "c_typed", by: "m1", at: iso(1) }],
  values: { "p_typed.name": live("Ravenholt Sales"), "p_typed.title": live("CEO"), "p_typed.relationship": live("Decision maker") },
  leaders: {
    c_cco: rec("c_cco", { Sales: lead("c_cco", "Noor Haddad", "Chief Commercial Officer", "C-level") }),
    c_seat: rec("c_seat", { Marketing: lead("c_seat", "Ines Marlow", "Fractional CMO", "C-level", "fractional") }),
    c_two: rec("c_two", { Marketing: lead("c_two", "Owen Pryce", "Fractional CMO", "C-level", "fractional") }),
    c_full: { ...rec("c_full", { Marketing: lead("c_full", "Tess Arden", "CMO", "C-level") }), v: 3 },
    c_typed: rec("c_typed", { Marketing: lead("c_typed", "Ravenholt Marketing", "Chief Executive Officer", "C-level") }),
  },
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n      got ${JSON.stringify(detail)?.slice(0, 900)}`}`);
}
/** A rule that isn't there reads as a failure, not a crash. */
const load = async (p: string) => (await import(p).catch(() => ({}))) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const yesNo = (what: string, f: ((x: string) => boolean) | undefined, yes: string[], no: string[]) => {
  check(`${what}: stopped`, !!f && yes.every((x) => f(x)), f ? yes.filter((x) => !f(x)) : "no rule");
  check(`${what}: left alone`, !!f && !no.some((x) => f(x)), f ? no.filter((x) => f(x)) : "no rule");
};

console.log("1. Names that are not people");
const Real = await load("../lib/leaders/real");
const notPerson = (company: string, title: string) => (n: string) => (Real.notAPerson ? Real.notAPerson(n, title, company) : false);
yesNo("a heading, a greeting or the company itself is no person", notPerson("Ravenholt", "CEO"),
  ["Media Kit", "Ravenholt Marketing", "Ravenholt Sales", "Ravenholt Team", "Press Kit", "Press Release"],
  ["Bo Li", "Ng Wei", "Anne-Marie O'Neill", "José Ángel Núñez", "Søren Ødegård", "Zoë Kravets", "Grace Hope", "Mark Price", "Will Power", "Summer Day", "Rose Marketa", "Li Na", "Chase Banks", "Hunter Media-Ruiz", "Faith Church", "Jean-Luc de la Tour", "Nguyễn Văn An", "Madonna Reyes", "Dean Head", "April May"]);
yesNo("a founder's company keeps its founder", notPerson("Hollis Marketing", "CEO"), ["Hollis Marketing"], ["Jane Hollis", "Peter Hollis", "Hollis Grant"]);

console.log("\n2. Old and empty postings");
const O = await load("../lib/openings");
yesNo("an open application is no opening", O.evergreenTitle, ["General Application", "Other careers in Sales", "Open Application", "Join our talent community"], ["General Manager", "VP of Sales", "Head of Applications", "Director, Talent Community", "General Counsel", "Fractional CFO", "Application Engineer"]);
const RL = await load("../lib/roleLevel");
const cells = { role: { s: "value", v: "VP of Sales" }, type: { s: "value", v: "Fractional" } };
const now = t0;
check("over 180 days old: not hiring now", RL.roleClass({ cells, closed: null, posted: day(181), opened: day(10) }, now) === "expired");
check("  179 days: still open", RL.roleClass({ cells, closed: null, posted: day(179), opened: day(10) }, now) === "lead");
check("  no day on file at all: still open", RL.roleClass({ cells, closed: null }, now) === "lead");
check("not on the last scan: not hiring now", RL.roleClass({ cells, closed: null, posted: day(3), unseen: true }, now) === "expired");
const Car = await load("../lib/read/careers");
const Rd = await load("../lib/read/theRead");
const carOf = (title: string, days: number) => Car.careersView(Car.noteCareerRoles(undefined, [{ title, url: "https://boards.example.test/1", postedAt: day(days), description: "" }], iso(0)).rec, false, undefined, now);
const readFor = (extra: object, fn = "Sales", name = "Larkmere") => Rd.readOf({ c: { cells: {}, people: [], engagements: [], ...extra }, name, fn, me: { proof: { cases: [], seats: [] } }, now, routes: [] });
const oldRole = readFor({ careers: carOf("Account Executive", 400) });
const newRole = readFor({ careers: carOf("Account Executive", 4) });
check("a job over a year old on the careers page is no 'hiring' line", oldRole.hiring === "none" && !/hiring|is open/i.test(JSON.stringify([oldRole.head, oldRole.lines])), oldRole);
check("  a new one is", newRole.hiring !== "none", newRole);

console.log("\n3. The function and level a title names");
const TF = await load("../lib/tableFields");
const S = await load("../lib/seniority");
check("a nonprofit's Director of Development is no GTM leader", ["Director of Development", "VP of Development", "Development Director", "Chief Development Officer"].every((t) => !["Sales", "Partnerships", "Growth"].includes(Car.roleFnOf(t)) && TF.functionOf(t) === "Other"), ["Director of Development", "Development Director"].map((t) => [Car.roleFnOf(t), TF.functionOf(t)]));
check("  Business Development still sells", ["Director of Business Development", "VP, Business Development"].every((t) => Car.roleFnOf(t) === "Sales" && TF.functionOf(t) === "Partnerships"));
check("  Sales, Software and Product Development are not swept up", TF.functionOf("Director of Software Development") !== "Other" && TF.functionOf("Head of Sales Development") === "Sales");
check("Head of Talent Acquisition is People, on every path", TF.functionOf("Head of Talent Acquisition") === "People" && Car.roleFnOf("Head of Talent Acquisition") === "People" && Car.roleFnOf("Head of Customer Acquisition") !== "People", Car.roleFnOf("Head of Talent Acquisition"));
check("an instructor on contract is no leadership seat", RL.roleLevel("Instructor of Record / School Director") === "support" && RL.roleLevel("Head of Instructor Success") === "lead" && RL.roleLevel("School Director") === "lead", RL.roleLevel("Instructor of Record / School Director"));
yesNo("junior hourly work", S.juniorPay && ((x: string) => S.juniorPay(...(x.split("|") as [string, string]))),
  ["Fractional Account Manager|$20–$40/hr", "Fractional Content Editor|$35/hr"], ["Fractional CFO|$45/hr", "Fractional Account Manager|$75/hr", "Fractional Account Manager|$20–$90/hr", "Fractional Account Manager|$4,000/mo", "Fractional Account Manager|", "Fractional Account Manager|€30/hr"]);

console.log("\n4. Leaders");
const LS = await load("../lib/read/leaderStatus");
check("titles that lead sales", ["Chief Marketing & Revenue Officer", "Chief Marketing and Revenue Officer", "Sales and Marketing", "Sales & Marketing", "Chief Commercial Officer", "Chief Business Officer", "VP Sales & Marketing", "VP Marketing & Sales"].every((t) => LS.leaderIn(t, "Sales").ok), ["Chief Marketing & Revenue Officer", "Sales and Marketing", "Chief Commercial Officer", "Chief Business Officer", "VP Sales & Marketing", "VP Marketing & Sales"].filter((t) => !LS.leaderIn(t, "Sales").ok));
check("  the first two lead marketing as well", ["Chief Marketing & Revenue Officer", "Sales and Marketing", "VP Sales & Marketing"].every((t) => LS.leaderIn(t, "Marketing").ok));
check("  running the operations of both leads neither", !LS.leaderIn("VP Marketing & Sales Operations", "Marketing").ok && LS.leaderIn("VP Sales and RevOps", "Sales").ok);
check("titles that don't", ["VP Marketing & Sales Operations", "Sales Manager", "Marketing and Sales Coordinator", "Chief Operating Officer", "VP Marketing", "Head of Talent Acquisition", "Director of Development", "Sales and Marketing Associate"].every((t) => !LS.leaderIn(t, "Sales").ok), ["VP Marketing & Sales Operations", "Sales Manager", "Marketing and Sales Coordinator", "Chief Operating Officer", "VP Marketing", "Head of Talent Acquisition", "Director of Development", "Sales and Marketing Associate"].filter((t) => LS.leaderIn(t, "Sales").ok));
const Ex = await load("../lib/leaders/extract");
const card = (n: string, t: string) => `<div class="card"><h3>${n}</h3><p>${t}</p></div>`;
const page = (body: string) => `<html><body><main>${body}</main></body></html>`;
const names = (html: string, url = "https://larkmere.test/team") => (Ex.extractLeaders(html, url, false, undefined, undefined, "Larkmere") as { name?: string }[]).map((c) => c.name).filter(Boolean);
const team = page(`<h2>Our team</h2>${card("Petra Lindqvist", "CEO")}${card("Omar Diallo", "CTO")}${card("Lucy Tran", "CIO")}<h2>Advisors</h2>${card("Victor Hale", "Chief Revenue Officer")}<h2>Guest speakers</h2>${card("Nina Forde", "VP Sales")}<h2>What our customers say</h2>${card("Rolf Beck", "VP Marketing")}`);
const got = names(team);
check("everyone who leads there is read, the CEO first", ["Petra Lindqvist", "Omar Diallo", "Lucy Tran"].every((n) => got.includes(n)), got);
check("advisers, guest speakers and customers are not their staff", !got.some((n) => /Hale|Forde|Beck/.test(n!)), got);
check("an advisory board's own page names no staff", names(page(card("Victor Hale", "Chief Revenue Officer")), "https://larkmere.test/advisory-board").length === 0);

console.log("\n5. The need, the past seats and the count");
const need = (people: [string, string][], extra: Record<string, string> = {}) => {
  const c = { cells: Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, { s: "value", v }])), people: people.map(([n, t], i) => ({ id: `p${i}`, engagementId: null, source: "Member", cells: { name: { s: "value", v: n }, title: { s: "value", v: t } } })), engagements: [], leads: { checkedAt: iso(2), teamAt: iso(2), fns: [] } };
  const r = Rd.readOf({ c, name: "Larkmere", fn: "Sales", me: { proof: { cases: [], seats: [] } }, now, routes: [] });
  return JSON.stringify([r.lines[1], r.strategy.words]);
};
const FOUNDER = /founder/i;
check("a small company with its founder on file: 'the founder' may be said", FOUNDER.test(need([["Petra Lindqvist", "Founder & CEO"]], { employees: "11–50" })), need([["Petra Lindqvist", "Founder & CEO"]], { employees: "11–50" }));
check("never at a company of 201 to 500", !FOUNDER.test(need([["Petra Lindqvist", "Founder & CEO"]], { employees: "201–500" })), need([["Petra Lindqvist", "Founder & CEO"]], { employees: "201–500" }));
check("  nor at a nonprofit", !FOUNDER.test(need([["Petra Lindqvist", "President & CEO"]], { employees: "11–50", industry: "Nonprofit & Associations" })));
check("  nor where the CEO on file is no founder", !FOUNDER.test(need([["Petra Lindqvist", "CEO"]], { employees: "11–50" })));
const Mx = await load("../lib/read/matrix");
const kits = ["Sales", "Marketing", "Finance", "RevOps", "Operations"].flatMap((fn) => ["early", "growth", "scale", "unknown"].flatMap((stage) => ["open", "gone", "none", "unchecked", "in place", "fractional"].flatMap((leader) => ["rep", "leader", "none"].map((hiring) => { try { return Mx.strategy({ leader, hiring, stage, fn, noFounder: true }); } catch { return null; } })))).filter(Boolean);
check("no kit speaks of a founder once told there is none, and none reads broken", kits.length > 0 && !kits.some((k) => FOUNDER.test(JSON.stringify([k.words?.need, k.words?.offer, k.words?.ask])) || /undefined| {2}/.test(JSON.stringify(k.words ?? {}))), [kits.length, [...new Set(kits.filter((k) => FOUNDER.test(JSON.stringify([k.words?.need, k.words?.offer, k.words?.ask]))).map((k) => `${k.words.need} | ${k.words.offer} | ${k.words.ask}`))].slice(0, 6)]);
const OS = await load("../lib/outreachStory");
const seats = [{ fn: "Sales", industry: "SaaS", size: "11–50" }, { fn: "Marketing", industry: "SaaS", size: "201–500" }, { fn: "Sales", industry: "Retail", size: "11–50" }];
const facts = { industry: "SaaS", size: "11–50" };
const angle = Rd.angleOf({ cases: [], seats }, { fns: ["Sales"], tags: [] }, facts);
const ranked = OS.rankProof?.({ ...facts, revenue: null }, { cases: [], seats }, "Sales");
const nOf = (x: unknown) => JSON.stringify(x)?.match(/"n":(\d+)/)?.[1];
check("the page and the note count the same Sales seats: one", nOf(ranked) === "1" && !/2 fractional Sales/.test(JSON.stringify([angle, ranked])), [angle, ranked]);

console.log("\n6. What a posting says");
const C = await load("../lib/scan/collect");
const job = (description: string, x = {}) => C.screenJob({ title: "Fractional CFO", company: "Larkmere", url: "https://b.example.test/1", source: "board", fractionalBoard: true, description, ...x });
const rates: [string, string | null][] = [["Pay: $75/hour", "$75/hr"], ["You earn $75 an hour.", "$75/hr"], ["$75.00 per hour", "$75/hr"], ["$125 to $150/hour", "$125–$150/hr"], ["$125 - $150 per hour", "$125–$150/hr"], ["Our clients pay up to $300 per hour for this.", null], ["We save customers $90 an hour.", null], ["$50 an hour for phase one and $90 an hour after", null], ["Competitive pay", null]];
const rateGot = rates.map(([d]) => job(d).role?.rate ?? null);
check("the hourly rate as said, both ends of a range, and nothing where it is unclear", JSON.stringify(rateGot) === JSON.stringify(rates.map((r) => r[1])), rates.map((r, i) => [r[0], rateGot[i]]).filter((_, i) => rateGot[i] !== rates[i][1]));
const hours = ["10 to 20 hours per week", "16-23 hours/week", "Hours: to be determined", "15 hours per week"].map((d) => job(d).role?.hoursPerWeek ?? null);
check("a range or 'to be determined' is no single number; one number is kept", JSON.stringify(hours) === JSON.stringify([null, null, null, 15]), hours);
check("the instructor and the editing job don't come in at all", job("", { title: "Instructor of Record / School Director" }).skip === "seniority" && !!job("$20 to $40/hour", { title: "Fractional Account Manager" }).skip, [job("", { title: "Instructor of Record / School Director" }), job("$20 to $40/hour", { title: "Fractional Account Manager" })]);
const OK = await load("../lib/oppKind");
const kind = (text: string) => OK.classifyListing({ company: "Larkmere", title: "Fractional CFO", text, type: "Fractional" }).kind;
check("a posting for a client is not the poster's own opening", ["Our client, a publicly traded retail company, is seeking a Fractional CFO", "Our client is seeking a Fractional CFO"].every((t) => kind(t) === "via" && !OK.companyHiring(kind(t))));
check("  a company that writes of its clients still hires for itself", kind("You will work with our clients every day and report to our CEO.") === "direct" && kind("Present results to our clients.") === "direct");

console.log("\n7 and 8. Who they are");
const F = await load("../lib/firms");
yesNo("a company that hires its people out", (a) => !!F.firmReason({ name: "Larkmere", about: a }), ["Fractional CMO & leadership for consumer brands", "Marketing operators for hire to consumer brands"], ["We hired a new CMO this year.", "Crane operators for hire across Texas.", "A platform that helps sales teams sell.", "We rent equipment for hire."]);
const IM = await load("../lib/industryMap");
const ind = (cur: string, a: string) => IM.refineIndustry(cur, `Larkmere ${a}`);
check("a web agency is no SaaS company", ind("SaaS", "Larkmere is a full-service web agency in Ohio.") === "Advertising & Media Agencies");
check("software filed as services is software", ["Professional Services", "Corporate Learning & Training", "Consulting & Advisory"].every((c) => !!ind(c, "Larkmere is an employee onboarding software platform for large teams.")), ind("Professional Services", "Larkmere is an employee onboarding software platform for large teams."));
const keep: [string, string][] = [["SaaS", "Larkmere is a software platform for marketing agencies."], ["SaaS", "Larkmere is a client portal used by any digital agency."], ["Professional Services", "Larkmere is a management consulting firm that uses software."], ["Professional Services", "Larkmere is a custom software company for banks."], ["Consulting & Advisory", "Larkmere is a software development consultancy."], ["Health Care", "Larkmere is a software company for clinics' own use."], ["Professional Services", "Larkmere is a recruiting agency."], ["SaaS", "Larkmere is a travel agency platform."]];
check("everything less plain stays as it was filed", keep.every(([c, a]) => c === "Health Care" || ind(c, a) === null), keep.map(([c, a]) => [a, ind(c, a)]).filter((x) => x[1]));

console.log("\nThe record members read");
const t = await import("../lib/table");
const T = t.tableInternals as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const m = (await t.memberById("m1"))!;
const scanRole = (companyDomain: string, company: string, title: string, posted: string | null, x = {}) => ({ key: `${company}:${title}`, company, domain: companyDomain, title, function: "Sales", type: "Fractional", url: `https://jobs.example.test/${company}`, source: "Board", postedAt: posted, rate: null, hoursPerWeek: null, ...x });
const roles = [scanRole("live.test", "Larkmere", "Fractional VP Sales", iso(4), { hoursPerWeek: 15 }), scanRole("stale.test", "Oldgate", "Fractional VP Sales", iso(300)), scanRole("ever.test", "Evergate", "General Application", iso(4))];
await t.applyScan({ roles, sources: [{ source: "Board", fetched: 9, matched: 3 }] } as never, iso(1));
const { memberView } = await import("../lib/mcp/view");
let mv = await memberView(m);
const info = (id: string) => mv.byId.get(T.pubId(id))!;
const M = await import("../app/post/model");
const hiring = (id: string) => info(id).engs.some((e) => M.isHiringRole(e) || M.isDemandRole(e));
check("a role from last week is hiring now", hiring("c_live"), info("c_live").engs.map((e) => e.cells.role));
check("one posted 300 days ago is not, in the app or in the score", !hiring("c_stale") && info("c_stale").c.friendly.hiring?.length === 0 && info("c_stale").c.friendly.open === 0, info("c_stale").c.friendly);
check("  it stays in the list of roles", info("c_stale").engs.some((e) => M.isOpenRole(e)));
check("an open application is not hiring now", !hiring("c_ever"));
await t.applyScan({ roles: [{ ...roles[0], rate: "$150/hr", hoursPerWeek: null, hoursOpen: true }, roles[1], roles[2]], sources: [{ source: "Board", fetched: 9, matched: 3 }] } as never, iso(0));
mv = await memberView(m);
const cellOf = (id: string, f: string) => (info(id).engs[0].cells as Record<string, { s: string; v?: string }>)[f];
check("a rate the posting gives reaches a role already on file", cellOf("c_live", "rate")?.v === "$150/hr", cellOf("c_live", "rate"));
check("  and the middle of a range comes off it", cellOf("c_live", "hours")?.s !== "value", cellOf("c_live", "hours"));
const people = (id: string) => info(id).people.map((x) => (x.p.cells.name as { v?: string }).v);
check("the company's own name and a department is no CEO on the record", !people("c_typed").includes("Ravenholt Marketing"), people("c_typed"));
check("  the same shape a member typed stays", people("c_typed").includes("Ravenholt Sales"), people("c_typed"));
const st = LS.leaderStatus({ fn: "Sales", c: info("c_cco").c, now });
check("a chief commercial officer is one person with their own title, never 'CRO'", /Noor Haddad/.test(JSON.stringify(st)) && !/CRO/.test(JSON.stringify([st, info("c_cco").c.leads])), [st, info("c_cco").c.leads]);
const op = (id: string, k = 0) => (info(id).engs[k].cells.operator as { s: string; v?: string })?.v ?? null;
check("the fractional a team page names fills the one seat that said nobody", op("c_seat") === "Ines Marlow", info("c_seat").engs[0].cells.operator);
check("  not when two seats could be theirs", !op("c_two") && !op("c_two", 1));
check("  nor a plain CMO, who may be full-time", !op("c_full"), op("c_full"));
check("the web agency's record reads as an agency", (info("c_agency").c.cells.industry as { v?: string }).v === "Advertising & Media Agencies", info("c_agency").c.cells.industry);
const Tools = await load("../lib/mcp/tools");
check("a seat that ended 10 months ago is never 'none in the last two years'", !!Tools.seatLately?.(info("c_ended"), now));

const line = (await t.leadersTargets()).map((x) => [x.companyId, !!x.prev] as const);
check("a team page nobody has read yet goes before one an older reader read", line.some((x) => x[0] === "c_full") && line.findIndex((x) => x[1]) > line.findLastIndex((x) => !x[1]), line);

console.log(`\n${failed ? "FAILED" : "ok"} truth: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
