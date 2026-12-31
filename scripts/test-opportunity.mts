/**
 * Checks of opportunity evidence (lib/opportunity.ts, F2). In process on made-up companies and a made-up member: no
 * server, no network, no seed.
 *
 *   npx tsx scripts/test-opportunity.mts      exits 1 on any failure
 *
 * Covered: each of the five parts at Strong, Some and None with its reason; "Strong on N of 5" and the weaker parts;
 * the order (hiring now first, then Strong count, then Timing, then Way in; a skip always last); the three kinds of fact with sources and steps; skip advice (a
 * full-time leader, a seat still held, over the revenue ceiling, the member's own client now or in the last 12 months);
 * the next step by way in; a move's way in read from the same record the drafted note reads; the stress-test cases
 * (made-up stand-ins named Alterion, Accruity, SWARM and Inspire); and the copy rules on every string.
 */
import { opportunity, oppRank, nextOf, wayOfMove, seatState, overCeiling, SKIP_TAB, SKIP_WATCH, OPP_HOW, OPP_ASKS, type OppIn, type OppWay, type Opportunity } from "../lib/opportunity";
import type { EngagementRec } from "../lib/tableTypes";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};

const NOW = Date.parse("2026-12-15T12:00:00Z");
const v = (x: string) => ({ s: "value", v: x }) as never;
let n = 0;
const seat = (o: { fn: string; status: string; end?: string; start?: string; op?: string | "locked"; yours?: boolean; role?: string; posted?: string; source?: string }): EngagementRec =>
  ({
    id: `e${++n}`,
    source: o.source ?? "Member",
    yours: !!o.yours,
    ...(o.posted ? { posted: o.posted, opened: o.posted } : {}),
    cells: {
      function: v(o.fn),
      status: v(o.status),
      ...(o.role ? { role: v(o.role) } : {}),
      ...(o.end ? { end: v(o.end) } : {}),
      ...(o.start ? { start: v(o.start) } : {}),
      ...(o.op ? { operator: o.op === "locked" ? { s: "locked" } : v(o.op) } : {}),
    },
  }) as unknown as EngagementRec;

const ME: OppIn["me"] = {
  function: "Sales",
  icp: { industries: ["Healthcare"], employees: ["51–200"], revenue: ["$5M–$20M"], countries: [] },
  proof: { cases: [], seats: [{ fn: "Sales", industry: "Healthcare", size: "51–200", revenue: "$5M–$20M" }] },
  clients: [],
};
const FACTS = { industries: ["Healthcare"], employees: ["51–200"], revenue: ["$5M–$20M"] };
const SAM: OppWay = { kind: "know", name: "Sam Okafor", title: "COO", decides: true, warm: true, met: true, history: "You last met on Nov 3." };
const base = (o: Partial<OppIn> & { engs?: EngagementRec[]; leads?: unknown } = {}): OppIn => ({
  c: { id: "c_north", cells: {}, engagements: o.engs ?? [], ...(o.leads ? { leads: o.leads as never } : {}) },
  facts: FACTS,
  row: null,
  way: { kind: "none" },
  me: ME,
  name: "Northwind Clinics",
  now: NOW,
  ...o,
});
const lv = (o: Opportunity) => Object.fromEntries(o.parts.map((p) => [p.key, p.level]));
const why = (o: Opportunity, k: string) => o.parts.find((p) => p.key === k)!.reason;
const role = (posted: string) => seat({ fn: "Sales", status: "Open role", role: "Fractional VP Sales", posted, source: "Demand scan" });

