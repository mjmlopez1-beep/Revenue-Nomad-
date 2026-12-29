/** The thin client for the weekly pulse (app/api/pulse/route.ts, RN_PULSE). Every answer is the member's whole view of it. */
import { errorText } from "../../../../../ui/shared";
import type { LineKind, LineState, PulseView, SendHow } from "@/lib/pulse/types";

export type Fail = { error: string };
export const failed = (x: unknown): x is Fail => !!x && typeof x === "object" && typeof (x as Fail).error === "string";
export type Answer = PulseView & { clientId?: string; personId?: string; sentNow?: string[]; kept?: number };

export async function pulse(body: Record<string, unknown>): Promise<Answer | Fail> {
  try {
    const r = await fetch("/api/pulse", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as Partial<Answer> & { error?: unknown };
    if (!r.ok || !Array.isArray(j.clients)) return { error: errorText(r.status, j.error, "That didn't go through. Try again.") };
    return j as Answer;
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
export interface LineFields {
  what: string;
  detail: string;
  see: boolean;
  kind?: LineKind;
  state?: LineState;
}
export type { SendHow };
