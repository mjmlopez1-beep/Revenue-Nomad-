/**
 * GET /api/table?today=1[&since=ISO] (TodayView in lib/viewWire.ts): what Home draws before the
 * full view arrives. The member, their plan, Crystal Ball's top 4 of its latest day led by today's
 * moves (lib/moves.ts crystalList: one ranking; radarView's own rows, so a company is named only
 * where the member's table names it, Trial and Pro aside), today's moves (lib/movesView.ts: up to three of that day's companies,
 * each with who the member knows there from their own network) with their records exactly as the
 * table builds them (viewPatch), and with `since`, the counts for "Since Tuesday". A few KB, under
 * TODAY_MAX, built in milliseconds outside the view queue. Server side only.
 */
import { radarView } from "./radar";
import { companiesIn, freshCount, homeCounts, homeRows } from "./radar/types";
import { STARTER_CREDITS, contactInfo, todayCounts } from "./table";
import { emailEnabled } from "./email";
import { packCompany, type TodayView } from "./viewWire";
import { movesFor } from "./movesView";
import { crystalList } from "./moves";
import { blurMoves, blurRows } from "./look5/blur";

/** The most Today's answer carries: past it, its companies are left off from the last. */
export const TODAY_MAX = 20_000;
/** How far back &since= may reach (Crystal Ball keeps its days for less). */
const SINCE_MAX_MS = 60 * 86_400_000;
/** How many of the day's rows Today carries. */
const TODAY_ROWS = 4;

/** Null when the token is nobody's. */
export async function todayView(token: string | null, sinceRaw?: string | null, nowMs = Date.now()): Promise<TodayView | null> {
  const r = await radarView(token);
  if (!r) return null;
  const mv = await movesFor(token, { rv: r, nowMs });
  if (!mv) return null;
  // The day's top rows, and its first rows with an early signal (Home's card lists those, so a day led by posted roles
  // still shows them), with the counts Home's heading reads from the same rows.
  // One ranking (owner, Dec 16, 2026): Crystal Ball's top is Today's moves, in their order, then the rest of the day.
  const moveIds = mv.wire.list.map((w) => w.id);
  const moveRows = mv.wire.list.map((w) => w.row);
  const day = crystalList(r, moveIds, moveRows);
  const rows = homeRows(day.rows, TODAY_ROWS);
  const hc = homeCounts(r.rows);
  const me = mv.me;
  // A locked company's signals leave here without what would name it (RN_LOOK5).
  const list = blurMoves(mv.wire.list, r.today);
  const sinceMs = Date.parse(sinceRaw ?? "");
  const sinceIso = Number.isFinite(sinceMs) && sinceMs < nowMs && nowMs - sinceMs <= SINCE_MAX_MS ? new Date(sinceMs).toISOString() : null;
  const counts = sinceIso ? await todayCounts(token, sinceIso, me.function) : null;
  // Nothing in the last week: what Crystal Ball still holds in its own range (onboarding's list), so Home never says it is empty when it isn't.
  // Crystal Ball's own page opens on its default range (Radar.tsx, &range=auto): its nav count reads the same list, so the
  // number beside "Crystal Ball" is the number its page heading shows (messaging audit M14).
  // Free sees its top FREE_LIST_MAX (crystalList), so the count is that list's.
  const ranged0 = r.ready ? await radarView(token, null, new Date(nowMs).toISOString(), "auto") : null;
  const ranged = ranged0 ? crystalList(ranged0, moveIds, moveRows) : null;
  const listed = ranged ? ranged.rows.length : 0;
  // Of those, the ones new this week (freshCount): the nav badge and the trial card count only these.
  const fresh = ranged ? freshCount(ranged.rows, ranged.today) : 0;
  const total = !r.rows.length ? listed : 0;
  const out: TodayView = {
    me,
    ...(me.plan ? { plan: me.plan } : {}),
    freeCompany: !!me.freeCompany,
    radar: { day: r.day, fn: r.function, rows: blurRows(rows, r.today), ...(day.todayMoves ? { today: day.todayMoves } : {}), newCount: r.rows.length, predicted: hc.predicted, hiring: hc.hiring, ...(total ? { total } : {}), ...(ranged ? { listed, fresh } : {}), on: r.on, ready: r.ready },
    moves: { ...mv.wire, list: [] },
    ...(sinceIso && counts
      ? { since: { radar: companiesIn(r.days, (d) => d >= sinceIso.slice(0, 10)), roles: counts.roles, follows: counts.follows, sinceIso } }
      : {}),
    companies: [],
    starter: STARTER_CREDITS,
    email: emailEnabled(),
    contact: contactInfo(),
    ...(mv.version ? { version: mv.version } : {}),
  };
  // Each move with its company's record, in the moves' order, as many as fit: a move never goes without its record.
  let size = JSON.stringify(out).length;
  for (let k = 0; k < list.length; k++) {
    const packed = packCompany(mv.companies[k]);
    const n = JSON.stringify(packed).length + JSON.stringify(list[k]).length + 2;
    if (size + n > TODAY_MAX) break;
    out.moves!.list.push(list[k]);
    out.companies.push(packed);
    size += n;
  }
  return out;
}
