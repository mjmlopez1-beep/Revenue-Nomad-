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
import { readOf, readDraft, readWire, rolesOf, needTipOf, angleOf, type ReadIn, type Read } from "../lib/read/theRead";
import { storyNote, plainNote, companyStory, type StoryIn } from "../lib/outreachStory";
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
check("draft: the matching proof in one line", (note0.match(/I held/g) ?? []).length === 1 && /Enablement seat/.test(note0), note0);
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
check("none: the team page read and named nobody, with its day", none.state === "none" && none.head === "No sales leader found" && none.line === "Checked their team page Dec 2" && none.checkedAt === "2026-12-02T00:00:00Z", none);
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
const warm = read(owner, { way: { kind: "intro", name: "Jun Park", target: "Ivo Marsh", warm: true } });
check("read: the warm path rides on who to approach", L(warm, 2) === "Ivo Marsh, Head of Sales. Jun Park can introduce you.", L(warm, 2));

/* ---------- the Need tooltip ---------- */
check("tooltip: one role", needTipOf(rolesOf(co({ careers: withText([{ title: "SDR", day: "2026-12-01" }]) }), "Sales"), null, NOW) === "Posted SDR, Dec 1.");
check("tooltip: with no titles, Crystal Ball's signal and its day", needTipOf([], { kinds: ["sales-build"], lines: ["Posted its first full-time sales roles"], sigs: [{ kind: "sales-build", line: "Posted its first full-time sales roles · why", at: "2026-12-15" }] }, NOW) === "Posted its first full-time sales roles, Dec 15.");
check("tooltip: many roles say how many more", /and 2 more\.$/.test(needTipOf(rolesOf(co({ careers: withText(["A", "B", "C", "D", "E"].map((t, k) => ({ title: `Account Executive ${t}`, day: `2026-12-0${k + 1}` }))) }), "Sales"), null, NOW) ?? ""));
const sbRead = read(co({ people: [person("Ivo Marsh", "Head of Sales")] }), { row: { kinds: ["sales-build"], lines: ["Posted its first full-time sales roles"], sigs: [{ kind: "sales-build", line: "Posted its first full-time sales roles", at: "2026-12-15" }] } });
check("read: Crystal Ball's first sales roles with a leader -> leader-first-reps", sbRead.strategy.key === "leader-first-reps" && /Posted their first full-time sales roles Dec 15/.test(L(sbRead, 0)), [sbRead.strategy.key, L(sbRead, 0)]);
const sbDraft = storyNote(baseStory(co({ people: [person("Ivo Marsh", "Head of Sales")] }), sbRead, { name: "Ivo Marsh", title: "Head of Sales" }));
check("draft: with no titles it opens with the first sales roles", sbDraft.ok && /^I saw you're hiring your first full-time sales roles\./.test(sbDraft.stories[0].lines[0].text), sbDraft.ok && sbDraft.stories[0].lines[0]);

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

console.log(`\n${failures ? "FAIL" : "PASS"} the-read: ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
