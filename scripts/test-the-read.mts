/**
 * Checks of the read (lib/read): who leads the member's function (four states), the open roles by name, the Need
 * tooltip, the strategy matrix (every row), the four labeled lines, the fit and the evidence agreeing, and the note that
 * follows the read. In process on made-up companies and a made-up member: no server, no network, no seed. Every person
 * and company here is fictional.
 *
 *   npx tsx scripts/test-the-read.mts      exits 1 on any failure
 *
 * The owner's case (Dec 16, 2026), on a made-up stand-in "Lumenfold": a SaaS company of 11 to 50 people, a Head of Sales
 * there under a year, its first Enterprise Account Executive posted yesterday and a Head of Channel Partnerships posted
 * too. The read says to approach the Head of Sales, and the need is a playbook, onboarding, enablement and a CRM ready
 * for the rep; the note goes to them, names the posting, and keeps one identity.
 */
import { leaderStatus, leaderIn, leaderWords, whoLeadsAsk, type LeaderIn } from "../lib/read/leaderStatus";
import { careersView, noteCareerRoles, postingCues, roleFnOf, leaderTitle, leaderTitleWords, type CareerRec, type CompanyCareers } from "../lib/read/careers";
import { RULES, strategy, stageOf, kitsFor, type MatrixIn } from "../lib/read/matrix";
import { readOf, readDraft, readWire, rolesOf, needTipOf, angleOf, readRoutesOf, type ReadIn, type Read, type ReadRoute } from "../lib/read/theRead";
import { gapWords, leaderOfRec } from "../lib/read/leaderStatus";
import { kindLabel, sigShown } from "../app/post/crystal/crystalModel";
import { readFileSync } from "node:fs";
import { storyNote, storyText, plainNote, companyStory, type StoryIn } from "../lib/outreachStory";
import { opportunity } from "../lib/opportunity";
import { practiceFit, fitCountWords } from "../lib/idealClient";
import { EM_DASH, AI_WORD } from "./copyRules.mts";
import type { CompanyRec, EngagementRec, PersonRec } from "../lib/tableTypes";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 1200)}`}`);
};

const NOW = Date.parse("2026-12-16T12:00:00Z");
const v = (x: string) => ({ s: "value", v: x }) as never;
let n = 0;
const person = (name: string, title: string, o: { source?: string; at?: string; rel?: string } = {}): PersonRec =>
  ({ id: `p${++n}`, engagementId: null, source: o.source ?? "Member", cells: { name: v(name), title: v(title), ...(o.rel ? { relationship: v(o.rel) } : {}) }, ...(o.at ? { site: { at: o.at } } : {}) }) as unknown as PersonRec;
const openSeat = (fn: string, role: string, posted: string, posting = "https://jobs.example.test/frac"): EngagementRec =>
  ({ id: `e${++n}`, source: "Demand scan", yours: false, verified: false, people: [], updatedAt: null, posted, opened: posted, closed: null, cells: { function: v(fn), role: v(role), status: v("Open role"), posting: v(posting) } }) as unknown as EngagementRec;
const careers = (roles: { title: string; day?: string; cues?: object; url?: string }[], at = "2026-12-16T06:00:00Z"): CompanyCareers =>
  careersView(noteCareerRoles(undefined, roles.map((r) => ({ title: r.title, url: r.url ?? `https://boards.example.test/${encodeURIComponent(r.title)}`, postedAt: r.day ?? null, description: r.cues ? JSON.stringify(r.cues) : "" })), at).rec, false)!;
// The cues as a posting's own words say them.
const words = { reportsHead: "You will report to our Head of Sales and own a territory.", toCeo: "Reporting to the CEO, you will be our first sales hire.", team: "Join our 6-person sales team." };
const withText = (roles: { title: string; day?: string; text?: string }[], at = "2026-12-16T06:00:00Z"): CompanyCareers =>
  careersView(noteCareerRoles(undefined, roles.map((r) => ({ title: r.title, url: `https://boards.example.test/${encodeURIComponent(r.title)}`, postedAt: r.day ?? null, description: r.text ?? "" })), at).rec, false)!;

type Co = ReadIn["c"];
const co = (o: { people?: PersonRec[]; engs?: EngagementRec[]; leads?: CompanyRec["leads"]; careers?: CompanyCareers | null; size?: string; industry?: string } = {}): Co => ({
  id: "c_x",
  cells: { employees: v(o.size ?? "11–50"), industry: v(o.industry ?? "SaaS") },
  people: o.people ?? [],
  engagements: o.engs ?? [],
  ...(o.leads ? { leads: o.leads } : {}),
  careers: o.careers ?? null,
});
const ME = {
  proof: {
    cases: [],
    seats: [
      { fn: "Enablement", industry: "SaaS", size: "11–50", revenue: null },
      { fn: "Sales", industry: "Fintech", size: "201–500", revenue: null },
    ],
  },
};
const read = (c: Co, o: Partial<ReadIn> = {}): Read => readOf({ c, name: "Lumenfold", fn: "Sales", me: ME, row: null, way: null, now: NOW, ...o })!;
const L = (r: Read, k: number) => r.lines[k].text;

