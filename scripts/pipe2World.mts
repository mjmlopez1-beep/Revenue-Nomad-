/**
 * A made-up world for the new Pipeline (RN_PIPE2): the companies and people of the pictures approved on Dec 24, 2026, and what
 * those pictures don't show. For scripts/test-pipe2-pages.mts, and by hand for pictures. Every company, person and token here
 * is invented, and every date hangs on `t0`, so any day it runs the screens say what the pictures say.
 *
 *   VERA    the approved pictures: 7 targets, one deal at each stage after, 3 closed, 12 gone quiet
 *   PASSED  one proposal whose month passed (Larkfield Energy), and a call today
 *   TWICE   the same proposal two months on: its month passed twice
 *   LATE    20 late deals, four proposals whose month passed, one with no price, 3 old targets, intros
 *   DAY     a busy morning: the call at 2 PM, a reminder, a day to check back, a follow-up due, a deal that went by while away
 *   MANY    500 deals, the most one member keeps
 *   OPEN    two proposals with something missing, and two intro asks nobody answered
 *   NEW     on Pro, no deals
 *   FREE    on Free: the companies are locked, the deals are the member's own
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { ICP } from "./homeLoopWorld.mts";

const DAY = 86_400_000;
export const PTOK = { VERA: "tok-pipe-vera-0001", PASSED: "tok-pipe-passed-01", TWICE: "tok-pipe-twice-0001", LATE: "tok-pipe-late-0001", DAY: "tok-pipe-day-00001", MANY: "tok-pipe-many-0001", NEW: "tok-pipe-new-00001", SIGN: "tok-pipe-sign-0001", OPEN: "tok-pipe-open-0001", FREE: "tok-pipe-free-0001" } as const;
export type PWho = keyof typeof PTOK;
export const PID = Object.fromEntries(Object.keys(PTOK).map((k) => [k, `mem_pipe_${k.toLowerCase()}`])) as Record<PWho, string>;

/** [id, name] of the companies in the approved pictures. */
export const CO = {
  alder: ["c_ppalderbrook", "Alderbrook Labs"],
  birch: ["c_ppbirchwell", "Birchwell Software"],
  copper: ["c_ppcoppervale", "Coppervale Health"],
  dunmere: ["c_ppdunmere", "Dunmere Freight"],
  harbor: ["c_ppharborline", "Harborline Data"],
  juniper: ["c_ppjuniperfld", "Juniper Field"],
  kestrel: ["c_ppkestrelbio", "Kestrel Bio"],
  lark: ["c_pplarkfield", "Larkfield Energy"],
  mill: ["c_ppmillbrook", "Millbrook AI"],
  norwood: ["c_ppnorwooddnt", "Norwood Dental"],
  pine: ["c_pppinecrest", "Pinecrest Labs"],
  wex: ["c_ppwexcombe", "Wexcombe Logistics"],
  harrow: ["c_ppharrowfds", "Harrow Foods"],
  thistle: ["c_ppthistlewk", "Thistlewick Foods"],
  tallow: ["c_pptallowby", "Tallowby Systems"],
  merrow: ["c_ppmerrowfld", "Merrowfield Group"],
} as const satisfies Record<string, readonly [string, string]>;
export type CoKey = keyof typeof CO;
/** More made-up companies, for the long lists: "Quillmere Labs". */
const FRONT = ["Quillmere", "Osterfell", "Fernmoor", "Brackwell", "Cindermoor", "Hollowick", "Jessamere", "Kettlewyn", "Lindenfold", "Marrowby", "Netherfold", "Orrinmoor", "Pellwick", "Rushmere", "Sedgewyn", "Tarrowby", "Umberfold", "Vellmoor", "Wrenfold", "Yarrowick"];
const BACK = ["Labs", "Systems", "Data", "Freight", "Bio", "Health", "Software", "Energy", "Dental", "Foods", "Robotics", "Logistics", "Media", "Supply", "Insurance", "Security", "Analytics", "Learning", "Travel", "Payments", "Group", "Works", "Partners", "Studios", "Networks"];
export const more = (n: number): [string, string] => ((f, k) => [`c_ppm${String(n).padStart(4, "0")}`, `${FRONT[f]} ${BACK[((f % 10) + k) % BACK.length]}`] as [string, string])(n % FRONT.length, Math.floor(n / FRONT.length));
const MORE = 500;

