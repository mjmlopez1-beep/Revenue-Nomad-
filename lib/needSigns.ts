/**
 * The companies a member could help now by what Crystal Ball sees there, with no past hire and no way in needed (RN_NEED,
 * lib/need.ts). Its rows, its order and its rules (the ideal client, the member's own companies, "Not for me"): nothing is ranked
 * or judged a second time here. Server only.
 *
 * Merlin's picks lead (lib/picks/engine.ts): a whole pick is in the list whatever day its change was, and where one stands is `ranks`.
 *
 * On Free it is the ten companies their Crystal Ball lists and no other (FREE_LIST_MAX): one more would say that a company they
 * can't see there has a sign. Its picks only order those ten.
 */
import { loadSeed, loadState, memberByToken, moveState, needFor, tableInternals as T, type State } from "./table";
import { crystalList } from "./moves";
import { isOpen, pipelineHidden } from "./pipeline";
import { FROM_POSTINGS, needSign } from "./need";
import { radarView, readsNow } from "./radar";
import { FREE_LIST_MAX, type RadarSigView } from "./radar/types";
import { awayFor, changeSaid, fillWith, picksFor, placeAt, signOf, twoChanges } from "./picks/engine";
import { bare, newsValues } from "./picks/say";
import { newsFacts } from "./news/proof";
import { rowWithout, type Uncleared } from "./scan/clearedOnFile";

/** The companies the member said Not now to and that are not back yet, by public id. */
const notNowIds = (s: State, memberId: string, nowMs: number): string[] => Object.entries(s.moves?.[memberId]?.snoozed ?? {}).flatMap(([id, until]) => (Date.parse(until) > nowMs ? [T.pubId(id)] : []));