/* ---------- the owner's case ---------- */
const owner = co({
  people: [person("Rowan Vale", "Co-founder & CEO"), person("Ivo Marsh", "Head of Sales")],
  leads: { checkedAt: "2026-12-10T00:00:00Z", readAt: "2026-12-10T00:00:00Z", teamAt: "2026-12-10T00:00:00Z", fns: [{ fn: "Sales", level: "Head", kind: "full-time", since: "2026-02", how: "team page" }] },
  careers: withText([
    { title: "Enterprise Account Executive", day: "2026-12-15", text: words.reportsHead },
    { title: "Head of Channel Partnerships", day: "2026-12-14" },
  ]),
});
const r0 = read(owner);
check("owner: leader state is has", r0.leader.state === "has", r0.leader);
check("owner: the leader is Ivo Marsh, Head of Sales, since Feb 2026", r0.leader.person?.name === "Ivo Marsh" && r0.leader.person?.title === "Head of Sales" && r0.leader.person?.since === "2026-02", r0.leader.person);
check("owner: matrix row leader-first-reps", r0.strategy.key === "leader-first-reps", r0.strategy);
check("owner: approach the Head of Sales", r0.approach.kind === "leader" && r0.approach.name === "Ivo Marsh", r0.approach);
check("owner: need names playbook, onboarding, enablement and CRM", /playbook/.test(L(r0, 1)) && /onboarding/.test(L(r0, 1)) && /enablement/.test(L(r0, 1)) && /CRM/.test(L(r0, 1)), L(r0, 1));
check("owner: situation says the leader, since when, under a year, and the first AE", L(r0, 0) === "Ivo Marsh, Head of Sales since Feb 2026 (under a year). Hiring their first Enterprise Account Executive.", L(r0, 0));
check("owner: who to approach line", L(r0, 2) === "Ivo Marsh, Head of Sales.", L(r0, 2));
check("owner: angle is the Enablement seat at a SaaS company this size", L(r0, 3) === "Your Enablement seat at a SaaS company this size.", L(r0, 3));
check("owner: headline names the company and states the fact", r0.head === "Lumenfold has a Head of Sales and is hiring its first Enterprise Account Executive.", r0.head);
check("owner: Need tooltip names the AE with its day and the partnerships role", r0.needTip === "Posted Enterprise Account Executive, Dec 15. Also hiring Head of Channel Partnerships.", r0.needTip);
check("owner: every line has a source and a confidence", r0.lines.every((l) => l.source.length > 3 && ["Confirmed", "Likely", "Not known"].includes(l.confidence)), r0.lines);
check("owner: the four labels in order", r0.lines.map((l) => l.label).join("|") === "Situation|Likely need|Who to approach|Your angle");
check("owner: the AE posting link is kept", r0.roles[0].url?.startsWith("https://boards.example.test/") === true, r0.roles[0]);

