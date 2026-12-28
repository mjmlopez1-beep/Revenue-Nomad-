/**
 * Smart ways in (lib/paths), for the signed-in member only (the app's cookie).
 *
 * GET                        PathsView: the member's LinkedIn import, ways in by company (counts), Your hidden paths
 * GET ?company=<public id>   CompanyPathsView: that company's ways in, best first
 * GET ?layers=<public id>    CompanyLayerView: that company's warm path in layers (lib/paths/layers.ts), never who a connection knows
 * POST { op: "import", csv } the member's own Connections.csv, as text (replaces the last one)
 * POST { op: "delete" }      delete the import and everything worked out from it
 * GET ?known=1               KnownView: everyone the member knows at companies on Merlin, from each of their own sources
 * POST { op: "importCsv", csv }   the member's own contacts CSV, only the columns they picked (lib/paths/csv.ts pickColumns)
 * POST { op: "deleteCsv" }   delete the contacts CSV and everything worked out from it
 * POST { op: "away", key, on }    "Not a relationship" on someone they know (on: false is Undo)
 * GET ?warm=1                WarmView: Warm paths (the new look), every company that fits placed by fit and by way in (lib/paths/ways.ts warmOf)
 * GET ?suggest=1             SuggestView: Suggested additions from your connections (RN_SUGGEST only; lib/paths/suggest.ts)
 * POST { op: "suggestAdd", keys }  add the ticked people (name, title and relationship only), 1 credit each within the day's cap
 * POST { op: "suggestSkip", keys } never suggest these again
 * GET ?map=1                 GetInView: Where you can get in, every company that fits the member, placed (lib/paths/ways.ts)
 * GET ?way=<public id>       WayInView: Your way into that company, its routes with how warm each is in words, and the member's plan
 * GET ?plans=1               { plans: PlanLine[] }: the member's plans, for Home's move and the pipeline's route line
 * POST { op: "way", company, do: "go", route }                 go with a route (creates or updates the pipeline deal)
 * POST { op: "way", company, do: "step", step, answer }        what happened at a step (sent, intro, noreply, nudged, cant, booked)
 * POST { op: "way", company, do: "drop" }                      drop the plan (the deal stays)
 *                            Nothing is ever sent from here, and no credit is spent.
 * GET ?w2=home|list|person|co|map|found   Warm paths that starts with who to go after now (RN_WARM2; lib/paths/warm2.ts)
 * POST { op: "w2search", q }  people and companies as the member types (a POST, so a name is never in an address or a log)
 * GET ?w2=fw|fwnow|fwways|fwfound|fwpeople   Find who I know (RN_FINDWHO; lib/paths/findwho.ts)
 * POST { op: "fwlook" }       look through the member's own Google account, already connected
 * POST { op: "fwkeep", at, best, rest, flip }  keep the people ticked; { op: "fwone", at, id } one of them; { op: "fwnot" } none
 * POST { op: "w2ask" }        the member is asking their own Claude or ChatGPT: what it saves next waits for them
 * POST { op: "w2keep", keys } keep the ticked people it found; the rest are dropped
 * Every answer is { view } (or { company }, { known }) or { error }. { on: false } with RN_PATHS off. The
 * LinkedIn file and the contacts CSV need no Google (RN_GOOGLE): each source works on its own.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { connectStep, noteStepFor } from "@/lib/steps/store";
import { AS_MEMBER_SAY, ActionError, isAdmin } from "@/lib/table";
import { publicOrigin } from "@/lib/mcp/http";
import { limited } from "@/lib/rateLimit";
import { memberRead } from "@/lib/usageGuard";
import { memberForToken } from "@/lib/table";
import { companyLayers, companyPaths, deleteConnections, deleteContacts, importConnections, importContacts, knownView, pathsView, setAway, setSame } from "@/lib/paths";
import { FILE_MAX_BYTES } from "@/lib/paths/types";
import { getInView, planLines, warmView, wayAct, wayIn, type WayOp } from "@/lib/paths/ways";
import type { WarmView } from "@/lib/paths/types";
import { suggestAdd, suggestSkip, suggestView } from "@/lib/paths/suggest";
import { fwFound, fwKeep, fwLook, fwNot, fwNow, fwOne, fwPeople, fwState, fwWays } from "@/lib/paths/findwho";
import { w2Ask, w2Company, w2Found, w2Home, w2Keep, w2List, w2Map, w2Now, w2Person, w2Search } from "@/lib/paths/warm2";
import { shareReadPacked, sharedResponse } from "@/lib/readShare";
import { encodingOf } from "@/lib/compress";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };
const SIGNED_OUT = "You're signed out. Sign in again.";
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });

/** One GET's answer: the status and the JSON it sends. */
type Read = { status: number; value: unknown };
const signedOut = (): Read => ({ status: 401, value: { error: SIGNED_OUT } });
const answer = <T,>(v: T | null, wrap: (v: T) => unknown): Read => (v ? { status: 200, value: wrap(v) } : signedOut());

