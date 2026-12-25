import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { clientIp, limited } from "@/lib/rateLimit";
import { lookingNow } from "@/lib/look";
import { AS_MEMBER_SAY, memberForToken } from "@/lib/table";
import { ProposalProblem, countersignDue, liveCount, countersignProposal, createProposal, deleteProposal, duplicateProposal, getProposal, linkProposal, listProposals, sendProposal, updateProposal, voidProposal } from "@/lib/proposals/store";
import { deleteMySignature, getMySignature, myTitle, setMySignature } from "@/lib/proposals/memberSig";
import { agreeToAi, draftWithClaude } from "@/lib/proposals/draft";
import { MineProblem, deleteTemplate, renameTemplate } from "@/lib/proposals/mine";
import { DRAWING_TOO_BIG } from "@/lib/proposals/memberSig";
import { acceptChange, proposeChange, restoreVersion, versionsOf } from "@/lib/proposals/change";
import { addCompanyFor, siteName } from "@/lib/proposals/addCompany";
import { proofView } from "@/lib/proposals/proof";
import { proposals2On } from "@/lib/proposals/flag";
import { homeFor } from "@/lib/proposals/recent";
import { draftAgreement, quickProposal, retemplate } from "@/lib/proposals/quick";
import { learnTemplate, saveLearned } from "@/lib/proposals/learn";
import { SOON_STATUS, soonFor, soonRefusal } from "@/lib/soon";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";

const COOKIE = "rn_table";
const MAX_BODY = 256 * 1024;
/** A draft from a call carries the transcript (lib/proposals/extract.ts MAX_TRANSCRIPT, about three hours of talk). */
const MAX_DRAFT_BODY = 900 * 1024;
/** The op of a body too big to parse, read from its text (a drawn signature's is the big one), or "". */
const opOf = (text: string | null) => (text ? text.match(/"op"\s*:\s*"([a-z_]{1,30})"/)?.[1] ?? "" : "");
/** What a body too big says, by what it was: a drawn signature has its own words, with the limit; the transcript's are only for a draft. */
const TOO_MUCH = (op: string) =>
  op === "signature_set" || op === "countersign" ? DRAWING_TOO_BIG : op === "draft" ? "That's too much to send at once. Paste the part of the call about their business." : "That's too much to save at once. Shorten it, then try again.";
const NO_STORE = { "cache-control": "no-store" };
const origin = (req: NextRequest) =>
  process.env.RN_PUBLIC_URL?.replace(/\/$/, "") ||
  `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host")}`;
const err = (message: string, status = 400, upgrade?: string) => NextResponse.json({ error: message, ...(upgrade ? { upgrade } : {}) }, { status, headers: NO_STORE });
const SLOW = "That's a lot in one minute. Give it a moment, then try again.";

async function answer(work: () => Promise<unknown>) {
  try {
    return NextResponse.json(await work(), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ProposalProblem) return err(e.message, e.status, e.upgrade);
    if (e instanceof MineProblem) return err(e.message, e.status, e.upgrade);
    throw e;
  }
}

