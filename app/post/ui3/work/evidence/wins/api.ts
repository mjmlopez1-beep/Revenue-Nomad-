/** The thin client for the record of wins (app/api/wins/route.ts, RN_PULSE_WINS). Every answer carries the whole record. */
import { errorText } from "../../../../../ui/shared";
import { refreshEvidence } from "../../../../useClosest";
import type { Study } from "../../../../evidence/types";
import type { ClientWinsView, WinSee } from "@/lib/wins/types";

export type Fail = { error: string };
export const failed = (x: unknown): x is Fail => !!x && typeof x === "object" && typeof (x as Fail).error === "string";
export interface WinFields {
  day: string;
  what: string;
  detail: string;
  see: WinSee;
}
export interface Saved {
  clients: ClientWinsView[];
  /** The client an added win went to. */
  clientId?: string;
  added?: boolean;
}

async function post(body: Record<string, unknown>): Promise<Saved | Fail> {
  try {
    const r = await fetch("/api/wins", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as { clients?: unknown; clientId?: unknown; added?: unknown; error?: unknown };
    if (!r.ok || !Array.isArray(j.clients)) return { error: errorText(r.status, j.error, "That didn't save. Try again.") };
    return { clients: j.clients as ClientWinsView[], ...(typeof j.clientId === "string" ? { clientId: j.clientId, added: j.added === true } : {}) };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
export const add = (at: { company?: string; client: string }, f: WinFields) => post({ op: "add", ...at, ...f });
export const change = (id: string, f: WinFields) => post({ op: "change", id, ...f });
export const remove = (id: string) => post({ op: "remove", id });
/** The picked wins as a case study: the draft, or the one there is with more on it. */
export async function build(client: string, wins: string[]): Promise<{ study: Study } | Fail> {
  try {
    const r = await fetch("/api/wins", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ op: "build", client, wins }) });
    const j = (await r.json().catch(() => ({}))) as { study?: Study; error?: unknown };
    if (!r.ok || !j.study?.id) return { error: errorText(r.status, j.error, "The page wasn't made. Try again.") };
    refreshEvidence();
    return { study: j.study };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