/**
 * Warm paths as sent: each row without what no page reads (its fit band and its freshness line, about a fifth of the
 * answer). The server's own readers (lib/targetsPage.ts, the MCP tools) read warmView itself, whole.
 */
const slimWarm = <T extends WarmView | { on: false }>(w: T): T => (!w.on ? w : { ...w, rows: (w as WarmView).rows.map(({ fitBand: _b, fresh, ...r }) => ({ ...r, fresh: fresh && { word: fresh.word, days: fresh.days } })) });

/** The sidebar's Warm Paths number is the one its page says: companies to go after now (RN_WARM2). Off, the answer is as it was. */
const withNow = async <T extends object | null>(token: string | null, v: T): Promise<T> => {
  const now = v && "warm" in v ? await w2Now(token) : null;
  return now === null ? v : { ...v, now };
};

/** The read a GET asks for, worked out (each of them reads the whole table: lib/readShare.ts keeps it shared). */
function readOf(token: string | null, sp: URLSearchParams): { what: string; work: () => Promise<Read> } {
  if (sp.get("map") !== null) return { what: "map", work: async () => answer(await getInView(token), (map) => ({ map })) };
  if (sp.get("warm") !== null) return { what: "warm", work: async () => answer(await warmView(token), (warm) => ({ warm: slimWarm(warm) })) };
  if (sp.get("suggest") !== null) return { what: "suggest", work: async () => answer(await suggestView(token), (suggest) => ({ suggest })) };
  if (sp.get("known") !== null) return { what: "known", work: async () => answer(await knownView(token), (known) => ({ known })) };
  if (sp.get("plans") !== null) return { what: "plans", work: async () => answer(await planLines(token), (v) => v) };
  const w2 = sp.get("w2");
  if (w2 !== null) {
    const id = (sp.get("id") ?? "").slice(0, 90);
    const k = (sp.get("k") ?? "").slice(0, 8);
    const from = Number(sp.get("from") ?? 0) || 0;
    const wrap = (v: unknown) => ({ w2: v });
    if (w2 === "list") return { what: `w2=list:${k}:${from}`, work: async () => answer(await w2List(token, k, from), wrap) };
    if (w2 === "person") return { what: `w2=person:${id}`, work: async () => answer(await w2Person(token, id), wrap) };
    if (w2 === "co") return { what: `w2=co:${id}`, work: async () => answer(await w2Company(token, id), wrap) };
    if (w2 === "map") return { what: "w2=map", work: async () => answer(await w2Map(token), wrap) };
    if (w2 === "found") return { what: "w2=found", work: async () => answer(await w2Found(token), wrap) };
    if (w2 === "fw") return { what: "w2=fw", work: async () => answer(await fwState(token), wrap) };
    if (w2 === "fwnow") return { what: "w2=fwnow", work: async () => answer(await fwNow(token), wrap) };
    if (w2 === "fwways") return { what: `w2=fwways:${from}`, work: async () => answer(await fwWays(token, from), wrap) };
    if (w2 === "fwfound") return { what: `w2=fwfound:${k}:${from}`, work: async () => answer(await fwFound(token, k, from), wrap) };
    if (w2 === "fwpeople") return { what: `w2=fwpeople:${from}`, work: async () => answer(await fwPeople(token, from), wrap) };
    return { what: "w2=home", work: async () => answer(await w2Home(token), wrap) };
  }
  const way = sp.get("way");
  if (way !== null) return { what: `way=${way.slice(0, 80)}`, work: async () => answer(await wayIn(token, way), (v) => ({ way: v })) };
  const layers = sp.get("layers");
  if (layers !== null) return { what: `layers=${layers.slice(0, 80)}`, work: async () => answer(await companyLayers(token, layers), (v) => ({ layers: v })) };
  const company = sp.get("company");
  if (company !== null) return { what: `company=${company.slice(0, 80)}`, work: async () => answer(await companyPaths(token, company), (c) => ({ company: c })) };
  return { what: "view", work: async () => answer(await withNow(token, await pathsView(token)), (view) => ({ view })) };
}

