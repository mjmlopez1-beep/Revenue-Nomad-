import { closeHiddenOn, soonList } from "@/lib/soon";
import { freeSlackOn } from "@/lib/radar/freeSlack";
import { warmHome, warmsHome } from "@/lib/warmHome";
import { publicBenchmark } from "@/lib/table";
/** The landing page's live benchmark (aggregates only), when a function reaches the floor; nothing when it fails. */
const publicBenchLive = async () => {
  try {
    const bench = await publicBenchmark();
    return bench ? { bench } : {};
  } catch {
    return {};
  }
};
import { NextRequest, NextResponse } from "next/server";
import { noteDid, noteShown } from "@/lib/picks/learn";
import { stepsOf } from "@/lib/steps/actions";
import { noteStep } from "@/lib/steps/store";
import { MIN_COMPRESS, compressText, encodingOf, type Enc as CompressEnc } from "@/lib/compress";
import {
  ABOUT_MAX, ActionError, AdminOnlyError, aboutCells, billingVisit, companyNotesFor, confirmQueueFor, personDraftsFor, setupDraftFor, buildView, exportState, inviterName, isAdmin, joinAgree, joinMember, keepZone, memberByEmail, memberForToken, partnersView, perform, searchMembers, tableHolds, touch, viewPatch, viewVersion, zoneOf, loadState, type Action,
} from "@/lib/table";
import { stateVersion, memberClientIds, sealStats } from "@/lib/table";
import type { ActionResult } from "@/lib/tableTypes";
import { isContactDetail } from "@/lib/priceWords";
import { sayContactPrice } from "@/lib/contactPriceSeen";
import { emailEnabled, mailTag, sendEmailResult, type SendOutcome } from "@/lib/email";
import { localDay, realZone } from "@/lib/localDay";
import { closeLines } from "@/lib/chatLive";
import { clientIp, limited } from "@/lib/rateLimit";
import { connectionOf } from "@/lib/mcp/oauth";
import { OWN_READS, memberRead } from "@/lib/usageGuard";
import { shareResponse, sharedResponse, lastWrite } from "@/lib/readShare";
import { shadowMember } from "@/lib/data/ask";
import { mayServe } from "@/lib/fresh";
import { guarded } from "@/lib/apiGuard";
import { MAX_ACTIVE, shared, viewLoad } from "@/lib/viewQueue";
import { packedViewBytes } from "@/lib/viewBytes";
import { codecFor, packedViewGzip, type Codec } from "@/lib/viewGzip";
import { giveWay, stringifySliced } from "@/lib/stateCopy";
import { etagOfSliced } from "@/lib/viewEtag";
import { todayView } from "@/lib/today";
import { blurMoves } from "@/lib/look5/blur";
import { homeDay } from "@/lib/dayList";
import { firstPicks } from "@/lib/firstPicks";
import { firstdayHome, firstdayStep } from "@/lib/firstdayPage";
import { sessionPeople, sessionView } from "@/lib/sessionPage";
import { movesFor } from "@/lib/movesView";
import { firstPage } from "@/lib/firstPage";
import { isHome } from "@/app/post/place";
import { besideSlots, inSlot } from "@/lib/viewQueue";
import type { View } from "@/lib/tableTypes";
import { workflowsOn } from "@/lib/workflows/run";
import { networkOn } from "@/lib/google/types";
import { googleConfigured } from "@/lib/google/config";
import { granolaOn } from "@/lib/granola/types";
import { sendOn } from "@/lib/send";
import { errorHealth } from "@/lib/errorRate";
import { TARGETS_PAGE, targetsKept, targetsPage } from "@/lib/targetsPage";
import { targetsAsk } from "@/app/post/ui3/targetsModel";
import { tidy, wellFormed } from "@/lib/tableFields";
import { practiceEmailAtSignIn } from "@/lib/practiceEmail";
import { sendSeatCodes } from "@/lib/seatCode";
import { SIGNIN_TTL_MS, approveWait, claimWait, createSignIn, isOneTimeToken, newWaitKey, noAccountEmail, oneTimeEmail, redeemCode, redeemLinkFrom, rotateToken } from "@/lib/signin";
import { THREAD_PAGE, THREAD_PAGE_MAX, listConversations, partOf, readReplies, readThread, unreadFor } from "@/lib/messages";
import { PreviewError, preview } from "@/lib/preview";
import { returnQuery } from "@/lib/radar";
import { yourFeature } from "@/lib/radar/types";
import { runDueJobs } from "@/lib/jobs";
import { fractionalsHome, fractionalsView } from "@/lib/fractionals";
import { withAdds } from "@/lib/moneyAimStore";
import { ownerPage } from "@/lib/ownerFirst";
import { pipelineViewFor } from "@/lib/pipelineActions";
import { pipe2On } from "@/lib/pipeline";
import { joinFind, joinInviteTo, peerFind, peerInviteTo, peerPicks, peersHome, peersView, settleLeadLinks } from "@/lib/peers";
import { quoteUnlock } from "@/lib/unlockQuote";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";

const COOKIE = "rn_table";
/**
 * The browser waiting on "Check your inbox" (lib/signin.ts, owner audit 2026-12-03): a random key set with every
 * sign-in or join email this browser asks for, member or not. HttpOnly and only sent to this route; the page never
 * reads it. It lets this browser sign itself in once its link is opened here, or approved on another device.
 */
const WAIT_COOKIE = "rn_wait";
/** "See it as a member": an admin's view built as a member's (buildView's asMember). Does nothing for anyone else. */
const AS_MEMBER_COOKIE = "rn_as_member";
/** The largest request body a POST may carry. The biggest real one (Add with ten people) is a few KB. */
const MAX_BODY = 64 * 1024;

