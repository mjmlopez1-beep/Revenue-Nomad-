/**
 * The companies a member could help now by what Crystal Ball sees there, with no past hire and no way in needed (RN_NEED,
 * lib/need.ts). Its rows, its order and its rules (the ideal client, the member's own companies, "Not for me"): nothing is ranked
 * or judged a second time here. Server only.
 *
 * On Free it is the ten companies their Crystal Ball lists and no other (FREE_LIST_MAX): one more would say that a company they
 * can't see there has a sign.
 */
import { loadSeed, loadState, memberByToken, moveState, needFor, tableInternals as T, type State } from "./table";
import { crystalList } from "./moves";
import { isOpen, pipelineHidden } from "./pipeline";
import { FROM_POSTINGS, needSign } from "./need";
import { radarView, readsNow } from "./radar";
import { FREE_LIST_MAX, type RadarSigView } from "./radar/types";
import { rowWithout, type Uncleared } from "./scan/clearedOnFile";

/** The companies the member said Not now to and that are not back yet, by public id. */
const notNowIds = (s: State, memberId: string, nowMs: number): string[] => Object.entries(s.moves?.[memberId]?.snoozed ?? {}).flatMap(([id, until]) => (Date.parse(until) > nowMs ? [T.pubId(id)] : []));

/** By public id, in Crystal Ball's order: the sign there. Null while the switch is off for them. `without`: the open roles the calling app is not given. */
export async function needSigns(token: string | null, nowMs = Date.now(), without?: Uncleared): Promise<Map<string, RadarSigView> | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m || !needFor(seed, s, m)) return null;
  const view = await radarView(token, null, new Date(nowMs).toISOString(), "30d");
  const out = new Map<string, RadarSigView>();
  if (!view?.ready) return out;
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
  return out;
}
/** The same, with the companies the member said Not now to: Opportunities leaves those out, whatever it would list them for. */
export async function needNow(token: string | null, nowMs = Date.now()): Promise<{ said: Map<string, RadarSigView>; signs: string[]; off: string[]; bought: Map<string, string> } | null> {
  const said = await needSigns(token, nowMs);
  if (!said) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  // The company one of them acquired, by name: for the rows whose own company the member can see (lib/targetsPage.ts).
  const bought = new Map<string, string>();
  if ([...said.values()].some((g) => g.say?.news === "joined"))
    for (const [id, rec] of Object.entries(s.news ?? {})) {
      const g = said.get(T.pubId(id));
      const e = g?.say?.news === "joined" ? rec.ev?.find((x) => x.k === "joined" && x.who && !x.signed && x.on === g.at) : undefined;
      if (e) bought.set(T.pubId(id), e.who!);
    }
  return { said, signs: [...said.keys()], off: m ? notNowIds(s, m.id, nowMs) : [], bought };
}
