/**
 * The ten fresh companies: what Merlin says of companies nobody tuned a rule on, against what their own pages say.
 * Run after a release, by hand:
 *
 *   npx tsx scripts/fresh-ten.mts <folder>
 *
 * The folder stays outside the repository (real companies) and holds:
 *   answers.json       [Answer]: written by a person from the pages, BEFORE Merlin's record is opened. A part left out
 *                      could not be read there and is counted as not proven, never as right.
 *   merlin/<id>.json   what the connector's get_company answered for each, saved whole.
 *   known.json         optional: ids already checked in an earlier round. One of them in the ten stops the run.
 *
 * It prints counts and, for each line that is wrong, the company's id and the part. It ends with 1 when a fact is wrong
 * or the set is not ten. No network, nothing written.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export interface AnswerRole {
  /** Words of the title, as the posting has them. */
  title: string;
  state: "open" | "closed";
  /** The role is at another company than this one. */
  elsewhere?: boolean;
  /** As the posting says it: "20", "10-20"; null: it leaves them open or says none. Left out: could not tell. */
  hours?: string | null;
  /** "$90-$110/hr"; null: it gives none. */
  rate?: string | null;
  leader?: boolean;
}
export interface Answer {
  id: string;
  /** "Denver, Colorado". */
  hq?: string;
  employees?: string;
  /** Every label that would be fair. */
  industry?: string[];
  /** The text on file as its About says what the company does. Judged by a person once the record is open. */
  aboutFair?: boolean;
  /** It sells fractional people: its seats are its product. */
  sellsFractionals?: boolean;
  /** Everyone on its pages who leads a function. Left out: no page names them. */
  leaders?: { name?: string; title: string }[];
  /** Advisers, investors, customers and former people its pages name. */
  notStaff?: string[];
  roles?: AnswerRole[];
}
export type Mark = "right" | "wrong" | "missing" | "not proven";
export interface Line { id: string; part: string; mark: Mark }

type Rec = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const norm = (s: unknown) => String(s ?? "").normalize("NFKD").toLowerCase().replace(/[\u2013\u2014]/g, "-").replace(/[^a-z0-9$-]+/g, " ").trim();
const sameName = (a: unknown, b: unknown) => !!norm(a) && norm(a) === norm(b);
/** The numbers of a pay or a week, in order: "$90–$110/hr" and "$90 to $110 an hour" are the same. */
const nums = (s: unknown) => (String(s ?? "").match(/\d[\d,.]*k?/gi) ?? []).map((x) => { const n = Number(x.replace(/[,k]/gi, "").replace(/\.$/, "")); return /k$/i.test(x) ? n * 1000 : n; }).join("-");
const said = (v: unknown) => typeof v === "string" && !!v && !/^(?:no rate posted|locked|not read yet)/i.test(v);
const day = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ""));