function withSession(req: NextRequest, res: NextResponse, token: string) {
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    // Follow the real protocol (proxies set x-forwarded-proto) so http:// localhost still works.
    secure: (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")) === "https",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}

/** Set a fresh waiting key on this browser, for the email this answer says was sent. */
function withWait(req: NextRequest, res: NextResponse, key: string) {
  res.cookies.set(WAIT_COOKIE, key, {
    httpOnly: true,
    sameSite: "lax",
    secure: (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")) === "https",
    path: "/api/table",
    maxAge: Math.round(SIGNIN_TTL_MS / 1000),
  });
  return res;
}

const origin = (req: NextRequest) =>
  process.env.RN_PUBLIC_URL?.replace(/\/$/, "") ||
  `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host")}`;

const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
/**
 * A wrong sign-in code or link is an expected answer, not a failure: the app's own forms (app/ui/shared.tsx post) send
 * SOFT_HEADER, and then hear it as 200 { ok: false, error, status } so the browser logs no failed request. Any other
 * caller still gets the status itself.
 */
const SOFT_HEADER = "x-rn-answer";
const answer = (req: NextRequest, message: string, status = 400) =>
  req.headers.get(SOFT_HEADER) === "soft" ? NextResponse.json({ ok: false, error: message, status }, { headers: { "cache-control": "no-store" } }) : err(message, status);
/** GET /api/table answers a minute, per signed-in member and per address signed out. */
const PAGE_LOADS_MEMBER = 600;
const PAGE_LOADS_IP = 120;
/** Seconds a limited page waits before it asks again (app/Root.tsx tries again by itself). */
const RETRY_AFTER_S = 5;
const busy = (message: string) => NextResponse.json({ error: message }, { status: 429, headers: { "Retry-After": String(RETRY_AFTER_S), "cache-control": "no-store" } });
/** Lookups by exact name in a minute, per member (GET ?find= and the action "find" together). */
const FIND_PER_MINUTE = 30;
/** Past a per-minute limit. The limits are high enough that a person only meets this by accident. */
const SLOW = "That's a lot in one minute. Give it a moment, then try again.";
/** An action with no member behind it. The same words perform() uses. */
const SIGNED_OUT = "You're signed out. Sign in again to add, confirm or unlock.";
const SIGNED_OUT_READ = "You're signed out. Sign in again to see your messages.";
const SIGNED_OUT_ALERTS = "You're signed out. Sign in again to see your alerts.";
/** The same answer whether or not the email belongs to a member, so nobody can test which emails are members. */
const LINK_ON_ITS_WAY = "If that email is on Merlin, a link is on its way.";
const LINK_USED = "That link has expired or was used. Type your email and Merlin sends a new one.";
/** "Yes, sign it in" on the device that opened the link: done, or too late (the link's 15 minutes passed, or it was used). */
const WAIT_APPROVED = "Your other device is signing in now.";
const WAIT_GONE = "That other device can't be signed in from here any more. Type the code from the email there instead.";
const CODE_FAILED = "That code didn't work. A code works once, for 15 minutes, and stops after 5 wrong tries. Ask for a new email if you need one.";
/** The key an email is counted under for the per-address limits (case and spaces don't make a new one). */
const mailKey = (raw: unknown) => String(raw ?? "").trim().toLowerCase().slice(0, 120);

/**
 * One log line per sign-in, join or no-account email: what happened, Resend's id when it gave
 * one, and a short hash of the address. Never the address, a token or a code.
 */
function logMail(kind: string, to: string, r: SendOutcome | { outcome: "error"; why: string }) {
  const parts = [`mail ${kind}`, `to=${mailTag(to)}`, `outcome=${r.outcome}`];
  if ("status" in r && r.status) parts.push(`status=${r.status}`);
  if ("id" in r && r.id) parts.push(`id=${r.id}`);
  if ("why" in r) parts.push(`why=${r.why}`);
  console.log(parts.join(" "));
}

/**
 * Email a one-time link and code to a member, awaited inside the request: the link is stored and
 * Resend has answered before the route does, so nothing is left to a promise nobody waits for.
 * `back`: returnQuery, so the link opens where the visitor asked from.
 */
async function sendOneTime(req: NextRequest, m: { id: string; name: string; email: string }, purpose: "signin" | "join" | "back", back = "", wait: string | null = null): Promise<void> {
  try {
    // "back": a member who joined again. Their link is a sign-in link, its email says Welcome back.
    const { token, code } = await createSignIn(m.id, purpose === "join" ? "join" : "signin", wait);
    const e = oneTimeEmail(m.name, `${origin(req)}/?k=${encodeURIComponent(token)}${back}`, code, purpose);
    logMail(purpose, m.email, await sendEmailResult(m.email, e.subject, e.text, e.html));
  } catch (e) {
    logMail(purpose, m.email, { outcome: "error", why: String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 120) });
  }
}

/** Sign in with an address that has no account: that inbox hears so, with a link to join. Same answer on the page. */
async function sendNoAccount(req: NextRequest, to: string): Promise<void> {
  try {
    const e = noAccountEmail(`${origin(req)}/?join=${encodeURIComponent(to)}#join`);
    logMail("noaccount", to, await sendEmailResult(to, e.subject, e.text, e.html));
  } catch (e) {
    logMail("noaccount", to, { outcome: "error", why: String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 120) });
  }
}

const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store", vary: "Accept-Encoding" };
/**
 * A member's whole table (qa-perf, PERF-2): the browser may keep it for that member alone, and must ask before every
 * use (`no-cache` means "check with the server first", not "do not keep"). With the ETag the answer carries, a reload
 * of the page asks "unless it is still this one" by itself, and an unchanged table is a 304 with no body: megabytes
 * not sent again. It was `no-store`, so the tag only ever worked inside one page load (the page sent it by hand).
 * The tag is a hash of what the member reads, so another member signing in on the same browser never matches it.
 */
const VIEW_HEADERS = { ...JSON_HEADERS, "cache-control": "private, no-cache" };

/** How an answer is compressed (lib/compress.ts). */
type Enc = CompressEnc;
const encodingFor = (req: NextRequest): Enc | null => encodingOf(req.headers.get("accept-encoding"));
const compress = compressText;

/** Milliseconds to a tenth, for Server-Timing. */
const ms1 = (x: number) => Math.round(x * 10) / 10;
/**
 * JSON, compressed when the client accepts it (Next doesn't compress route handlers). Its Server-Timing says how long
 * writing and compressing it took, after what the caller measured (`assembly`: since it started on the answer).
 */
async function sendJson(req: NextRequest, data: unknown, extra: Record<string, string> = {}, assemblyFrom?: number) {
  const t0 = performance.now();
  const body = JSON.stringify(data);
  const t1 = performance.now();
  const enc = encodingFor(req);
  const packed = enc && body.length > MIN_COMPRESS ? await compress(body, enc) : null;
  const timing = [
    ...(extra["server-timing"] ? [extra["server-timing"]] : []),
    ...(assemblyFrom !== undefined ? [`assembly;dur=${ms1(t0 - assemblyFrom)}`] : []),
    `serialize;dur=${ms1(t1 - t0)}`,
    ...(packed ? [`compress;dur=${ms1(performance.now() - t1)}`] : []),
  ].join(", ");
  const headers: Record<string, string> = { ...JSON_HEADERS, ...extra, "server-timing": timing };
  if (packed) return new NextResponse(packed, { headers: { ...headers, "content-encoding": enc! } });
  return new NextResponse(body, { headers });
}

/**
 * The table view, built, turned into JSON and compressed inside the view queue (lib/viewQueue.ts):
 * at most 4 at once, the rest wait, and past 50 waiting the answer is 503 with Retry-After. One
 * member's requests share one build while the state has not changed under it, so a tab that
 * fires a burst of loads costs one. It is compressed in the encoding the first request asked for;
 * a request that joins it asking for another encoding compresses its own copy once.
 */
/** `ver`: the commit the view was built on; `startedAt`: when its build began (lib/fresh.ts mayServe reads both). */
/** `stitched`: the body is compressed already, this way (lib/viewGzip.ts, ?compact=2). */
type Built = { stitched?: Codec; body: string | Uint8Array; packed: Map<Enc, Promise<Uint8Array<ArrayBuffer>>>; version: string; ver: number; startedAt: number; etag: string; timing: BuildTiming };
/** The commit a view's version names ("<boot>:<commit>"). */
const commitOf = (version: string) => Number(version.slice(version.lastIndexOf(":") + 1)) || 0;
/**
 * Where a table's time went, for the answer's Server-Timing (production's log tells waiting in line from work by it):
 * waiting for a slot in the view queue, putting the member's records together, writing them out (the bytes and the
 * ETag), and compressing. Milliseconds. A request that joined a build under way gets that build's numbers, said "joined".
 */
type BuildTiming = { queue: number; assembly: number; serialize: number; compress: number };
/** The Server-Timing header for a table answer: the build's parts, and this request's own time in the route. */
const serverTiming = (t: BuildTiming | null, total: number, how: "built" | "joined" | "kept" | "kept-stale") =>
  [
    ...(t ? [`queue;dur=${ms1(t.queue)}`, `assembly;dur=${ms1(t.assembly)}`, `serialize;dur=${ms1(t.serialize)}`, `compress;dur=${ms1(t.compress)}`] : []),
    `total;dur=${ms1(total)};desc="${how}"`,
  ].join(", ");
/**
 * The full view's ETag (rel19, lib/viewEtag.ts): a hash of what the member would read, the view's own version left out (it moves with
 * every change by anyone, most of which change nothing this member sees). Root's refresh sends it back as
 * If-None-Match, and an unchanged table is a 304 with the version in x-view-version instead of the whole table again.
 */
/** The answer for a page that holds this table already. */
const notModified = (etag: string, version: string, extra: Record<string, string> = {}) =>
  new NextResponse(null, { status: 304, headers: { etag, "x-view-version": version, "cache-control": VIEW_HEADERS["cache-control"], vary: "Accept-Encoding", ...extra } });
const viewFlights = new Map<string, { p: Promise<Built>; started: number | null; at?: number }>();
/** A build under way is joined for this long past its start when the member changed nothing since (lib/viewQueue.ts shared). */
const JOIN_BUILD_MS = 30_000;
/** The companies a page is given: Merlin's whole picks among them are what a member can act on (lib/picks/learn.ts). Never while an admin looks as a member. */
const seen = (req: NextRequest, token: string | null, rows: readonly { id: string }[]): void => {
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value !== "1") noteShown(token, rows.map((r) => r.id));
};
const viewKey = (token: string | null, asMember = false, packed = false, stitched: Codec | null = null) => `${token ?? ""}${asMember ? "|member" : ""}${packed ? "|packed" : ""}${stitched ? `|${stitched}` : ""}`;
/**
 * The member's whole view that GET ?first=1 just built for its first page: the page asks for the
 * full view right after it, so that answer starts from this one instead of building it again,
 * while the state is the one it was built on and for FIRST_KEEP_MS at most.
 */
const FIRST_KEEP_MS = 30_000;
const firstBuilt = new Map<string, { view: View; version: number; at: number }>();
function keepFirst(key: string, view: View) {
  firstBuilt.delete(key);
  firstBuilt.set(key, { view, version: stateVersion(), at: Date.now() });
  while (firstBuilt.size > VIEW_KEEP_MAX) firstBuilt.delete(firstBuilt.keys().next().value!);
}
function takeFirst(key: string): View | null {
  const k = firstBuilt.get(key);
  firstBuilt.delete(key);
  return k && k.version === stateVersion() && Date.now() - k.at < FIRST_KEEP_MS && utcDayOf(k.at) === utcDayOf(Date.now()) ? k.view : null;
}
const utcDayOf = (ms: number) => Math.floor(ms / 86_400_000);
/**
 * Tables compressed at once (the work runs in Node's thread pool, 4 threads). Each holds its table's bytes until done, so
 * with the view queue's MAX_ACTIVE builds at most MAX_ACTIVE + COMPRESS_AT_ONCE tables are in memory, as many bytes as
 * the MAX_ACTIVE builds held before the table was put together as bytes (each held its text and a copy of it in bytes).
 */
const COMPRESS_AT_ONCE = 4;
let compressing = 0;
const compressWaiting: (() => void)[] = [];
async function compressSlot(): Promise<() => void> {
  if (compressing < COMPRESS_AT_ONCE) compressing++;
  else await new Promise<void>((go) => compressWaiting.push(go));
  let given = false;
  return () => {
    if (given) return;
    given = true;
    const next = compressWaiting.shift();
    if (next) next();
    else compressing--;
  };
}
async function builtView(token: string | null, enc: Enc | null, asMember = false, packed = false, member?: string, stitched: Codec | null = null): Promise<{ built: Built; joined: boolean }> {
  const asked = performance.now();
  let joined = true;
  const built = await shared(viewFlights, viewKey(token, asMember, packed, stitched), stateVersion, async (release): Promise<Built> => {
    joined = false;
    const t0 = performance.now();
    const startedAt = Date.now();
    if (stitched) {
      // The blocks every member's table shares are compressed once (lib/viewGzip.ts): nothing left to compress here.
      const view = sealStats(await buildView(token, { asMember, sharedCodes: true, metrics: false }));
      const t1 = performance.now();
      const z = await packedViewGzip(view, stitched);
      return { stitched, body: z.body, packed: new Map([[stitched as Enc, Promise.resolve(z.body)]]), version: view.version ?? "", ver: commitOf(view.version ?? ""), startedAt, etag: z.etag, timing: { queue: t0 - asked, assembly: t1 - t0, serialize: performance.now() - t1, compress: 0 } };
    }
    // Never the sizes of the whole of Merlin to a member (sealStats, owner decision 2026-12-13).
    // An admin's Pilot metrics come with their own page (GET /api/admin/metrics), never with the table a page asks for (packed).
    const view = sealStats((packed ? takeFirst(viewKey(token, asMember)) : null) ?? (await buildView(token, { asMember, metrics: !packed })));
    const t1 = performance.now();
    // Packed: each company's bytes are kept with its record, and most records are shared between members (lib/viewBytes.ts):
    // the answer is those bytes end to end and its tag a hash of their hashes, the text packedViewJson writes.
    // Not packed (no page asks for it): the full view, tens of MB of text, written and hashed in slices (lib/stateCopy.ts, lib/viewEtag.ts).
    let body: string | Uint8Array;
    let etag: string;
    if (packed) ({ body, etag } = await packedViewBytes(view, () => giveWay()));
    else {
      body = await stringifySliced(view);
      etag = await etagOfSliced(body, view.version ?? "");
    }
    const t2 = performance.now();
    const built: Built = { body, packed: new Map(), version: view.version ?? "", ver: commitOf(view.version ?? ""), startedAt, etag, timing: { queue: t0 - asked, assembly: t1 - t0, serialize: t2 - t1, compress: 0 } };
    if (enc && body.length > MIN_COMPRESS) {
      // Compressed off the server's thread, after the view queue's slot is handed on (the next member's table is put
      // together meanwhile), but only once one of COMPRESS_AT_ONCE compressions is free: until then this build keeps its
      // slot, so no more than that many tables wait in memory to be compressed. The build is joined until it is compressed.
      const done = await compressSlot();
      release();
      const t3 = performance.now();
      const p = compress(body, enc).finally(done);
      built.packed.set(enc, p);
      await p;
      built.timing.compress = performance.now() - t3;
    }
    return built;
  }, (startedAt, ver) => !!member && Date.now() - startedAt < JOIN_BUILD_MS && mayServe(member, ver, startedAt, lastWrite(member)).ok);
  return { built, joined };
}

