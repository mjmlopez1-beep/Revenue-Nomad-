/**
 * Automatic jobs (lib/jobs.ts, lib/schedule.ts).
 *
 * POST with header x-merlin-tick   the scheduler's own timer (lib/scheduler.ts), from this
 *                                   process only: its key is made at start and never leaves it.
 *                                   Runs each job's due check and answers { started }, or { going: true }
 *                                   when the look is still under way after 20 s (it goes on by itself).
 * GET                               admins: the Automatic jobs card ({ jobs, timer }).
 * POST { op: "cadence", job, every, hourUtc }   admins: change a job's cadence (checked here).
 * POST { op: "run", job: "funding" }            admins: "Run now" for the funding filings (the
 *                                   other jobs' "Run now" are the actions they had before).
 *                                   With backfill: true, Pilot metrics' "Read 3 years of history"
 *                                   (lib/funding/run.ts runBackfill), in the background.
 * POST { op: "run", job: "websites", dry? }      admins: "Run now" for the website finder
 *                                   (RN_WEBSITES=1), or with dry: true its "Dry run", which reads
 *                                   and checks and writes nothing (works with the switch off).
 * GET ?finds=websites               admins: the website finder's recent finds (lib/websites/store.ts).
 * POST { op: "undoWebsite", companyId }         admins: take one find back.
 * POST { op: "run", job: "investors" }          admins: "Run now" for investor portfolios (RN_INVESTORS=1).
 * POST { op: "run", job: "ownsites", dry? }      admins: "Run now" for own sites (RN_OWNSITES=1), or
 *                                   its "Dry run" (what it finds is stored pending, never usable).
 * GET ?finds=ownsites               admins: own sites' counts and a short sample of found emails (lib/ownsites/store.ts).
 * POST { op: "undoOwnSites" }                    admins: take every found email back, with refunds.
 */
import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { AS_MEMBER_SAY, isAdmin, memberForToken } from "@/lib/table";
import { publicOrigin } from "@/lib/mcp/http";
import { limited } from "@/lib/rateLimit";
import { fastTick, jobsPanel, schedulerTick, setCadence } from "@/lib/jobs";
import { jobsRuntime, parseSetting } from "@/lib/schedule";
import { fundingEnabled } from "@/lib/funding/types";
import { websitesEnabled, websitesProgress } from "@/lib/websites/types";
import { DAILY_BATCH as OWN_BATCH, ownSitesEnabled, ownSitesProgress } from "@/lib/ownsites/types";
import { startJob } from "@/lib/worker/dispatch";
import { workerRunning } from "@/lib/worker/status";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });

const fromTimer = (req: NextRequest) => {
  const key = jobsRuntime.key;
  const got = req.headers.get("x-merlin-tick");
  if (!key || got === null) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
};

async function admin(req: NextRequest) {
  const me = await memberForToken(req.cookies.get(COOKIE)?.value ?? null);
  if (!me) return { error: fail("You're signed out. Sign in again.", 401) };
  if (!isAdmin(me)) return { error: fail("Only admins can see or change automatic jobs.", 403) };
  return { me };
}

export const GET = guarded(async (req: NextRequest) => {
  const a = await admin(req);
  if (a.error) return a.error;
  if (req.nextUrl.searchParams.get("finds") === "websites") {
    const { websiteFinds } = await import("@/lib/websites/store");
    return NextResponse.json(await websiteFinds(), { headers: noStore });
  }
  if (req.nextUrl.searchParams.get("finds") === "ownsites") {
    const { ownSample, ownStats } = await import("@/lib/ownsites/store");
    const [stats, sample] = await Promise.all([ownStats(), ownSample()]);
    return NextResponse.json({ stats, ...sample, usable: ownSitesEnabled() }, { headers: noStore });
  }
  return NextResponse.json(await jobsPanel(), { headers: noStore });
});