/**
 * The member's own proposals (lib/proposals/store.ts). Signed in only.
 *
 * GET              ProposalsView: every proposal of theirs, newest first, and what their plan allows.
 * GET ?id=ID       ProposalRec: one of theirs.
 * POST { op: "create", templateId?, companyId?, companyName?, title?, fields?, notes?, signerOnCall?, signer?, proofCases? }
 *                  proofCases: Evidence Bank cases the member chose for Proof (Use in a new proposal); without it the closest one or two fill it.
 *                  templateId: a library template, one of theirs ("mt_..."), or none. fields and notes: what the
 *                  member kept from a call read in their browser (lib/proposals/extract.ts), never the transcript.
 * POST { op: "draft", templateId?, companyId?, companyName?, transcript, callDate?, callWith?, agree? }
 *                  Draft the whole proposal with Claude (lib/proposals/draft.ts, RN_AI_DRAFTS). The transcript is
 *                  used for this request only and never kept. { proposal, toFix }. Metered against the member's AI
 *                  budget (lib/proposals/aiUsage.ts); with none left, 402 with the words and `upgrade` (the pack's link).
 * POST { op: "agree_ai" }   They agree a transcript may go to Anthropic's API to write a draft.
 * POST { op: "template_rename", id, title } | { op: "template_delete", id }   My templates (uploads: /api/proposals/template).
 * POST { op: "update", id, title?, blocks?, fields?, setFields?, notes?, signerOnCall?, signer?, companyName?, proofCases? }
 *                  proofCases: up to two of the member's ready Evidence Bank cases for Proof (their words fill it, the client hidden unless named).
 * POST { op: "proof", id }   ProofView: Proof's cases from Evidence Bank (Close; { on: false } without it), closest to its company first.
 *                  A change to what the client reads, after a version went out, makes a new version and voids the old link.
 * POST { op: "change", id, instruction, agree? }   Change it by talking (lib/proposals/change.ts): Claude's proposed
 *                  sections, fields and the numbers check. Nothing is saved. Close, metered like a draft; 409 when it's off.
 * POST { op: "change_accept", id, changes, fields?, instruction? }   Saved as a new version; the one before is kept.
 * POST { op: "versions", id }  The kept versions' text, to compare.  { op: "version_restore", id, version }
 * POST { op: "site_name", website }   { website, name }: the website as its host, and the name its homepage gives (a short read).
 * POST { op: "add_company", id?, name, website }   A client not on Merlin yet: added through Add a company (its rules and
 *                  credits), or the one already there by that website or name, and the proposal linked to it.
 * POST { op: "duplicate" | "delete" | "void", id }
 * POST { op: "send", id, signer: { name, email, title? }, message?, memberSign?, linkDays? }   Trial and Pro (403 with `upgrade` on Free). memberSign: "now" | "after" | "none".
 * POST { op: "countersign", id, method?: "saved" | "drawn" | "typed", png?, typed?, consent?, save? }   The sender countersigns after the client signed.
 * POST { op: "signature_get" } | { op: "signature_set", method: "drawn" | "typed", png?, typed?, consent: true } | { op: "signature_delete" }   Their saved signature (Close).
 * GET ?countersign=due   Proposals the client signed over 24 hours ago that wait for their countersignature (Home).
 * GET ?count=live        { live }: how many of their proposals are out now, sent or opened (the new look's rail).
 * GET ?home=1[&wait=1]   RN_PROPOSALS2 only (404 off): the one-tap starts (lib/proposals/recent.ts HomeView): recent
 *                  calls from the member's recorders, kept in memory and refreshed in the background, and the
 *                  companies in their pipeline. `wait`: on a first open, wait a few seconds for the calls.
 * POST { op: "quick", call?: { recorder, id, companyId?, who?, when? }, companyId?, companyName?, templateId?, blank?, transcript?, rate?: { fee, allocation } }
 *                  RN_PROPOSALS2 only: the document at once, filled from Merlin's data (lib/proposals/quick.ts). No
 *                  model and no call recorder on this path. A call's draft that is there already opens instead.
 * POST { op: "retemplate", id, templateId, rev? }   RN_PROPOSALS2: a draft's sections from another template, its
 *                  fields and its What we heard and What I recommend kept.
 *
 * Proposals "Coming soon" for a member (RN_SOON=proposals, lib/soon.ts; never for an admin): GET lists their documents
 * only (Contracts reads them here) and answers 403 for one proposal or the home; ?count=live is 0. Every POST op that
 * makes, changes, drafts or sends a proposal answers 403. Their saved signature (Contracts uses it) and countersigning
 * a proposal a client already signed still work, so nothing already sent is left half done. Their proposals are kept.
 */