/* ---------- five Strong ---------- */
const five = opportunity(base({ engs: [role("2026-12-01")], way: SAM, row: { kinds: ["role"], sigs: [{ kind: "role", line: "An open Sales role", at: "2026-12-01" }], band: "High" } }));
check("five Strong: every part is Strong", five.parts.every((p) => p.level === "Strong"), lv(five));
check('five Strong: "Strong on 5 of 5" and no weaker line', five.summary === "Strong on 5 of 5" && five.weaker === null, [five.summary, five.weaker]);
check("the parts come in the one order with their labels", five.parts.map((p) => p.label).join("|") === "Fit|Need|Timing|Way in|Why you");
check("Fit, Strong: the reason names the facts", why(five, "fit") === "3 of 3 parts match. Healthcare, 51–200 people. Inside every limit you set.", why(five, "fit"));
check("Need, Strong: the open role by its title", why(five, "need") === "An open Fractional VP Sales role is posted.", why(five, "need"));
check("Timing, Strong: 30 days or newer, said in weeks", why(five, "timing") === "The role was posted 2 weeks ago.", why(five, "timing"));
check("Way in, Strong: a warm tie to who decides", why(five, "way") === "You know Sam Okafor, COO, who decides.", why(five, "way"));
check("Why you, Strong: function, industry and size", why(five, "why") === "You held a Sales seat in Healthcare at this size.", why(five, "why"));
check("no skip advice on an open company", five.skip === null);
check("Confirmed: the posting with its source and day", five.confirmed[0]?.text === "An open Fractional VP Sales role is posted." && five.confirmed[0]?.source === "From the job posting, Dec 1", five.confirmed);
check("Confirmed: the person from the member's own files", five.confirmed.some((f) => f.text === "Sam Okafor, COO, is in your own contacts." && f.source === "From your own files"), five.confirmed);
check("every Confirmed fact has a source", five.confirmed.every((f) => !!f.source));
check("every Likely fact says likely", five.likely.length > 0 && five.likely.every((f) => /\blikely\b/.test(f.text)), five.likely);
check("every Not known yet fact has its one step", five.unknown.every((f) => !!f.step), five.unknown);

/* ---------- mixed ---------- */
const mixed = opportunity(
  base({
    facts: { industries: ["Healthcare"], employees: ["51–200"] },
    way: { kind: "holder", name: "Lena Ruiz", connected: true },
    row: { kinds: ["adjacent"], sigs: [{ kind: "adjacent", line: "Fractional CMO hired 2 months ago · Sales usually follows", at: "2026-10-10" }], band: "Medium" },
    me: { ...ME, proof: { cases: [], seats: [{ fn: "Sales", industry: "Healthcare", size: "11–50", revenue: null }] } },
  }),
);
check("mixed: Some on every part", JSON.stringify(lv(mixed)) === JSON.stringify({ fit: "Some", need: "Some", timing: "Some", way: "Some", why: "Some" }), lv(mixed));
check("mixed: the weaker parts are named, in order", mixed.summary === "Strong on 0 of 5" && mixed.weaker === "Weaker on fit, need, timing, way in and why you", mixed.weaker);
check("Fit, Some: what is not on file is named", why(mixed, "fit") === "2 of 3 parts match. Not on file: revenue.", why(mixed, "fit"));
check("Need, Some: the softer signal in its own words", why(mixed, "need") === "Fractional CMO hired 2 months ago.", why(mixed, "need"));
check("Timing, Some: older than 30 days, within 90", why(mixed, "timing") === "The newest signal is from 2 months ago.", why(mixed, "timing"));
check("Way in, Some: a fractional who held a seat", why(mixed, "way") === "Lena Ruiz held a seat there.", why(mixed, "way"));
check("Why you, Some: the industry at another size", why(mixed, "why") === "You worked in Healthcare, at a different size.", why(mixed, "why"));
check("Likely: worded as likely, never as fact", mixed.likely[0]?.text === "Northwind Clinics likely needs Sales help in the coming months.", mixed.likely);
check("Not known yet: who decides, with the step", mixed.unknown[0]?.text === "Who decides at Northwind Clinics." && mixed.unknown[0]?.step === "Search LinkedIn for their Sales leader", mixed.unknown);
check("Not known yet: the fit fact not on file, with the step", mixed.unknown.some((f) => f.text === "Revenue: not on file." && f.step === "Add it if you know it"), mixed.unknown);