/**
 * A member's table as sent last, compressed, kept while the state is the one it was built from
 * (any change by anyone makes a new one) and for VIEW_KEEP_MS at most, and never past the end of
 * the UTC day it was built on, since a few of its numbers move with the clock (the unlocks left in
 * the last 24 hours, the free company of the day, the trial's days). A tab that loads twice, or two
 * tabs, cost one build. Only the compressed bytes are kept (about a third of a megabyte each), for
 * the VIEW_KEEP_MAX members who loaded last.
 */
const VIEW_KEEP_MS = 5 * 60_000;
const VIEW_KEEP_MAX = 64;
type KeptView = { version: string; ver: number; startedAt: number; at: number; enc: Enc; bytes: Uint8Array<ArrayBuffer>; etag: string };
const keptViews = new Map<string, KeptView>();
function keepView(key: string, b: Pick<Built, "version" | "ver" | "startedAt" | "etag">, enc: Enc, bytes: Uint8Array<ArrayBuffer>) {
  const was = keptViews.get(key);
  // Never a view older than the one kept (a slow build landing after a newer one).
  if (was && was.ver > b.ver) return;
  keptViews.delete(key);
  keptViews.set(key, { version: b.version, ver: b.ver, startedAt: b.startedAt, at: Date.now(), enc, bytes, etag: b.etag });
  while (keptViews.size > VIEW_KEEP_MAX) keptViews.delete(keptViews.keys().next().value!);
}
/**
 * `member`: who the view is for. A kept view is sent while it is of the state as it is now, or (lib/fresh.ts mayServe)
 * while the first change after it by somebody else is under STALE_MS old and the member changed nothing since, and no
 * change since reached what gates privacy or money for them. Then `refresh` builds the next one in the background, once.
 */
function keptView(key: string, enc: Enc | null, member: string | undefined, ifNoneMatch: string | null, asked: number, refresh: () => void): NextResponse | null {
  const k = keptViews.get(key);
  const now = Date.now();
  if (!k || !enc || k.enc !== enc || now - k.at > VIEW_KEEP_MS || Math.floor(now / 86_400_000) !== Math.floor(k.startedAt / 86_400_000)) return null;
  // No member (an admin: they review and moderate, so they always see the state as it is): only a current view.
  // Nothing this member's table reads changed since it was built: it is the table of the version now, and says so.
  const current = k.version === viewVersion() || (!!member && tableHolds(member, k.ver));
  const may = current ? { ok: true, stale: false, refresh: false } : member ? mayServe(member, k.ver, k.startedAt, lastWrite(member), now) : null;
  if (!may) return null;
  if (!may.ok) return null;
  if (may.refresh) refresh();
  const timing = { "server-timing": serverTiming(null, performance.now() - asked, may.stale ? "kept-stale" : "kept") };
  if (ifNoneMatch === k.etag) return notModified(k.etag, current ? viewVersion() : k.version, timing);
  return new NextResponse(k.bytes, { headers: { ...VIEW_HEADERS, "content-encoding": enc, "x-view-version": k.version, etag: k.etag, ...timing } });
}

/** The view as an answer, in the encoding this request asked for. */
async function viewAnswer({ built: view, joined }: { built: Built; joined: boolean }, enc: Enc | null, key?: string, ifNoneMatch: string | null = null, asked = performance.now()): Promise<NextResponse> {
  const timing = () => ({ "server-timing": serverTiming(view.timing, performance.now() - asked, joined ? "joined" : "built") });
  const headers = { ...VIEW_HEADERS, "x-view-version": view.version, etag: view.etag };
  if (ifNoneMatch === view.etag) return notModified(view.etag, view.version, timing());
  if (!view.stitched && (!enc || view.body.length <= MIN_COMPRESS)) return new NextResponse(typeof view.body === "string" ? view.body : view.body.slice(), { headers: { ...headers, ...timing() } });
  const as = (view.stitched ?? enc) as Enc;
  let p = view.packed.get(as);
  if (!p) view.packed.set(as, (p = compress(view.body, as)));
  const bytes = await p;
  if (key) keepView(key, view, as, bytes);
  return new NextResponse(bytes, { headers: { ...headers, "content-encoding": as, ...timing() } });
}

/**
 * What an action's answer carries besides its message, so the page can update without the whole
 * table: the records it touched (viewPatch in lib/table.ts). These actions change nothing a page
 * shows, or answer with what they changed themselves (messages), or change too much (an admin
 * removing everything a member added: the page loads the table again).
 */
const NO_PATCH = new Set(["scanNow", "aboutNow", "leadersNow", "adminRemoveMember", "lockedView", "companyOpened", "companyNote", "betaRequest"]);
/** Actions that can move the rate benchmarks. */
const BENCH_ACTIONS = new Set(["benchRate", "benchRateRemove", "fill", "retract", "review", "adminRemove", "report"]);
/** The public ids of the records an action touched: what it named, what it made, and the cells it changed. */
function touchedIds(a: Action, out: ActionResult): string[] {
  const ids: string[] = [];
  const x = a as unknown as Record<string, unknown>;
  // A saved view's id, a rate's id or a conversation's id names no record.
  if (["fill", "unlock", "report", "verify", "fix", "pickFix", "review", "adminRemove", "retract"].includes(a.type) && typeof x.id === "string") ids.push(x.id);
  for (const k of ["companyId", "engagementId"]) if (typeof x[k] === "string" && a.type !== "benchRate") ids.push(x[k] as string);
  if (a.type === "unlockMany" && Array.isArray(a.items)) for (const it of a.items.slice(0, 60)) if (typeof it?.id === "string") ids.push(it.id);
  if ((a.type === "add" || a.type === "addPerson") && typeof out.id === "string") ids.push(out.id);
  if (a.type === "find" || a.type === "firstday") for (const id of out.ids ?? []) if (typeof id === "string") ids.push(id);
  for (const c of out.cells ?? []) if (typeof c?.id === "string") ids.push(c.id);
  return ids;
}
const patchless = (a: Action) =>
  !a || typeof a.type !== "string" || a.type.startsWith("message.") || a.type.startsWith("pipeline.") || a.type.startsWith("peer.") || a.type.startsWith("grow.") || a.type.startsWith("inbox.") || a.type.startsWith("alerts.") || (a.type.startsWith("workflow.") && (a.type as string) !== "workflow.approve") || NO_PATCH.has(a.type) || (a.type === "claimSeat" && !!a.preview) || (a.type === "signal" && a.name !== "pro_interest");

