/** The thin client for Evidence Bank's results (app/api/evbank/route.ts). Errors come back as { error } in plain words, never thrown. */
import type { EvHome, EvView, ShareView } from "@/lib/evbank/store";
import type { LinkView } from "@/lib/caseShare/types";
import { errorText } from "../../../../../ui/shared";
import type { Fail } from "../share/api";

const URL = "/api/evbank";
async function call<T>(init?: RequestInit, q = ""): Promise<T | Fail> {
  try {
    const r = await fetch(`${URL}${q}`, init ?? { cache: "no-store" });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) return { error: errorText(r.status, j.error, "That didn't go through. Try again."), status: r.status, ...(typeof j.upgrade === "string" ? { upgrade: j.upgrade } : {}) };
    return j as T;
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
export const view = () => call<EvView>();
export const home = () => call<EvHome>(undefined, "?home=1");
export const share = (caseId: string) => call<ShareView>(undefined, `?share=${encodeURIComponent(caseId)}`);
export const link = (id: string) => call<LinkView>(undefined, `?link=${encodeURIComponent(id)}`);
export const dealLink = (caseId: string, deal: string) => call<LinkView>({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "link", caseId, deal }) });
