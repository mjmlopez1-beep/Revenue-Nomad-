/**
 * Opportunity evidence as the pages read it (lib/opportunity.ts): each page turns what it holds about a company (Home a
 * move, Companies a row, the company page its best route) into the same input, so the five parts, the skip advice and
 * the next step agree wherever the company shows. Pure.
 */
import type { Me } from "@/lib/tableTypes";
import type { RadarRow } from "@/lib/radar/types";
import { buildMove, type Move, type MoveWire } from "@/lib/moves";
import type { RouteView, WarmRow } from "@/lib/paths/types";
import { canIntroduce, catchUpRoute, helloRoute, metFirst, thereNow } from "@/lib/paths/ties";
import type { RoleWork } from "@/lib/roleWork";
import { opportunity, wayOfMove, type OppWay, type Opportunity } from "@/lib/opportunity";
import { coFitFacts, type CoInfo } from "../model";

type OppMe = Pick<Me, "function" | "icp" | "proof" | "clients">;
/** The name the member may see: a locked company has none unless their plan shows it. */
export const oppName = (i: CoInfo): string | null => (i.c.hidden ? i.c.shownName ?? null : i.c.name);
const words = (t: string) => t.trim().split(/\s+/).length;

function build(i: CoInfo, row: RadarRow | null, way: OppWay, me: OppMe, name: string | null, now: number): Opportunity {
  return opportunity({ c: i.c, facts: coFitFacts(i.c), row, way, me: { function: me.function ?? null, icp: me.icp ?? null, proof: me.proof ?? null, clients: me.clients ?? null }, name, now });
}

/** Home: a move's company, by the same way in its drafted note reads. */
export const oppOfMove = (i: CoInfo, row: RadarRow, m: Pick<Move, "way" | "name">, me: OppMe, now = Date.now()): Opportunity => build(i, row, wayOfMove(m, me), me, m.name ?? oppName(i), now);

/** Companies: a row's warm path (Warm Paths' own row for it), else an open role, else nothing yet. */
export function wayOfWarm(warm: WarmRow | null, role: { title: string; work?: RoleWork | null; noLink?: true } | null): OppWay {
  if (warm && warm.via && warm.src !== "direct" && warm.person) {
    const d = warm.route?.decider;
    if (warm.direct) return { kind: "know", name: warm.person.name, title: warm.person.sub, decides: !d?.company, warm: warm.level === "warm", met: !warm.route?.cold };
    return { kind: "intro", name: warm.person.name, target: d && !d.locked && !d.company ? d.label : null, warm: warm.level === "warm", ...(warm.route?.catchUp ? { ...(warm.route.past ? { undated: true as const } : { now: true }), touched: !!warm.route.met } : {}), ...(warm.route?.intro ? { knows: true } : {}), ...(warm.route?.hello ? { hello: true } : {}) };
  }
  if (warm && warm.via && warm.src !== "direct") return { kind: "holder", name: null, connected: false };
  if (warm && warm.src === "direct" && warm.person) return { kind: "buyer", name: warm.person.name, title: warm.person.sub };
  return role ? { kind: "role", title: role.title, ...(role.work ? { work: role.work } : {}), ...(role.noLink ? { noLink: true as const } : {}) } : { kind: "none" };
}
export const oppOfRow = (r: { i: CoInfo; warm: WarmRow | null; role: { title: string; work?: RoleWork | null; noLink?: true } | null }, radar: RadarRow | null, me: OppMe, now = Date.now()): Opportunity => build(r.i, radar, wayOfWarm(r.warm, r.role), me, oppName(r.i), now);

/** The company page: its best route (GET /api/paths), else a fractional who held a seat, else an open role. */
export function wayOfRoute(best: RouteView | null, holder: { name: string | null; member?: boolean; now?: boolean; undated?: true } | null, role: { title: string; work?: RoleWork | null; noLink?: true } | null): OppWay {
  if (best) {
    const last = best.nodes[best.nodes.length - 1];
    const named = (n: typeof last | undefined) => (n && !n.locked && !n.company ? n.label : null);
    const history = best.why && words(best.why) <= 12 ? best.why : null;
    if (best.between > 0) {
      const via = named(best.nodes[1]);
      if (via) return { kind: "intro", name: via, target: named(last), warm: best.level === "warm", history, ...(catchUpRoute(best) ? { ...(thereNow(best) ? { now: true } : { undated: true as const }), touched: metFirst(best) } : {}), ...(canIntroduce(best) ? { knows: true } : {}), ...(helloRoute(best) ? { hello: true } : {}) };
      return { kind: "holder", name: null, connected: false };
    }
    if (best.src !== "direct") {
      const who = named(last);
      if (who) return { kind: "know", name: who, title: last.sub?.split(" · ")[0] ?? null, decides: best.decides, warm: best.level === "warm", met: !best.links[0]?.none, history };
    }
    // Only a fractional who works there now, by name (or whose seat has no dates, said as past), leads a note to who decides (lib/wayIn.ts thereNow).
    if (holder?.name && (holder.now || holder.undated)) return { kind: "holder", name: holder.name, connected: !!holder.member, ...(holder.now ? { now: true } : { undated: true as const }) };
    return { kind: "buyer", name: named(last), title: last?.sub?.split(" · ")[0] ?? null };
  }
  if (holder) return { kind: "holder", name: holder.name, connected: !!holder.member, ...(holder.now ? { now: true } : holder.undated ? { undated: true as const } : {}) };
  return role ? { kind: "role", title: role.title, ...(role.work ? { work: role.work } : {}), ...(role.noLink ? { noLink: true as const } : {}) } : { kind: "none" };
}
export const oppOfCompany = (i: CoInfo, radar: RadarRow | null, way: OppWay, me: OppMe, now = Date.now()): Opportunity => build(i, radar, way, me, oppName(i), now);

/**
 * One source for Way in (F2): a company among today's moves reads the move's own way, the one Home shows and its drafted
 * note uses (lib/moves.ts wayIn), so Home and the company page never give two levels or reasons. Every other company
 * reads `other` (the company page: its best route).
 */
export function wayForCompany(i: CoInfo, move: Pick<MoveWire, "row" | "know"> | null | undefined, me: Me, other: () => OppWay): OppWay {
  return move ? wayOfMove(buildMove(i.c, move.row, move.know, me), me) : other();
}