export const POST = guarded(async (req: NextRequest) => {
  if (req.headers.has("x-merlin-tick")) {
    if (!fromTimer(req)) return NextResponse.json({ error: "Not found." }, { status: 404, headers: noStore });
    // The fast timer's look (every minute): only the call watch, cheap when nobody has a live call workflow.
    if (req.nextUrl.searchParams.get("fast") === "1") return NextResponse.json({ fast: await fastTick() }, { headers: noStore });
    const started = await schedulerTick();
    return NextResponse.json(started ? { started } : { going: true }, { headers: noStore });
  }
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const a = await admin(req);
  if (a.error) return a.error;
  if (req.cookies.get("rn_as_member")?.value === "1") return fail(AS_MEMBER_SAY, 403);
  if (limited(`jobs:${a.me.id}`, 30, 60_000)) return fail("That's a lot of changes in a minute. Give it a moment.", 429);
  const body = (await bodyOf(req).catch(() => null)) as { op?: unknown; job?: unknown; every?: unknown; hourUtc?: unknown; dry?: unknown; companyId?: unknown; backfill?: unknown } | null;
  if (body?.op === "cadence") {
    const p = parseSetting(body.job, body.every, body.hourUtc);
    if ("error" in p) return fail(p.error);
    const r = await setCadence(p.job, p.setting);
    if (!r.ok) return fail(r.error);
    return NextResponse.json({ message: "Saved.", job: r.row }, { headers: noStore });
  }
  if (body?.op === "run" && body.job === "funding") {
    if (!fundingEnabled()) return fail("Reading funding filings is off. Set RN_FUNDING=1 in Railway to turn it on.");
    const { fundingRunning } = await import("@/lib/funding/run");
    if (fundingRunning() || workerRunning("funding")) return NextResponse.json({ message: "Already running." }, { headers: noStore });
    if (body.backfill === true) {
      const started = await startJob("funding", { backfill: true });
      if (!started.ok) return fail(started.error, 503);
      return NextResponse.json({ message: "Started. It reads SEC's quarterly Form D data sets for the last 3 years, one quarter at a time, then the days since. A few minutes." }, { headers: noStore });
    }
    const started = await startJob("funding");
    if (!started.ok) return fail(started.error, 503);
    return NextResponse.json({ message: "Started. It reads the day's filings from EDGAR, so give it a few minutes." }, { headers: noStore });
  }
  if (body?.op === "run" && body.job === "websites") {
    const dry = body.dry === true;
    if (!dry && !websitesEnabled()) return fail("Finding websites is off. Set RN_WEBSITES=1 in Railway to turn it on, or press Dry run to see what it would find.");
    if (websitesProgress.running) return NextResponse.json({ message: "Already running." }, { headers: noStore });
    const started = await startJob("websites", { dry });
    if (!started.ok) return fail(started.error, 503);
    return NextResponse.json(
      { message: dry ? "Dry run started. It reads and checks up to 300 companies and saves nothing. The counts show here when it ends." : "Started. It reads up to 300 companies, so give it a while." },
      { headers: noStore },
    );
  }
  if (body?.op === "run" && body.job === "ownsites") {
    const dry = body.dry === true;
    if (!dry && !ownSitesEnabled()) return fail("Own sites is off. Set RN_OWNSITES=1 in Railway to turn it on, or press Dry run: what it finds stays unusable.");
    if (ownSitesProgress.running) return NextResponse.json({ message: "Already running." }, { headers: noStore });
    const started = await startJob("ownsites", { dry, limit: OWN_BATCH });
    if (!started.ok) return fail(started.error, 503);
    return NextResponse.json(
      { message: dry ? `Dry run started. It reads up to ${OWN_BATCH} sites and makes nothing usable. The counts show here when it ends.` : `Started. It reads up to ${OWN_BATCH} sites, so give it a while.` },
      { headers: noStore },
    );
  }
  if (body?.op === "run" && body.job === "investors") {
    const { investorsEnabled, investorsProgress } = await import("@/lib/investors/types");
    if (!investorsEnabled()) return fail("Investor portfolios is off. Set RN_INVESTORS=1 in Railway to turn it on.");
    if (investorsProgress.running) return NextResponse.json({ message: "Already running." }, { headers: noStore });
    const { runInvestors } = await import("@/lib/investors/run");
    void runInvestors().catch((e) => console.error("investors run failed", e instanceof Error ? e.message : "error"));
    return NextResponse.json({ message: "Started. It reads each due firm's portfolio page, one at a time." }, { headers: noStore });
  }
  if (body?.op === "undoOwnSites") {
    if (ownSitesProgress.running) return fail("Own sites is running. Undo once it ends.");
    const { undoOwnEmails } = await import("@/lib/ownsites/store");
    const n = await undoOwnEmails(a.me.id);
    return NextResponse.json({ message: n ? `Took back ${n.toLocaleString("en-US")} found emails. Anyone who paid for one got the credit back. Merlin won't read those sites again on its own.` : "There were no found emails to take back." }, { headers: noStore });
  }
  if (body?.op === "undoWebsite") {
    if (typeof body.companyId !== "string" || !body.companyId) return fail("Pick a find to take back.");
    const { undoWebsite } = await import("@/lib/websites/store");
    const r = await undoWebsite(body.companyId, a.me.id);
    if (!r.ok) return fail(r.error);
    return NextResponse.json({ message: r.message }, { headers: noStore });
  }
  return fail("That didn't go through. Refresh the page and try again.");
});
