/**
 * "Your first 3 companies" (RN_SETUP3, app/onboard/Setup3.tsx): GET /api/table?firstPicks=1. The companies Home would lead with,
 * best first, and the next ones behind them, so "Not now" and "Show me others" always have a true company to show. The same
 * ranking and the same words as Home (lib/movesView.ts movesFor, lib/dayList.ts picksOf). Nothing pads the list.
 *
 * `can` says what adding each one takes, so the page never opens a company that would cost a credit: a locked company opens here
 * only with one of the trial's opens or with Free's one free company of the day.
 */
import { picksOf, waysAt } from "./dayList";
import { movesFor } from "./movesView";
import { pipelineViewFor } from "./pipelineActions";
import { companyRecords } from "./company/records";
import { loadSeed, loadState, memberByToken, zoneOf } from "./table";
import { localDay, realZone } from "./localDay";
import { countryOf, regionOf, shown } from "@/app/post/model";
import { sizeWords } from "@/app/onboard/chipWords";
import type { FirstPick, FirstPicks } from "./firstPickTypes";

/** How many companies the page can go through: three at a time. */
export const FIRST_POOL_MAX = 12;

export async function firstPicks(token: string | null, zone: string | null = null, nowMs = Date.now()): Promise<FirstPicks | null> {
  if (!token) return null;
  const pipe = await pipelineViewFor(token, nowMs);
  if (!pipe) return null;
  const mv = await movesFor(token, { nowMs, tz: zone, pool: FIRST_POOL_MAX });
  // The shorter set-up only: off, there is nothing here to ask for.
  if (!mv?.me.setup3) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) return null;
  const tz = realZone(zone) ?? zoneOf(s, m.id);
  const free = mv.me.crystal === "one" ? mv.me.freeMove ?? null : null;
  // Free's one free company of the day leads: it is the one they can add now.
  const pool = (mv.pool ?? []).map((x) => ({ wire: x.wire, added: false }));
  const ordered = free ? [...pool.filter((x) => x.wire.id === free), ...pool.filter((x) => x.wire.id !== free)] : pool;
  const picks = picksOf({ ...mv, picks: ordered }, pipe, localDay(nowMs, tz), { ...waysAt(seed, s, m, nowMs), all: true });
  const open = picks.filter((p) => !p.co.locked).map((p) => p.co.id);
  const recs = open.length ? await companyRecords(token, open, { tz, nowMs, pipe, rows: new Map(ordered.map((x) => [x.wire.id, x.wire.row] as const)) }) : new Map();
  const co = new Map(mv.recs.map((c) => [c.id, c] as const));
  /** "SaaS · 51 to 200 people · Colorado" */
  const about = (id: string) => {
    const c = co.get(id);
    const emp = c && shown(c.cells.employees);
    return c ? [shown(c.cells.industry), emp && `${sizeWords(emp)} people`, regionOf(c) ?? countryOf(c)].filter(Boolean).join(" · ") : "";
  };
  const net = !!mv.me.started?.network;
  const sub = (p: (typeof picks)[number]): string => {
    const way = recs.get(p.co.id)?.wayIn;
    if (way && (way.kind === "know" || way.kind === "intro" || way.kind === "held")) return way.head;
    if (p.warm) return "You have a warm path there.";
    if (p.conn) return "You have a connection there.";
    // Said only when Merlin has their contacts to look in.
    if (net && !p.co.locked) return "You know nobody there yet.";
    return about(p.co.id) || p.signal;
  };
  return {
    picks: picks.map((p): FirstPick => ({ id: p.co.id, name: p.co.name, head: p.head, sub: sub(p), can: p.can })),
    ...(mv.me.proOpens ? { opens: mv.me.proOpens } : {}),
    ...(mv.me.crystal === "one" || mv.me.crystal === "used" ? { free: true as const } : {}),
  };
}