const iso = (ms: number) => new Date(ms).toISOString();
export const dayOf = (ms: number) => iso(ms).slice(0, 10);
/** The month `n` months after the one `t0` is in: "2027-02". */
export const monthAt = (t0: number, n: number): string => {
  const d = new Date(t0);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 7);
};

type Dates = Partial<Record<"reach" | "sent" | "replied" | "meeting" | "proposal" | "won" | "lost" | "notnow" | "quiet", number>>;
interface Made {
  /** Days ago each stage was reached; the last one is where the deal stands. */
  at: Dates;
  /** Days from now the next step is due (below 0: late). None: nothing is. */
  due?: number;
  to?: { name?: string; role?: string; decides?: true };
  [k: string]: unknown;
}
const LINE = ["reach", "sent", "replied", "meeting", "proposal", "won", "lost", "notnow", "quiet"] as const;
const SAID: Record<string, string> = { sent: "Sent by email", replied: "They replied (your Gmail)", meeting: "You moved it to Meeting", proposal: "You moved it to Proposal", won: "Won", lost: "Marked lost", notnow: "Marked not now", quiet: "Went quiet after two follow-ups" };
/** One stored deal (lib/pipeline.ts PipelineEntry), with a history that fits its dates. */
export function made(id: string, companyId: string, t0: number, { at, due, to, ...o }: Made) {
  const stages = LINE.filter((k) => at[k] !== undefined);
  const stage = stages.reduce((a, b) => (at[b]! <= at[a]! ? b : a));
  // An hour before this time of day, or less in the day's first hour: `n` days ago is then always the day `n` days ago.
  const when = (n: number) => iso(t0 - n * DAY - Math.min(3_600_000, (t0 % DAY) / 2));
  const outs = [at.sent, at.replied].filter((n): n is number => n !== undefined);
  const first = Math.max(...Object.values(at));
  return {
    id, companyId, stage, channel: "email", to: to ?? {}, source: "record",
    dates: Object.fromEntries(stages.map((k) => [k, when(at[k]!)])), via: Object.fromEntries(stages.map((k) => [k, "you"])),
    due: due === undefined ? null : dayOf(t0 + due * DAY), follow: 0, lastOut: when(at.sent ?? outs[0] ?? first), seen: { seats: [] }, notes: [],
    log: stages.filter((k) => SAID[k]).map((k) => ({ at: when(at[k]!), text: SAID[k] })),
    createdAt: when(first), updatedAt: when(at[stage]!), ...o,
  };
}
const month = (amount: number) => ({ value: { amount, per: "month" } });