/* ---------- None ---------- */
const none = opportunity(
  base({
    facts: { industries: ["Retail"], employees: ["1,001+"], revenue: ["$5M–$20M"] },
    engs: [seat({ fn: "Marketing", status: "Ended", end: "2025-03", op: "Dana Cole" })],
    me: { ...ME, proof: { cases: [], seats: [] } },
    row: { kinds: ["rehire"], sigs: [], band: "Low" },
  }),
);
check("None on every part", Object.values(lv(none)).every((l) => l === "None"), lv(none));
check("Fit, None: the limits it is outside", why(none, "fit") === "1 of 3 parts match. Outside your limit on industry and size.", why(none, "fit"));
check("Need, None: only a past hire in another function", why(none, "need") === "Only a past fractional Marketing hire is on file.", why(none, "need"));
check("Timing, None: no dated signal", why(none, "timing") === "No dated signal is on file.", why(none, "timing"));
check("Way in, None: no path", why(none, "way") === "No path yet. A first note with no introduction.", why(none, "way"));
check("Why you, None: no seat on file", why(none, "why") === "No past seat is on file for you.", why(none, "why"));
const old = opportunity(base({ row: { kinds: ["funding"], sigs: [{ kind: "funding", line: "Raised a round", at: "2026-08-01" }], band: "Low" } }));
check("Timing, None: nothing newer than 90 days", why(old, "timing") === "Nothing new in the last 90 days.", why(old, "timing"));
const noIcp = opportunity(base({ me: { ...ME, icp: null } }));
check("Fit with no ideal client: None, and says so", why(noIcp, "fit") === "Your ideal client is not set yet." && lv(noIcp).fit === "None");
const band = opportunity(base({ facts: { industries: ["Healthcare"], employees: ["201–500"], revenue: ["$5M–$20M"] } }));
check("Fit, Some: one band off on size is a near miss", lv(band).fit === "Some" && why(band, "fit") === "2 of 3 parts match. One band outside your limit on size.", why(band, "fit"));

/* ---------- a sign known only by its month ---------- */
{
  // Kept as the month's 1st, it counts from the month's last day and never later than today, as in Crystal Ball (lib/radar/types.ts sigRuleAge).
  const at = (now: string, day: string, kind = "tenure") => opportunity(base({ now: Date.parse(now), row: { kinds: [kind], sigs: [{ kind, line: "A seat is 12 months in", at: day }], band: "Medium" } as never }));
  const t = (o: Opportunity) => [lv(o).timing, why(o, "timing")];
  const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
  for (const h of ["11:59", "12:01", "23:59"]) same(`this month's, on the 31st at ${h}: still new, and said by its month`, t(at(`2026-12-31T${h}:00Z`, "2026-12-01")), ["Strong", "The newest signal is from Dec 2026."]);
  same("  30 days past the month's end: still new", t(at("2027-01-30T12:00:00Z", "2026-12-01")), ["Strong", "The newest signal is from Dec 2026."]);
  same("  31 days past it: not", t(at("2027-01-31T12:01:00Z", "2026-12-01"))[0], "Some");
  same("  past 90 days: nothing new", t(at("2027-04-01T12:00:00Z", "2026-12-01"))[0], "None");
  same("  one with its own day keeps it", t(at("2026-12-31T18:00:00Z", "2026-11-30"))[0], "Some");
  same("  and so does a job posted on the 1st", t(at("2027-01-05T12:00:00Z", "2026-12-01", "role"))[0], "Some");
  same("  a seat that ended in a month counts from the month's end too", t(opportunity(base({ now: Date.parse("2026-12-20T12:00:00Z"), engs: [seat({ fn: "Sales", status: "Ended", end: "2026-11" })] }))), ["Strong", "The seat ended in Nov 2026."]);
}

/* ---------- nothing confirmed yet ---------- */
const bare = opportunity(base({ row: { kinds: ["headcount"], sigs: [{ kind: "headcount", line: "Headcount grew", seen: "2026-12-10" }], band: "Low" } }));
check("nothing confirmed yet: no Confirmed fact, and a step to learn more", bare.confirmed.length === 0 && bare.unknown.length > 0 && !!bare.unknown[0].step, bare);
check("a signal with no event day ages from the day Merlin first saw it", why(bare, "timing") === "Merlin first saw the signal 5 days ago.", why(bare, "timing"));

/* ---------- locked on Free: described, never named ---------- */
const locked = opportunity(base({ name: null, engs: [role("2026-12-01")], leads: undefined }));
const lockedText = JSON.stringify(locked);
check("a locked company is never named", !lockedText.includes("Northwind"));
check('a locked company reads "This company" where a sentence opens with it', locked.next.head === "No warm path into this company yet." && locked.likely.every((f) => f.text.startsWith("This company")), [locked.next, locked.likely]);

