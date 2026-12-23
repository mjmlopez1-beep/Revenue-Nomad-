"use client";

/**
 * The drafted note of a route (Warm Paths, and any page's next step) went out, the member says (AskSheet asks). Only that
 * records it: an ask to someone in between is "Asked Dana" with a day to nudge them, a note straight to who decides (or a
 * hello to a fractional in their seat there now, who is asked for nothing) is Sent, and the route is kept as the member's plan. Undo takes all of it back.
 */
import { catchUpRoute } from "@/lib/paths/ties";
import type { RouteView } from "@/lib/paths/types";
import { asAsk, markAsSent } from "../pipelineStore";
import { wayPost } from "../network/useWays";

type Toast = Parameters<typeof markAsSent>[0];

/** Who the route's first note goes to, as its sent action names them. Someone from the member's Google account stays on their own screens. */
export function routeTo(route: RouteView): { name: string | null; role: string | null; google?: boolean } {
  const who = route.between > 0 ? route.nodes[1] : route.nodes[route.nodes.length - 1];
  const google = /google|calendar|gmail/i.test(route.links[0]?.from ?? "");
  return { name: who.locked || who.company ? null : who.label, role: who.sub, ...(google ? { google: true } : {}) };
}

export async function markRoute(toast: Toast, companyId: string, route: RouteView): Promise<void> {
  const ok = await markAsSent(toast, { type: "pipeline.sent", companyId, from: "network", to: routeTo(route), ...asAsk(route.between > 0 && !catchUpRoute(route)) }, () => void wayPost(companyId, { do: "drop" }));
  if (!ok) return;
  const went = await wayPost(companyId, { do: "go", route: route.id });
  if (!went.error) await wayPost(companyId, { do: "step", step: 1, answer: "sent" });
}
