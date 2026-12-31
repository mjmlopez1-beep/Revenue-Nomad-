/**
 * A locked company's signals, as they leave the server with RN_LOOK5: nothing that could be looked up to find its name. A raise,
 * an acquisition and new offices say that they happened and the month, never the amount, the place, the investor or the day.
 *
 * It runs on the answer, after the ranking (which needs the days). Pure.
 */
import { sigIsNew, type RadarRow, type RadarSigView, type RadarView } from "../radar/types";

const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*";
const DAY_IN = new RegExp(`\\s*(?:\\(|,\\s*|\\b(?:on|since|filed|in all)\\s+)*\\b${MONTH} \\d{1,2}(?:, \\d{4})?\\)?`, "g");
const MONEY = /\$\s?\d[\d.,]*\s*(?:million|billion|thousand|[kmb])?\b\+?/gi;
/** What can be looked up: money raised, a filing, an owner, a purchase, a new place. */
const TELLS = /\$\s?\d|\brais(?:ed|es|ing)\b|\bSEC\b|portfolio|\bacquir|\bmerged\b|new owner|under its owner|\bopening\b[^·;]*\b(?:in|office|place|site|location|plant|store)\b|new (?:office|market|location|site|place)/i;

const NEWS: Record<string, string> = {
  joined: "Acquired a company",
  market: "Opening in a new market",
  site: "Opening new offices",
  launch: "Launched a new product",
  ending: "Ending a product",
  cut: "Announced job cuts",
};
/** A kind whose whole line is replaced. */
function plain(g: Pick<RadarSigView, "kind" | "line" | "say">): string | null {
  switch (g.kind) {
    case "funding":
    case "second-raise":
      return "Raised money";
    case "investor-new-company":
      return "Joined an investor's portfolio";
    case "investor-add-on":
      return "Its owner bought another company";
    case "news": {
      const k = g.say?.news;
      if (k === "site" && /closing/i.test(g.line)) return "Closing a location";
      if (k === "market" && /new office/i.test(g.line)) return NEWS.site;
      if (k === "cut" && /closing/i.test(g.line)) return "Closing a location";
      return (k && NEWS[k]) || "In the news";
    }
    default:
      return null;
  }
}
/** A line of several parts: the parts that tell are said without their amount and day; the rest stay. */
export function scrub(text: string): string {
  return text
    .split(/\s·\s/)
    .filter((x) => !/\bSEC\b/.test(x) || !/^from\b/i.test(x))
    .map((x) => (TELLS.test(x) ? x.replace(/\s*[;,]?\s*SEC filing\b[^·;]*/gi, "").replace(MONEY, "money").replace(DAY_IN, "").replace(/\bportfolio of [^·;,.]+/gi, "portfolio").replace(/\bin (?:all )?money\b/gi, "").replace(/raised (?:an? )?(?:Series [A-Z]\d?|Seed|Pre-seed|Bridge)\b(?: \(?money\)?)?/gi, "raised money").replace(/\bopening ([^·;,.]*?)\s+in [A-Z][^·;.]*/g, "opening $1").replace(/\s{2,}/g, " ").trim() : x))
    .filter(Boolean)
    .join(" · ");
}
const tells = (g: RadarSigView): boolean => plain(g) !== null || TELLS.test(g.line);

export function blurSig(g: RadarSigView, today: string): RadarSigView {
  const { at, seen, whyNow, say, checked, ...rest } = g;
  if (!tells(g)) return whyNow && TELLS.test(whyNow) ? { ...g, whyNow: scrub(whyNow) } : g;
  const line = plain(g) ?? scrub(g.line);
  const month = (at ?? seen)?.slice(0, 7);
  const facts = say ? { ...say } : null;
  if (facts) delete facts.co;
  return { ...rest, line, ...(facts && Object.keys(facts).length ? { say: facts } : {}), ...(checked && g.ongoing ? { checked } : {}), ...(month ? { month } : {}), ...(sigIsNew(g, today) ? { fresh: true as const } : {}) };
}

/** One row of Crystal Ball. A company the member can see is untouched. */
export function blurRow(row: RadarRow, today: string): RadarRow {
  if (!row.locked) return row;
  const sigs = row.sigs?.map((g) => blurSig(g, today));
  const changed = row.sigs?.some((g, k) => sigs![k] !== g);
  const lineOf = (x: string, k: number) => plain({ kind: row.kinds[k] ?? row.kinds[0], line: x }) ?? (TELLS.test(x) ? scrub(x) : x);
  const lines = row.sigs && row.sigs.length === row.lines.length ? row.lines.map((x, k) => (sigs![k] !== row.sigs![k] ? sigs![k].line : x)) : row.lines.map(lineOf);
  const notes = row.notes?.map((x) => (TELLS.test(x) ? x.split(" · ")[0].replace(TELLS, "").trim() : x));
  const { day, ...rest } = row;
  // The day a range lists it on is the day it happened, for a signal that tells.
  const told = !!changed || lines.some((x, k) => x !== row.lines[k]);
  return { ...rest, ...(day && !told ? { day } : {}), lines, ...(notes ? { notes } : {}), ...(sigs ? { sigs } : {}), ...(row.more ? { more: row.more.map((g) => blurSig(g, today)) } : {}) };
}
/**
 * A whole answer. "Today" would say the exact day of what it lists, so a locked company there for such a signal alone is left out.
 */
export function blurRows(rows: readonly RadarRow[], today: string, range?: string | null): RadarRow[] {
  return rows.flatMap((r) => {
    if (!r.locked) return [r];
    const now = r.sigs?.filter((g) => (g.at ?? "") >= today) ?? [];
    if (range === "today" && now.length > 0 && now.every(tells)) return [];
    return [blurRow(r, today)];
  });
}
/** A Crystal Ball page's answer: its list, and "Not in your ball". Nothing in it is locked for a member without RN_LOOK5 (lib/radar marks it). */
export function blurView<V extends Pick<RadarView, "rows" | "today" | "range" | "out">>(v: V): V {
  if (!v.rows.some((r) => r.locked) && !v.out?.some((r) => r.locked)) return v;
  return { ...v, rows: blurRows(v.rows, v.today, v.range), ...(v.out ? { out: v.out.map((r) => (r.locked && r.line && TELLS.test(r.line) ? { ...r, at: `${r.at.slice(0, 7)}-01T12:00:00.000Z`, line: scrub(r.line) } : r)) } : {}) };
}
/** Today's moves, the same. */
export const blurMoves = <L extends { row: RadarRow }>(list: readonly L[], today: string): L[] => list.map((x) => (x.row.locked ? { ...x, row: blurRow(x.row, today) } : x));