/* ---------- skip advice ---------- */
const LEADS = (o: Record<string, unknown> = {}) => ({ checkedAt: "2026-12-01T00:00:00Z", readAt: "2026-12-01T00:00:00Z", teamAt: "2026-12-01T00:00:00Z", fns: [{ fn: "Sales", level: "VP", kind: "full-time", how: "team page", since: "2026-11", ...o }] });
const alterion = opportunity(base({ name: "Alterion", leads: LEADS(), row: { kinds: ["departure"], sigs: [{ kind: "departure", line: "Sales leader left", at: "2026-10-20" }], band: "High" }, way: SAM }));
check("Alterion (a full-time leader was hired after the leader left): skip, with the reason", alterion.skip?.why === "filled" && alterion.skip.head === "Alterion just hired a full-time Sales leader. Skip for now.", alterion.skip);
check("Alterion: the one line under it, 12 words or fewer", alterion.skip?.line === "Merlin will tell you if the seat opens again." && alterion.skip.line.split(" ").length <= 12);
check("Alterion: Need is None, never Strong, though a leader left", lv(alterion).need === "None" && why(alterion, "need") === "A full-time Sales leader holds the seat.", why(alterion, "need"));
check("Alterion: the leader is a Confirmed fact, with the website and its day", alterion.confirmed.some((f) => f.text === "A full-time Sales leader is on the team." && f.source === "From the company's website, checked Dec 1"), alterion.confirmed);
const longLead = opportunity(base({ name: "Alder Health", leads: LEADS({ since: "2024" }) }));
check('a leader there for years reads "has", never "just hired"', longLead.skip?.head === "Alder Health has a full-time Sales leader. Skip for now.", longLead.skip);
const members = opportunity(base({ name: "Alder Health", leads: { checkedAt: "2025-01-01T00:00:00Z", fns: [{ fn: "Sales", level: "C-level", kind: "full-time", how: "members", role: "CRO" }] } }));
check("members say a full-time CRO: skip, by the title they gave", members.skip?.head === "Alder Health has a full-time CRO. Skip for now.", members.skip);
const stale = opportunity(base({ leads: { checkedAt: "2026-06-01T00:00:00Z", readAt: "2026-06-01T00:00:00Z", fns: [{ fn: "Sales", level: "VP", kind: "full-time", how: "team page" }] } }));
check("a leader from a read older than 90 days: no skip, said as likely", stale.skip === null && stale.likely.some((f) => f.text === "Northwind Clinics likely still has a full-time Sales leader."), stale);
const frac = opportunity(base({ leads: LEADS({ kind: "fractional" }) }));
check("a fractional leader on the team page is not a full-time one: no skip from it", frac.skip === null);
const otherFn = opportunity(base({ leads: { ...LEADS(), fns: [{ fn: "Marketing", level: "VP", kind: "full-time", how: "team page" }] } }));
check("a full-time leader in another function: no skip", otherFn.skip === null);

const accruity = opportunity(base({ name: "Accruity", engs: [seat({ fn: "Sales", status: "Active", end: "2027-01", op: "Jo Park" })], row: { kinds: ["seat"], sigs: [{ kind: "seat", line: "Fractional Sales seat ending", at: "2026-12-05" }], band: "High" } }));
check("Accruity (a seat ending with a named holder staying on): skip, not a vacancy", accruity.skip?.why === "held" && accruity.skip.head === "Accruity's fractional Sales seat is still held. Skip for now.", accruity.skip);
check("Accruity: Need is None", lv(accruity).need === "None" && why(accruity, "need") === "A fractional still holds the Sales seat.");
const lockedHolder = opportunity(base({ engs: [seat({ fn: "Sales", status: "Active", op: "locked" })] }));
check("a held seat whose holder is locked for the member is still held", lockedHolder.skip?.why === "held");
const vacant = opportunity(base({ engs: [seat({ fn: "Sales", status: "Ended", end: "2026-11", op: "Jo Park" })] }));
check("an ended seat with nobody holding it is a vacancy: Need Strong", vacant.skip === null && lv(vacant).need === "Strong" && why(vacant, "need") === "A fractional Sales seat ended in Nov 2026. No replacement is on file.", why(vacant, "need"));
check("the ended seat is a Confirmed fact from seats on file", vacant.confirmed.some((f) => f.text === "A fractional Sales seat ended in Nov 2026." && f.source === "From seats on file"), vacant.confirmed);
check("the seat's end is the newest signal", why(vacant, "timing") === "The seat ended in Nov 2026.", why(vacant, "timing"));
const replaced = opportunity(base({ engs: [seat({ fn: "Sales", status: "Ended", end: "2026-09", op: "Jo Park" }), seat({ fn: "Sales", status: "Active", start: "2026-10", op: "Ari Bell" })] }));
check("an ended seat with a replacement holding it: skip", replaced.skip?.why === "held");
const noHolder = opportunity(base({ engs: [seat({ fn: "Sales", status: "Active", end: "2026-12" })] }));
check("an ending seat with nobody on it is not held", noHolder.skip === null);

