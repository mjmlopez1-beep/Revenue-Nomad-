/**
 * An ideal client asked of many companies at once (lib/list/kinds.ts) against today's rules asked of each one
 * (lib/idealClient.ts practiceFit, app/post/model.ts icpMatch, app/post/ui3/model.ts isGoodFit, lib/countRules.ts hiringFit):
 * the same order and the same marks, for random ideal clients and random facts: every criterion, every value on every pick
 * list, none, spellings, and values no list has. Then that every rule was really met, both ways, for every criterion:
 * a test that never asked would pass too. Pure, no server.
 *
 *   npx tsx scripts/test-list-kinds.mts [--clients 1500]      (LIST_SEED=n to run one again)
 */
import type { CompanyRec, Icp, IcpKey } from "../lib/tableTypes";
import * as IC from "../lib/idealClient";
import * as K from "../lib/list/kinds";
import { hiringFit } from "../lib/countRules";
import { coFitFacts, icpMatch } from "../app/post/model";
import { isGoodFit } from "../app/post/ui3/model";

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more)?.slice(0, 900)}`}`);
};
const args = process.argv.slice(2);
const CLIENTS = Number(args[args.indexOf("--clients") + 1]) || 1500;
const SEED = Number(process.env.LIST_SEED ?? Date.now() % 1_000_000);
let r0 = SEED;
const rnd = () => {
  // Whole 32-bit steps (mulberry32): a product past 2^53 loses its last digits, and the numbers soon go round in a short ring.
  let t = (r0 = (r0 + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const int = (n: number) => Math.floor(rnd() * n);
const pick = <X,>(xs: readonly X[]) => xs[int(xs.length)];

const COUNTRIES = ["United States", "US", "U.S.", "usa", "United States of America", "United Kingdom", "UK", "Canada", "Germany", "Made-up Land"];
const known = (k: IcpKey): readonly string[] => IC.ICP_OPTIONS[k] ?? COUNTRIES;
/** A value as a person or an old record may have it: as listed, in other letters, with spaces, or on no list at all. */
const spelled = (k: IcpKey): string => ((v) => (rnd() < 0.8 ? v : pick([v.toUpperCase(), v.toLowerCase(), ` ${v} `, v.replace(/–/g, "-"), "Not on any list", "?"])))(pick(known(k)));
const several = (k: IcpKey, most: number) => Array.from({ length: 1 + int(most) }, () => spelled(k));
/** An ideal client: blank, one part, a few, or nearly all of them; a part not asked is an empty list or is not there. */
const client = (): Icp | null => {
  if (rnd() < 0.03) return null;
  const share = pick([0, 0.1, 0.3, 0.5, 0.9, 1]);
  const out: Partial<Record<IcpKey, string[]>> = { industries: [], employees: [], revenue: [], countries: [] };
  for (const k of IC.ICP_KEYS) if (rnd() < share) out[k] = several(k, pick([1, 3, 12]));
  return out as Icp;
};
let id = 0;
/** A company record as the table has it: each fact on file, locked, empty, or never there. */
const company = (): CompanyRec => {
  const share = pick([0, 0.4, 0.8, 1]);
  const cells: Record<string, unknown> = {};
  for (const k of IC.ICP_KEYS) {
    if (k === "countries") continue;
    const v = k === "sellsTo" ? several(k, 3).join("; ") : spelled(k);
    cells[IC.ICP_FACT[k]] = rnd() < share ? { s: "value", v, ver: 0 } : pick([{ s: "empty" }, { s: "locked", ver: 0 }, undefined]);
  }
  return { id: `c_${id++}`, name: "x", hidden: false, cells, engagements: [], people: [], country: rnd() < share ? pick(COUNTRIES) : null, region: null } as unknown as CompanyRec;
};

const cs = Array.from({ length: 1200 }, company);
const facts = cs.map(coFitFacts);
const kinds = K.kindsOf(facts);
check("every company's facts are found again from the parts", facts.every((f, n) => IC.ICP_KEYS.every((k, b) => JSON.stringify(f[k] ?? []) === JSON.stringify(kinds.lists[b][kinds.at[b][n]]))));

/** What was met on the way: by criterion yes, no and not on file; each answer of each rule. */
const met = new Map<string, number>();
const hit = (x: string) => void met.set(x, (met.get(x) ?? 0) + 1);
let asked = 0;
let first: unknown = null;
let wrong = 0;
const step = Math.max(1, Math.floor(cs.length / 150));
for (let i = 0; i < CLIENTS; i++) {
  const icp = client();
  const got = K.kindAnswers(kinds, icp);
  // Every kind for some clients, a different few for the rest.
  const all = i % 50 === 0;
  for (let n = all ? 0 : int(step); n < cs.length; n += all ? 1 : step) {
    asked++;
    const pf = IC.practiceFit(icp, facts[n]);
    const m = icpMatch(icp, cs[n]);
    const h = hiringFit(icp, facts[n]);
    const good = isGoodFit({ band: pf.band, client: null });
    const want = (good ? K.GOOD_KIND : 0) | (m === "match" ? K.MATCH_KIND : 0) | (h === "fit" ? K.HIRING_KIND : 0);
    for (const k of IC.ICP_KEYS) if (pf.parts[k] !== undefined) hit(`${k} ${pf.parts[k]}`);
    hit(`match ${m}`), hit(`hiring ${h}`), hit(`band ${pf.band}`), hit(`asked ${pf.asked}`);
    if (h === "close" && IC.crystalFits(icp, facts[n])) hit("fits, but too little on file");
    if (got.order[n] !== IC.fitOrder(pf) || got.marks[n] !== want) if (!wrong++) first = { icp, facts: facts[n], order: [got.order[n], IC.fitOrder(pf)], marks: [got.marks[n], want] };
  }
}
check(`${CLIENTS} ideal clients, ${asked} answers: today's order and marks each time (LIST_SEED=${SEED})`, !wrong, { wrong, first });

/* ---------- each value against each, both ways round, one criterion at a time ---------- */
for (const k of IC.ICP_KEYS) {
  const vs = [...known(k), "Not on any list", known(k)[0].toUpperCase(), ` ${known(k)[0]} `];
  const one = vs.map((v) => ({ [k]: [v] }) as IC.FitFacts).concat([{}, { [k]: [] }, { [k]: [vs[0], vs[1]] }]);
  const ks = K.kindsOf(one);
  let bad: unknown = null;
  for (const v of vs) {
    const icp = { industries: [], employees: [], revenue: [], countries: [], [k]: [v] } as unknown as Icp;
    const got = K.kindAnswers(ks, icp);
    one.forEach((f, n) => {
      const pf = IC.practiceFit(icp, f);
      if (got.order[n] !== IC.fitOrder(pf) || !!(got.marks[n] & K.HIRING_KIND) !== (hiringFit(icp, f) === "fit")) bad ??= { want: v, have: f };
    });
  }
  check(`${k}: each of its ${vs.length} values against each`, !bad, bad);
}

/* ---------- it was really asked ---------- */
const must = [
  ...IC.ICP_KEYS.flatMap((k) => ["true", "false", "null"].map((p) => `${k} ${p}`)),
  ...["match", "maybe", "no", "null"].map((x) => `match ${x}`), ...["fit", "close", "outside"].map((x) => `hiring ${x}`),
  ...Object.keys(IC.BAND_RANK).map((x) => `band ${x}`), ...Array.from({ length: IC.ICP_KEYS.length + 1 }, (_, n) => `asked ${n}`), "fits, but too little on file",
];
const never = must.filter((x) => !met.get(x));
check(`every criterion yes, no and not on file, and every answer of every rule, was met (${must.length})`, !never.length, never);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
