import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { clientAddress, limited, networkOf } from "@/lib/rateLimit";
import { OWN_COOKIE, takeTalk } from "@/lib/caseShare/store";
import { isPageKey } from "@/lib/caseShare/types";
import { parseOwn } from "@/lib/ownKeys";
import { settleLead } from "@/lib/proof/leads";
import { PROOF_LIMITS as L } from "@/lib/proof/types";
import { bodyUpTo } from "@/lib/visitors/body";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const say = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
const GONE = "This page is no longer shared.";

/**
 * The form behind "Talk to <first name>" on a case study shared by a private link (/c/<token>, RN_CASE_TALK; app/c/TalkForm.tsx), signed out.
 *
 * POST { token, name, email, note, web, t }   { ok: true }, { own: true } for the member's own try, or { error } with what to change.
 *
 * The limits are a public page's: 6 an hour from one address, and the fourth is kept and told with the others that wait. The address is
 * used for that alone and not kept.
 */
export const POST = guarded(async (req: NextRequest) => {
  let b: Record<string, unknown> | null = null;
  try {
    b = parseOwn((await bodyUpTo(req, 8000)) ?? "");
  } catch {
    b = null;
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return say({ error: "Your message didn't go through. Try again." }, 400);
  if (!isPageKey(b.token)) return say({ error: GONE }, 404);
  const at = clientAddress(req);
  if (limited(`case-talk:${at}`, 6, 60 * 60_000)) return say({ error: "Try again in an hour." }, 429);
  const r = await takeTalk(
    { token: b.token, sent: { name: b.name, email: b.email, note: b.note, web: b.web, t: b.t }, memberToken: req.cookies.get("rn_table")?.value ?? null, own: req.cookies.get(OWN_COOKIE)?.value ?? null },
    () => limited(`case-lead:${at}`, 3, 60 * 60_000),
    (member) => limited(`proof-last:${member}:${networkOf(at)}`, L.lastNet, 86_400_000),
  );
  if (r.is === "gone") return say({ error: GONE }, 410);
  if (r.is === "own") return say({ own: true });
  if (r.is !== "sent") return say({ error: r.had.bad ?? "Your message didn't go through. Try again." }, r.is === "full" ? 429 : 400);
  // On the disk already. Its company and its deal are worked out after the reader is thanked.
  if (r.lead && r.member) void settleLead(r.member, r.lead).catch((e) => console.error("A lead waits for its company:", e instanceof Error ? e.name : "unknown"));
  return say({ ok: true });
});
