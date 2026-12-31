/**
 * Every state of the new Home (RN_HOME4), one made-up member each, on Pro and on Free (scripts/test-home4.mts, and pictures by hand):
 * the companies and people of scripts/homeLoopWorld.mts under the names of the drawings. Nothing here is real.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEALS, ID, PICKABLE, deal, writeWorld, type Who } from "./homeLoopWorld.mts";

const DAY = 86_400_000;
const NAMES: [string, string][] = [
  ["Juniper Grid", "Northwind Freight"], ["junipergrid.example", "northwindfreight.example"], ["Lena Ortiz", "Marcus Bell"], ["lena@", "marcus@"], ['"f":"Lena","l":"Ortiz"', '"f":"Marcus","l":"Bell"'],
  ["Northwind Labs", "Birchwell Software"], ["northwindlabs.example", "birchwellsoftware.example"], ["Brightline Health", "Coppervale Health"], ["Cobalt Robotics", "Kestrel Bio"], ["Fernhill Data", "Dunmere Freight"], ["fernhilldata.example", "dunmerefreight.example"], ["Mapleton Cloud", "Larkfield Energy"],
  ["Halcyon Freight", "Alderbrook Labs"], ["Ashgrove Works", "Norwood Dental"], ["Tidewater Apps", "Millbrook AI"], ["Porthaven Soft", "Juniper Field"], ["Ana Reyesmade", "Renee Oduya"], ["Tom Marshmade", "Dana Whitfield"], ["Dana Whitmade", "Iris Calmade"],
];
const PLACE: Record<string, [string, string, string]> = { c_lpnorthwind: ["SaaS", "51-200", "Denver, CO"], c_lpbrightline: ["Healthcare", "51-200", "Austin, TX"], c_lpcobaltrob: ["Biotech", "11-50", "Columbus, OH"], c_lpfernhill: ["SaaS", "51-200", "Atlanta, GA"], c_lpmapleton: ["SaaS", "51-200", "Provo, UT"] };
export const STATES = ["target", "note", "way", "nobody", "asked", "sent", "reply", "late", "done", "steps", "alone", "empty", "week4", "away", "stop", "first", "ended", "endedaha", "endedgave"] as const;
export type State4 = (typeof STATES)[number];
export type Plan4 = "pro" | "free";
/** Companies only the member four weeks in has on Pipeline: nobody's pick. */
const MORE: [string, string][] = [["c_h4kinfield", "Kinfield Software"], ["c_h4harbor", "Harborline Data"], ["c_h4wrenfield", "Wrenfield Systems"], ["c_h4oakmere", "Oakmere Health"], ["c_h4tarnbrook", "Tarnbrook Labs"]];
export const tok4 = (s: State4, p: Plan4) => `tok-home4-${s}-${p}-01`;
export const id4 = (s: State4, p: Plan4) => `mem_h4_${s}_${p}`;