const openAndLed = opportunity(base({ leads: LEADS(), engs: [role("2026-12-10")] }));
check("a posted role in the member's function is a confirmed need, whoever leads: no skip", openAndLed.skip === null && lv(openAndLed).need === "Strong");

const inspire = opportunity(base({ name: "Inspire", engs: [seat({ fn: "Sales", status: "Ended", end: "2026-06", yours: true }), role("2026-12-10")] }));
check("Inspire (the member's own client in the last 12 months): skip, even with an open role", inspire.skip?.why === "yours" && inspire.skip.head === "You worked with Inspire in the last 12 months. Skip for now.", inspire.skip);
const mineNow = opportunity(base({ name: "Inspire", engs: [seat({ fn: "Sales", status: "Active", yours: true })] }));
check("the member's client now: skip", mineNow.skip?.head === "Inspire is already your client. Skip for now.", mineNow.skip);
const mark = opportunity(base({ name: "Inspire", me: { ...ME, clients: [{ id: "c_north", current: true, words: "Your client since Feb 2025" }] } }));
check("a client marked on the member's profile: skip", mark.skip?.why === "yours");
const longAgo = opportunity(base({ engs: [seat({ fn: "Sales", status: "Ended", end: "2024-06", yours: true })] }));
check("a seat the member held more than 12 months ago: no skip", longAgo.skip === null);
check("the member's own seat is never the rival's held seat", seatState(base({ engs: [seat({ fn: "Sales", status: "Active", yours: true, op: "Pia" })] })).held === null);

const big = { industries: ["Healthcare"], employees: ["51–200"], revenue: ["$50M+"] };
check("the revenue ceiling: two bands over is a hard limit", overCeiling(ME.icp, big) && !overCeiling(ME.icp, { revenue: ["$20M–$50M"] }) && !overCeiling(ME.icp, {}) && !overCeiling(null, big));
const over = opportunity(base({ facts: big }));
check("over the revenue ceiling: skip, with the reason", over.skip?.why === "limit" && over.skip.head === "Northwind Clinics is over your revenue limit. Skip for now.", over.skip);
check("the skip card's label and button", SKIP_TAB === "Merlin says skip" && SKIP_WATCH === "Watch instead");
check("a locked company's skip never names it", opportunity(base({ name: null, leads: LEADS() })).skip?.head === "This company just hired a full-time Sales leader. Skip for now.");