export function writePipeWorld(dir: string, t0 = Date.now()): void {
  const full = { industry: "SaaS", employees: "51-200", businessModel: "B2B", motion: "Inside sales", customerSize: "Mid-market", dealSize: "$15K–$50K", salesCycle: "30–90 days", hq: "Denver, CO" };
  const co = ([id, name]: readonly [string, string]) => ({ id, fields: { name, website: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`, ...full, ...(id === CO.harbor[0] ? { hq: "Austin, TX" } : {}) } });
  const who = Object.keys(PTOK) as PWho[];
  const NAME = "Vera Tran";
  const seed = {
    builtAt: iso(t0 - 300 * DAY),
    members: [...who.map((k) => ({ id: PID[k], name: NAME, email: `pipe-${k.toLowerCase()}@example.com`, title: "Fractional CRO", token: PTOK[k] })), { id: "mem_pipe_dana", name: "Dana Whitfield", email: "dana.pipe@example.com", title: "Fractional CFO", token: "tok-pipe-dana-0001" }],
    companies: [...Object.values(CO).map(co), ...Array.from({ length: MORE }, (_, n) => co(more(n)))],
    engagements: [{ id: "e_ppdana", companyId: CO.birch[0], verified: true, fields: { source: "Member", operator: "Dana Whitfield", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Active", start: "2025-06", end: "Ongoing" } }],
    contacts: [],
  };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

  const d = (id: string, k: CoKey | number, o: Made) => made(id, typeof k === "number" ? more(k)[0] : CO[k][0], t0, o);
  const priya = { to: { name: "Priya Raman", role: "COO", decides: true as const } };
  const marcus = { to: { name: "Marcus Bell", role: "CFO", decides: true as const } };

  const vera = [
    d("pv_t1", "dunmere", { at: { reach: 14 } }),
    d("pv_t2", "birch", { at: { reach: 5 } }),
    d("pv_t3", "alder", { at: { reach: 1 } }),
    ...(["copper", "norwood", "pine", "wex"] as const).map((k, n) => d(`pv_t${n + 4}`, k, { at: { reach: 0 } })),
    d("pv_s1", "harbor", { at: { reach: 6, sent: 3 }, due: 4, to: { name: "Dana Whitfield", role: "CEO" }, ...month(7000) }),
    d("pv_r1", "juniper", { at: { reach: 20, sent: 14, replied: 9 }, due: -6, to: { name: "Tom Ashby", role: "CEO" }, ...month(8000) }),
    d("pv_m1", "kestrel", { at: { reach: 12, sent: 10, replied: 6, meeting: 4 }, due: 4, ...priya, ...month(9000), pitch: "Fractional CRO", meet: { day: dayOf(t0 + 4 * DAY), time: "14:00", at: iso(t0 - 4 * DAY) } }),
    d("pv_p1", "lark", { at: { reach: 40, sent: 34, replied: 28, meeting: 20, proposal: 10 }, due: -3, ...marcus, ...month(12000), start: monthAt(t0, 2), months: 6, people: [{ id: "pvp1", name: "Renee Oduya", role: "COO" }] }),
    d("pv_l1", "mill", { at: { reach: 60, sent: 50, replied: 40, lost: 0 }, lostWhy: "timing", backOn: `${monthAt(t0, 3)}-24` }),
    d("pv_l2", "tallow", { at: { reach: 70, sent: 60, replied: 55, lost: 8 }, lostWhy: "hired", never: true }),
    d("pv_l3", "merrow", { at: { reach: 50, sent: 45, replied: 40, notnow: 9 }, backOn: `${monthAt(t0, 1)}-25` }),
    ...Array.from({ length: 12 }, (_, n) => d(`pv_q${n + 1}`, n, { at: { reach: 80 + n, sent: 70 + n, quiet: 30 + n }, follow: 2, to: { role: "CEO" } })),
  ];
  const passed = [
    d("pp_p1", "lark", { at: { reach: 70, sent: 62, replied: 55, meeting: 48, proposal: 40 }, due: 2, ...marcus, ...month(12000), start: monthAt(t0, -1), months: 6 }),
    d("pp_m1", "kestrel", { at: { reach: 12, sent: 10, replied: 6, meeting: 4 }, due: 0, ...priya, ...month(9000), pitch: "Fractional CRO", meet: { day: dayOf(t0), time: "23:30", at: iso(t0 - 4 * DAY) } }),
  ];
  const twice = [d("pw_p1", "lark", { at: { reach: 100, sent: 92, replied: 85, meeting: 78, proposal: 70 }, due: 2, ...marcus, ...month(12000), start: monthAt(t0, -2), months: 6 })];
  const late = [
    ...Array.from({ length: 20 }, (_, n) => d(`pl_s${n + 1}`, 20 + n, { at: { reach: 30 + n, sent: 12 + n }, due: -(n + 1), to: { name: ["Ari Lowe", "Bo Marsh", "Cleo Hale", "Dov Pike", "Ezra Finch"][n % 5], role: "CEO" }, ...(n % 3 ? {} : month(5000)) })),
    ...(["lark", "harrow", "thistle", "wex"] as const).map((k, n) => d(`pl_p${n + 1}`, k, { at: { reach: 90, sent: 80, proposal: 50 - n }, due: 3, ...(n ? { to: { name: ["Lou Ashworth", "Max Pell", "Noa Reed"][n - 1], role: "CEO" } } : marcus), ...month([12000, 10000, 8000, 6000][n]), start: monthAt(t0, -1), months: 6 })),
    d("pl_u1", "pine", { at: { reach: 30, sent: 25, proposal: 1 }, due: 4, to: { name: "Ola Berg", role: "CEO" } }),
    ...([["birch", 26], ["norwood", 19], ["copper", 15]] as const).map(([k, n], x) => d(`pl_t${x + 1}`, k, { at: { reach: n } })),
  ];
  const morning = [
    d("pd_m1", "kestrel", { at: { reach: 12, sent: 10, replied: 6, meeting: 4 }, due: 0, ...priya, ...month(9000), meet: { day: dayOf(t0), time: "14:00", at: iso(t0 - 4 * DAY) }, remind: { day: dayOf(t0), text: "Send Priya the case study", at: iso(t0 - 2 * DAY) } }),
    d("pd_s1", "harbor", { at: { reach: 6, sent: 3 }, due: 0, to: { name: "Dana Whitfield", role: "CEO" }, ...month(7000) }),
    d("pd_l1", "mill", { at: { reach: 130, sent: 120, replied: 110, lost: 92 }, lostWhy: "timing", backOn: dayOf(t0) }),
    d("pd_t1", "alder", { at: { reach: 1 } }),
  ];
  const STAGES = ["reach", "sent", "replied", "meeting", "proposal", "lost", "quiet"] as const;
  const many = Array.from({ length: MORE }, (_, n) => {
    const k = STAGES[n % STAGES.length];
    return d(`pm_${n}`, n, { at: { reach: 40 + (n % 30), ...(k === "reach" ? {} : { sent: 20 + (n % 9), [k]: 1 + (n % 12) }) }, ...(k === "reach" || k === "lost" || k === "quiet" ? {} : { due: (n % 9) - 4 }), to: { name: `Ari Lowe ${n}`, role: "CEO" }, ...(k === "proposal" ? { ...month(4000 + n), start: monthAt(t0, 1 + (n % 3)), months: 6 } : {}) });
  });
  const free = [d("pf_t1", "alder", { at: { reach: 3 } }), d("pf_s1", "harbor", { at: { reach: 9, sent: 6 }, due: -2, to: { role: "CEO" } }), d("pf_m1", "kestrel", { at: { reach: 12, sent: 10, meeting: 2 }, due: 1, to: { role: "COO" } })];
  // A contract Marcus signed, one that is only out, and an intro Dana answered on Merlin, not opened yet.
  const sign = [
    d("pg_p1", "lark", { at: { reach: 40, sent: 34, replied: 28, meeting: 20, proposal: 10 }, due: 4, ...marcus, ...month(12000), start: monthAt(t0, 2), months: 6 }),
    d("pg_p2", "harrow", { at: { reach: 40, sent: 34, proposal: 6 }, due: 5, to: { name: "Lou Ashworth", role: "CEO" }, ...month(8000), start: monthAt(t0, 2), months: 3 }),
    d("pg_s1", "birch", { at: { reach: 9, sent: 8 }, due: 0, introId: "pgi1" }),
  ];
  const signer = (id: string, name: string, o: object = {}) => ({ id, name, email: `${id}@example.com`, ...o });
  const contract = (id: string, k: CoKey, who: object) => ({
    id, memberId: PID.SIGN, companyId: CO[k][0], companyPub: null, companyName: CO[k][1], title: "Agreement", fileName: "agreement.pdf", size: 1, pages: [], sha256: "", fields: [], ordered: false, events: [],
    signers: [who, signer("ds_madeup000me", NAME, { email: "pipe-sign@example.com", sender: true })], createdAt: iso(t0 - 4 * DAY), updatedAt: iso(t0 - 2 * DAY), sentAt: iso(t0 - 4 * DAY), expiresAt: iso(t0 + 26 * DAY),
  });
  const unfinished = [
    d("po_p1", "harrow", { at: { reach: 30, sent: 25, proposal: 2 }, due: 5, to: { name: "Lou Ashworth", role: "CEO" }, ...month(9000) }),
    d("po_p2", "pine", { at: { reach: 30, sent: 25, proposal: 1 }, due: 6, to: { name: "Ola Berg", role: "CEO" } }),
    d("po_s1", "juniper", { at: { reach: 10, sent: 8 }, due: 0, introId: "poi1" }),
  ];
  const documents = [
    contract("dc_madeup00one", "lark", signer("ds_madeup00one", "Marcus Bell", { signed: { at: iso(t0 - 2 * DAY), ip: "", ua: "", name: "Marcus Bell", method: "typed", consent: "", consentVersion: "1", hash: "x" } })),
    contract("dc_madeup00two", "harrow", signer("ds_madeup00two", "Lou Ashworth")),
  ];
  const said = (id: string, by: string, n: number) => ({ id, by, at: iso(t0 - n * DAY), text: "Made up." });
  const conversations = [{ id: "cvpipedana", a: PID.SIGN, b: "mem_pipe_dana", about: { companyId: "", engagementId: "" }, kind: "partners", messages: [said("mp1", PID.SIGN, 8), said("mp2", "mem_pipe_dana", 1)], readAt: { a: iso(t0 - 8 * DAY) }, status: "open", createdAt: iso(t0 - 8 * DAY) }];
  const deals: Record<PWho, unknown[]> = { SIGN: sign, VERA: vera, PASSED: passed, TWICE: twice, LATE: late, DAY: morning, MANY: many, NEW: [], FREE: free, OPEN: unfinished };
  const intros: Partial<Record<PWho, unknown[]>> = {
    SIGN: [{ id: "pgi1", companyId: CO.birch[0], introducer: { memberId: "mem_pipe_dana" }, status: "asked", askedAt: iso(t0 - 8 * DAY), entryId: "pg_s1", conversationId: "cvpipedana" }],
    OPEN: [
      { id: "poi1", companyId: CO.juniper[0], introducer: { name: "Sam Whitlow", role: "Advisor" }, status: "asked", askedAt: iso(t0 - 8 * DAY), entryId: "po_s1" },
      { id: "poi2", companyId: null, introducer: { name: "Bea Lund", role: "Investor" }, status: "asked", askedAt: iso(t0 - 9 * DAY) },
    ],
    LATE: [
      { id: "pli1", companyId: CO.juniper[0], introducer: { name: "Sam Whitlow", role: "Advisor" }, status: "asked", askedAt: iso(t0 - 8 * DAY) },
      { id: "pli2", companyId: null, introducer: { name: "Bea Lund", role: "Investor" }, status: "asked", askedAt: iso(t0 - 9 * DAY) },
    ],
  };

  const pro = { proUntil: iso(t0 + 20 * DAY), paidSince: iso(t0 - 76 * DAY), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(t0 - 90 * DAY), trialEndsAt: iso(t0 - 76 * DAY), notices: { trialEndedSeen: iso(t0), proWelcomeSeen: iso(t0) } };
  const profile = { function: "Sales", title: "Fractional CRO", onboarded: true, icp: ICP, journey: { explore: iso(t0 - 9 * DAY), invite: iso(t0 - 9 * DAY), draft: iso(t0 - 8 * DAY), slackEmail: iso(t0 - 9 * DAY) } };
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [], values: {}, unlocks: {}, conversations, documents, inviteJoins: [],
      seen: Object.fromEntries(who.map((k) => [PID[k], iso(t0 - DAY)])),
      profiles: { ...Object.fromEntries(who.map((k) => [PID[k], profile])), mem_pipe_dana: { function: "Finance", title: "Fractional CFO", onboarded: true, fractionals: true } },
      pipeline: Object.fromEntries(who.map((k) => [PID[k], { entries: deals[k], intros: intros[k] ?? [] }])),
      peers: { passes: [], teams: [], invites: [], circles: [], mutes: {}, seen: {} },
      billing: { members: { ...Object.fromEntries(who.filter((k) => k !== "FREE").map((k) => [PID[k], pro])), [PID.FREE]: { trialStartedAt: iso(t0 - 40 * DAY), trialEndsAt: iso(t0 - 26 * DAY), notices: { trialEndedSeen: iso(t0) } } }, events: [], payments: [], ended: [] },
      radar: { lastRunAt: iso(t0 - 3_600_000), lastRunDay: dayOf(t0), members: {}, stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 } },
    }),
  );
}