export function writeHome4(dir: string, t0 = Date.now()): void {
  writeWorld(dir, t0);
  const [sf, f] = ["intel-seed.json", "intel.json"].map((x) => path.join(dir, x));
  const seed = JSON.parse(readFileSync(sf, "utf8"));
  const s = JSON.parse(readFileSync(f, "utf8"));
  const iso = (ms: number) => new Date(ms).toISOString();
  for (const c of seed.companies) if (PLACE[c.id]) [c.fields.industry, c.fields.employees, c.fields.hq] = PLACE[c.id];
  const like = seed.companies.find((c: { id: string }) => c.id === "c_lpwillowbk");
  for (const [id, name] of MORE) seed.companies.push({ ...like, id, fields: { ...like.fields, name, website: `${name.toLowerCase().replace(/[^a-z]+/g, "")}.example` } });
  const CO = { marcus: "c_lpjunipergr", renee: "c_lphalcyon", none: "c_lpporthaven", other: "c_lptidewater" };
  const away = Object.fromEntries([...PICKABLE, ...DEALS, ...MORE].map((x) => [x[0], iso(t0 + 6 * DAY)]));
  const one = (st: State4, p: Plan4) => {
    const base: Who = p === "pro" ? "NEW" : "FREE";
    const id = id4(st, p);
    const from = ID[base];
    seed.members.push({ ...seed.members.find((m: { id: string }) => m.id === from), id, name: "Vera Tran", email: `${st}.${p}.h4@example.com`, token: tok4(st, p) });
    const copy = (part: string, k = from) => s[part]?.[k] && (s[part][id] = structuredClone(s[part][k]));
    for (const part of ["seen", "profiles", "paths"]) copy(part);
    // Who they know is the same on both plans.
    copy("network", ID.NEW);
    s.billing.members[id] = structuredClone(s.billing.members[from]);
    const e = (n: number, c: string, stage: string, o: Parameters<typeof deal>[4]) => deal(`h4${st}${p}${n}`, c, stage, t0, o);
    const pipe = (entries: unknown[], intros: unknown[] = []) => (s.pipeline[id] = { entries, intros });
    pipe([]);
    // Pro has done 8 of the steps and Free 5, as the drawings have it.
    const j = s.profiles[id].journey;
    if (p === "free") (delete j.invite, delete j.draft);
    const mb = { name: "Marcus Bell", role: "Chief Revenue Officer" };
    switch (st) {
      case "note": pipe([e(1, CO.marcus, "reach", { ago: 1 }), e(2, CO.renee, "reach", { ago: 3 })]); break;
      case "way": pipe([e(1, CO.renee, "reach", { ago: 1 })]); break;
      case "nobody": pipe([e(1, CO.none, "reach", { ago: 1 })]); break;
      case "sent": pipe([e(1, CO.marcus, "sent", { ago: 0, due: -6, to: mb })]); break;
      case "asked": pipe([e(1, CO.renee, "sent", { ago: 0, due: -6, to: { name: "Iris Calmade", role: "Fractional CFO" }, channel: "intro", introId: `h4i${p}` })], [{ id: `h4i${p}`, companyId: CO.renee, introducer: { name: "Iris Calmade", role: "Fractional CFO" }, status: "asked", askedAt: iso(t0), entryId: `h4${st}${p}1` }]); break;
      case "reply": pipe([e(1, CO.marcus, "replied", { ago: 0, due: 0, to: mb, out: 5 })]); break;
      case "late": pipe([e(1, CO.marcus, "sent", { ago: 12, due: 6, to: mb }), e(2, CO.other, "sent", { ago: 5, due: 0, to: { name: "Dana Whitfield", role: "CEO" } }), e(3, CO.renee, "reach", { ago: 1 })]); break;
      case "done":
        pipe([e(1, CO.marcus, "sent", { ago: 2, due: -4, to: mb })]);
        break;
      case "steps":
        s.pipeline[id] = JSON.parse(JSON.stringify(s.pipeline[ID.LONG]).replaceAll('"pll', `"h4l${p}`));
        s.profiles[id].journey = { ...s.profiles[ID.NEW].journey, enrich: iso(t0 - 8 * DAY), mail: iso(t0 - 8 * DAY) };
        break;
      case "alone": delete s.paths[id]; delete s.network[id]; break;
      case "empty": delete s.paths[id]; delete s.network[id]; (s.moves ??= {})[id] = { done: {}, snoozed: away }; s.profiles[id].icp = { industries: ["Agriculture"], employees: ["10,000+"], countries: ["Iceland"] }; break;
      case "week4": {
        // Four weeks in, 20 deals, here every day. Two steps are still open: Slack, and an invite.
        const names = ["Renee Oduya", "Dana Whitfield", "June Park", "Eli Novak", "Ola Berg", "Ken Holt", "Mina Cho", "Ira Lund", "Bea Reed", "Rhea Stone", "Sam Vega"];
        const who = (n: number) => ({ name: names[n], role: n % 2 ? "CEO" : "COO" });
        const co = [...DEALS.map((x) => x[0]).filter((c) => c !== CO.marcus), ...MORE.map((x) => x[0])];
        const rows: [string, Parameters<typeof deal>[4]][] = [
          ["replied", { ago: 1, due: 0, to: who(0), value: 9000, out: 6 }], ["sent", { ago: 9, due: 4, to: who(1), value: 5000 }], ["sent", { ago: 5, due: 0, to: who(2) }], ["sent", { ago: 3, due: -2, to: who(3) }], ["sent", { ago: 2, due: -3, to: who(4) }],
          ["sent", { ago: 1, due: -4, to: who(5) }], ["replied", { ago: 3, due: -1, to: who(6) }], ["meeting", { ago: 2, due: -2, to: who(7), value: 7000 }], ["meeting", { ago: 4, due: -3, to: who(8) }], ["proposal", { ago: 4, due: -3, to: who(9), value: 12000 }],
          ["won", { ago: 6, to: who(10), value: 8000, won: { pricing: "monthly", rate: 8000, hours: null, start: iso(t0).slice(0, 7), months: null, merlin: true, at: iso(t0 - 6 * DAY) } }],
        ];
        const reach = [1, 2, 4, 6, 9, 12, 15, 20];
        const all = [...rows, ...reach.map((ago) => ["reach", { ago }] as (typeof rows)[number])];
        pipe([e(0, CO.marcus, "sent", { ago: 7, due: 2, to: mb, value: 6000 }), ...all.map(([stage, o], n) => e(n + 1, co[n], stage, o))]);
        delete j.invite, delete j.slackEmail;
        // Here every day: each first was shown on its own day.
        s.profiles[id].milestones = { sent: iso(t0 - 18 * DAY), replied: iso(t0 - 12 * DAY), won: iso(t0 - 6 * DAY) };
        break;
      }
      case "away":
        // Nothing connected, every step left put away last week, and the one deal was lost.
        delete s.paths[id]; delete s.network[id];
        for (const k of Object.keys(j)) delete j[k];
        pipe([{ ...e(1, CO.other, "lost", { ago: 6, to: mb }), dates: { sent: iso(t0 - 15 * DAY), lost: iso(t0 - 6 * DAY) } }]);
        s.profiles[id].lookOffers = Object.fromEntries(["slack", "network", "invite", "explore"].map((k) => [k, iso(t0 - 7 * DAY)]));
        // The guided session, finished last week; LinkedIn was asked for the file since.
        s.profiles[id].firstday = { at: iso(t0 - 20 * DAY), done: iso(t0 - 20 * DAY) };
        s.profiles[id].session = { at: iso(t0 - 20 * DAY), done: iso(t0 - 20 * DAY), later: ["people", "alerts", "invite"] };
        s.profiles[id].linkedinRequestedAt = iso(t0 - 3 * DAY);
        break;
      case "stop":
        // The guided session is half done (Slack is next), and someone wrote back.
        pipe([e(1, CO.marcus, "replied", { ago: 0, due: 0, to: mb, out: 5 })]);
        delete j.slackEmail, delete j.invite;
        s.profiles[id].firstday = { at: iso(t0 - 6 * DAY), done: iso(t0 - 6 * DAY) };
        s.profiles[id].session = { at: iso(t0 - 6 * DAY) };
        break;
      case "first":
        // Set up five days ago, and the first company is still waiting for them.
        s.profiles[id].firstday = { at: iso(t0 - 5 * DAY), done: iso(t0 - 5 * DAY), company: CO.renee, picks: [CO.renee, ...PICKABLE.map((x) => x[0])].slice(0, 5) };
        break;
      case "ended":
      case "endedaha":
      case "endedgave":
        s.billing.members[id] = { trialStartedAt: iso(t0 - 16 * DAY), trialEndsAt: iso(t0 - 2 * DAY), notices: { trialEndedSeen: iso(t0 - DAY) } };
        // This one's trial ended six weeks ago, and they have closed nothing.
        if (st === "ended") s.billing.members[id] = { trialStartedAt: iso(t0 - 56 * DAY), trialEndsAt: iso(t0 - 42 * DAY) };
        // Two of the day's companies were open while it lasted.
        (s.planOpens ??= {})[id] = Object.fromEntries([PICKABLE[0], PICKABLE[3]].map((x) => [x[0], iso(t0 - 20 * DAY)]));
        if (st === "ended") delete s.paths[id], delete s.network[id];
        // One company they gave up on, open to them, with facts missing: the card asks for those.
        else if (st === "endedgave") pipe([{ ...e(1, CO.renee, "lost", { ago: 20 }), dates: { lost: iso(t0 - 20 * DAY) } }]);
        else pipe([e(1, CO.marcus, "sent", { ago: 6, due: -2, to: mb }), e(2, CO.renee, "reach", { ago: 3 })]);
        break;
    }
  };
  for (const st of STATES) for (const p of ["pro", "free"] as const) if (p === "free" || !st.startsWith("ended")) one(st, p);
  for (const [file, x] of [[sf, seed], [f, s]] as const) writeFileSync(file, NAMES.reduce((t, [a, b]) => t.replaceAll(a, b), JSON.stringify(x)));
}