/** What one record says against its answer, and against itself. */
export function judge(a: Answer, m: Rec): Line[] {
  const out: Line[] = [];
  const add = (part: string, mark: Mark) => void out.push({ id: a.id, part, mark });
  const fact = (part: string, want: string[] | undefined, got: unknown) => add(part, !want ? "not proven" : !said(got) ? "missing" : want.some((w) => norm(w) === norm(got)) ? "right" : "wrong");
  // A state or a country alone is a true place that says less.
  const hq = said(m.hq) ? norm(m.hq) : "";
  add("headquarters", !a.hq ? "not proven" : !hq ? "missing" : norm(a.hq) === hq ? "right" : norm(a.hq).endsWith(` ${hq}`) || hq === "united states" && m.country === "United States" ? "missing" : "wrong");
  fact("size", a.employees ? [a.employees] : undefined, m.employees);
  fact("industry", a.industry, m.industry);
  add("about", a.aboutFair === undefined ? "not proven" : !said(m.about) ? "missing" : a.aboutFair ? "right" : "wrong");

  const site = ((m.people ?? []) as Rec[]).filter((p) => /website/i.test(String(p.source ?? "")) && said(p.name));
  for (const p of site) {
    const one = a.leaders?.find((l) => sameName(l.name, p.name));
    add(`person ${p.id}`, a.notStaff?.some((n) => sameName(n, p.name)) ? "wrong" : !a.leaders ? "not proven" : one ? (norm(one.title) === norm(p.title) ? "right" : "wrong") : "wrong");
  }
  for (const l of a.leaders ?? []) if (l.name && !site.some((p) => sameName(p.name, l.name))) add("a leader its pages name", "missing");

  const seats = (m.seats ?? []) as Rec[];
  const openRoles = ((m.read?.open_roles ?? []) as Rec[]);
  for (const r of a.roles ?? []) {
    const seat = seats.find((s) => norm(s.role) === norm(r.title));
    const listed = openRoles.find((s) => norm(s.title) === norm(r.title));
    const open = (!!seat?.open_role && !seat.note) || !!listed;
    if (!seat && !listed) {
      add("role", r.elsewhere || r.state === "closed" ? "right" : "missing");
      continue;
    }
    add("role: open or closed", r.elsewhere ? (listed || (m.hiring_now ?? []).includes(seat?.function) ? "wrong" : "right") : open === (r.state === "open") ? "right" : seat?.note ? "missing" : "wrong");
    if (r.leader !== undefined && listed) add("role: a leader's seat", !!listed.leader_seat === r.leader ? "right" : "wrong");
    for (const [part, want, got] of [["hours", r.hours, seat?.posted_hours], ["rate", r.rate, seat?.posted_rate]] as const) {
      if (!seat) continue;
      add(`role: ${part}`, want === undefined ? "not proven" : want === null ? (said(got) ? "wrong" : "right") : !said(got) ? "missing" : nums(want) === nums(got) ? "right" : "wrong");
    }
  }
  if (a.sellsFractionals !== undefined) add("hires fractionals", a.sellsFractionals && Number(m.fractional_hires ?? 0) > 0 ? "wrong" : "right");

  // The record against itself: a page is not needed to see these.
  const says = `${m.why ?? ""} ${m.fit_reason ?? ""}`;
  const own = (part: string, bad: boolean) => add(`itself: ${part}`, bad ? "wrong" : "right");
  own("a member story", /member stor(?:y|ies)/i.test(says) && !seats.some((s) => !s.open_role && !s.listed_since));
  own("only full-time seats", /full-time (?:only|seat)|only full-time/i.test(says) && !seats.some((s) => /full-time/i.test(String(s.type ?? ""))));
  own("closed and open at once", seats.some((s) => s.closed && openRoles.some((o) => norm(o.title) === norm(s.role))));
  own("hiring now with nothing open", (m.buying_signals ?? []).some((x: unknown) => /^hiring now/i.test(String(x))) && !openRoles.length);
  return out;
}

export function count(lines: Line[]): Record<Mark, number> {
  const n: Record<Mark, number> = { right: 0, wrong: 0, missing: 0, "not proven": 0 };
  for (const l of lines) n[l.mark]++;
  return n;
}

/** The whole folder. Throws when the set cannot count as a fresh ten. */
export function run(folder: string): { lines: Line[]; undated: number } {
  const json = (f: string) => JSON.parse(readFileSync(path.join(folder, f), "utf8"));
  const answers = json("answers.json") as Answer[];
  if (answers.length !== 10 || new Set(answers.map((a) => a.id)).size !== 10) throw new Error(`answers.json has ${answers.length} companies, the test takes ten different ones`);
  const known = new Set<string>(existsSync(path.join(folder, "known.json")) ? json("known.json") : []);
  if (answers.some((a) => known.has(a.id))) throw new Error("a company in the ten was checked before");
  let undated = 0;
  const lines = answers.flatMap((a) => {
    const m = json(`merlin/${a.id}.json`) as Rec;
    if (m.id !== a.id) throw new Error(`merlin/${a.id}.json is another company's record`);
    if (!day(m.website_read)) undated++;
    return judge(a, m);
  });
  return { lines, undated };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const folder = process.argv[2];
  if (!folder) {
    console.error("npx tsx scripts/fresh-ten.mts <folder with answers.json and merlin/>");
    process.exit(2);
  }
  const { lines, undated } = run(path.resolve(folder));
  const n = count(lines);
  for (const l of lines) if (l.mark === "wrong") console.log(`WRONG ${l.id} ${l.part}`);
  console.log(`${n.right} right, ${n.wrong} wrong, ${n.missing} missing, ${n["not proven"]} not proven. ${undated} of 10 websites not read yet.`);
  process.exit(n.wrong ? 1 : 0);
}
