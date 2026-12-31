/**
 * The thin client for the two-page case studies (app/api/cases, RN_CASES). Errors come back as { error } in plain words, never
 * thrown. Links use Case share's own client (../share/api.ts). Nothing here sends anything to anyone.
 */
import { errorText } from "../../../../../ui/shared";
import { refreshEvidence } from "../../../../useClosest";
import { Lane } from "../../../../../ui/instant";
import { tapVia } from "../../../../instantStores";
import type { CaseRow, CasesView, PastClient } from "@/lib/cases/store";
import type { PaperDoc } from "@/lib/cases/paper";
import type { SameAsk } from "@/lib/evidence/types";

export type { CaseRow, CasesView, PastClient };
export type Fail = { error: string; upgrade?: string; status?: number; /** A new client name: is it the same company? (./Same.tsx) */ ask?: SameAsk; /** They closed the question: nothing was saved. */ left?: true };
export const failed = (x: unknown): x is Fail => !!x && typeof x === "object" && typeof (x as Fail).error === "string";

async function call<T>(init?: RequestInit): Promise<T | Fail> {
  try {
    const r = await fetch("/api/cases", init ?? { cache: "no-store" });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) return { error: errorText(r.status, j.error, "That didn't go through. Try again."), status: r.status, ...(typeof j.upgrade === "string" ? { upgrade: j.upgrade } : {}), ...(j.ask ? { ask: j.ask as SameAsk } : {}) };
    return j as T;
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
const post = async <T,>(body: Record<string, unknown>) => {
  const r = await call<T>({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!failed(r)) refreshEvidence();
  return r;
};

/** A case study's looks, its color and its switches show the tap at once (app/ui/instant.ts). */
export const rowLane = new Lane<CaseRow>("cases", "A case study");
export const tapRow = (id: string, key: string, show: (c: CaseRow["c"]) => CaseRow["c"], send: () => Promise<CaseRow | Fail>, onRow: (r: CaseRow) => void) =>
  tapVia(rowLane, `${id}:${key}`, (r) => (r.id === id ? { ...r, c: show(r.c) } : r), send, onRow);

export const list = () => call<CasesView>();
export const save = (x: Record<string, unknown>) => post<CaseRow>({ op: "save", ...x });
export const ready = (id: string) => post<CaseRow>({ op: "ready", id });
export const approve = (id: string, on: boolean) => post<CaseRow>({ op: "approve", id, on });
export const name = (id: string, named: boolean) => post<CaseRow>({ op: "name", id, named });
export const remove = (id: string) => post<{ ok: true }>({ op: "remove", id });
export const booking = (url: string, email: string) => post<{ booking: string; email: string }>({ op: "booking", url, email });
/** Reads their Revenue Nomad profile, because they tapped. */
export const reviews = () => post<{ ids: string[]; line: string | null; none?: true }>({ op: "reviews" });
/** Has Merlin found their profile? True when it just did. */
export const lookRn = async () => {
  try {
    const r = await fetch("/api/rnlink", { cache: "no-store" });
    return r.ok && ((await r.json()) as { status?: string }).status === "found";
  } catch {
    return false;
  }
};

/** A picture already on the page as a PNG a PDF can hold: round for a face, square for a logo. Null when it can't be read. */
async function pngOf(src: string, round: boolean): Promise<string | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const n = 240;
    const c = document.createElement("canvas");
    c.width = c.height = n;
    const x = c.getContext("2d")!;
    x.beginPath();
    if (round) x.arc(n / 2, n / 2, n / 2, 0, Math.PI * 2);
    else x.roundRect(0, 0, n, n, 58);
    x.clip();
    x.fillStyle = "#fff";
    x.fillRect(0, 0, n, n);
    const [w, h] = [img.naturalWidth || n, img.naturalHeight || n];
    const k = round ? Math.max(n / w, n / h) : Math.min(n / w, n / h);
    x.drawImage(img, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k);
    return c.toDataURL("image/png");
  } catch {
    return null;
  }
}

/** The PDF, saved to the member's downloads. */
export async function pdf(id: string, d: Pick<PaperDoc, "me" | "logo">): Promise<{ ok: true } | Fail> {
  const [photo, logo] = await Promise.all([d.me.photo ? pngOf(d.me.photo, true) : null, d.logo ? pngOf(d.logo, false) : null]);
  try {
    const r = await fetch("/api/cases/pdf", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, photo, logo }) });
    if (!r.ok) {
      const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      return { error: errorText(r.status, j.error, "The PDF didn't download. Try again."), status: r.status };
    }
    const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "Case-study.pdf";
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return { ok: true };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