export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const sp = req.nextUrl.searchParams;
  // Per-member read limits (lib/usageGuard.ts): Warm paths and Your network read people, so they count as people reads.
  const who = token ? (await memberForToken(token))?.id : undefined;
  const slow = who ? memberRead(who, "people") : null;
  if (slow) return fail(slow, 429);
  const { what, work } = readOf(token, sp);
  // While a look runs, how far it is lives in memory and no write says it moved: never a kept answer.
  if (!who || what === "w2=fw") {
    const r = await work();
    return NextResponse.json(r.value, { status: r.status, headers: noStore });
  }
  // The same read from the same member at about the same time is worked out once (lib/readShare.ts), and sent
  // compressed when the browser takes it (lib/compress.ts: Warm paths is a few hundred KB of JSON).
  // Server-Timing: the read's own parts (lib/readShare.ts), then this request's time here, "joined" when it shared one.
  const asked = performance.now();
  const r = await shareReadPacked(who, what, encodingOf(req.headers.get("accept-encoding")), work);
  const total = `total;dur=${Math.round((performance.now() - asked) * 10) / 10};desc="${r.headers["x-read"] === "shared" ? "joined" : "built"}"`;
  return sharedResponse(r, { ...noStore, "server-timing": r.headers["server-timing"] ? `${r.headers["server-timing"]}, ${total}` : total });
});

