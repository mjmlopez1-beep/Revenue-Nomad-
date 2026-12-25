import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { bodyOf } from "@/lib/apart/room";
import { SOON_STATUS, soonFor, soonRefusal } from "@/lib/soon";
import { clientIp, limited } from "@/lib/rateLimit";
import { lookingNow } from "@/lib/look";
import { AS_MEMBER_SAY, memberForToken } from "@/lib/table";
import { ProposalProblem } from "@/lib/proposals/store";
import { p3For, p3TemplatesFor } from "@/lib/proposals/p3/flag";
import { READING, answerTemplate3, forgetTemplate3, keepTemplate3, openTemplate3, readTemplate3, startKind3 } from "@/lib/proposals/p3/fromFile";
import { READ_MAX_BYTES } from "@/lib/proposals/reader/index";
import { P3_OFF, activity3, amend3, archive3, ask3, blank3, deals3, delete3, dropSaved3, duplicate3, edit3, get3, insertSaved3, library3, list3, mark3, patch3, peek3, publish3, readFile3, saveBlock3, saveTemplate3, sell3 } from "@/lib/proposals/p3/server";
import { brand3, logo3 } from "@/lib/proposals/p3/lookOps";
import { LOGO_FILE_MAX, LOGO_TOO_BIG } from "@/lib/proposals/brand/types";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const MAX_BODY = 900 * 1024;
const MAX_FILE = 12 * 1024 * 1024;
const NO_STORE = { "cache-control": "no-store" };
const origin = (req: NextRequest) =>
  process.env.RN_PUBLIC_URL?.replace(/\/$/, "") ||
  `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host")}`;
const err = (message: string, status = 400, upgrade?: string) => NextResponse.json({ error: message, ...(upgrade ? { upgrade } : {}) }, { status, headers: NO_STORE });

async function answer(work: () => Promise<unknown>) {
  try {
    return NextResponse.json(await work(), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ProposalProblem) return err(e.message, e.status, e.upgrade);
    throw e;
  }
}

/**
 * Proposals, rebuilt (RN_PROPOSALS3, lib/proposals/p3/server.ts). The member's cookie, and only
 * their own proposals. 404 for everyone while the switch is off (or, under optin, for a member who
 * isn't an admin). Intake and building the page stream through /api/proposals/live (start3, build3).
 *
 * GET ?id=ID                                      View3: the outline or page, the ready check, the state, the link.
 * POST { op: "deals", text? }                      The member's pipeline deals to pick from, and the best match for the pasted call.
 * POST { op: "peek", text }                       Who a pasted call seems to be with (rules only; nothing saved).
 * POST { op: "edit", id, instruction, rev?, agree? }   A correction in the chat box; the outline and its change log.
 * POST { op: "patch", id, rev?, ...Patch3 }       The member's own edits (fee rows, signer, dates, sections, blocks, cases, the client's site).
 * POST { op: "ask", id, block, instruction, rev?, agree? }   "Ask Merlin" on one block.
 * POST { op: "publish", id, linkDays?, rev? }     The ready check, then the live link. Nothing is emailed.
 * POST { op: "mark", id, state, note? }           accepted | declined | deposit_paid | deposit_unpaid | started | not_started | draft | case_later
 * POST { op: "amend", id }                        A new draft that amends an accepted proposal.
 * POST { op: "list" }                              The member's rebuilt proposals as rows (value by code, views, last viewed), and their library.
 * POST { op: "blank", companyId? | companyName, site?, template? }   A page started without a call: blank, or from a saved template's structure.
 * POST { op: "duplicate" | "delete", id }          A copy to work on (no acceptance, link or audit trail carried); deleted for good (never a signed or live one).
 * POST { op: "archive", id, on? }                  Set aside from the list, or put back.
 * POST { op: "library" }                           Saved blocks and saved templates.
 * POST { op: "saveBlock", id, block, name? }       One block's words and look into the library.
 * POST { op: "saveTemplate", id, name }            The page's structure as a template (no client words, fees or dates).
 * POST { op: "insertSaved", id, saved, after?, rev? }   A saved block put into the page.
 * POST { op: "dropSaved", saved }                  Remove a saved block or template.
 * POST { op: "activity", id }                      Deal desk: what the client did on the shared page (the member's alone; facts in words).
 * POST { op: "brand", id, rev?, ...BrandChange }   The Look panel (RN_P3_BRAND): whose look, a color, a logo, letters, corners, a website, or everything back.
 * POST (a picture) ?op=logo&id=ID&rev=REV          The logo of the brand in use (RN_P3_BRAND): PNG, SVG, JPG or WebP, up to 2 MB.
 * POST (a file, any type but JSON) ?name=FILE     A dropped .txt, .vtt, .srt, .docx or .pdf as text: { text, label }. Not kept.
 *
 * Templates from a proposal that won (RN_P3_TEMPLATES, lib/proposals/p3/fromFile.ts). Off: these answer as any unknown op does.
 * POST (a file) ?op=template&name=FILE[&client=NAME][&say=yes|no]   TemplateCheck: what Merlin read, to check. `client` answers "Who was this for?" ("" for none of the names shown), `say` a closer reader's one question.
 * POST { op: "answerTemplate", key, client?, say? } The answer to one of those two questions, from what was read a moment ago. 410: too late, so the page sends the file once more.
 * POST { op: "forgetTemplate" }                    They started over: what was read is gone at once.
 * POST { op: "startKind", kind }                   One of Merlin's six kinds, to check the same way.
 * POST { op: "keepTemplate", id, changes? }        "Looks right": saved, and the stories go to the Evidence Bank as private drafts.
 * POST { op: "openTemplate", id }                  One they saved: what it sells, and the page it makes.
 * POST { op: "sell" }                              What the member sells: each kind, its price, how many were sent and won.
 */