/** The ops that still work while Proposals is coming soon: the member's own signature, and countersigning what a client signed. */
const SOON_OPEN = new Set(["signature_get", "signature_set", "signature_delete", "countersign"]);
export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to see your proposals.", 401);
  if (limited(`prop-get:${me.id}`, 120, 60_000)) return err(SLOW, 429);
  const id = req.nextUrl.searchParams.get("id");
  if (req.nextUrl.searchParams.get("countersign") === "due") return answer(async () => ({ due: await countersignDue(token) }));
  const soon = soonFor("proposals", me.email);
  if (req.nextUrl.searchParams.get("count") === "live") return answer(async () => ({ live: soon ? 0 : await liveCount(token) }));
  if (soon) {
    // Contracts lists the member's documents from here: those stay, the proposals are left out (kept, not shown).
    if (id || req.nextUrl.searchParams.get("home") === "1") return err(soonRefusal("proposals"), SOON_STATUS);
    // Contracts coming soon too: its documents are kept, not shown.
    return answer(async () => ({ ...(await listProposals(token, origin(req))), proposals: [], ...(soonFor("contracts", me.email) ? { documents: [] } : {}), soon: true }));
  }
  if (req.nextUrl.searchParams.get("home") === "1") {
    if (!proposals2On()) return err("That isn't switched on.", 404);
    return answer(() => homeFor(token, { wait: req.nextUrl.searchParams.get("wait") === "1" }));
  }
  return answer(() => (id ? getProposal(token, id, origin(req)) : listProposals(token, origin(req))));
});