export const POST = guarded(async (req: NextRequest) => {
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  if (!token) return fail(SIGNED_OUT, 401);
  const size = Number(req.headers.get("content-length") ?? 0);
  if (size > FILE_MAX_BYTES + 4096) return fail("That file is too large. Pick one under 8 MB.", 413);
  const raw = await req.text();
  if (raw.length > FILE_MAX_BYTES + 4096) return fail("That file is too large. Pick one under 8 MB.", 413);
  type Body = { op?: unknown; csv?: unknown; company?: unknown; do?: unknown; route?: unknown; step?: unknown; answer?: unknown; key?: unknown; on?: unknown; keys?: unknown; q?: unknown; seat?: unknown; pick?: unknown; week?: unknown; at?: unknown; best?: unknown; rest?: unknown; flip?: unknown; id?: unknown };
  let body: Body | null = null;
  try {
    body = parseOwn(raw) as Body;
  } catch {
    body = null;
  }
  const key = token.slice(-16);
  try {
    switch (body?.op) {
      case "import": {
        if (limited(`paths-import:${key}`, 6, 60 * 60_000)) return fail("That's a lot of uploads at once. Give it a few minutes.", 429);
        const r = await importConnections(token, body.csv);
        noteStepFor(token, connectStep("linkedin", "connected"));
        return NextResponse.json({ view: r.answer, message: r.message }, { headers: noStore });
      }
      case "importCsv": {
        if (limited(`paths-import:${key}`, 6, 60 * 60_000)) return fail("That's a lot of uploads at once. Give it a few minutes.", 429);
        const r = await importContacts(token, body.csv);
        noteStepFor(token, connectStep("contacts_file", "connected"));
        return NextResponse.json({ view: r.answer, message: r.message }, { headers: noStore });
      }
      case "deleteCsv":
        return NextResponse.json({ view: await deleteContacts(token), message: "Deleted your contacts file and every way in found from it." }, { headers: noStore });
      case "away": {
        if (limited(`paths-away:${key}`, 240, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
        const on = body.on !== false;
        if (on) noteStepFor(token, { name: "set_aside", data: { from: "warm" } });
        return NextResponse.json({ known: await setAway(token, body.key, on), message: on ? "Set aside." : "Back in People I know." }, { headers: noStore });
      }
      case "same": {
        // "Is this your contact?" (lib/paths/same.ts): the member's yes, no or Undo. The answer names nobody in the log.
        if (limited(`paths-same:${key}`, 240, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
        const undo = body.on === false;
        const known = await setSame(token, body.seat, body.pick, undo);
        return NextResponse.json({ known, message: undo ? "Taken back." : body.pick ? "Only you see this answer." : "Merlin won't ask you that again." }, { headers: noStore });
      }
      case "way": {
        if (limited(`paths-way:${key}`, 120, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
        const d = body.do;
        const op: WayOp | null =
          d === "go" ? { do: "go", route: String(body.route ?? "").slice(0, 40) } : d === "step" ? { do: "step", step: Number(body.step), answer: String(body.answer ?? "") as never, ...(body.week === true ? { week: true } : {}) } : d === "drop" ? { do: "drop" } : null;
        if (!op) return fail("That didn't go through. Refresh the page and try again.");
        if (req.cookies.get("rn_as_member")?.value === "1" && isAdmin(await memberForToken(token))) return fail(AS_MEMBER_SAY, 403);
        const r = await wayAct(token, body.company, op);
        if (op.do === "go") noteStepFor(token, { name: "did", data: { action: "make_plan", ok: true } });
        return NextResponse.json({ way: r.view, message: r.message }, { headers: noStore });
      }
      case "w2search": {
        const m = (await memberForToken(token))?.id;
        if (limited(`paths-search:${key}`, 90, 60_000)) return fail("That's a lot of searches at once. Wait a minute.", 429);
        const slow = m ? memberRead(m, "people") : null;
        if (slow) return fail(slow, 429);
        return NextResponse.json({ w2: await w2Search(token, body.q) }, { headers: noStore });
      }
      case "w2ask": {
        if (limited(`paths-ask:${key}`, 30, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
        await w2Ask(token);
        return NextResponse.json({ ok: true }, { headers: noStore });
      }
      case "w2keep": {
        if (limited(`paths-keep:${key}`, 30, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
        return NextResponse.json(await w2Keep(token, body.keys), { headers: noStore });
      }
      case "fwlook": {
        if (limited(`paths-look:${key}`, 10, 60 * 60_000)) return fail("Merlin just looked. Give it a few minutes.", 429);
        await fwLook(token);
        return NextResponse.json({ ok: true }, { headers: noStore });
      }
      case "fwnot": {
        await fwNot(token);
        return NextResponse.json({ ok: true }, { headers: noStore });
      }
      case "fwkeep": {
        if (limited(`paths-keep:${key}`, 30, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
        return NextResponse.json(await fwKeep(token, body), { headers: noStore });
      }
      case "fwone": {
        if (limited(`paths-one:${key}`, 60, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
        return NextResponse.json(await fwOne(token, body), { headers: noStore });
      }
      case "suggestAdd": {
        if (limited(`paths-suggest:${key}`, 30, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
        const r = await suggestAdd(token, body.keys);
        return NextResponse.json({ suggest: r.view, message: r.message, added: r.added, earned: r.earned }, { headers: noStore });
      }
      case "suggestSkip": {
        if (limited(`paths-suggest:${key}`, 30, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
        return NextResponse.json({ suggest: await suggestSkip(token, body.keys), message: "Merlin won't suggest them again." }, { headers: noStore });
      }
      case "delete":
        return NextResponse.json({ view: await deleteConnections(token), message: "Deleted your LinkedIn connections and every way in found from them." }, { headers: noStore });
      default:
        return fail("That didn't go through. Refresh the page and try again.");
    }
  } catch (e) {
    if (body?.op === "import" || body?.op === "importCsv") noteStepFor(token, connectStep(body.op === "import" ? "linkedin" : "contacts_file", "failed"));
    if (e instanceof ActionError) return fail(e.message, /signed out/i.test(e.message) ? 401 : 400);
    throw e;
  }
});