/**
 * GET              the table as the signed-in member sees it (signed out: counts only).
 * GET ?people=Q    { members }: up to 8 members whose name matches (signed in only), for the seat-holder picker.
 * GET ?home=1[&tz=][&since=ISO, their last visit]  Home, the daily loop (lib/dayTypes.ts HomeDay): the picks, the targets waiting, what needs them, the
 *                  pipeline by stage and this week's signals, one list. 401 signed out.
 * GET ?known=1    Someone you know changed jobs for Home and Warm paths (lib/notify/knownView.ts KnownView): the last
 *                  30 days' moves from the member's own LinkedIn file, contacts CSV and Google. 401 signed out.
 * GET ?inbox=1    the bell (lib/inbox.ts InboxView): the member's inbox, newest first, and how many are unread. 401 signed out.
 *                  POST { action: { type: "inbox.read", ids? } } marks lines read.
 * GET ?alerts=1&since=ISO   the Alerts page (lib/inbox.ts AlertsView): the fixed alerts' switches, alerts sent since then,
 *                  each alert's last time. 401 signed out.
 * GET ?workflows=1   the Workflows tab (lib/workflows WorkflowsAnswer): the member's workflows, runs, prices and plan, or
 *                  { on: false } while RN_WORKFLOWS is off. ?workflows=drafts: the notes workflows drafted (drafts only). 401 signed out.
 * GET ?ref=CODE    { inviter }: the first name of the member who sent this invite code, or null.
 * GET ?preview=1&fn=F&ind=I&country=C&view=all|hiring|notyet   the landing page's "Try it" and example record: counts, sample rows with their companies, never
 *                  a person, email, phone, posting link or rate (lib/preview.ts). 400 on a value not on its list.
 * GET ?messages=1  { conversations, unread }: the viewer's conversations (lib/messages.ts). 401 signed out.
 *      &tail=N&warm=K  only the last N messages of each, more of the newest K (Conversation.earlier says how many were
 *      left out), with a tag; &tag=T answers { same: true, unread } while nothing changed.
 * GET ?thread=ID   { conversation, unread }: one conversation's last messages, &n= how many, &before= the ones before that message.
 * GET ?unread=1    { unread }: conversations with something unread, for the badge.
 * GET ?peers=1     PeersView: the Peers page (lib/peers.ts). ?peers=home: PeersHome, Home's From your peers. ?peers=find&c=ID&q=…[&for=team]: a search in the sheets (PeerFindResult). ?peers=invite&c=ID&who=r:…: the invite step (InviteTo). ?peers=join&q=…: Home's invite search (any fractional by name), ?peers=joinTo&who=r:…: one of them, ready to invite (JoinInvite). ?peers=picks&c=ID[&role=ID][&for=team]:
 *                  PeerPicks, who to pass a company to or team up with. 401 signed out.
 * GET ?notes=ID   { notes }: the member's own private notes on that company, newest first (lib/companyNotes.ts). 404 for an id
 *                  that names no company, 401 signed out.
 * GET ?drafts=1   { drafts }: the member's own drafted notes to people, as they changed them (lib/personDrafts.ts). 401 signed out.
 * GET ?pipeline=1  PipelineView: the member's own pipeline, follow-ups due and intros (lib/pipelineActions.ts). 401 signed out.
 * GET ?partners=1  PartnersView: the Referral partners page's server half (lib/table.ts partnersView). 401 signed out.
 * GET ?fractionals=1  FractionalsView: the Fractionals directory, one record per fractional as the member may see it
 *                  (lib/fractionals.ts). ?fractionals=home: FractionalsHome, Home's one line. 401 signed out.
 * GET ?radar=1[&day=YYYY-MM-DD][&range=today|7d|30d|auto]  RadarView: one day's companies from the member's radar (lib/radar radarView), the list its email and
 *                  Slack links open. With &range= (Crystal Ball's page): that range of days, each company once (auto, or any other value: Today
 *                  if it has companies, else Last 7 days, else Last 30 days), or a kept day asked for alone. 401 signed out.
 * GET ?today=1[&since=ISO]  TodayView (lib/viewWire.ts, lib/today.ts): what Today draws before the table, under 20 KB: me,
 *                  plan, the free company, Crystal Ball's top 4, today's moves (lib/movesView.ts: up to three of the day's companies
 *                  with their records and, from the member's own network, who they know there), and "Since Tuesday" counts. 401 signed out.
 * GET ?first=1&place=QUERY[&off=a,b][&since=ISO]  the first screen before the full view (lib/firstPage.ts): for Today's
 *                  address (QUERY names no place) { today: TodayView }, else { view, first }: the member's view with the
 *                  companies of the list's first 50 rows only (and the one ?c= opens), exactly as the full view has them,
 *                  and `first`, the counts the table's first screen shows on the whole table. 401 signed out.
 * GET ?targets=1&tab=opps|all|friendly|hiring|saved|watching&tile=all|hiring|ideal&q=TEXT&qf=KEY&from=N[&n=50][&f=FILTERS][&repeat=1&fn=&kind=&months=]   Companies
 *                  (lib/targetsPage.ts): the rows from N on (50, at most 200), worked out on every company, their companies
 *                  packed, and every count on the whole list. 401 signed out.
 * GET ?first=1&place=QUERY&from=N   the list's rows from N on (50) instead of its first page, the same counts.
 * GET ?errors=1   admins: server errors in the last 5 minutes and the last alert (lib/errorRate.ts errorHealth).
 * GET ?export=1   admins: download the runtime state (a backup).
 * GET ?as=member   admins: the table as a member sees it (so does the cookie rn_as_member=1).
 * GET ?compact=2   as ?compact=1, put together as gzip (zstd for Chromium's browsers) from blocks compressed once (lib/viewGzip.ts), the shared records'
 *                  invite links under one shared code (`codes`: the page puts the member's own in). The page asks for this.
 * GET ?compact=1   the table without its empty cells (lib/viewWire.ts).
 *                  Anyone else gets their own view, as without it.
 * GET ?find=TEXT   a company by its exact name or website (the action "find", within its daily limits): its record
 *                  named for this answer only (CompanyRec.found), or { found: "none", message }. 401 signed out.
 * GET ?about=ID,ID { about: { [companyId]: Cell } }: up to 50 companies' About cells, which the table carries
 *                  without their text (Cell.lazy). The same locks as the table: a locked company's About without its
 *                  name, web address, links and emails. &found=1 from a record opened by its exact name: the whole
 *                  About while that lookup lasts. 401 signed out.
 *
 * See also POST /api/table/scan (the weekly scan, for a cron), GET /api/table/unsubscribe and
 * GET /api/health. Every handler answers 503 while Merlin cannot serve (lib/apiGuard.ts).
 */
/**
 * The member's own reads that work over the whole table (Workflows, the bell, Crystal Ball, Fractionals, peers, the
 * pipeline...): the same one from the same member at about the same time is worked out once and kept a few seconds
 * (lib/readShare.ts), so a tab that asks again and again, or several tabs, cost one. Anything the member changes forgets it.
 */
const SHARED_READS = ["inbox", "workflows", "known", "radar", "fractionals", "pipeline", "drafts", "confirm", "partners", "unread", "messages", "alerts"] as const;
const sharedPeers = new Set(["1", "home", "picks", ""]);
function shareKeyOf(req: NextRequest): string | null {
  const q = req.nextUrl.searchParams;
  const pr = q.get("peers");
  // Today, Home's day (the daily loop) and Home's first screen: worked out once for a member asking twice, in the pages' line.
  const home = q.get("today") !== null || q.get("home") !== null || (q.get("first") !== null && isHome(q.get("place") ?? ""));
  if (!home && !SHARED_READS.some((k) => q.get(k) !== null) && !(pr !== null && sharedPeers.has(pr))) return null;
  if (["about", "find", "notes", "people", "ref", "preview", "export", "setupDraft", "setupConnected", ...(home ? [] : ["first", "today"])].some((k) => q.get(k) !== null)) return null;
  const asMember = req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" ? "|m" : "";
  return `table?${[...q].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&")}|${encodingFor(req) ?? ""}${asMember}`;
}

/** Home, Today and Crystal Ball: what a member sees first, in a line of their own (lib/readShare.ts Lane). */
const pageLane = (req: NextRequest) => ["first", "today", "home", "radar"].some((k) => req.nextUrl.searchParams.get(k) !== null);

export const GET = guarded(async (req: NextRequest) => {
  entered.set(req, performance.now());
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const key = token ? shareKeyOf(req) : null;
  const who = key ? (await memberForToken(token))?.id : undefined;
  if (!key || !who) return tableGet(req);
  // Every read counts against the member's limits, a shared one too (the limits come first, then the work is shared).
  const stop = readLimits(req, who);
  if (stop) return stop;
  // A page of the member's day is never handed on past their own midnight (lib/localDay.ts).
  const day = pageLane(req) ? `|${localDay(Date.now(), realZone(req.nextUrl.searchParams.get("tz")) ?? zoneOf(await loadState(), who))}` : "";
  return sharedResponse(await shareResponse(who, key + day, () => tableGet(req, true), pageLane(req) ? "page" : "read"));
});

// Page loads: per member when signed in (PAGE_LOADS_MEMBER), per address when not (PAGE_LOADS_IP), so a member
// moving fast through the app is never stopped by others behind the same address. A 429 says when to try again.
function readLimits(req: NextRequest, reader: string | undefined): Response | null {
  if (reader ? limited(`get:m:${reader}`, PAGE_LOADS_MEMBER, 60_000) : limited(`get:${clientIp(req)}`, PAGE_LOADS_IP, 60_000)) return busy(SLOW);
  // Per member too (lib/usageGuard.ts): generous for a person, stops scripted bulk reads of what a plan opens.
  const q = req.nextUrl.searchParams;
  const kind = q.has("about") || q.has("notes") || q.has("find") ? "company" : q.has("fractionals") || q.has("peers") || q.has("paths") ? "people" : "table";
  // The member's own bell, pipeline and workflows open nothing of anyone's: they don't count (lib/usageGuard.ts OWN_READS).
  const own = OWN_READS.some((k) => q.get(k) !== null);
  const stop = reader && !own ? memberRead(reader, kind) : null;
  return stop ? busy(stop) : null;
}

