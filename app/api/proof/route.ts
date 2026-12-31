import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { SOON_STATUS, soonFor, soonRefusal } from "@/lib/soon";
import { limited } from "@/lib/rateLimit";
import { casePagesFor, loadState, memberForToken } from "@/lib/table";
import { publicOrigin } from "@/lib/mcp/http";
import { casePagesOn, proofDomainsOn } from "@/lib/proof/flag";
import { EvidenceProblem } from "@/lib/evidence/types";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX = 1_600_000;
const NO_STORE = { "cache-control": "no-store" };
const err = (error: string, status = 400, upgrade?: string) => NextResponse.json({ error, ...(upgrade ? { upgrade } : {}) }, { status, headers: NO_STORE });
const BAD = "That didn't go through. Refresh the page and try again.";
const SLOW = "That's a lot in one minute. Try again in a minute.";

/**
 * A member's own public pages (lib/proof/store.ts, RN_CASE_PAGES). Signed in only; off, 404.
 *
 * GET                                            ProofView: their company, what is public and what changed since
 * POST { op: "read", site }                      What that website says: a logo and colors. Nothing is kept. 20 an hour
 * POST { op: "company", name, site, logo, dark, c, a, letters, solo }    Their company, for every page: ProofView
 * POST { op: "menuRead" }                        { links }: their website's menu today. Nothing is kept. POST { op: "menu", links } keeps it: ProofView
 * POST { op: "preview", caseId?, hide?, head? }  { css, body } of the page as it would stand. No caseId: the Proof page
 * POST { op: "publish", caseId, hide }           Public now, or its changes are: ProofView
 * POST { op: "unpublish", caseId }               Down now: ProofView
 * POST { op: "home", head?, rn? }                Publish my Proof page: ProofView. rn: show their Revenue Nomad reviews
 * POST { op: "first", caseId }                   This case study leads the Proof page: ProofView
 * POST { op: "homeOff" }                         The Proof page is down: ProofView
 * GET  ?numbers=1                                { numbers: ProofNumbers | null }: 30 days of readers (lib/proof/numbers.ts)
 * GET  ?leads=1                                  { leads: LeadView[] }: who sent the Talk form (lib/proof/leads.ts), on every plan
 * POST { op: "leadDone" | "leadUndo" | "leadDrop", id }, { op: "leadCompany", id, name?, site? }    The same list, changed
 * GET  ?host=1                                   { host: HostView | null }: their own address (lib/proof/domains.ts, RN_PROOF_DOMAINS)
 * POST { op: "host", name } | { op: "hostCheck" } | { op: "hostOff" }    Set it, look at it now, take it off: the same
 */
async function start(req: NextRequest) {
  if (!casePagesOn()) return { no: err("Not found.", 404) };
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return { no: err("You're signed out. Sign in again to see your Evidence Bank.", 401) };
  if (soonFor("evidence", me.email)) return { no: err(soonRefusal("evidence"), SOON_STATUS) };
  if (!casePagesFor(await loadState(), me.id)) return { no: err("Not found.", 404) };
  return { me, token };
}
async function answer(work: () => Promise<unknown>) {
  try {
    return NextResponse.json(await work(), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof EvidenceProblem) return err(e.message, e.status, e.upgrade);
    throw e;
  }
}
export const GET = guarded(async (req: NextRequest) => {
  const a = await start(req);
  if (a.no) return a.no;
  if (limited(`proof-get:${a.me.id}`, 120, 60_000)) return err(SLOW, 429);
  if (req.nextUrl.searchParams.get("leads") === "1") {
    const { leadsView } = await import("@/lib/proof/leads");
    return answer(() => leadsView(a.token));
  }
  if (req.nextUrl.searchParams.get("numbers") === "1") return answer(async () => (await import("@/lib/proof/numbers")).proofNumbers(a.token));
  if (req.nextUrl.searchParams.get("host") === "1") return proofDomainsOn() ? answer(async () => (await import("@/lib/proof/domains")).hostFor(a.token)) : err("Not found.", 404);
  const { proofView } = await import("@/lib/proof/store");
  return answer(() => proofView(a.token, { origin: publicOrigin(req) }));
});
export const POST = guarded(async (req: NextRequest) => {
  const a = await start(req);
  if (a.no) return a.no;
  if (limited(`proof-post:${a.me.id}`, 90, 60_000)) return err(SLOW, 429);
  const text = Number(req.headers.get("content-length") ?? 0) > MAX ? "" : await req.text();
  if (text.length > MAX || !text) return err(text ? "That picture is too big. Pick a smaller one." : BAD, text ? 413 : 400);
  let b: Record<string, unknown>;
  try {
    b = parseOwn(text);
  } catch {
    return err(BAD);
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return err(BAD);
  if (typeof b.op === "string" && b.op.startsWith("lead")) {
    const D = await import("@/lib/proof/leads");
    const id = b.id;
    if (b.op === "leadRoom") return answer(() => D.roomForLeads(a.token, b.ids));
    if (b.op === "leadBin") return answer(() => D.binLeads(a.token, b.back === true));
    if (b.op === "leadDone") return answer(() => D.doneLead(a.token, id));
    if (b.op === "leadUndo") return answer(() => D.undoLead(a.token, id));
    if (b.op === "leadDrop") return answer(() => D.dropLead(a.token, id));
    if (b.op === "leadCompany") return answer(() => D.nameLead(a.token, id, { name: b.name, site: b.site }));
    return err(BAD);
  }
  if (b.op === "host" || b.op === "hostCheck" || b.op === "hostOff") {
    if (!proofDomainsOn()) return err("Not found.", 404);
    const D = await import("@/lib/proof/domains");
    if (b.op === "host") return answer(() => D.setHost(a.token, b.name));
    if (b.op === "hostOff") return answer(() => D.dropHost(a.token));
    if (limited(`proof-host:${a.me.id}`, 30, 60 * 60_000)) return err("Merlin checked this address a lot. Try again in an hour.", 429);
    return answer(() => D.checkHost(a.token));
  }
  const S = await import("@/lib/proof/store");
  const o = { origin: publicOrigin(req) };
  switch (b.op) {
    case "read":
      if (limited(`proof-read:${a.me.id}`, 20, 60 * 60_000)) return err("That’s a lot of websites for one hour. Try again later.", 429);
      return answer(() => S.readCompany(a.token, b.site));
    case "company":
      return answer(() => S.saveCompany(a.token, b, o));
    case "menuRead":
      if (limited(`proof-read:${a.me.id}`, 20, 60 * 60_000)) return err("That’s a lot of websites for one hour. Try again later.", 429);
      return answer(() => S.readMenu(a.token));
    case "menu":
      return answer(() => S.saveMenu(a.token, b.links, o));
    case "preview":
      return answer(async () => ((p) => ({ css: p.css, body: p.body, title: p.title }))(await S.preview(a.token, b, o)));
    case "publish":
      return answer(() => S.publish(a.token, b.caseId, b.hide, o));
    case "unpublish":
      return answer(() => S.unpublish(a.token, b.caseId, o));
    case "home":
      if (b.rn === true && limited(`ev-rn:${a.me.id}`, 6, 60 * 60_000)) return err("Merlin can read your profile again in an hour.", 429);
      return answer(() => S.publishHome(a.token, { head: b.head, rn: b.rn }, o));
    case "first":
      return answer(() => S.putFirst(a.token, b.caseId, o));
    case "no":
      return answer(() => S.noOffer(a.token, b.what, o));
    case "homeOff":
      return answer(() => S.unpublishHome(a.token, o));
    default:
      return err(BAD);
  }
});