interface Read {
  said: Map<string, RadarSigView>;
  /** Every company with a reason, a whole pick with no line of its own among them. */
  ids: string[];
  /** Where a company stands in every list (lib/picks/engine.ts placeOf): higher is first, -1 for one they put away. Never shown. */
  ranks: Record<string, number>;
  /** The whole picks, best first. */
  whole: string[];
  /** What happened at a company Crystal Ball lists nothing for, in one line. */
  change: (id: string) => RadarSigView | null;
  /** The ones there only to fill a short list: a longer list leaves them out. */
  filled: ReadonlySet<string>;
}
/** By public id, whole picks first, then in Crystal Ball's order: the sign there. Null while the switch is off for them. `without`: the open roles the calling app is not given. */
export async function needSigns(token: string | null, nowMs = Date.now(), without?: Uncleared): Promise<Map<string, RadarSigView> | null> {
  return (await readNeed(token, nowMs, without))?.said ?? null;
}
export async function readNeed(token: string | null, nowMs: number, without?: Uncleared): Promise<Read | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m || !needFor(seed, s, m)) return null;
  const view = await radarView(token, null, new Date(nowMs).toISOString(), "30d");
  const out = new Map<string, RadarSigView>();
  if (!view?.ready) return { said: out, ids: [], ranks: {}, whole: [], change: () => null, filled: new Set() };
  let rows = view.rows;
  if (view.freeCap) {
    // The page leads with today's free move. Until the page has picked one, that one takes a place of the ten that nobody knows yet.
    const st = await moveState(token, nowMs);
    const free = st?.free && !st.hidden.has(st.free) ? st.free : null;
    const led = crystalList(view, free ? [free] : []);
    rows = led.rows.slice(0, led.todayMoves?.length ? FREE_LIST_MAX : FREE_LIST_MAX - 1);
  }
  // Not now to one of the day's companies, and a deal put off or closed for as long as today's moves leave it out: no sign brings
  // either back. A deal that is open stays in the list, as it does for the other ways in.
  const log = s.pipeline?.[m.id];
  const live = new Set((log?.entries ?? []).filter((e) => isOpen(e.stage)).map((e) => e.companyId));
  const off = new Set([
    ...notNowIds(s, m.id, nowMs),
    ...[...pipelineHidden(log, nowMs)].flatMap((id) => (live.has(id) ? [] : [T.pubId(id)])),
  ]);
  // Asked only where a sign stands on a posting: it reads the pass every member shares.
  const reads = rows.some((r) => r.sigs?.some((g) => g.at && FROM_POSTINGS.has(g.kind))) ? await readsNow(seed, s, m, nowMs) : () => false;
  for (const row of rows) {
    if (off.has(row.id)) continue;
    const left = without ? rowWithout(row, without) : row;
    const sign = left && needSign(left, (kind) => reads(row.id, kind));
    if (sign) out.set(row.id, sign);
  }
  const got = await picksFor(token, nowMs).catch((e) => (console.error("picks not read", e), null));
  const picks = got?.picks;
  const g = T.graph(seed, s);
  const ranks: Record<string, number> = {};
  // Left out, put off or closed by the member: last, and never there to fill a short list.
  const away = awayFor(s, m.id, {}, nowMs);
  for (const id of new Set([...Object.keys(s.radar?.members?.[m.id]?.out ?? {}), ...Object.keys(s.moves?.[m.id]?.snoozed ?? {}), ...pipelineHidden(log, nowMs)])) if (!live.has(id) && away(id)) ranks[T.pubId(id)] = -1;
  if (!picks) return { said: out, ids: [...out.keys()], ranks, whole: [], change: () => null, filled: new Set() };
  const mine = view.freeCap ? new Set(out.keys()) : null;
  // Only true of it, while something happened there too: the row says what happened.
  for (const [id, sign] of out) {
    const co = sign.state ? T.companyOf(g, id) : null;
    const newer = co && changeSaid(got!, co, nowMs);
    if (newer) out.set(id, newer);
  }
  // Two things happened there: in the list whatever day they were, as a whole pick is. Never on Free (above).
  if (!mine) for (const [id, sign] of twoChanges(got!, nowMs)) if (!off.has(T.pubId(id)) && !out.has(T.pubId(id))) out.set(T.pubId(id), sign);
  const whole = picks.whole.map((r) => ({ r, id: T.pubId(r.companyId) })).filter((x) => !off.has(x.id) && (!mine || mine.has(x.id)));
  // Fewer than five stand out: filled up to that with companies where one thing happened that Crystal Ball has no signal for.
  const filled = new Set<string>();
  const seen = new Set([...whole.map((x) => x.id), ...out.keys()]);
  if (!mine) for (const [id, sign] of fillWith(got!, nowMs, seen.size, (id) => off.has(T.pubId(id)) || seen.has(T.pubId(id)))) filled.add(T.pubId(id)), out.set(T.pubId(id), sign);
  for (const id of picks.count.keys()) {
    const p = T.pubId(id);
    if ((!mine || mine.has(p) || picks.roles.has(id)) && !(p in ranks)) ranks[p] = placeAt(got!, id, !!out.get(p) && !out.get(p)!.state, nowMs);
  }
  const said = new Map<string, RadarSigView>();
  whole.forEach(({ r, id }) => {
    const seen = out.get(id);
    const sign = seen && !seen.state ? seen : signOf(got!, r, nowMs) ?? seen;
    if (sign) said.set(id, sign);
  });
  for (const [id, sign] of out) if (!said.has(id)) said.set(id, sign);
  return { said, ids: [...new Set([...whole.map((x) => x.id), ...said.keys()])], ranks, whole: whole.map((x) => x.id), filled, change: (id) => ((co) => (co && !mine ? changeSaid(got!, co, nowMs) : null))(T.companyOf(g, id)) };
}
/**
 * The same, with the companies the member said Not now to: Opportunities leaves those out, whatever it would list them for. Each sign
 * with what its line names (whom it acquired, where it is opening), and with none of it at a company the member can't see.
 */
export async function needNow(token: string | null, nowMs = Date.now()): Promise<{ said: Map<string, RadarSigView>; signs: string[]; off: string[]; picks: Record<string, number> } | null> {
  const read = await readNeed(token, nowMs);
  if (!read) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  const events = [...read.said.values()].some((g) => g.kind === "news" && g.say?.news && !g.say.vague) ? new Map(Object.entries(s.news ?? {}).map(([id, r]) => [T.pubId(id), r.ev ?? []] as const)) : null;
  const said = new Map([...read.said].map(([id, g]) => {
    const e = g.kind === "news" && g.say?.news && !g.say.vague ? events?.get(id)?.find((x) => x.on === g.at && newsFacts(x).news === g.say!.news && !newsFacts(x).vague) : undefined;
    return [id, e ? { ...g, say: { ...g.say, ...newsValues(e) } } : g] as const;
  }));
  const co = m && T.graph(seed, s);
  if (co) for (const [id, g] of said) if (((x) => !x || T.lockedTo(seed, s, m, x))(T.companyOf(co, id))) said.set(id, bare(g));
  return { said, signs: read.ids, off: m ? notNowIds(s, m.id, nowMs) : [], picks: read.ranks };
}