export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again.", 401);
  // Proposals "Coming soon" for this member (RN_SOON, lib/soon.ts): the rebuilt Proposals answer nothing. Their proposals are kept.
  if (soonFor("proposals", me.email)) return err(soonRefusal("proposals"), SOON_STATUS);
  if (!p3For(me.email)) return err(P3_OFF, 404);
  return answer(() => get3(token, req.nextUrl.searchParams.get("id") ?? "", origin(req)));
});

export const POST = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again.", 401);
  // Proposals "Coming soon" for this member (RN_SOON, lib/soon.ts): the rebuilt Proposals answer nothing. Their proposals are kept.
  if (soonFor("proposals", me.email)) return err(soonRefusal("proposals"), SOON_STATUS);
  if (!p3For(me.email)) return err(P3_OFF, 404);
  if (limited(`p3:${me.id}`, 240, 60_000)) return err("That's a lot in one minute. Give it a moment, then try again.", 429);
  const o = origin(req);
  const type = req.headers.get("content-type") ?? "";
  const templates = p3TemplatesFor(me.email);
  if (!/json/i.test(type) && templates && req.nextUrl.searchParams.get("op") === "template") {
    const client = req.nextUrl.searchParams.get("client");
    const say = req.nextUrl.searchParams.get("say");
    // An answer to one of Merlin's two questions sends the same file again, so it has a count of its own.
    if (limited(`p3-tpl${client === null && say === null ? "" : "-who"}:${me.id}`, client === null && say === null ? 10 : 20, 10 * 60_000)) return err("That's 10 files in 10 minutes. Try the next one in a few minutes.", 429);
    const big = "That file is over 25 MB. Save a smaller copy and try again.";
    // Room first, with every other uploaded file (lib/apart/room.ts): one that finds none is not read in at all.
    const got = await bodyOf(req, me.id, READ_MAX_BYTES);
    if (got === "big") return err(big, 413);
    if (typeof got === "string") return err(READING, 429);
    return answer(() => readTemplate3(token, req.nextUrl.searchParams.get("name"), got.body, client, Date.now(), say)).finally(got.done);
  }
  if (!/json/i.test(type)) {
    const q = req.nextUrl.searchParams;
    if (q.get("op") === "logo") {
      if (Number(req.headers.get("content-length") ?? 0) > LOGO_FILE_MAX) return err(LOGO_TOO_BIG, 413);
      if (limited(`p3-logo:${me.id}`, 40, 10 * 60_000)) return err("That's a lot of logos at once. Give it a few minutes.", 429);
      const logo = new Uint8Array(await req.arrayBuffer());
      return answer(() => logo3(token, (q.get("id") ?? "").slice(0, 60), q.has("rev") ? Number(q.get("rev")) : undefined, logo, o));
    }
    if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE) return err("That file is over 12 MB. Paste the text, or drop a smaller copy.", 413);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.length > MAX_FILE) return err("That file is over 12 MB. Paste the text, or drop a smaller copy.", 413);
    return answer(() => readFile3(token, req.nextUrl.searchParams.get("name"), bytes));
  }
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return err("That's too much to send at once.", 413);
  const text = await req.text();
  if (text.length > MAX_BODY) return err("That's too much to send at once.", 413);
  let b: Record<string, unknown>;
  try {
    b = parseOwn(text);
  } catch {
    return err("That didn't go through. Refresh the page and try again.");
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return err("That didn't go through. Refresh the page and try again.");
  const id = typeof b.id === "string" ? b.id.slice(0, 60) : "";
  if (templates && b.op === "answerTemplate") {
    if (limited(`p3-tpl-who:${me.id}`, 20, 10 * 60_000)) return err("That's a lot of answers in 10 minutes. Try again in a few minutes.", 429);
    return answer(() => answerTemplate3(token, { key: b.key, client: b.client, say: b.say }));
  }
  if (templates && b.op === "forgetTemplate") return answer(() => forgetTemplate3(token));
  if (templates && b.op === "startKind") return answer(() => startKind3(token, b.kind));
  if (templates && b.op === "keepTemplate") return answer(() => keepTemplate3(token, { id, changes: b.changes }));
  if (templates && b.op === "openTemplate") return answer(() => openTemplate3(token, id));
  if (templates && b.op === "sell") return answer(() => sell3(token));
  // Seeing Merlin as a member, an admin changes none of their own deals (lib/look.ts).
  if (lookingNow() && (b.op === "mark" && (b.state === "accepted" || b.state === "declined"))) return err(AS_MEMBER_SAY, 403);
  switch (b.op) {
    case "deals":
      return answer(() => deals3(token, b.text));
    case "peek":
      return answer(() => peek3(token, b.text));
    case "edit":
      if (limited(`p3-ai:${me.id}`, 60, 60 * 60_000)) return err("That's a lot of changes at once. Give it a few minutes.", 429);
      return answer(() => edit3(token, id, { instruction: b.instruction, rev: b.rev, agree: b.agree }, o));
    case "patch":
      return answer(() => patch3(token, id, b, o));
    case "ask":
      if (limited(`p3-ai:${me.id}`, 60, 60 * 60_000)) return err("That's a lot of changes at once. Give it a few minutes.", 429);
      return answer(() => ask3(token, id, { block: b.block, instruction: b.instruction, rev: b.rev, agree: b.agree }, o));
    case "publish":
      return answer(() => publish3(token, id, { linkDays: b.linkDays, rev: b.rev, look: b.look, who: { ip: clientIp(req), ua: (req.headers.get("user-agent") ?? "").slice(0, 300) } }, o));
    case "mark":
      return answer(() => mark3(token, id, { state: b.state, note: b.note }, o));
    case "amend":
      return answer(() => amend3(token, id, o));
    case "list":
      return answer(() => list3(token));
    case "blank":
      return answer(() => blank3(token, { companyId: b.companyId, companyName: b.companyName, site: b.site, template: b.template }, o));
    case "duplicate":
      return answer(() => duplicate3(token, id, o));
    case "archive":
      return answer(() => archive3(token, id, b.on, o));
    case "delete":
      return answer(() => delete3(token, id));
    case "library":
      return answer(() => library3(token));
    case "saveBlock":
      return answer(() => saveBlock3(token, id, { block: b.block, name: b.name }));
    case "saveTemplate":
      return answer(() => saveTemplate3(token, id, { name: b.name }));
    case "insertSaved":
      return answer(() => insertSaved3(token, id, { saved: b.saved, after: b.after, rev: b.rev }, o));
    case "dropSaved":
      return answer(() => dropSaved3(token, { saved: b.saved }));
    case "activity":
      return answer(() => activity3(token, id));
    case "brand":
      if (b.site !== undefined && limited(`p3-site:${me.id}`, 40, 60 * 60_000)) return err("That's a lot of websites at once. Give it a few minutes.", 429);
      return answer(() => brand3(token, id, b, o));
    default:
      return err("That didn't go through. Refresh the page and try again.");
  }
});