/** When each GET reached this route: the full table's Server-Timing says the time before its build was asked for (`pre`). */
const entered = new WeakMap<NextRequest, number>();
async function tableGet(req: NextRequest, counted = false): Promise<Response> {
  const ip = clientIp(req);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  // The seat-holder picker searches as you type, so it has its own limit (per member): enough
  // to find a few people, too slow to page through everyone.
  const people = req.nextUrl.searchParams.get("people");
  if (people !== null) {
    // Keyed like the action limit: on the member, or on the address when the cookie is nobody's (any value can be made up).
    const who = (await memberForToken(token))?.id;
    if (limited(who ? `people:${who}` : `people:ip:${ip}`, 30, 60_000)) return err(SLOW, 429);
    return NextResponse.json({ members: await searchMembers(token, people) }, { headers: { "cache-control": "no-store" } });
  }
  if (!counted) {
    const stop = readLimits(req, token ? (await memberForToken(token))?.id : undefined);
    if (stop) return stop;
  }
  // A company's About, loaded when its record opens (the table leaves the text out, lib/table.ts aboutCells).
  const aboutIds = req.nextUrl.searchParams.get("about");
  if (aboutIds !== null) {
    const asMember = req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member";
    const ids = [...new Set(aboutIds.split(",").map((x) => x.trim()).filter(Boolean))];
    if (!(await memberForToken(token))) return err("You're signed out. Sign in again to see this company.", 401);
    if (!ids.length || ids.length > ABOUT_MAX) return err(`Ask for 1 to ${ABOUT_MAX} companies at a time.`);
    // found=1: asked by a record opened from a lookup by exact name, which shows the whole About; otherwise a locked company's comes without its name.
    const a = await aboutCells(token, ids, { asMember, found: req.nextUrl.searchParams.get("found") === "1" });
    return a ? sendJson(req, a) : err("You're signed out. Sign in again to see this company.", 401);
  }
  // A company by its exact name or website (the action "find", lib/table.ts): it opens for the member, with its record.
  const find = req.nextUrl.searchParams.get("find");
  if (find !== null) {
    const me = await memberForToken(token);
    if (!me) return err("You're signed out. Sign in again to find a company.", 401);
    if (limited(`find:${me.id}`, FIND_PER_MINUTE, 60_000)) return err(SLOW, 429);
    const asMember = req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member";
    try {
      const action: Action = { type: "find", text: find };
      const since = new Date().toISOString();
      const out = await perform(token, action, origin(req), { asMember });
      // Named in this answer only (CompanyRec.found): the page shows it in the search and its record, never in the tables.
      const patch = out.ids?.length ? await viewPatch(token, out.ids, { asMember, since, found: true }).catch(() => null) : null;
      return sendJson(req, patch ? { ...out, ...patch, me: { ...patch.me, ...out.me } } : { ...out, version: viewVersion() });
    } catch (e) {
      if (e instanceof ActionError) return err(e.message);
      throw e;
    }
  }
  // The bell, v2 (lib/inbox.ts): the member's inbox, newest first, with the unread count. And what the Alerts page reads besides Me.
  if (req.nextUrl.searchParams.get("inbox") !== null) {
    const v = await (await import("@/lib/inbox")).inboxFor(token);
    return v ? NextResponse.json(v, { headers: { "cache-control": "no-store" } }) : err(SIGNED_OUT_ALERTS, 401);
  }
  // Workflows (lib/workflows, Beta): the Workflows tab, or the notes they drafted (Messages). { on: false } while RN_WORKFLOWS is off.
  const wfq = req.nextUrl.searchParams.get("workflows");
  if (wfq !== null) {
    const W = await import("@/lib/workflows");
    const v = wfq === "drafts" ? await W.draftsFor(token) : await W.workflowsFor(token);
    return v ? NextResponse.json(v, { headers: { "cache-control": "no-store" } }) : err("You're signed out. Sign in again to see your workflows.", 401);
  }
  if (req.nextUrl.searchParams.get("known") !== null) {
    const v = await (await import("@/lib/notify/knownView")).knownFor(token);
    return v ? NextResponse.json(v, { headers: { "cache-control": "no-store" } }) : err("You're signed out. Sign in again to see who you know.", 401);
  }
  if (req.nextUrl.searchParams.get("alerts") !== null) {
    const v = await (await import("@/lib/inbox")).alertsFor(token, req.nextUrl.searchParams.get("since"));
    return v ? NextResponse.json(v, { headers: { "cache-control": "no-store" } }) : err(SIGNED_OUT_ALERTS, 401);
  }
  // Messages between members (lib/messages.ts): the viewer's conversations, or only the unread count for the badge.
  if (req.nextUrl.searchParams.get("messages") !== null) {
    const q = req.nextUrl.searchParams;
    const tail = Number(q.get("tail"));
    const list = await listConversations(token, tail > 0 ? { tail: Math.min(tail, THREAD_PAGE_MAX), warm: Math.min(Number(q.get("warm")) || 0, 10), tag: q.get("tag") } : undefined);
    return list ? sendJson(req, list) : err(SIGNED_OUT_READ, 401);
  }
  const thread = req.nextUrl.searchParams.get("thread");
  if (thread !== null) {
    const re = req.nextUrl.searchParams.get("re");
    if (re) {
      const r = await readReplies(token, thread, re);
      return r === null ? err(SIGNED_OUT_READ, 401) : r === "gone" ? err("That message isn't there anymore.", 404) : sendJson(req, r);
    }
    const t = await readThread(token, thread, Number(req.nextUrl.searchParams.get("n")) || THREAD_PAGE, req.nextUrl.searchParams.get("before"));
    return t === null ? err(SIGNED_OUT_READ, 401) : t === "gone" ? err("That conversation isn't there anymore.", 404) : sendJson(req, t);
  }
  if (req.nextUrl.searchParams.get("unread") !== null) {
    const unread = await unreadFor(token);
    return unread === null ? err(SIGNED_OUT_READ, 401) : NextResponse.json({ unread }, { headers: { "cache-control": "no-store" } });
  }
  // Referral partners (lib/table.ts partnersView): who gets hired before and after the member, counts of members' answers, and the members listed.
  // The member's radar (lib/radar radarView): one day's companies, the list its email and Slack open; with &range=, the page's ranges.
  if (req.nextUrl.searchParams.get("radar") !== null) {
    // One list with Today (lib/movesView.ts crystalPage): today's moves on top, and on Free the top 10, described.
    const r = await (await import("@/lib/movesView")).crystalPage(token, req.nextUrl.searchParams.get("day"), req.nextUrl.searchParams.get("range"));
    if (r) seen(req, token, r.rows);
    return r ? sendJson(req, r) : err(`You're signed out. Sign in again to see ${yourFeature}.`, 401);
  }
  // Fractionals (lib/fractionals.ts): one record per fractional, with its locks; or Home's line about who joined this week.
  const fr = req.nextUrl.searchParams.get("fractionals");
  if (fr !== null) {
    const f = fr === "home" ? await fractionalsHome(token) : await fractionalsView(token);
    return f ? sendJson(req, f) : err("You're signed out. Sign in again to see Fractionals.", 401);
  }
  // Growing through members (lib/grow.ts): the invite as a favor for one person, Invite the fractionals you know, whether
  // that screen opens by itself, Your map and Home's tile. The member's own, never anyone else's contacts.
  const gr = req.nextUrl.searchParams.get("grow");
  if (gr !== null) {
    const q = req.nextUrl.searchParams;
    const g = await import("@/lib/grow");
    const out =
      gr === "note"
        ? await g.growNote(token, { who: q.get("who"), email: q.get("email"), name: q.get("name"), cand: q.get("cand"), kc: q.get("kc") })
        : gr === "known"
          ? await g.knownInvite(token, Date.now(), { q: q.get("q"), limit: q.get("limit") ? Number(q.get("limit")) : null, pick: q.get("pick"), monthly: q.get("via") === "monthly" })
          : gr === "offer"
            ? await g.growOffer(token)
            : gr === "tile"
              ? await g.growTile(token)
              : await g.growMap(token);
    // Compressed: the map lists every company with a warm path (rel20), up to MAP_COS_MAX.
    if (out) return sendJson(req, out, { "cache-control": "no-store" });
    return (await memberForToken(token)) ? err(gr === "note" ? "That person can't be invited from here." : "That isn't on Merlin.", 404) : err("You're signed out. Sign in again.", 401);
  }
  // Peers (lib/peers.ts): the Peers page, Home's From your peers, and who to pass a company to or team up with.
  const pr = req.nextUrl.searchParams.get("peers");
  if (pr !== null) {
    const q = req.nextUrl.searchParams;
    const intent = q.get("for") === "team" ? "team" : "refer";
    const out =
      pr === "home"
        ? await peersHome(token)
        : pr === "picks"
          ? await peerPicks(token, q.get("c") ?? "", q.get("role"), q.get("for") === "team")
          : pr === "find"
            ? await peerFind(token, q.get("c") ?? "", q.get("q") ?? "", intent, q.get("role"))
            : pr === "invite"
              ? await peerInviteTo(token, q.get("c") ?? "", q.get("who") ?? "", intent, q.get("role"))
              : pr === "join"
                ? await joinFind(token, q.get("q") ?? "")
                : pr === "joinTo"
                  ? await joinInviteTo(token, q.get("who") ?? "")
                  : await peersView(token);
    if (out && "error" in out) return err(out.error, 429);
    if (out) return sendJson(req, out);
    return (await memberForToken(token)) ? err(pr === "joinTo" ? "That fractional can't be invited from here." : "That company isn't on Merlin anymore.", 404) : err("You're signed out. Sign in again to see your peers.", 401);
  }
  // Your notes on a company (lib/companyNotes.ts): the member's own, never anyone else's.
  const notesId = req.nextUrl.searchParams.get("notes");
  if (notesId !== null) {
    const n = await companyNotesFor(token, notesId);
    if (n === null) return err("You're signed out. Sign in again to see your notes.", 401);
    return n ? sendJson(req, n) : err("That company isn't on Merlin anymore.", 404);
  }
  // Whether the member's Merlin connector is connected in Claude or ChatGPT (lib/mcp/oauth.ts connectionOf): set-up skips
  // the steps already done. Only the yes or no, and which app when known.
  if (req.nextUrl.searchParams.get("setupConnected") !== null) {
    const me = await memberForToken(token);
    if (!me) return err("You're signed out. Sign in again.", 401);
    const c = await connectionOf(me.id);
    return NextResponse.json({ connected: c.connected, app: c.app }, { headers: { "cache-control": "no-store" } });
  }
  // The member's own set-up draft from their AI app (lib/setupDraft.ts): the set-up screen waits for it.
  if (req.nextUrl.searchParams.get("setupDraft") !== null) {
    const d = await setupDraftFor(token);
    return d ? sendJson(req, d) : err("You're signed out. Sign in again.", 401);
  }
  // Home's "Confirm what you know" (lib/table.ts confirmQueueOf): facts other members added on companies the member knows. Free only.
  if (req.nextUrl.searchParams.get("confirm") !== null) {
    const q = await confirmQueueFor(token);
    return q ? NextResponse.json(q, { headers: { "cache-control": "no-store" } }) : err("You're signed out. Sign in again.", 401);
  }
  // The one drafted note to each person (lib/personDrafts.ts): the member's own, never anyone else's.
  if (req.nextUrl.searchParams.get("drafts") !== null) {
    const d = await personDraftsFor(token);
    return d ? sendJson(req, d) : err("You're signed out. Sign in again to see your notes.", 401);
  }
  // Your pipeline (lib/pipelineActions.ts): the member's own deals, moved by what Merlin sees, with the follow-ups due and their intros.
  if (req.nextUrl.searchParams.get("pipeline") !== null) {
    // An admin looking as a member saves nothing here (RN_PIPE2, lib/table.ts perform): what Merlin sees moves their deals the next time they open it themselves.
    // Never the owner's new pages either (lib/ownerFirst.ts): in that view this is as it is for every member.
    const look = pipe2On() && req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" && isAdmin(await memberForToken(token));
    const p = await ownerPage(req, () => pipelineViewFor(token, undefined, look));
    return p ? sendJson(req, p) : err("You're signed out. Sign in again to see your pipeline.", 401);
  }
  // The one company record (lib/company/records.ts): status, reason, way in and next step, for the companies a page draws.
  const record = req.nextUrl.searchParams.get("record");
  if (record !== null) {
    if (!token) return err("You're signed out. Sign in again to see this company.", 401);
    const ids = record.split(",").map((x) => x.trim()).filter((x) => /^[A-Za-z0-9_-]{1,80}$/.test(x)).slice(0, 50);
    const tz = req.nextUrl.searchParams.get("tz");
    void keepZone(token, tz).catch((e) => console.error("time zone not saved", e));
    const { companyRecords } = await import("@/lib/company/records");
    const m = await companyRecords(token, ids, { tz });
    return sendJson(req, { records: [...m.values()] }, { "cache-control": "no-store" });
  }
  if (req.nextUrl.searchParams.get("partners") !== null) {
    const p = await partnersView(token);
    return p ? sendJson(req, p) : err("You're signed out. Sign in again to see your referral partners.", 401);
  }
  const ref = req.nextUrl.searchParams.get("ref");
  if (ref !== null) {
    if (limited(`ref:${ip}`, 30, 60_000)) return err(SLOW, 429);
    return NextResponse.json({ inviter: await inviterName(ref) }, { headers: { "cache-control": "no-store" } });
  }
  // "Try it" on the landing page: counts, sample rows and the example record, never a person, posting or rate (lib/preview.ts).
  if (req.nextUrl.searchParams.get("preview") !== null) {
    if (limited(`preview:${ip}`, 60, 60_000)) return err(SLOW, 429);
    const q = req.nextUrl.searchParams;
    try {
      const a = await preview({ fn: q.get("fn"), industry: q.get("ind"), country: q.get("country"), view: q.get("view") });
      return NextResponse.json(a, { headers: { "cache-control": "public, max-age=120" } });
    } catch (e) {
      if (e instanceof PreviewError) return err(e.message, 400);
      throw e;
    }
  }
  // Health's server errors, live (lib/errorRate.ts): the last 5 minutes and the last alert. Admins only.
  if (req.nextUrl.searchParams.get("errors")) {
    if (!isAdmin(await memberForToken(token))) return err("Only admins can see server errors.", 403);
    return NextResponse.json({ errors: errorHealth() }, { headers: { "cache-control": "no-store" } });
  }
  if (req.nextUrl.searchParams.get("export")) {
    if (!isAdmin(await memberForToken(token))) return err("Only admins can download the export.", 403);
    return sendJson(req, await exportState(), {
      "content-disposition": `attachment; filename="merlin-${new Date().toISOString().slice(0, 10)}.json"`,
    });
  }
  // Neither holds the page up: the visit is noted (at most once per 6 hours per member), and the
  // background jobs that are due start (lib/jobs.ts runDueJobs: the scan, Crystal Ball, leadership
  // pages, funding filings, About texts, each on its schedule and its env switch). The scheduler's
  // timer (instrumentation.ts) runs the same checks every few minutes; this is the backup.
  if (token) void touch(token, ip).catch((e) => console.error("last seen not saved", e));
  void runDueJobs(origin(req)).catch((e) => console.error("job checks failed", e));
  // Signed out: the counts only, kept for a few minutes (buildView), so the landing page never waits in line behind members' tables.
  if (!token || !(await memberForToken(token))) {
    // Today's answer is a member's alone: signed out it is 401, as documented (the page asks for it only for a member).
    if (req.nextUrl.searchParams.get("today") !== null) return err("You're signed out. Sign in again to see Today.", 401);
    // The first screen: with no sign-in cookie at all, 401 (the page never asks for it then). With a cookie that is nobody's
    // (expired, or from another server), the signed-out view itself, so the landing page draws without a second request
    // (app/ui/shared.tsx fetchFirst, scripts/test-firstvisit.mts).
    if (req.nextUrl.searchParams.get("first") !== null && !token) return err("You're signed out. Sign in again to see your table.", 401);
    // Companies' pages are a member's alone (lib/targetsPage.ts).
    if (req.nextUrl.searchParams.get("targets") !== null) return err("You're signed out. Sign in again to see your companies.", 401);
    // Signed out: no count of every company, seat or open role either (sealStats).
    const view: View = { ...sealStats(await buildView(null)), live: { workflows: workflowsOn(), google: networkOn() && googleConfigured(), ...joinAgree(), granola: granolaOn(), ...(sendOn() ? { send: true } : {}), ...(soonList().length ? { soon: soonList() } : {}), ...(closeHiddenOn() ? { closeHidden: true as const } : {}), ...(freeSlackOn() ? { freeSlack: true as const } : {}), ...(await publicBenchLive()) } };
    return sendJson(req, view, { "x-view-version": view.version ?? "" });
  }
  // Plans (only while billing is live): a trial due to start, or a month's Pro credits, lands before the view is built. Nothing to do costs nothing.
  await billingVisit(token, origin(req)).catch((e) => console.error("plan visit failed", e));
  // Companies, 50 rows at a time (lib/targetsPage.ts): sorted, filtered, searched and counted here on every
  // company, the rows' companies packed as the full view packs them. It builds the member's table, so it waits in the view queue.
  if (req.nextUrl.searchParams.get("targets") !== null) {
    const q = req.nextUrl.searchParams;
    const ask = targetsAsk({ tab: q.get("tab"), tile: q.get("tile"), q: q.get("q"), qf: q.get("qf"), repeat: q.get("repeat"), fn: q.get("fn"), kind: q.get("kind"), months: q.get("months"), f: q.get("f") });
    const t0 = performance.now();
    let started = t0;
    const from = Number(q.get("from") ?? 0);
    const n = Number(q.get("n") ?? TARGETS_PAGE);
    // From lists already worked out nothing is built, so it waits behind nobody's table; made again from the ones before, not behind everyone's.
    const kept = await besideSlots(() => targetsKept(token, ask, from, n));
    const t = kept && kept !== "again" ? kept : await inSlot(() => targetsPage(token, ask, from, n), () => (started = performance.now()), kept === "again");
    if (t) seen(req, token, t.targets.rows);
    return t ? sendJson(req, t, { "server-timing": `queue;dur=${ms1(started - t0)}, targets;dur=${Math.round(performance.now() - t0)}` }, started) : err("You're signed out. Sign in again to see your companies.", 401);
  }
  // The first screen before the full view (lib/firstPage.ts): Today's answer for Today's address, else the list's first page.
  // The list's first page builds the member's whole table, so it waits in the view queue like the view.
  if (req.nextUrl.searchParams.get("first") !== null) {
    const q = req.nextUrl.searchParams;
    const place = q.get("place") ?? "";
    const asMember = req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || q.get("as") === "member";
    const opts = { off: q.get("off"), since: q.get("since"), from: Number(q.get("from") ?? 0), asMember, built: (v: View) => keepFirst(viewKey(token, asMember), v) };
    const asked = performance.now();
    let started = asked;
    const f = isHome(place) ? await firstPage(token, place, opts) : await inSlot(() => ((started = performance.now()), firstPage(token, place, opts)));
    const queue = { "server-timing": `queue;dur=${ms1(started - asked)}` };
    if (f && "today" in f) seen(req, token, f.today.radar.rows);
    return f ? sendJson(req, f, "view" in f ? { "x-view-version": f.view.version ?? "", ...queue } : queue, started) : err("You're signed out. Sign in again to see your table.", 401);
  }
  // Today, before the full view (TodayView in lib/viewWire.ts): not in the view queue, a few milliseconds.
  if (req.nextUrl.searchParams.get("today") !== null) {
    const t = await todayView(token, req.nextUrl.searchParams.get("since"));
    if (t) seen(req, token, t.radar.rows);
    return t ? sendJson(req, t) : err("You're signed out. Sign in again to see Today.", 401);
  }
  // Set-up's "Your first 3 companies" (RN_SETUP3, lib/firstPicks.ts).
  if (req.nextUrl.searchParams.get("firstPicks") !== null) {
    const f = await firstPicks(token, req.nextUrl.searchParams.get("tz"));
    return f ? sendJson(req, f, { "cache-control": "no-store" }) : err("You're signed out. Sign in again to see your companies.", 401);
  }
  // The first day (RN_FIRSTDAY, lib/firstdayPage.ts): set-up's "Unlock company", and the first Home.
  const firstday = req.nextUrl.searchParams.get("firstday");
  if (firstday !== null) {
    const tz = req.nextUrl.searchParams.get("tz");
    const f = firstday === "home" ? await firstdayHome(token, tz) : await firstdayStep(token, tz);
    return f ? sendJson(req, f, { "cache-control": "no-store" }) : err("Merlin couldn't open this. Go to Home.", 404);
  }
  // The guided first session (RN_SESSION, lib/sessionPage.ts), whole or its people alone.
  const session = req.nextUrl.searchParams.get("session");
  if (session !== null) {
    const f = session === "people" ? await sessionPeople(token) : await sessionView(token, req.nextUrl.searchParams.get("tz"));
    return f ? sendJson(req, f, { "cache-control": "no-store" }) : err("Merlin couldn't open this. Go to Home.", 404);
  }
  // Home, the daily loop (lib/dayList.ts): the member's one list for today, every number on the page counted from it.
  if (req.nextUrl.searchParams.get("home") !== null) {
    const tz = req.nextUrl.searchParams.get("tz");
    const since = req.nextUrl.searchParams.get("since");
    // The member's own day, for what has no browser to ask: the morning email, Slack, Crystal Ball's page, the connector.
    void keepZone(token, tz).catch((e) => console.error("time zone not saved", e));
    const d = await homeDay(token, tz, Date.now(), /^\d{4}-\d\d-\d\dT[\d:.]{5,12}Z$/.test(since ?? "") ? since : null, req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" ? "look" : true);
    if (d) seen(req, token, d.picks.map((p) => p.co));
    if (d) void import("@/lib/cadence/run").then((m) => m.keepTz(token, tz)).catch(() => {});
    return d ? sendJson(req, d, { "cache-control": "no-store" }) : err("You're signed out. Sign in again to see your day.", 401);
  }
  // ?compact=2 (the page asks for it): put together from blocks compressed once for everyone, as gzip. Anyone who can't take gzip gets ?compact=1's.
  const stitched = req.nextUrl.searchParams.get("compact") === "2" ? codecFor(req.headers.get("accept-encoding"), req.headers.get("sec-ch-ua")) : null;
  const enc = stitched ? (stitched as Enc) : encodingFor(req);
  // An admin's "See it as a member". buildView ignores it for anyone who is not an admin.
  const asMember = req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member";
  // ?compact=1 (the page asks for it): empty cells left out, put back by unpackView (lib/viewWire.ts).
  const packed = ["1", "2"].includes(req.nextUrl.searchParams.get("compact") ?? "");
  const key = viewKey(token, asMember, packed, stitched);
  // Root's refresh sends the ETag of the table it holds: unchanged, a 304 and the version, not the table again.
  const inm = req.headers.get("if-none-match");
  const who = await memberForToken(token);
  if (who) shadowMember(who.id);
  // An admin is never served a view behind the state (lib/fresh.ts): their reviews and counts act on what is there now.
  const member = who && !isAdmin(who) ? who.id : undefined;
  const asked = performance.now();
  const pre = asked - (entered.get(req) ?? asked);
  // A kept view served while it may be (lib/fresh.ts): the next one is built in the background, one build per member at a time.
  // Only into a free slot: a member asking now never waits behind a refresh nobody is waiting for.
  const refresh = () => {
    if (viewLoad() >= MAX_ACTIVE) return;
    void builtView(token, enc, asMember, packed, member, stitched).then((b) => viewAnswer(b, enc, key)).catch(() => {});
  };
  const answer = keptView(key, enc, member, inm, asked, refresh) ?? (await viewAnswer(await builtView(token, enc, asMember, packed, member, stitched), enc, key, inm, asked));
  // Before the build was asked for: the route's own checks (sign-in, limits, the plan's visit), and waiting for the thread.
  answer.headers.set("server-timing", `pre;dur=${ms1(pre)}, ${answer.headers.get("server-timing") ?? ""}`.replace(/, $/, ""));
  return answer;
}

/** The request body as JSON, or null when it is not JSON. "too large" past MAX_BODY, whatever Content-Length says. */
async function readBody(req: NextRequest): Promise<unknown | "too large"> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return "too large";
  const reader = req.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      void reader.cancel().catch(() => {});
      return "too large";
    }
    chunks.push(value);
  }
  try {
    return parseOwn(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

/** Every text in what the client sent, with half characters removed (a lone surrogate breaks whoever encodes it later). */
function sound<T>(x: T, depth = 0): T {
  if (typeof x === "string") return wellFormed(x) as T;
  if (!x || typeof x !== "object" || depth > 6) return x;
  if (Array.isArray(x)) return x.map((v) => sound(v, depth + 1)) as T;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, sound(v, depth + 1)])) as T;
}

