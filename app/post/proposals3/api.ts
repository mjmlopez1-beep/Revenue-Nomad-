/** Proposals, rebuilt: the member's app talking to /api/proposals3 and the streamed jobs on /api/proposals/live. */
import type { View3 } from "@/lib/proposals/p3/server";

export type Res<T> = T & { error?: string; status?: number };
export async function api<T = View3>(body: Record<string, unknown>): Promise<Res<T>> {
  try {
    const r = await fetch("/api/proposals3", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error || "That didn't go through. Try again.", status: r.status };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." } as Res<T>;
  }
}
/** A logo for the look in use (RN_P3_BRAND): the file as it is, with its own type, never as JSON. */
export async function uploadLogo3(id: string, file: File): Promise<Res<View3>> {
  try {
    const r = await fetch(`/api/proposals3?op=logo&id=${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": /^image\//.test(file.type) ? file.type : "application/octet-stream" }, body: file });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error || "That logo didn't go through. Try again.", status: r.status };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." } as Res<View3>;
  }
}
/** A streamed job (intake, building the page): each step as it happens, then the result. */
export async function live(body: Record<string, unknown>, onStep: (label: string) => void): Promise<Res<View3>> {
  try {
    const r = await fetch("/api/proposals/live", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok || !r.body) {
      const j = await r.json().catch(() => ({}));
      return { ...j, error: j.error || "That didn't go through. Try again.", status: r.status } as Res<View3>;
    }
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (!chunk.startsWith("data: ")) continue;
        const e = JSON.parse(chunk.slice(6));
        if (e.t === "step") onStep(e.label);
        if (e.t === "section" && e.state === "active") onStep(`Writing ${e.title}`);
        if (e.t === "done") return e.result as Res<View3>;
        if (e.t === "error") return { error: e.message, status: e.status } as Res<View3>;
      }
    }
    return { error: "The connection dropped. Open the proposal again to see where it got to." } as Res<View3>;
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." } as Res<View3>;
  }
}
export const open3 = (id: string): Promise<Res<View3>> => fetch(`/api/proposals3?id=${encodeURIComponent(id)}`).then((r) => r.json()).catch(() => ({ error: "Merlin couldn't be reached. Check your connection and try again." }));
/** Shows an amount the server worked out. Never adds anything up. */
export const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
export const dotOf = (state: string) => (state === "draft" ? "d-draft" : state === "live" ? "d-live" : state === "declined" || state === "expired" ? "d-off" : "d-ok");
/**
 * To the Evidence Bank's add form and back: the start (the proposal's id, and for a won proposal the client, problem,
 * scope and role) rides in this tab's session storage, since the app's address keeps only its own keys. Nothing is added
 * to the bank until the member saves the form.
 */
export function toEvidence(from: string, start: Record<string, string> = {}): void {
  try {
    window.sessionStorage.setItem("rn_ev_handoff", JSON.stringify({ from, ...start }));
  } catch {}
  window.location.href = `/?p=evidence&add=1&back=proposals&from=${encodeURIComponent(from)}`;
}

/** The case study just saved in the Evidence Bank's add form opened from this proposal, read once on the way back. */
export function newCaseFor(id: string): { id: string; title: string } | null {
  try {
    const kept = window.sessionStorage.getItem("rn_p3_newcase");
    if (!kept) return null;
    window.sessionStorage.removeItem("rn_p3_newcase");
    const j = JSON.parse(kept) as { pr?: string; id?: string; title?: string };
    return j.pr === id && typeof j.id === "string" && j.id ? { id: j.id, title: String(j.title ?? "").slice(0, 160) || "Your new case study" } : null;
  } catch {
    return null;
  }
}
