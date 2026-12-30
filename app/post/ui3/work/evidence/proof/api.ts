/**
 * The thin client for a member's own public pages (app/api/proof, RN_CASE_PAGES). Errors come back as { error } in plain words, never
 * thrown. Nothing here is public until the member presses Publish. Called only when the server says the pages are on (CasesView.pages).
 */
import { errorText } from "../../../../../ui/shared";
import { Lane, NOT_SAVED } from "../../../../../ui/instant";
import { rowLane } from "../cases/api";
import type { ProofView } from "@/lib/proof/store";
import type { HostView } from "@/lib/proof/domains";
import type { LeadList, LeadView } from "@/lib/proof/leads";
import type { ProofNumbers } from "@/lib/proof/numbers";
import type { MenuLink } from "@/lib/proof/menu";
import type { Company, Hides, Mark } from "@/lib/proof/types";
import type { SiteView } from "@/lib/site/store";

export type { Company, Hides, HostView, LeadList, LeadView, Mark, ProofNumbers, ProofView, SiteView };
export type Fail = { error: string; upgrade?: string; status?: number };
export const failed = (x: unknown): x is Fail => !!x && typeof x === "object" && typeof (x as Fail).error === "string";

async function call<T>(q = "", init?: RequestInit, at = "/api/proof"): Promise<T | Fail> {
  try {
    const r = await fetch(`${at}${q}`, init ?? { cache: "no-store" });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) return { error: errorText(r.status, j.error, "That didn't go through. Try again."), status: r.status, ...(typeof j.upgrade === "string" ? { upgrade: j.upgrade } : {}) };
    return j as T;
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
const post = <T,>(body: Record<string, unknown>) => call<T>("", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** The switches on the Proof page show the tap at once. */
export const proofLane = new Lane<ProofView>("proof", "Your Proof page");
export const view = () => call<ProofView>();
export const read = (site: string) => post<{ site: string; logo: Mark | null; c: string; a: string; found: boolean }>({ op: "read", site });
export const company = (c: Omit<Company, "at">) => post<ProofView>({ op: "company", ...c });
export const preview = (p: { caseId?: string; hide?: Hides; head?: string; menu?: MenuLink[] }) => post<{ css: string; body: string; title: string }>({ op: "preview", ...p });
/** After what was tapped on the case study is saved: a name just hidden is never on the page that goes up. */
export const publish = async (caseId: string, hide: Hides) => (!(await rowLane.settled()) ? { error: NOT_SAVED } : post<ProofView>({ op: "publish", caseId, hide }));
export const menuRead = () => post<{ links: MenuLink[] }>({ op: "menuRead" });
export const menuSave = (links: MenuLink[]) => post<ProofView>({ op: "menu", links });
export const unpublish = (caseId: string) => post<ProofView>({ op: "unpublish", caseId });
export const home = (p: { head?: string; rn?: boolean } = {}) => post<ProofView>({ op: "home", ...p });
export const homeOff = () => post<ProofView>({ op: "homeOff" });
export const first = (caseId: string) => post<ProofView>({ op: "first", caseId });
/** "Not now" to an offer: it is never made again. */
export const no = (what: "home" | "talk" | "site") => post<ProofView>({ op: "no", what });
export const numbers = () => call<{ numbers: ProofNumbers | null }>("?numbers=1");

/* Their own website (app/api/integrations/site, RN_SITE_CONNECT). */
const site = <T,>(op: string, body?: Record<string, unknown>) => call<T>("", body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" }, `/api/integrations/site/${op}`);
export const siteView = () => site<SiteView>("view");
/** The builder's own page to go to. */
export const siteStart = (builder: string, at: string) => site<{ url: string }>("start", { builder, site: at });
export const siteDo = (op: "pick" | "put" | "draft" | "accept" | "out" | "publish" | "later" | "off" | "built" | "alert" | "check" | "said", body: Record<string, unknown> = {}) => site<SiteView>(op, body);
export const siteLook = () => site<{ open: string }>("look", {});
export const siteSpot = (s: string) => site<{ site: string; b: string | null; menu: string[] }>("spot", { site: s });

type Leads = LeadList;
export const leads = () => call<Leads>("?leads=1");
export const leadDone = (id: string) => post<Leads>({ op: "leadDone", id });
export const leadRoom = (ids: string[] | null) => post<Leads>({ op: "leadRoom", ...(ids ? { ids } : {}) });
export const leadBin = (back: boolean) => post<Leads>({ op: "leadBin", back });
export const leadUndo = (id: string) => post<Leads>({ op: "leadUndo", id });
export const leadDrop = (id: string) => post<Leads>({ op: "leadDrop", id });
export const leadCompany = (id: string, name: string) => post<Leads>({ op: "leadCompany", id, name });

type Host = { host: HostView | null };
export const host = () => call<Host>("?host=1");
export const setHost = (name: string) => post<Host>({ op: "host", name });
export const checkHost = () => post<Host>({ op: "hostCheck" });
export const dropHost = () => post<Host>({ op: "hostOff" });