/* The note follows the read: to the Head of Sales, the named posting, one identity, one offer, one proof, a small ask. */
const baseStory = (c: Co, r: Read, to: { name: string | null; title: string | null }): StoryIn => ({
  company: { ...companyStory({ ...(c as CompanyRec), name: "Lumenfold", hidden: false } as CompanyRec, null, "Sales", NOW), read: readDraft(r, NOW) },
  me: { first: "Casey", name: "Casey Lin", as: "a fractional VP Sales", fn: "Sales", proof: ME.proof },
  to,
  mode: "talk",
  nowMs: NOW,
});
const s0 = storyNote(baseStory(owner, r0, { name: r0.approach.name, title: r0.approach.title }));
const note0 = s0.ok ? plainNote(s0.stories[0], { name: "Ivo Marsh", title: "Head of Sales" }, "Casey") : "";
console.log(`\n--- owner's note ---\n${note0}\n---\n`);
check("draft: addressed to the leader", note0.startsWith("Hi Ivo,"), note0);
check("draft: names the posting and its day", /Enterprise Account Executive role on Dec 15/.test(note0), note0);
check("draft: one identity (fractional VP Sales once, no second title)", (note0.match(/fractional VP Sales/g) ?? []).length === 1 && !/I'm a fractional (?!VP Sales)/.test(note0), note0);
check("draft: one offer matched to the need", /playbook, onboarding plan and CRM ready before a new rep starts/.test(note0), note0);
check("draft: the matching proof in one line", (note0.match(/I've worked with a SaaS company your size\./g) ?? []).length === 1 && !/\bseat\b/.test(note0), note0);
check("draft: a small ask", /20-minute call on the new rep's first 90 days/.test(note0), note0);
check("draft: under 110 words and no em dash", note0.split(/\s+/).length < 110 && !EM_DASH.test(note0), note0.split(/\s+/).length);
check("draft: every cite is a fact on file", s0.ok && s0.stories[0].lines.every((l) => l.cites.every((c) => c === "ask" || s0.facts.some((f) => f.id === c))), s0.ok && s0.stories[0].lines);
// Written to the CEO while the read names the Head of Sales: the ask is to be pointed to them.
const s0b = storyNote(baseStory(owner, r0, { name: "Rowan Vale", title: "Co-founder & CEO" }));
check("draft to the CEO: asks to be pointed to the Head of Sales", s0b.ok && /If Ivo owns this, would you point me to them\?/.test(s0b.stories[0].lines.map((l) => l.text).join(" ")), s0b.ok && s0b.stories[0].lines);

/* ---------- leader states ---------- */
const lst = (c: Co, fn = "Sales") => leaderStatus({ fn, c: c as LeaderIn["c"], now: NOW });
// has: a person on file with a leader's title.
check("has: from people on file", lst(co({ people: [person("Ada Quill", "VP Sales")] })).state === "has");
check("has: people source says people on file", lst(co({ people: [person("Ada Quill", "VP Sales")] })).source === "From people on file");
// has: the website's team page, no name.
const site = lst(co({ leads: { checkedAt: "2026-12-01T00:00:00Z", readAt: "2026-12-01T00:00:00Z", teamAt: "2026-12-01T00:00:00Z", fns: [{ fn: "Sales", level: "VP", kind: "full-time", since: "2024", how: "team page" }] } }));
check("has: from the team page, VP Sales since 2024, Confirmed", site.state === "has" && site.person?.title === "VP Sales" && site.person.name === null && site.confidence === "Confirmed" && /team page, read Dec 1/.test(site.source), site);
// has: an old read is Likely.
const stale = lst(co({ leads: { checkedAt: "2026-06-01T00:00:00Z", readAt: "2026-06-01T00:00:00Z", fns: [{ fn: "Sales", level: "VP", kind: "full-time", how: "team page" }] } }));
check("has: a read older than 90 days is Likely", stale.state === "has" && stale.confidence === "Likely", stale);
// has: members say so.
const mem = lst(co({ leads: { checkedAt: "", fns: [{ fn: "Sales", level: "C-level", kind: "full-time", how: "members", role: "CRO", confirmed: false }] } }));
check("has: one member says so, Likely, title CRO", mem.state === "has" && mem.person?.title === "CRO" && mem.confidence === "Likely" && mem.source === "A member says so", mem);
// has: a posting's own words ("report to our Head of Sales").
const viaPost = lst(co({ careers: withText([{ title: "Account Executive", day: "2026-12-10", text: words.reportsHead }]) }));
check("has: from a posting's words, the title only, Likely", viaPost.state === "has" && viaPost.person?.title === "Head of Sales" && viaPost.person.name === null && viaPost.confidence === "Likely" && /Account Executive posting/.test(viaPost.source), viaPost);
// hiring: a leader's seat posted, nobody found.
const hire = lst(co({ careers: withText([{ title: "VP of Sales", day: "2026-12-12" }]) }));
check("hiring: a VP of Sales posting", hire.state === "hiring" && hire.head === "Hiring a sales leader" && hire.line === "Posted VP of Sales, Dec 12", hire);
const hireFirst = lst(co({ leads: { checkedAt: "2026-12-05T00:00:00Z", readAt: "2026-12-05T00:00:00Z", teamAt: "2026-12-05T00:00:00Z", fns: [] }, careers: withText([{ title: "Head of Sales", day: "2026-12-12" }]) }));
check("hiring: with a team page that names nobody, their first", hireFirst.state === "hiring" && hireFirst.head === "Hiring their first sales leader", hireFirst);
const hireFrac = lst(co({ engs: [openSeat("Sales", "Fractional VP Sales", "2026-12-08")] }));
check("hiring: a fractional VP Sales seat on file is the leader's seat", hireFrac.state === "hiring" && /Fractional VP Sales/.test(hireFrac.line), hireFrac);
// none: only after a check ran.
const none = lst(co({ leads: { checkedAt: "2026-12-02T00:00:00Z", readAt: "2026-12-02T00:00:00Z", teamAt: "2026-12-02T00:00:00Z", fns: [] } }));
check("none: the team page read and named nobody, with its day", none.state === "none" && none.head === "No sales leader found" && none.line === "Not listed on their team page, read Dec 2" && none.checkedAt === "2026-12-02T00:00:00Z", none);
// One read of a team page listing nobody is "One read", never Confirmed (an absence can't be) and not Likely.
check("none: one read of the team page is One read, never Confirmed", none.confidence === "One read" && none.page?.words === "their team page" && none.source === "From their team page", none);
const noneCue = lst(co({ careers: withText([{ title: "Account Executive", day: "2026-12-10", text: words.toCeo }]) }));
check("none: a posting that reports to the CEO", noneCue.state === "none" && /reports to the CEO/.test(noneCue.line) && noneCue.confidence === "Likely", noneCue);
// unchecked: nothing ran that could tell.
const un = lst(co({ people: [person("Rowan Vale", "CEO")] }));
check("unchecked: nothing claimed", un.state === "unchecked" && un.head === "Not checked yet" && un.confidence === "Not known", un);
check("unchecked: a stale team page is not a check", lst(co({ leads: { checkedAt: "2026-05-01T00:00:00Z", readAt: "2026-05-01T00:00:00Z", teamAt: "2026-05-01T00:00:00Z", fns: [] } })).state === "unchecked");
check("unchecked: the ask is Who leads sales here?", whoLeadsAsk("Sales") === "Who leads sales here?" && whoLeadsAsk("Enablement") === "Who leads sales here?");
check("the checks are recorded with when they ran", none.checks.find((k) => k.what === "website")?.ran === true && none.checks.find((k) => k.what === "postings")?.ran === false, none.checks);
check("fractional leader on the team page counts as has, fractional", (() => {
  const f = lst(co({ leads: { checkedAt: "2026-12-01T00:00:00Z", readAt: "2026-12-01T00:00:00Z", fns: [{ fn: "Sales", level: "VP", kind: "fractional", how: "team page" }] } }));
  return f.state === "has" && !!f.person?.fractional;
})());
check("leaderWords never says hire listed", ![site, hire, none, un].some((s) => /hire listed/.test(leaderWords(s))), [site, hire, none, un].map(leaderWords));
check("an Enablement member reads the Sales leader", lst(co({ people: [person("Ada Quill", "VP Sales")] }), "Enablement").state === "has");
check("titles: Head of Channel Partnerships is not a sales leader", !leaderIn("Head of Channel Partnerships", "Sales").ok && roleFnOf("Head of Channel Partnerships") === "Partnerships");
check("titles: CRO and Chief Revenue Officer lead sales", leaderIn("CRO", "Sales").ok && leaderIn("Chief Revenue Officer", "Sales").ok);
check("titles: Sales Manager is not a leader", !leaderTitle("Sales Manager") && leaderTitle("Director of Sales"));
check("titles: leader words", leaderTitleWords("our VP of Sales") === "VP Sales" && leaderTitleWords("head of sales") === "Head of Sales" && leaderTitleWords("chief revenue officer") === "CRO");

/* ---------- the posting's words ---------- */
check("cues: reports to the Head of Sales", postingCues(words.reportsHead).reportsTo === "Head of Sales", postingCues(words.reportsHead));
check("cues: reports to the CEO and first hire", postingCues(words.toCeo).founder === 1 && postingCues(words.toCeo).first === 1, postingCues(words.toCeo));
check("cues: a 6-person team", postingCues(words.team).team === 6);
check("cues: nothing in plain text", Object.keys(postingCues("A great place to work.")).length === 0);
const rec1 = noteCareerRoles(undefined, [{ title: "Account Executive", url: "https://b.example.test/1", postedAt: "2026-12-01" }], "2026-12-02T00:00:00Z");
const rec2 = noteCareerRoles(rec1.rec, [{ title: "Account Executive", url: "https://b.example.test/1", postedAt: "2026-12-01" }, { title: "SDR", url: "https://b.example.test/2" }], "2026-12-09T00:00:00Z");
check("careers: the first read is the baseline, a role new since is added", rec1.added.length === 0 && rec2.added.length === 1 && rec2.added[0].t === "SDR" && rec2.rec.roles.find((r) => r.t === "Account Executive")?.s === "2026-12-02", rec2);
const locked = careersView(rec2.rec as CareerRec, true, "Lumenfold")!;
check("careers: a locked company's links stay locked, titles stay", locked.roles.every((r) => r.url === "locked") && locked.roles.some((r) => r.title === "Account Executive"));
check("careers: a locked company's name is taken out of a title", careersView(noteCareerRoles(undefined, [{ title: "Lumenfold Account Executive", url: "https://b.example.test/3" }], "2026-12-02T00:00:00Z").rec, true, "Lumenfold")!.roles[0].title === "Account Executive");

/* ---------- the matrix: every row ---------- */
const M = (x: Partial<MatrixIn>) => strategy({ leader: "has", hiring: "none", stage: "early", fn: "Sales", ...x });
const cases: [string, Partial<MatrixIn>, string][] = [
  ["fractional-posted", { hiring: "fractional" }, "leader"],
  ["check-first", { leader: "unchecked", hiring: "first" }, "check"],
  ["fractional-in-seat", { fractionalLeader: true, hiring: "team" }, "founder"],
  ["leader-first-reps", { hiring: "first" }, "leader"],
  ["leader-growing-team", { hiring: "team", stage: "growth" }, "leader"],
  ["leader-small-team", { hiring: "team", stage: "early" }, "leader"],
  ["leader-seat-reposted", { hiring: "leader" }, "founder"],
  ["leader-in-seat", { hiring: "none" }, "leader"],
  ["hiring-leader-and-team", { leader: "hiring", hiring: "first" }, "founder"],
  ["hiring-leader-early", { leader: "hiring", hiring: "leader", stage: "early" }, "founder"],
  ["hiring-leader-at-scale", { leader: "hiring", hiring: "leader", stage: "scale" }, "founder"],
  ["no-leader-first-reps", { leader: "none", hiring: "first" }, "founder"],
  ["no-leader-team", { leader: "none", hiring: "team" }, "founder"],
  ["founder-led", { leader: "none", hiring: "none", stage: "early" }, "founder"],
  ["no-leader-at-scale", { leader: "none", hiring: "none", stage: "scale" }, "founder"],
];
for (const [key, x, approach] of cases) {
  const m = M(x);
  check(`matrix: ${key}`, m.key === key && m.approach === approach, { got: m.key, approach: m.approach });
}
check("matrix: every rule has a case", RULES.every((r) => cases.some((c) => c[0] === r.key)), RULES.map((r) => r.key));
check("matrix: fractional posted with no leader goes to the founder", M({ leader: "none", hiring: "fractional" }).approach === "founder");
check("matrix: no leader + first AE is a fractional sales leader to build it", /fractional sales leader to build/.test(M({ leader: "none", hiring: "first" }).words.need));
check("matrix: leader unknown says check who leads sales first", M({ leader: "unchecked" }).words.need === "Check who leads sales first");
check("matrix: every kit for every function has words, no em dash, no AI word", ["Sales", "Marketing", "RevOps", "Customer Success", "Finance", "Partnerships", "Enablement"].every((fn) => Object.values(kitsFor(fn)).every((k) => k.need && k.offer && k.ask && !EM_DASH.test(k.need + k.offer + k.ask) && !AI_WORD.test(k.need + k.offer + k.ask))));
check("matrix: stage from employees", stageOf("11–50") === "early" && stageOf("51–200") === "growth" && stageOf("1,001+") === "scale" && stageOf(null) === "unknown");

/* ---------- the read in each branch ---------- */
const rNoLead = read(co({ people: [person("Rowan Vale", "Founder & CEO")], careers: withText([{ title: "Account Executive", day: "2026-12-10", text: words.toCeo }]) }));
check("read: no leader + first AE -> founder, fractional sales leader", rNoLead.strategy.key === "no-leader-first-reps" && rNoLead.approach.kind === "founder" && rNoLead.approach.name === "Rowan Vale" && /fractional sales leader/.test(L(rNoLead, 1)), [rNoLead.strategy.key, rNoLead.lines]);
const rCheck = read(co({ people: [person("Rowan Vale", "CEO")], careers: withText([{ title: "Account Executive", day: "2026-12-10" }]) }));
check("read: leader unknown -> check first, Until then the CEO", rCheck.strategy.key === "check-first" && L(rCheck, 2) === "Check who leads sales first. Until then, Rowan Vale, CEO." && rCheck.lines[1].confidence === "Not known", rCheck.lines);
check("read: check-first headline names the posting and the open question", rCheck.head === "Lumenfold is hiring its first Account Executive.", rCheck.head);
const rFrac = read(co({ engs: [openSeat("Sales", "Fractional VP Sales", "2026-12-08")] }));
check("read: a fractional VP Sales posted -> fractional-posted", rFrac.strategy.key === "fractional-posted" && /Posted a Fractional VP Sales role Dec 8/.test(L(rFrac, 0)), [rFrac.strategy.key, L(rFrac, 0)]);
const rTeam = read(co({ size: "51–200", people: [person("Ada Quill", "VP Sales")], careers: withText([{ title: "Account Executive", day: "2026-12-10", text: words.team }, { title: "SDR", day: "2026-12-09" }]) }));
check("read: leader + team growing at 51 to 200 -> scale", rTeam.strategy.key === "leader-growing-team" && L(rTeam, 0).includes("Hiring 2 sales roles"), [rTeam.strategy.key, L(rTeam, 0)]);
const rNoneLed = read(co({ leads: { checkedAt: "2026-12-02T00:00:00Z", readAt: "2026-12-02T00:00:00Z", teamAt: "2026-12-02T00:00:00Z", fns: [] } }));
check("read: none + nothing hiring at 11 to 50 -> founder-led, no founder on file", rNoneLed.strategy.key === "founder-led" && L(rNoneLed, 2) === "The founder or CEO (not on file yet).", [rNoneLed.strategy.key, L(rNoneLed, 2)]);
const rLock = readOf({ c: { ...owner, hidden: true }, name: null, fn: "Sales", me: ME, now: NOW })!;
check("read: a locked company is This company", rLock.head.startsWith("This company "), rLock.head);
check("read: no function, no read", readOf({ c: owner, name: "Lumenfold", fn: "Other", me: ME, now: NOW }) === null);
check("read: no proof -> the angle says so", read(owner, { me: { proof: null } }).lines[3].confidence === "Not known");
const warm = read(owner, { way: { kind: "intro", name: "Jun Park", target: "Ivo Marsh", warm: true, knows: true } });
check("read: without evidence that they know each other, nobody can introduce", L(read(owner, { way: { kind: "intro", name: "Jun Park", target: "Ivo Marsh", warm: true } }), 2) === "Ivo Marsh, Head of Sales. Jun Park may know who to talk to there.");
check("read: the warm path rides on who to approach", L(warm, 2) === "Ivo Marsh, Head of Sales. Jun Park can introduce you.", L(warm, 2));

/* ---------- the Need tooltip ---------- */
check("tooltip: one role", needTipOf(rolesOf(co({ careers: withText([{ title: "SDR", day: "2026-12-01" }]) }), "Sales"), null, NOW) === "Posted SDR, Dec 1.");
check("tooltip: with no titles, Crystal Ball's signal and its day", needTipOf([], { kinds: ["sales-build"], lines: ["Posted its first full-time sales roles"], sigs: [{ kind: "sales-build", line: "Posted its first full-time sales roles · why", at: "2026-12-15" }] }, NOW) === "Posted its first full-time sales roles, Dec 15.");
check("tooltip: many roles say how many more", /and 2 more\.$/.test(needTipOf(rolesOf(co({ careers: withText(["A", "B", "C", "D", "E"].map((t, k) => ({ title: `Account Executive ${t}`, day: `2026-12-0${k + 1}` }))) }), "Sales"), null, NOW) ?? ""));
const sbRead = read(co({ people: [person("Ivo Marsh", "Head of Sales")] }), { row: { kinds: ["sales-build"], lines: ["Posted its first full-time sales roles"], sigs: [{ kind: "sales-build", line: "Posted its first full-time sales roles", at: "2026-12-15" }] } });
check("read: Crystal Ball's first sales roles with a leader -> leader-first-reps", sbRead.strategy.key === "leader-first-reps" && /Posted their first full-time sales roles Dec 15/.test(L(sbRead, 0)), [sbRead.strategy.key, L(sbRead, 0)]);
const sbDraft = storyNote(baseStory(co({ people: [person("Ivo Marsh", "Head of Sales")] }), sbRead, { name: "Ivo Marsh", title: "Head of Sales" }));
check("draft: with no titles it opens with the first sales roles", sbDraft.ok && /^I saw you're hiring your first full-time sales roles\./.test(sbDraft.stories[0].lines[0].text), sbDraft.ok && sbDraft.stories[0].lines[0]);
const sbOld = read(co({ people: [person("Ivo Marsh", "Head of Sales")] }), { row: { kinds: ["sales-build"], lines: ["Posted its first full-time sales roles"], sigs: [{ kind: "sales-build", line: "Posted its first full-time sales roles", at: "2026-06-15" }] } });
const sbOldNote = storyNote(baseStory(co({ people: [person("Ivo Marsh", "Head of Sales")] }), sbOld, { name: "Ivo Marsh", title: "Head of Sales" }));
check("draft: first sales roles from half a year ago are no reason to write now", sbOldNote.ok && !/hiring your first/.test(storyText(sbOldNote.stories[0])), sbOldNote.ok && storyText(sbOldNote.stories[0]));

/* ---------- fit and evidence agree ---------- */
const icp = { industries: ["SaaS"], employees: ["11–50"], revenue: ["$1M–$5M"], countries: ["United States"] };
const facts = { industries: ["SaaS"], employees: ["11–50"] };
const p = practiceFit(icp as never, facts);
const count = fitCountWords({ matched: p.matched, known: p.known ? 1 : 0, asked: p.asked });
const opp = opportunity({ c: { id: "c_x", cells: {}, engagements: [] }, facts, row: null, way: { kind: "none" }, me: { function: "Sales", icp: icp as never, proof: ME.proof }, name: "Lumenfold", now: NOW });
const fitWhy = opp.parts.find((x) => x.key === "fit")!.reason;
check("fit and evidence: the Fit part says the same count as the fit ring", fitWhy.startsWith(count), { count, fitWhy });

/* ---------- the connector's wire ---------- */
const w = readWire(r0);
check("wire: leader_status and the read's four lines", w.leader_status.state === "has" && w.read.lines.length === 4 && w.read.open_roles.length === 2, w);
check("wire: never names a professional network as a source", !/linkedin/i.test(JSON.stringify(w)) && !/linkedin/i.test(JSON.stringify([rNoLead, rCheck, rFrac, rTeam].map(readWire))));

/* ---------- copy ---------- */
const all = [r0, rNoLead, rCheck, rFrac, rTeam, rNoneLed, rLock, sbRead].flatMap((r) => [r.head, r.needTip ?? "", ...r.lines.flatMap((l) => [l.text, l.source])]);
check("copy: no em dash", !all.some((t) => EM_DASH.test(t)), all.filter((t) => EM_DASH.test(t)));
check("copy: no AI word", !all.some((t) => AI_WORD.test(t)));
check("copy: no line opens with a bare It or This without a name", !all.some((t) => /^(?:It|This)\s(?!company)/.test(t)), all.filter((t) => /^(?:It|This)\s(?!company)/.test(t)));
check("copy: never hire listed", !all.some((t) => /hire listed/i.test(t)));
check("angle: an Enablement seat beats a Sales seat for a build need", angleOf(ME.proof, kitsFor("Sales").build, { industry: "SaaS", size: "11–50" })?.id === "p:seats:Enablement");

/* ---------- the read and the old trigger note ---------- */
const rated = read(co({ engs: [openSeat("Sales", "Fractional VP Sales ($9k/mo)", "2026-12-12")] }));
check("roles: a rate never rides along in a role's title", rated.roles.every((x) => !/\$|\/mo/.test(x.title)) && !/\$/.test(JSON.stringify(rated.lines)), rated.roles.map((x) => x.title));
check("draft: a fractional seat's own posting keeps the trigger note (the read does not take it)", !readDraft(rated, NOW).takes);
check("draft: a full-time posting from their careers page takes the note", readDraft(r0, NOW).takes);
check("draft: first full-time roles with a leader take the note", readDraft(sbRead, NOW).takes);
const hid = readWire(read(co({ careers: careers([{ title: "Account Executive", day: "2026-12-10" }]) }), { name: null }));
check("wire: a locked company's read never names it", !/Lumenfold/.test(JSON.stringify(hid)) && /This company/.test(hid.read.headline), hid.read.headline);


/* ---------- one person, one story: the read and the Warm path (gap 1) ---------- */
// Routes as lib/paths draws them (RouteView), reduced by readRoutesOf: made-up people only.
type RV = Parameters<typeof readRoutesOf>[0] extends readonly (infer X)[] | null | undefined ? X : never;
const node = (role: "you" | "person" | "target", label: string, sub: string | null = null, o: { locked?: boolean; company?: boolean } = {}) => ({ role, label, sub, initials: "XX", ...o });
const route = (id: string, nodes: ReturnType<typeof node>[], o: { decides?: boolean; src?: string; none?: boolean } = {}): RV =>
  ({ id, nodes, between: nodes.length - 2, decides: o.decides ?? false, src: (o.src ?? "linkedin") as never, type: (o.src === "direct" ? "Direct outreach" : "Direct connection") as never, links: [{ none: !!o.none }, { knows: nodes.length === 3 }] as never }) as RV;
const you = node("you", "You");
const rowanKnown = route("r_rowan", [you, node("target", "Rowan Vale", "Co-founder & CEO · decides")], { decides: true });
const ivoVia = route("r_ivo", [you, node("person", "Jun Park", "Peer on Merlin"), node("target", "Ivo Marsh", "Head of Sales · decides")], { decides: true });
const ivoKnown = route("r_ivo_k", [you, node("target", "Ivo Marsh", "Head of Sales · decides")], { decides: true });
const rowanCold = route("r_rowan_c", [you, node("target", "Rowan Vale", "Co-founder & CEO · decides")], { decides: true, src: "direct", none: true });
const rr = (routes: RV[]) => readRoutesOf(routes);
check("routes: reduced to who each ends at, who stands between, and cold", JSON.stringify(rr([ivoVia, rowanCold])) === JSON.stringify([
  { id: "r_ivo", to: "Ivo Marsh", toTitle: "Head of Sales", decides: true, via: ["Jun"], cold: false, catchUp: false, past: false, met: false, knows: true },
  { id: "r_rowan_c", to: "Rowan Vale", toTitle: "Co-founder & CEO", decides: true, via: [], cold: true, catchUp: false, past: false, met: false, knows: false },
] satisfies ReadRoute[]), rr([ivoVia, rowanCold]));
// The owner's bug: "Write to Rowan" beside "Write to Ivo". The warm path to Rowan is now the way to Ivo.
const g1 = read(owner, { routes: rr([rowanKnown]) });
check("gap 1: the read keeps Ivo (the Head of Sales) and the warm path is an intro to Ivo via Rowan", g1.approach.name === "Ivo Marsh" && g1.path?.kind === "through" && g1.path.to === "Ivo" && g1.path.via === "Rowan" && g1.path.routeId === "r_rowan", g1.path);
check("gap 1: the Warm path words name Ivo, never Rowan alone", g1.path?.head === "An intro to Ivo" && g1.path.act === "Ask Rowan", g1.path);
check("gap 1: Who to approach says the same way in", L(g1, 2) === "Ivo Marsh, Head of Sales. You know Rowan there.", L(g1, 2));
const g2 = read(owner, { routes: rr([rowanKnown, ivoVia]) });
check("gap 1: a route that ends at Ivo shows first, through Jun", g2.path?.kind === "intro" && g2.path.routeId === "r_ivo" && g2.path.head === "1 introduction to Ivo" && g2.path.act === "Ask Jun" && L(g2, 2) === "Ivo Marsh, Head of Sales. Jun can introduce you.", [g2.path, L(g2, 2)]);
const g3 = read(owner, { routes: rr([rowanKnown, ivoKnown]) });
check("gap 1: the member knows Ivo", g3.path?.kind === "know" && g3.path.head === "You know Ivo" && g3.path.act === "Write to Ivo" && L(g3, 2) === "Ivo Marsh, Head of Sales. You know them.", [g3.path, L(g3, 2)]);
const g4 = read(owner, { routes: rr([rowanCold]) });
check("gap 1: only a cold note to Rowan on file: the page writes to Ivo directly, Rowan is not named", g4.path?.kind === "cold" && g4.path.head === "Write to Ivo directly" && !/Rowan/.test(L(g4, 2)), [g4.path, L(g4, 2)]);
// The read can only point at the founder (no leader in place), and the member knows who decides: the read says so.
const mara = route("r_mara", [you, node("target", "Mara Holt", "CFO · decides")], { decides: true });
const g5 = read(co({ people: [person("Rowan Vale", "Founder & CEO"), person("Mara Holt", "CFO")], careers: withText([{ title: "Account Executive", day: "2026-12-10", text: words.toCeo }]) }), { routes: rr([mara]) });
check("gap 1: a decider the member knows beats the founder by default, and the read says so", g5.approach.name === "Mara Holt" && L(g5, 2) === "Mara Holt, CFO, who decides there. You know them." && g5.path?.kind === "know" && !!g5.approach.personId, [g5.approach, L(g5, 2)]);
const g6 = read(co({ people: [person("Rowan Vale", "CEO")], careers: withText([{ title: "Account Executive", day: "2026-12-10" }]) }), { routes: rr([mara]) });
check("gap 1: check first, until then the decider the member knows", g6.approach.kind === "check" && L(g6, 2) === "Check who leads sales first. Until then, Mara Holt, CFO, who decides there. You know them.", L(g6, 2));
// A leader in place is never swapped for someone else: the warm path is said as the way to them.
check("gap 1: a named leader is never swapped for a decider the member knows", read(owner, { routes: rr([mara]) }).approach.name === "Ivo Marsh" && read(owner, { routes: rr([mara]) }).path?.head === "An intro to Ivo" && read(owner, { routes: rr([mara]) }).path?.act === "Ask Mara");
// One person on the page: every name the Warm path and Who to approach say is the read's person or who they go through.
for (const [k, r] of [g1, g2, g3, g4, g5, g6].entries()) {
  const names = new Set([r.approach.name?.split(" ")[0], r.path?.via].filter(Boolean));
  const said = [r.path?.head, r.path?.act, L(r, 2)].join(" ");
  const others = ["Rowan", "Ivo", "Jun", "Mara"].filter((x) => said.includes(x) && !names.has(x));
  check(`gap 1: one story (case ${k + 1}) names only the read's person and the way to them`, !others.length, { said, others });
  if (r.path) check(`gap 1: the Warm path button is 2 to 4 words (case ${k + 1})`, r.path.act.split(/\s+/).length >= 2 && r.path.act.split(/\s+/).length <= 4, r.path.act);
}
check("gap 1: the note goes to the read's person (toName)", readDraft(g1, NOW).toName === "Ivo Marsh" && readDraft(g5, NOW).toName === "Mara Holt");
check("gap 1: no routes given, the read is as before (no path)", r0.path === null);
{
  const co0 = readFileSync(new URL("../app/post/ui3/Company.tsx", import.meta.url), "utf8");

  const rec1 = readFileSync(new URL("../lib/company/record.ts", import.meta.url), "utf8");
  check("gap 1: the company page names one person, the company record's, everywhere (owner, Dec 22, 2026)", /useCompanyRecord\(id/.test(co0) && !/readOf\(/.test(co0) && /export function wayInTo/.test(rec1));
  check("gap 1: the way in is said once, by the top card", !/data-way-go|rpath/.test(co0));
  check("gap 1: the people list reads the same record's way in", /way: record\?\.wayIn/.test(readFileSync(new URL("../app/post/ui3/company/People.tsx", import.meta.url), "utf8")));

}

/* ---------- Crystal Ball's leadership gap follows the read (gap 3) ---------- */
const unSt = leaderOfRec(co({ people: [person("Rowan Vale", "CEO")] }) as never, "Sales", NOW);
const noneSt = leaderOfRec(co({ leads: { checkedAt: "2026-12-02T00:00:00Z", readAt: "2026-12-02T00:00:00Z", teamAt: "2026-12-02T00:00:00Z", fns: [] } }) as never, "Sales", NOW);
const hasSt = leaderOfRec(owner as never, "Sales", NOW);
check("gap 3: states for the checks", unSt?.state === "unchecked" && noneSt?.state === "none" && hasSt?.state === "has", [unSt?.state, noneSt?.state, hasSt?.state]);
check("gap 3: nothing checked: never claims no leader, says not checked yet, with the one-tap ask", gapWords(unSt, "Sales").title === "Who leads sales is not checked yet" && gapWords(unSt, "Sales").ask && !/\bno\b/i.test(gapWords(unSt, "Sales").title));
check("gap 3: no record at all is not checked either", gapWords(null, "Sales").title === "Who leads sales is not checked yet" && kindLabel("gap", "Sales") === "Not checked yet" && kindLabel("gap", "Sales", null) === "Not checked yet");
check("gap 3: after a real check that found nobody: No sales leader found", gapWords(noneSt, "Sales").title === "No sales leader found" && kindLabel("gap", "Sales", noneSt) === "No leader found" && !gapWords(noneSt, "Sales").ask);
check("gap 3: a leader on file: the read's words, never a gap", gapWords(hasSt, "Sales").title === "Has a sales leader" && sigShown({ kind: "gap", line: "Lists no Sales leader on its team page" }, "Sales", hasSt) === hasSt!.line);
check("gap 3: the signal's own line stays only after a real check", sigShown({ kind: "gap", line: "Lists no Sales leader on its team page" }, "Sales", noneSt) === "Lists no Sales leader on its team page" && !/Lists no/.test(sigShown({ kind: "gap", line: "Lists no Sales leader on its team page" }, "Sales", unSt)));
check("gap 3: other signals are untouched", sigShown({ kind: "role", line: "New open role" }, "Sales", unSt) === "New open role" && kindLabel("role", "Sales") === "Role posted");
{
  const home = readFileSync(new URL("../app/post/ui3/Home.tsx", import.meta.url), "utf8");
  const cry = readFileSync(new URL("../app/post/ui3/Crystal.tsx", import.meta.url), "utf8");
  const appSrc = ["Home.tsx", "Crystal.tsx", "Company.tsx", "Lookalikes.tsx", "Targets.tsx", "Network.tsx"].map((f) => readFileSync(new URL(`../app/post/ui3/${f}`, import.meta.url), "utf8")).join("\n") + readFileSync(new URL("../app/post/crystal/crystalModel.ts", import.meta.url), "utf8");
  check("gap 3: no \"leader listed\" claim left in Crystal Ball's titles", !/leader listed/.test(appSrc));
  check("gap 3: the card's title and chips read the leader status", /gapWords\(lead \?\? null, fn\)\.title/.test(home) && /oppTitle\(row, fn, lead\)/.test(cry) && /kindLabel\(g\.kind, fn, lead\)/.test(cry) && /whoLeadsAsk\(fn\)/.test(cry));
  const words3 = [unSt, noneSt, hasSt, null].flatMap((x) => Object.values(gapWords(x, "Sales")).filter((y): y is string => typeof y === "string"));
  check("gap 3: copy: no em dash, no AI word, never a professional network", !words3.some((t) => EM_DASH.test(t) || AI_WORD.test(t) || /linkedin/i.test(t)), words3);
}

console.log(`\n${failures ? "FAIL" : "PASS"} the-read: ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