/** The member's practice email on their own record (lib/practiceEmail.ts). Never stops a sign-in: a failure is logged. */
async function practiceAtSignIn(memberId: string, proven: boolean): Promise<void> {
  await practiceEmailAtSignIn(memberId, { proven }).catch((e) => console.error("practice email not checked", e));
  // A lead a member referred to this person by email (PMF F4): connected, and waiting in their pipeline.
  await settleLeadLinks(memberId).catch((e) => console.error("referred leads not settled", e));
}

/**
 * POST { signIn: tokenOrLink }        sign in with a personal link or the code at the end of it.
 *                                     A one-time link from a sign-in email (lib/signin.ts) works here once.
 * POST { emailLink: email }           email me a one-time sign-in link and code (email on). Same answer for any address.
 * POST { signInCode: { email, code } } sign in with the 6-digit code from that email.
 * POST { signInWait: true }           the "Check your inbox" screen asks, every 3 seconds: { in: true } once its link
 *                                     was opened in this browser or approved on another device (the rn_wait cookie).
 * POST { approveWait: key }           signed in by a link another browser was waiting on: "Yes, sign it in" there too.
 * POST { emailMe: true }              signed in: email myself a one-time link (another device).
 * POST { rotateLink: true }           signed in: "Sign out on other devices" (a new personal token, set in this device's
 *                                     cookie only; the answer never carries it).
 * POST { myLink: "settings" }         signed in: { link }, the member's own permanent sign-in link, for Settings' Copy
 *                                     after its confirm. The table never carries the token. (Not `true`: a page opened before
 *                                     Dec 25, 2026 asked that way to put the link in an invite, and gets nothing now.)
 * POST { join: { name, email, ref, beta?, sent?, founding? } } join (founding: true from /founding, lib/billing/founding.ts). With email switched on, we email a sign-in link
 *                                     (that's the email check); without it, you're in at once
 *                                     (the answer carries `me`, so onboarding opens before the table),
 *                                     except with an address in RN_ADMIN_EMAILS, which then needs
 *                                     the header x-cron-secret: RN_CRON_SECRET.
 * POST { signOut: true }              sign out.
 * POST { action: {...} }              see Action and ActionResult in lib/tableTypes.ts.
 * POST { action: { type: "unlockMany", items, quote: true } }  { quote: UnlockQuote }: what the bulk unlock would spend
 *                                     (lib/unlockQuote.ts, a dry run of the unlock in batches of 60). Spends nothing.
 *
 * A body over 64 KB is refused (413). An action from someone who is not signed in is answered
 * at once and never queued as a change.
 */