export const POST = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to work on proposals.", 401);
  if (limited(`prop-post:${me.id}`, 120, 60_000)) return err(SLOW, 429);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_DRAFT_BODY) return err(TOO_MUCH(opOf(null)), 413);
  const text = await req.text();
  if (text.length > MAX_DRAFT_BODY) return err(TOO_MUCH(opOf(text)), 413);
  let b: Record<string, unknown>;
  try {
    b = parseOwn(text);
  } catch {
    return err("That didn't go through. Refresh the page and try again.");
  }
  if (!b || typeof b !== "object") return err("That didn't go through. Refresh the page and try again.");
  const id = typeof b.id === "string" ? b.id : "";
  const o = origin(req);
  const who = { ip: clientIp(req), ua: (req.headers.get("user-agent") ?? "").slice(0, 300) };
  if (b.op !== "draft" && b.op !== "quick" && text.length > MAX_BODY) return err(TOO_MUCH(typeof b.op === "string" ? b.op : ""), 413);
  if (!SOON_OPEN.has(String(b.op)) && soonFor("proposals", me.email)) return err(soonRefusal("proposals"), SOON_STATUS);
  // Seeing Merlin as a member, an admin changes none of their own deals (lib/look.ts).
  if (lookingNow() && (b.op === "send" || b.op === "countersign")) return err(AS_MEMBER_SAY, 403);
  switch (b.op) {
    case "create":
      return answer(() =>
        createProposal(
          token,
          { templateId: b.templateId, companyId: b.companyId, companyName: b.companyName, title: b.title, fields: b.fields, notes: b.notes, signerOnCall: b.signerOnCall, ...(b.signer ? { signer: b.signer } : {}), ...(b.fields || b.notes ? { source: "discovery" } : {}), ...(b.proofCases !== undefined ? { proofCases: b.proofCases } : {}) },
          o,
        ),
      );
    case "draft":
      // What a member may draft is their AI budget (lib/proposals/aiUsage.ts, in draftWithClaude). This only slows a burst of tries.
      if (limited(`prop-draft:${me.id}`, 12, 60 * 60_000)) return err("That's a lot of drafts at once. Give it a few minutes, then try again.", 429);
      return answer(() => draftWithClaude(token, { templateId: b.templateId, companyId: b.companyId, companyName: b.companyName, transcript: b.transcript, callDate: b.callDate, callWith: b.callWith, agree: b.agree }, o));
    case "quick":
      if (!proposals2On()) return err("That didn't go through. Refresh the page and try again.");
      if (limited(`prop-quick:${me.id}`, 30, 10 * 60_000)) return err("That's a lot of new proposals at once. Give it a few minutes, then try again.", 429);
      return answer(() => quickProposal(token, { call: b.call as never, companyId: b.companyId, companyName: b.companyName, templateId: b.templateId, blank: b.blank, transcript: b.transcript, rate: b.rate as never }, o));
    case "agreement":
      // The agreement that goes with a proposal drafted from a call, from the same call brief (RN_PROPOSALS2).
      if (!proposals2On()) return err("That didn't go through. Refresh the page and try again.");
      return answer(() => draftAgreement(token, id, o));
    case "template_learned_save":
      // Save what Merlin learned from a proposal the member sent, as they edited it: theirs alone (lib/proposals/learn.ts).
      if (!proposals2On()) return err("That didn't go through. Refresh the page and try again.");
      try {
        return NextResponse.json({ templates: await saveLearned(token, { title: b.title, sections: b.sections, agreement: b.agreement, voice: b.voice, files: b.files, source: b.source }) }, { headers: NO_STORE });
      } catch (e) {
        if (e instanceof MineProblem) return err(e.message, e.status, e.upgrade);
        throw e;
      }
    case "retemplate":
      if (!proposals2On()) return err("That didn't go through. Refresh the page and try again.");
      return answer(() => retemplate(token, id, { templateId: b.templateId, rev: b.rev }, o));
    case "change":
      if (limited(`prop-change:${me.id}`, 30, 60 * 60_000)) return err("That's a lot of changes at once. Give it a few minutes, then try again.", 429);
      return answer(() => proposeChange(token, id, { instruction: b.instruction, agree: b.agree }, o));
    case "change_accept":
      return answer(() => acceptChange(token, id, { changes: b.changes, fields: b.fields, instruction: b.instruction, rev: b.rev }, o));
    case "versions":
      return answer(() => versionsOf(token, id, o));
    case "version_restore":
      return answer(() => restoreVersion(token, id, b.version, o, undefined, b.rev));
    case "site_name":
      if (limited(`prop-site:${me.id}`, 30, 60 * 60_000)) return err("That's a lot of websites in an hour. Type the name yourself.", 429);
      return answer(() => siteName(b.website));
    case "add_company":
      if (limited(`prop-addco:${me.id}`, 20, 60 * 60_000)) return err("That's a lot of companies added in an hour. Try again later.", 429);
      return answer(() => addCompanyFor(token, { proposalId: id || undefined, name: b.name, website: b.website }, o));
    case "agree_ai":
      return answer(async () => (await agreeToAi(token), { ok: true }));
    case "template_rename":
      return answer(() => renameTemplate(token, id, b.title));
    case "template_delete":
      return answer(async () => (await deleteTemplate(token, id), { ok: true }));
    case "update":
      return answer(() => updateProposal(token, id, { title: b.title, blocks: b.blocks, fields: b.fields, setFields: b.setFields, notes: b.notes, signerOnCall: b.signerOnCall, signer: b.signer, companyName: b.companyName, pricing: b.pricing, memberSign: b.memberSign, proofCases: b.proofCases, rev: b.rev, source: typeof b.source === "string" ? b.source : undefined }, o));
    case "proof":
      // Proof's cases from Evidence Bank (Close): every ready case, closest to its company first, and the ones it holds.
      return answer(async () => {
        const v = await proofView(token, id);
        if (!v) throw new ProposalProblem("That proposal isn't there anymore. Open Proposals again.", 404);
        return v;
      });
    case "link":
      // Not linked to a company yet: the one picked (companyId), or its exact name or website (name), as find_company finds it.
      return answer(() => linkProposal(token, id, { companyId: b.companyId, name: b.name }, o));
    case "duplicate":
      return answer(() => duplicateProposal(token, id, o));
    case "delete":
      return answer(async () => (await deleteProposal(token, id), { ok: true }));
    case "void":
      return answer(() => voidProposal(token, id, o));
    case "send":
      if (limited(`prop-send:${me.id}`, 20, 60 * 60_000)) return err("That's 20 sends in an hour, which is the limit. Try again later.", 429);
      return answer(() => sendProposal(token, id, { signer: b.signer, message: b.message, memberSign: b.memberSign, linkDays: b.linkDays, who }, o));
    case "countersign":
      return answer(() => countersignProposal(token, id, { method: b.method, png: b.png, typed: b.typed, consent: b.consent, save: b.save, who }, o));
    case "signature_get":
      return answer(async () => ({ signature: await getMySignature(token), name: me.name, title: await myTitle(token) }));
    case "signature_set":
      return answer(async () => ({ signature: await setMySignature(token, { method: b.method, png: b.png, typed: b.typed, consent: b.consent }, o) }));
    case "signature_delete":
      return answer(async () => (await deleteMySignature(token), { signature: null }));
    default:
      return err("That didn't go through. Refresh the page and try again.");
  }
});
