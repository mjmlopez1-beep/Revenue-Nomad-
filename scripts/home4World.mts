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
export const STATES = ["target", "note", "way", "nobody", "asked", "sent", "reply", "late", "done", "steps", "alone", "empty", "ended", "endedaha"] as const;
export type State4 = (typeof STATES)[number];
export type Plan4 = "pro" | "free";
export const tok4 = (s: State4, p: Plan4) => `tok-home4-${s}-${p}-01`;
export const id4 = (s: State4, p: Plan4) => `mem_h4_${s}_${p}`;

export function writeHome4(dir: string, t0 = Date.now()): void {
  writeWorld(dir, t0);
  const [sf, f] = ["intel-seed.json", "intel.json"].map((x) => path.join(dir, x));
  const seed = JSON.parse(readFileSync(sf, "utf8"));
  const s = JSON.parse(readFileSync(f, "utf8"));
  const iso = (ms: number) => new Date(ms).toISOString();
  for (const c of seed.companies) if (PLACE[c.id]) [c.fields.industry, c.fields.employees, c.fields.hq] = PLACE[c.id];
  const CO = { marcus: "c_lpjunipergr", renee: "c_lphalcyon", none: "c_lpporthaven", other: "c_lptidewater" };
  const away = Object.fromEntries([...PICKABLE, ...DEALS].map((x) => [x[0], iso(t0 + 6 * DAY)]));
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
        // Every company put away for the week.
        (s.moves ??= {})[id] = { done: {}, snoozed: away };
        break;
      case "steps":
        s.pipeline[id] = JSON.parse(JSON.stringify(s.pipeline[ID.LONG]).replaceAll('"pll', `"h4l${p}`));
        s.profiles[id].journey = { ...s.profiles[ID.NEW].journey, enrich: iso(t0 - 8 * DAY), mail: iso(t0 - 8 * DAY) };
        break;
      case "alone": delete s.paths[id]; delete s.network[id]; break;
      case "empty": delete s.paths[id]; delete s.network[id]; (s.moves ??= {})[id] = { done: {}, snoozed: away }; s.profiles[id].icp = { industries: ["Agriculture"], employees: ["10,000+"], countries: ["Iceland"] }; break;
      case "ended":
      case "endedaha":
        s.billing.members[id] = { trialStartedAt: iso(t0 - 16 * DAY), trialEndsAt: iso(t0 - 2 * DAY), notices: { trialEndedSeen: iso(t0 - DAY) } };
        if (st === "ended") delete s.paths[id], delete s.network[id];
        else pipe([e(1, CO.marcus, "sent", { ago: 6, due: -2, to: mb }), e(2, CO.renee, "reach", { ago: 3 })]);
        break;
    }
  };
  for (const st of STATES) for (const p of ["pro", "free"] as const) if (p === "free" || !st.startsWith("ended")) one(st, p);
  for (const [file, x] of [[sf, seed], [f, s]] as const) writeFileSync(file, NAMES.reduce((t, [a, b]) => t.replaceAll(a, b), JSON.stringify(x)));
}