export const POST = guarded(async (req: NextRequest) => {
  const read = await readBody(req);
  if (read === "too large") return err("That's too much to send at once. Shorten it, then try again.", 413);
  const body = sound(read) as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!body || typeof body !== "object") return err("That didn't go through. Refresh the page and try again.");
  const ip = clientIp(req);

  if (typeof body.signIn === "string") {
    if (limited(`signin:${ip}`, 30, 10 * 60_000)) return answer(req, "That's 30 sign-in tries in 10 minutes, which is the limit. Wait 10 minutes, then try again.", 429);
    const raw = body.signIn.trim();
    // The 6-digit code from a sign-in email is not a token: it goes with its email (signInCode below).
    if (/^\d{6}$/.test(raw.replace(/\s/g, ""))) return answer(req, "Codes go in the box under your email. Type your email first.");
    // Tokens are base64url, so a link copied with a trailing "." or inside <…> still works.
    const token = raw.match(/[?&]k=([A-Za-z0-9_-]+)/)?.[1] ?? raw.replace(/[^A-Za-z0-9_-]/g, "");
    // A personal link, else a one-time link from a sign-in email (lib/signin.ts), used up here. A one-time link
    // another browser is waiting on hands this device a key to let that browser follow (handoff, approveWait below).
    const personal = token ? await memberForToken(token) : null;
    const used = !personal && isOneTimeToken(token) ? await redeemLinkFrom(token, req.cookies.get(WAIT_COOKIE)?.value) : null;
    const m = personal ?? used?.member ?? null;
    if (!m) return answer(req, isOneTimeToken(token) ? LINK_USED : "That sign-in link or code didn't work. Paste the whole thing, or type your email and Merlin sends a new one.", 401);
    // The network a member signs in from is kept (hashed) for the invite rule: see touch().
    await touch(m.token, ip).catch((e) => console.error("sign-in network not saved", e));
    // Their practice email on their own record (lib/practiceEmail.ts): a one-time link from an email proved the address.
    await practiceAtSignIn(m.id, !!used);
    return withSession(req, NextResponse.json({ ok: true, ...(used?.handoff ? { handoff: used.handoff } : {}) }), m.token);
  }

  // "Check your inbox" asks whether its link was opened. Signed in already (the link opened in this browser) or
  // approved from another device: in. The same answer for every waiting browser until then, member or not.
  if (body.signInWait === true) {
    if (limited(`wait:${ip}`, 300, 60_000)) return err(SLOW, 429);
    if (await memberForToken(req.cookies.get(COOKIE)?.value ?? null)) return NextResponse.json({ ok: true, in: true });
    const m = await claimWait(req.cookies.get(WAIT_COOKIE)?.value);
    if (!m) return NextResponse.json({ ok: true, in: false });
    await touch(m.token, ip).catch((e) => console.error("sign-in network not saved", e));
    await practiceAtSignIn(m.id, true);
    const res = withSession(req, NextResponse.json({ ok: true, in: true }), m.token);
    res.cookies.delete({ name: WAIT_COOKIE, path: "/api/table" });
    return res;
  }

  // "Yes, sign it in": the device that opened the link lets the browser that asked for it follow.
  if (typeof body.approveWait === "string") {
    if (limited(`approve:${ip}`, 20, 10 * 60_000)) return err(SLOW, 429);
    const me = await memberForToken(req.cookies.get(COOKIE)?.value ?? null);
    if (!me) return err(SIGNED_OUT, 401);
    if (!(await approveWait(body.approveWait, me.id))) return err(WAIT_GONE);
    return NextResponse.json({ ok: true, message: WAIT_APPROVED });
  }

  // The 6-digit code from a sign-in email, typed with the email it went to.
  if (body.signInCode && typeof body.signInCode === "object") {
    if (!emailEnabled()) return answer(req, "Email sign-in isn't on yet. Use the personal link Merlin sent you.");
    const key = mailKey(body.signInCode.email);
    if (limited(`code:${ip}`, 20, 10 * 60_000) || limited(`code:${key}`, 10, 10 * 60_000))
      return answer(req, "That's a lot of tries in 10 minutes. Wait 10 minutes, or open the link in the email instead.", 429);
    const code = String(body.signInCode.code ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return answer(req, "Type the 6 digits from the email.");
    const m = await redeemCode(key, code);
    if (!m) return answer(req, CODE_FAILED, 401);
    await touch(m.token, ip).catch((e) => console.error("sign-in network not saved", e));
    await practiceAtSignIn(m.id, true);
    return withSession(req, NextResponse.json({ ok: true }), m.token);
  }

  if (typeof body.emailLink === "string") {
    if (!emailEnabled()) return err("Email sign-in isn't on yet. Use the personal link Merlin sent you.");
    if (limited(`email:${ip}`, 5, 60 * 60_000)) return err("That's 5 requests in an hour, which is the limit. Check your inbox, or try again in an hour.", 429);
    // Counted for every address, member or not, so the limit says nothing about who is a member.
    if (limited(`email:${mailKey(body.emailLink)}`, 3, 20 * 60_000))
      return err("Merlin has sent 3 links to that email in the last 20 minutes. Check your inbox and spam, or try again in 20 minutes.", 429);
    const m = await memberByEmail(body.emailLink);
    // A member gets a one-time link and code (lib/signin.ts); an address with no account hears that it has none,
    // with a link to join. Either way the inbox's owner is the only one told, and the answer here is the same:
    // this browser gets a waiting key either way (rn_wait), and only a member's link can ever make it sign in.
    const wait = newWaitKey();
    if (m?.email) await sendOneTime(req, m, "signin", returnQuery(body.to), wait);
    else if (/^[^\s@<>,]+@[^\s@<>,]+\.[a-z]{2,}$/i.test(String(body.emailLink).trim())) await sendNoAccount(req, String(body.emailLink).trim().slice(0, 120));
    return withWait(req, NextResponse.json({ ok: true, sent: true, message: LINK_ON_ITS_WAY }), wait);
  }

  // Signed in: email myself a one-time link (to open Merlin on another device).
  if (body.emailMe === true) {
    const me = await memberForToken(req.cookies.get(COOKIE)?.value ?? null);
    if (!me) return err(SIGNED_OUT, 401);
    if (!emailEnabled() || !me.email) return err("Email sign-in isn't on yet. Copy your personal link instead.");
    if (limited(`email:${mailKey(me.email)}`, 3, 20 * 60_000)) return err("Merlin has sent 3 links in the last 20 minutes. Check your inbox and spam, or try again in 20 minutes.", 429);
    await sendOneTime(req, me, "signin");
    return NextResponse.json({ ok: true, sent: true, message: "Check your email for a link that works once, for 15 minutes." });
  }

  // "Sign out on other devices": a new personal token. This device stays signed in with it.
  if (body.rotateLink === true) {
    if (limited(`rotate:${ip}`, 10, 60 * 60_000)) return err("That's 10 in an hour, which is the limit. Try again in an hour.", 429);
    const fresh = await rotateToken(req.cookies.get(COOKIE)?.value ?? null);
    if (!fresh) return err(SIGNED_OUT, 401);
    // The new token goes into this device's cookie only (HttpOnly), never into the answer.
    return withSession(req, NextResponse.json({ ok: true, message: "Your other devices are signed out. Your old sign-in link no longer works." }), fresh);
  }

  // The member's own permanent sign-in link, handed over only when they ask for it (Settings, after its confirm): the
  // table never carries the token (owner QA audit 2026-12-10, SEC-1), so nothing on the page holds it until then.
  if (body.myLink === "settings") {
    const me = await memberForToken(req.cookies.get(COOKIE)?.value ?? null);
    if (!me) return err(SIGNED_OUT, 401);
    if (limited(`mylink:${me.id}`, 20, 60 * 60_000)) return err("That's 20 in an hour, which is the limit. Try again in an hour.", 429);
    return NextResponse.json({ ok: true, link: `${origin(req)}/?k=${encodeURIComponent(me.token)}` }, { headers: { "cache-control": "no-store" } });
  }

  if (body.join && typeof body.join === "object") {
    if (limited(`join:${ip}`, 10, 60 * 60_000)) return err("That's 10 sign-ups from this network in an hour, which is the limit. Try again in an hour.", 429);
    // The name is cut to its 80 characters here, on a whole character (joinMember cuts by unit).
    body.join.name = tidy(body.join.name, 80);
    // The per-address limit of the sign-in emails, counted for every address (member or not).
    if (emailEnabled() && limited(`email:${mailKey(body.join.email)}`, 3, 20 * 60_000))
      return err("Merlin has sent 3 links to that email in the last 20 minutes. Check your inbox and spam, or try again in 20 minutes.", 429);
    try {
      // x-cron-secret: only so whoever runs the server can create the first admin while email is off (see joinMember).
      const m = await joinMember(body.join.name, body.join.email, body.join.ref, ip, req.headers.get("x-cron-secret"), body.join.beta, body.join.sent, body.join.founding, body.join.agree);
      if (emailEnabled()) {
        // A one-time link to finish joining (using it proves the address), or for a member, a sign-in link whose
        // email says Welcome back (owner audit 2026-12-03). Same answer here either way, waiting key included.
        const wait = newWaitKey();
        await sendOneTime(req, m, m.existing ? "back" : "join", "", wait);
        return withWait(req, NextResponse.json({ ok: true, sent: true }), wait);
      }
      // The member's Me with it (viewPatch of no records, a few milliseconds), so onboarding opens at once and the table follows in the background.
      // A trial due to start lands first, as on the view's GET.
      await billingVisit(m.token, origin(req)).catch((e) => console.error("plan visit failed", e));
      await practiceAtSignIn(m.id, false);
      const me = (await viewPatch(m.token, []).catch(() => null))?.me;
      return withSession(req, NextResponse.json({ ok: true, ...(me ? { me } : {}) }), m.token);
    } catch (e) {
      if (e instanceof ActionError) return err(e.message);
      throw e;
    }
  }

  if (body.signOut) {
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(COOKIE);
    closeLines(req.cookies.get(COOKIE)?.value);
    return res;
  }

  // Who is acting comes first. Nobody signed in means an answer at once: nothing is queued, and
  // the limit is on the address, since any cookie value can be made up.
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) {
    if (limited(`act:ip:${ip}`, 60, 60_000)) return err(SLOW, 429);
    return err(SIGNED_OUT, 401);
  }
  if (limited(`act:${me.id}`, 240, 60_000)) return err(SLOW, 429);
  const action = body.action as Action;
  // Finding a company by its exact name has a per-minute limit of its own, besides its daily ones (lib/table.ts).
  if (action?.type === "find" && limited(`find:${me.id}`, FIND_PER_MINUTE, 60_000)) return err(SLOW, 429);
  // Profile texts are cut on a whole character here (perform cuts them by unit).
  if (action?.type === "profile") {
    if (typeof action.title === "string") action.title = tidy(action.title, 80);
    if (typeof action.goal === "string") action.goal = tidy(action.goal, 40);
  }
  try {
    const asMember = req.cookies.get(AS_MEMBER_COOKIE)?.value === "1";
    // A bulk unlock's quote (the workbench): the unlock as a dry run, in batches of 60, naming any limit that stops part of it.
    // Nothing is spent: a quote never reaches perform as an unlock.
    if (action?.type === "unlockMany" && !!(action as { quote?: unknown }).quote) {
      const quote = await quoteUnlock(token, action.items, { asMember, ...(action.from === "crystal" ? { from: "crystal" as const } : {}) });
      if (!quote) return err(SIGNED_OUT, 401);
      if (((action as { items?: { field?: string }[] }).items ?? []).some((t) => isContactDetail(String(t?.field ?? "")))) sayContactPrice(me.id); // the quote is today's price
      return sendJson(req, { message: "", quote, version: viewVersion() });
    }
    // "Send me a code" for the seats under their name (Me.seatAsk): the code goes to the address on file, never named or awaited.
    if (action?.type === "seatAsk" && action.op === "send" && me) {
      if (limited(`seatcode:${clientIp(req)}`, 10, 60 * 60_000)) return err("That's a lot of codes from this network in an hour. Try again in an hour.", 429);
      await sendSeatCodes(me.id);
    }
    // Anything the action writes to the credit history is dated after this.
    const since = new Date().toISOString();
    // The price of an email or phone the page showed: never charged more than that (lib/contactPriceSeen.ts).
    const shown = action?.type === "unlock" || action?.type === "unlockMany" ? { shownContact: Number(action.contactPrice) || 0 } : {};
    const doIt = () => perform(token, action, origin(req), { asMember, ...shown });
    // A deal saved says what it did to the months ahead (RN_BI), in the member's own page and nowhere else.
    const act = () => (asMember ? doIt() : withAdds(token, String(action?.type ?? ""), doIt));
    // A tap on the owner's own deals while the new Pipeline is theirs alone (lib/ownerFirst.ts).
    const out = await (typeof action?.type === "string" && action.type.startsWith("pipeline.") ? ownerPage(req, act) : act());
    // Messages asks for its conversation back in part (body.tail), never the whole of a long one after each note.
    if (Number(body.tail) > 0 && out.conversation) out.conversation = partOf(out.conversation, Number(body.tail));
    for (const x of stepsOf(action, true)) noteStep(me.id, x);
    if (!asMember) noteDid(me.id, action);
    // A seat claimed ties the member to their own record: their practice email goes on it (lib/practiceEmail.ts).
    if (action.type === "claimSeat" || action.type === "foundSeats") await practiceAtSignIn(me.id, false);
    // Set-up done: read the member's clients' websites now, so their ideal client learns how those clients sell.
    // Set-up saved the ideal client: Home's first screen is worked out now, in the background, ready for Finish (lib/warmHome.ts).
    if (warmsHome(action as never) && token && me?.id && !asMember) warmHome(token, me.id);
    if (action.type === "profile") void memberClientIds(token).then((ids) => (ids.length ? import("@/lib/worker/dispatch").then((m) => m.startJob("about", { companyIds: [...ids], wait: true })) : null)).catch(() => {});
    if (patchless(action)) return sendJson(req, { ...out, version: viewVersion() });
    // What changed, as the member now sees it (viewPatch). Without it the answer still stands, and the page loads the table again.
    const patch = await viewPatch(token, touchedIds(action, out), { asMember, since, ...(action.type === "undoUnlock" ? { undone: String(action.at ?? "") } : {}), benchmarks: BENCH_ACTIONS.has(action.type), found: action.type === "find" }).catch((e) => {
      console.error("action answer without its records", e);
      return null;
    });
    if (!patch) return sendJson(req, { ...out, partial: true, version: viewVersion() });
    // A move done, snoozed or taken back: today's moves as they now stand, the next best in place, with their records.
    if (action.type === "move") {
      const mv = await movesFor(token).catch(() => null);
      if (mv) seen(req, token, mv.wire.list);
      if (mv) return sendJson(req, { ...out, ...patch, companies: mv.companies, moves: { ...mv.wire, list: blurMoves(mv.wire.list, mv.radar.today) }, me: { ...patch.me, ...out.me } });
    }
    return sendJson(req, { ...out, ...patch, me: { ...patch.me, ...out.me } });
  } catch (e) {
    for (const x of stepsOf(action, false, e instanceof ActionError ? "refused" : "server")) noteStep(me.id, x);
    if (e instanceof AdminOnlyError) return err(e.message, 403);
    // An invite to someone who is a member already (lib/grow.ts OnMerlinError): refused, with where the member stands with them.
    if (e instanceof ActionError && "member" in e) return NextResponse.json({ error: e.message, member: e.member }, { status: 400 });
    if (e instanceof ActionError) return err(e.message);
    throw e;
  }
});
