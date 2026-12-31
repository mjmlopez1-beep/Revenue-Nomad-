/**
 * The thin client for Case share's route (app/api/case-share/route.ts). Errors come back as
 * { error } in plain words (with `upgrade` on a plan refusal), never thrown. Nothing here sends
 * anything to a prospect: the member copies the link or uses their own email.
 */
import { errorText } from "../../../../../ui/shared";
import type { CasePage, LinkView, ShareList, ShareMove } from "@/lib/caseShare/types";

const URL = "/api/case-share";
const NETWORK = "Merlin couldn't be reached. Check your connection and try again.";

export type Fail = { error: string; upgrade?: string; status?: number };
export const failed = (x: unknown): x is Fail => !!x && typeof x === "object" && typeof (x as Fail).error === "string";

async function call<T>(init?: RequestInit, q = ""): Promise<T | Fail> {
  try {
    const r = await fetch(`${URL}${q}`, init ?? { cache: "no-store" });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) return { error: errorText(r.status, j.error, "That didn't go through. Try again."), status: r.status, ...(typeof j.upgrade === "string" ? { upgrade: j.upgrade } : {}) };
    return j as T;
  } catch {
    return { error: NETWORK };
  }
}
const post = <T,>(body: Record<string, unknown>) => call<T>({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const listLinks = (caseId: string) => call<ShareList>(undefined, `?caseId=${encodeURIComponent(caseId)}`);
export const moves = () => call<{ moves: ShareMove[] }>(undefined, "?moves=1");
export const createLink = (x: { caseId: string; name: string; company?: string; email?: string; hideClient?: boolean; many?: boolean }) => post<LinkView>({ op: "create", ...x });
export const changeLink = (id: string, x: { on?: boolean; hideClient?: boolean; done?: boolean }) => post<LinkView>({ op: "change", id, ...x });
export const pageOf = (caseId: string, hideClient: boolean) => post<CasePage>({ op: "page", caseId, hideClient });
export const removeLink = (id: string) => post<{ ok: true }>({ op: "remove", id });

/** Copy words to the clipboard, with the old textarea way as a fallback. */
export async function copyWords(t: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = t;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** The member's own email app, with the link in it: Merlin never sends it. */
export function emailHref(l: Pick<LinkView, "to" | "url">, caseTitle: string): string {
  const first = l.to.name.split(/\s+/)[0] ?? "";
  const body = `Hi ${first},\n\nHere is a short case study that is close to what you're working on:\n${l.url}\n\n`;
  return `mailto:${l.to.email ? encodeURIComponent(l.to.email) : ""}?subject=${encodeURIComponent(caseTitle.slice(0, 100))}&body=${encodeURIComponent(body)}`;
}
