"use client";

/**
 * The drafted note of a route (Warm Paths, and any page's next step) went out, the member says (AskSheet asks). Only that
 * records it: an ask to someone in between is "Asked Dana" with a day to nudge them, a note straight to who decides (or a
 * catch-up or a hello, which asks for nothing) is Sent, and the route is kept as the member's plan. Undo takes all of it back.
 */
import { asksFirst } from "@/lib/paths/ties";
import { trySave } from "../../ui/tryAgain";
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

export async function markRoute(toast: Toast, companyId: string, route: RouteView, week = false): Promise<void> {
  await markWay(toast, companyId, { id: route.id, help: asksFirst(route), to: routeTo(route) }, week);
}
/** The same from Warm paths' own cards (warm2), which know the way in by its id and the person. */
export async function markWay(toast: Toast, companyId: string, w: { id: string; help: boolean; to: { name?: string | null; role?: string | null; google?: boolean } }, /** From Warm paths (RN_WARM2): follow up in a week. */ week = false, /** From Home's plan: the company's deals as it had them (lib/pipeline.ts noteSeen). */ seen?: string): Promise<boolean> {
  const ok = await markAsSent(toast, { type: "pipeline.sent", companyId, from: "network", to: w.to, ...asAsk(w.help), ...(week ? { week } : {}), ...(seen === undefined ? {} : { seen }) }, () => void trySave(toast, () => wayPost(companyId, { do: "drop" })), companyId);
  if (!ok) return false;
  await trySave(toast, () => keepWay(companyId, w.id, week));
  return true;
}
/** The way in becomes the member's plan, its first ask out. */
export async function keepWay(companyId: string, route: string, week = false): Promise<{ error?: string }> {
  const went = await wayPost(companyId, { do: "go", route });
  return went.error ? went : wayPost(companyId, { do: "step", step: 1, answer: "sent", ...(week ? { week } : {}) });
}