/* ---------- the next step, by way in ---------- */
const nx = (way: OppWay, name: string | null = "Northwind Clinics") => nextOf({ way, name, c: base().c });
check('knows who decides: "Follow up with Sam"', nx(SAM).label === "Follow up with Sam" && nx(SAM).head === "Sam Okafor decides at Northwind Clinics." && nx(SAM).line === "You last met on Nov 3.", nx(SAM));
const swarm = nx({ kind: "intro", name: "Sam Okafor", target: "Sam Okafor", warm: true }, "SWARM");
check('SWARM (the introducer is the buyer): "Follow up with Sam", never an intro to Sam', swarm.label === "Follow up with Sam" && !/intro/i.test(swarm.label + swarm.head), swarm);
check("SWARM: knows the buyer, never asked for an intro", !/intro/i.test(nx(SAM, "SWARM").label));
check('who decides is in their files, not met: "Write to Sam"', nx({ ...SAM, met: false } as OppWay).label === "Write to Sam");
check('knows someone who is not the buyer: "Ask Dana for an intro"', nx({ kind: "know", name: "Dana Cole", decides: false, warm: true, met: true }).label === "Ask Dana for an intro");
const intro = nx({ kind: "intro", name: "Dana Cole", target: "Rita Vance", warm: true });
check('someone toward who decides, with nothing that says they know each other: "Ask Dana", and no introduction claimed', intro.label === "Ask Dana" && intro.head === "Dana Cole may know who to talk to at Northwind Clinics.", intro);
const holder = nx({ kind: "holder", name: "Lena Ruiz", connected: true }, "Northwind");
check('a connected fractional held a seat: "Ask Lena about Northwind"', holder.label === "Ask Lena about Northwind" && holder.head === "Lena Ruiz held a seat at Northwind." && holder.line === "Lena is on Merlin now.", holder);
check("a holder with no name the member can see", nx({ kind: "holder", name: null, connected: false }).label === "Ask who held it");
check('no path: "Write to the founder", from confirmed facts only', nx({ kind: "none" }).label === "Write to the founder" && nx({ kind: "none" }).line === "A first note, from confirmed facts only.", nx({ kind: "none" }));
check("who decides on file: a note to them by first name", nx({ kind: "buyer", name: "Rita Vance", title: "CEO" }).label === "Write to Rita" && nx({ kind: "buyer", name: null }).label === "Write to who decides");
check("an open role with no person: reply to the posting", nx({ kind: "role", title: "Fractional VP Sales" }).label === "Reply to the posting" && nx({ kind: "role", title: "Fractional VP Sales" }).head === "Northwind Clinics posted an open Fractional VP Sales role.");
check("no next step has a blank or a placeholder", [SAM, { kind: "none" } as OppWay, { kind: "holder", name: null, connected: false } as OppWay, { kind: "buyer", name: null } as OppWay, { kind: "role" } as OppWay].every((w) => !/undefined|null|\[|\{|  /.test(Object.values(nx(w, null)).filter(Boolean).join(" | "))));

/* ---------- one record for the way in: the move the drafted note reads ---------- */
const person = { name: "Sam Okafor", title: "COO", email: "sam@northwind.example", warmth: "Warm", last: "2026-11-03", meetings: 2, emails: 5, dm: true, google: true };
const wm = wayOfMove({ way: { kind: "know", person } as never });
check("a move's person the member knows becomes the same way in", wm.kind === "know" && wm.name === "Sam Okafor" && wm.decides && wm.warm && wm.met, wm);
check("a LinkedIn connection never met is not a warm tie", (() => { const w = wayOfMove({ way: { kind: "know", person: { ...person, warmth: "Cold", last: null, meetings: 0, emails: 0, notMet: true } } as never }); return w.kind === "know" && !w.met && !w.warm; })());
check("a move's buyer, holder, role and none map one to one", wayOfMove({ way: { kind: "buyer", name: "Rita Vance", title: "CEO" } as never }).kind === "buyer" && wayOfMove({ way: { kind: "holder", name: "Lena R.", member: true, invite: { path: "/x", connected: true } } as never }).kind === "holder" && wayOfMove({ way: { kind: "role", title: "Fractional VP Sales" } as never }).kind === "role" && wayOfMove({ way: { kind: "none" } }).kind === "none");

/* ---------- order ---------- */
const A = { id: "a", o: five };
const B = { id: "b", o: mixed };
const C = { id: "c", o: alterion };
const D = { id: "d", o: opportunity(base({ engs: [role("2026-12-01")], way: { kind: "none" } })) };
const E = { id: "e", o: opportunity(base({ engs: [role("2026-10-20")], way: SAM })) };
check("order: more Strong parts first, a skipped company last", oppRank([C, B, D, A], (x) => x.o).map((x) => x.id).join("") === "adbc", oppRank([C, B, D, A], (x) => x.o).map((x) => x.id));
check("order: the same Strong count goes by Timing before Way in", D.o.strong === E.o.strong && oppRank([E, D], (x) => x.o).map((x) => x.id).join("") === "de", [D.o.strong, E.o.strong, D.o.order, E.o.order]);

/* ---------- hiring now highest (owner, Dec 16, 2026) ---------- */
// Not hiring, but Strong almost everywhere: fit, a fresh signal, someone who decides, a seat like it before.
const NH = { id: "n", o: opportunity(base({ way: SAM, row: { kinds: ["arrival"], sigs: [{ kind: "arrival", line: "New Sales leader", at: "2026-12-10" }], band: "High" } })) };
// Hiring now (an open role in the member's function), weak everywhere else: outside the ideal client, an older posting (over 180 days is no longer hiring now, lib/openings.ts), no way in, no past seat.
const HW = { id: "h", o: opportunity(base({ engs: [role("2026-07-01")], facts: { industries: ["Retail"], employees: ["1–10"], revenue: ["$1M–$5M"] }, way: { kind: "none" }, me: { ...ME, proof: { cases: [], seats: [] } } })) };
// Hiring now from Crystal Ball's open role signal alone (no seat on file yet).
const HR = { id: "r", o: opportunity(base({ row: { kinds: ["role"], sigs: [{ kind: "role", line: "An open Sales role", at: "2026-11-01" }], band: "Low" }, me: { ...ME, proof: { cases: [], seats: [] } } })) };
// Hiring now, but Merlin says skip (the member's own client).
const HS = { id: "s", o: opportunity(base({ name: "Inspire", engs: [role("2026-12-01"), seat({ fn: "Sales", status: "Active", yours: true })] })) };
// An open role in another function is not hiring now.
const HX = opportunity(base({ engs: [seat({ fn: "Finance", status: "Open role", role: "Fractional CFO", posted: "2026-12-01", source: "Demand scan" })] }));
// Changed (first three, owner Dec 21, 2026): hiring now is a leader's opening (lib/roleLevel.ts). A role signal with no
// posting on file can't be told from an Account Executive role, so it is not hiring now on its own.
check("hiring now: a leader's open role in the member's function; a role signal alone is not", HW.o.hiring && !HR.o.hiring && !NH.o.hiring && !HX.hiring, [HW.o.hiring, HR.o.hiring, NH.o.hiring, HX.hiring]);
check("hiring now ranks above a company with more Strong parts", NH.o.strong > HW.o.strong && oppRank([NH, HW], (x) => x.o).map((x) => x.id).join("") === "hn", [NH.o.strong, HW.o.strong, NH.o.order, HW.o.order]);
check("a role signal alone does not jump a company Strong almost everywhere", oppRank([NH, HR], (x) => x.o).map((x) => x.id).join("") === "nr", [NH.o.order, HR.o.order]);
check("a skip sinks even when hiring now: skips go last", !!HS.o.skip && HS.o.hiring && oppRank([HS, NH, HW], (x) => x.o).map((x) => x.id).join("") === "hns", oppRank([HS, NH, HW], (x) => x.o).map((x) => x.id));
check("among companies hiring now, the Strong count still decides", oppRank([HW, A], (x) => x.o).map((x) => x.id).join("") === "ah" && A.o.hiring);

/* ---------- copy ---------- */
const all = [five, mixed, none, old, noIcp, band, bare, locked, alterion, longLead, members, stale, accruity, vacant, replaced, inspire, mineNow, over, D.o, E.o];
const strings = [OPP_HOW, SKIP_TAB, SKIP_WATCH, ...Object.values(OPP_ASKS), ...all.flatMap((o) => [o.summary, o.weaker ?? "", ...o.parts.map((p) => p.reason), o.skip?.head ?? "", o.skip?.line ?? "", ...[...o.confirmed, ...o.likely, ...o.unknown].flatMap((f) => [f.text, f.source ?? "", f.step ?? ""]), o.next.head, o.next.line ?? "", o.next.label])].filter(Boolean);
check("no em dash anywhere", strings.every((s) => !s.includes("—")));
check('never "we"', strings.every((s) => !/\b(we|our|us)\b/i.test(s)), strings.filter((s) => /\b(we|our|us)\b/i.test(s)));
check("no AI or tool words", strings.every((s) => !/\b(AI|LLM|GPT|Claude|ChatGPT|bot|algorithm|model)\b/.test(s)));
check('no line opens with a bare "It" or "This" (a locked company is "This company")', strings.every((s) => !/^(It|This(?! company))\b/.test(s)), strings.filter((s) => /^(It|This(?! company))\b/.test(s)));
check("no number stands for a part: only the Strong count is a number", all.every((o) => o.parts.every((p) => !/\b\d+\s*(%|\/\s*\d|points?|score)\b/i.test(p.reason))));
check("a skip's supporting line is 12 words or fewer", all.every((o) => !o.skip || o.skip.line.split(" ").length <= 12));
check("a next step's supporting line is 12 words or fewer", all.every((o) => !o.next.line || o.next.line.split(" ").length <= 12));
check("no blank, placeholder or doubled space in any string", strings.every((s) => !/undefined|null|NaN|\[object|  /.test(s)), strings.filter((s) => /undefined|null|NaN|\[object|  /.test(s)));

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
