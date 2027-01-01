/**
 * Starter emails (lib/starter), admins only. Counts only: never a name, an email or a domain.
 *
 * GET                                                   the status: switch, key set, the run going, the last run, the ledger's counts.
 * POST { op: "start", mode: "pilot" }                   a pilot: 100 companies, 125 fractionals (75 at their firm's domain, 25 by profile link, 25 by search), 3,000 credits at most.
 * POST { op: "start", mode: "full", maxCredits, companies?, fractionals?, profiles?, searches? }   a full run with a chosen cap.
 * POST { op: "start", mode: "fractionals", maxCredits, target? }   fractionals only, until target emails are found (1,000 by default) or the cap.
 * GET ?again=1                                          what a second pass for fractionals would do: people it can try, people it can't
 *                                                       by reason, the credits and the budget left, the most it can spend. Spends nothing.
 * POST { op: "start", mode: "again", trial?, maxCredits? }   the second pass (lib/starter/again.ts): 100 people with trial, else everyone.
 * POST ?op=import, a results file's JSON as the body (up to 5 MB)   import it: every row through the job's rules; counts back.
 * POST { op: "claim-preview", n }                       the "Claim your seat" pilot (lib/claimPilot.ts): the next n emails exactly as
 *                                                       they would go (subject and body, no address), and who is left out, by reason. Sends nothing.
 * POST { op: "claim-send", keys }                       the admin's tap: send the previewed emails (their keys), every rule checked again.
 *
 * Only with RN_STARTER=1 and FIRECRAWL_API_KEY set. The run goes on in the background on the server.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { isAdmin, memberForToken } from "@/lib/table";
import { publicOrigin } from "@/lib/mcp/http";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

async function admin(req: NextRequest) {
  const me = await memberForToken(req.cookies.get(COOKIE)?.value ?? null);
  if (!me) return { error: fail("You're signed out. Sign in again.", 401) };
  if (!isAdmin(me)) return { error: fail("Only admins can see or start starter emails.", 403) };
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1") return { error: fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403) };
  return { me };
}

async function status() {
  const [{ starterStatus }, { starterEnabled, starterKeySet, starterProgress }, { claimPilotStatus }] = await Promise.all([import("@/lib/starter/store"), import("@/lib/starter/types"), import("@/lib/claimPilot")]);
  const [st, claim] = await Promise.all([starterStatus({ enabled: starterEnabled(), keySet: starterKeySet(), running: starterProgress.running }), claimPilotStatus()]);
  return { ...st, claim };
}

export const GET = guarded(async (req: NextRequest) => {
  const a = await admin(req);
  if (a.error) return a.error;
  if (req.nextUrl.searchParams.get("again") === "1") {
    const { againPreview } = await import("@/lib/starter/again");
    return NextResponse.json({ preview: await againPreview() }, { headers: NO_STORE });
  }
  return NextResponse.json(await status(), { headers: NO_STORE });
});

export const POST = guarded(async (req: NextRequest) => {
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const a = await admin(req);
  if (a.error) return a.error;
  if (limited(`starter:${a.me.id}`, 10, 60_000)) return fail("That's a lot in a minute. Give it a moment.", 429);
  // Import a results file (POST ?op=import, the file's JSON as the body, up to 5 MB): counts only back.
  if (req.nextUrl.searchParams.get("op") === "import") {
    const { IMPORT_MAX_CHARS, importResults, parseResults } = await import("@/lib/starter/import");
    const len = Number(req.headers.get("content-length") ?? "0");
    if (len > IMPORT_MAX_CHARS * 2) return fail("That file is over 5 MB. Split it and import each part.", 413);
    const text = await req.text().catch(() => "");
    const parsed = parseResults(text);
    if (!parsed.ok) return fail(parsed.error, text.length > IMPORT_MAX_CHARS ? 413 : 400);
    const result = await importResults(parsed.data);
    return NextResponse.json({ result, status: await status() }, { headers: NO_STORE });
  }
  const body = (await bodyOf(req).catch(() => null)) as { op?: unknown; trial?: unknown; mode?: unknown; maxCredits?: unknown; companies?: unknown; fractionals?: unknown; profiles?: unknown; searches?: unknown; target?: unknown; n?: unknown; keys?: unknown } | null;
  // The "Claim your seat" pilot: a preview first (sends nothing), then the admin's tap sends exactly what it showed.
  if (body?.op === "claim-preview") {
    const { claimPreview } = await import("@/lib/claimPilot");
    return NextResponse.json({ preview: await claimPreview(body.n, publicOrigin(req)) }, { headers: NO_STORE });
  }
  if (body?.op === "claim-send") {
    const { claimSend } = await import("@/lib/claimPilot");
    const result = await claimSend(body.keys, publicOrigin(req));
    return NextResponse.json({ result, status: await status() }, { headers: NO_STORE });
  }
  if (body?.op !== "start") return fail("That didn't go through. Refresh the page and try again.");
  const { parseStart } = await import("@/lib/starter/store");
  const p = parseStart(body);
  if ("error" in p) return fail(p.error);
  const { startStarter } = await import("@/lib/starter/run");
  const r = await startStarter(p);
  if (!r.ok) return fail(r.error);
  const n = (x: number) => x.toLocaleString("en-US");
  if (p.mode === "again")
    return NextResponse.json({ message: `Started: ${n(r.run.again?.limit ?? 0)} people, ${n(r.run.maxCredits)} credits at most. It runs on the server; the counts show here.`, status: await status() }, { headers: NO_STORE });
  if (p.mode === "fractionals")
    return NextResponse.json(
      { message: `Started: fractionals only, until ${n(p.target ?? 0)} emails are found or ${n(p.maxCredits)} credits are spent. It runs on the server; the counts show here.`, status: await status() },
      { headers: NO_STORE },
    );
  return NextResponse.json(
    { message: `Started: up to ${n(p.companies)} companies, ${n(p.fractionals)} fractionals at their firm's domain, ${n(p.profiles)} by profile link and ${n(p.searches ?? 0)} by search, ${n(p.maxCredits)} credits at most. It runs on the server; the counts show here.`, status: await status() },
    { headers: NO_STORE },
  );
});
