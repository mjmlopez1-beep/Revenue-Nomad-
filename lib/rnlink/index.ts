/**
 * The Revenue Nomad link, server side (lib/rnlink/model.ts has the rules, lib/rnlink/client.ts the API).
 *
 * Merlin looks up only the signed-in member's own verified addresses: their sign-in email, then the Google account they
 * connected (lib/google, an address Google verified). Never another person, never a list, never from the connector.
 * Each member's answer is kept 7 days in State.rnlink (not found too); Check again asks once more, at most once a day.
 * A lookup Revenue Nomad didn't answer (an error, a limit) is kept nowhere and asked again after RETRY_MS.
 *
 * Nothing from Revenue Nomad is saved on the member's record until they tap Add to Merlin on the review, and then only
 * the rows they left on: each engagement becomes their own seat by the same Add as every seat they add (perform "add",
 * the company added to Merlin when it isn't on file), the function and industries go on their profile, the one line on
 * their card (perform "settings"), and their rate, availability and badge are kept for them alone.
 */
import {
  companyMatches,
  loadSeed,
  loadState,
  memberByToken,
  perform,
  tableInternals as T,
  type Member,
  type State,
} from "../table";
import type { Action } from "../tableTypes";
import { FUNCTIONS } from "../tableFields";
import { cleanIcp } from "../hunt";
import { lookupEmail, rnLinkOn } from "./client";
import {
  availabilityWords,
  planReview,
  rateWords,
  type MySeat,
  type Review,
  type RnLinkRec,
  type RnLinkWire,
  type RowKey,
} from "./model";

export { rnLinkOn } from "./client";

const DAY = 86_400_000;
export const CACHE_MS = 7 * DAY;
export const CHECK_MS = DAY;
export const RETRY_MS = 10 * 60_000;
const retryAt = new Map<string, number>();
const flights = new Map<string, Promise<void>>();

/** The member's own verified addresses: the sign-in email, then the Google account they connected. */
export function ownEmails(
  s: State,
  me: Pick<Member, "id" | "email">,
): string[] {
  const out: string[] = [];
  const add = (e: unknown) => {
    const t = typeof e === "string" ? e.trim().toLowerCase() : "";
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) && !out.includes(t)) out.push(t);
  };
  add(me.email);
  const g = (
    s.network?.[me.id] as
      | { google?: { email?: string; status?: string } }
      | undefined
  )?.google;
  if (g && g.status !== "reconnect") add(g.email);
  return out.slice(0, 2);
}

/** Ask Revenue Nomad about the member's own addresses and keep the answer. An error or a limit keeps nothing. */
async function check(
  me: Member,
  manual: boolean,
  nowMs: number,
): Promise<void> {
  const prev = flights.get(me.id);
  if (prev) return prev;
  const run = (async () => {
    const s = await loadState();
    let found: RnLinkRec["data"] | null = null;
    for (const email of ownEmails(s, me)) {
      const r = await lookupEmail(email);
      if (r.outcome === "found") {
        found = r.data;
        break;
      }
      if (r.outcome !== "none") {
        retryAt.set(me.id, nowMs + RETRY_MS);
        return;
      }
    }
    retryAt.delete(me.id);
    const at = new Date(nowMs).toISOString();
    await T.mutate((d) => {
      const was = d.rnlink?.[me.id];
      const rec: RnLinkRec = { ...(was ?? {}), at, found: !!found };
      if (found) rec.data = found;
      else delete rec.data;
      if (manual) rec.manualAt = at;
      // Linked: Check again brings their badge up to date, the one thing they asked to keep that changes on its own.
      if (found && rec.imported && rec.kept?.badge) {
        if (found.reputation)
          rec.kept = {
            ...rec.kept,
            badge: found.reputation.badge,
            score: found.reputation.score,
            url: found.profileUrl,
          };
        else
          rec.kept = {
            ...rec.kept,
            badge: undefined,
            score: undefined,
            url: undefined,
          };
      }
      (d.rnlink ??= {})[me.id] = rec;
    });
  })().finally(() => flights.delete(me.id));
  flights.set(me.id, run);
  return run;
}

/** The member's seats on Merlin (for the duplicate check), their name as their seats show it, and what they have now. */
async function mine(me: Member, s: State) {
  const { memberView } = await import("../mcp/view");
  const { mySeats, shown } = await import("@/app/post/model");
  const mv = await memberView(me);
  const vme = mv.view.me!;
  const seats: MySeat[] = mySeats(mv.infos, vme).map(({ i, e }) => ({
    company: i.c.name,
    start: shown(e.cells.start),
    end: shown(e.cells.end) === "Ongoing" ? null : shown(e.cells.end),
  }));
  // A seat they claimed (the claim email, a public seat) is that client, its months rough: never a second one beside it, while an
  // admin still checks it (not theirs yet) or after.
  const claims = [...(s.names?.claims ?? []).filter((c) => c.status !== "declined" && !c.blind), ...(s.seatClaims ?? []).filter((c) => !c.undone)].filter((c) => c.memberId === me.id);
  if (claims.length) {
    const g = T.graph(await loadSeed(), s);
    for (const id of new Set(claims.map((c) => c.engagementId))) {
      const co = g.companies.get(g.engagements.get(id)?.companyId ?? "");
      if (co) seats.push({ company: co.name, start: null, end: null, claimed: true });
    }
  }
  const p = s.profiles[me.id] ?? {};
  const kept = s.rnlink?.[me.id]?.kept;
  return {
    seats,
    name: vme.name,
    have: {
      fn: p.function ?? null,
      industries: p.icp?.industries ?? [],
      headline: p.headline ?? null,
      rate: kept?.rate ?? null,
      availability: kept?.availability ?? null,
      badge: kept?.badge ?? null,
    },
  };
}
const nowMonth = (nowMs: number) => new Date(nowMs).toISOString().slice(0, 7);
const hasNew = (r: Review) =>
  r.seats.some((x) => !x.dupe) || r.facts.length > 0;

/**
 * GET /api/rnlink: the member's own link. Off: { on: false } and nothing fetched. A lookup older than 7 days (or none)
 * is asked for here; `again` is Check again (once a day). Null when the token is nobody's.
 */
export async function rnLinkFor(
  token: string | null,
  o: { again?: boolean; nowMs?: number } = {},
): Promise<RnLinkWire | null> {
  const nowMs = o.nowMs ?? Date.now();
  const [seed, s0] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s0);
  if (!me) return null;
  if (!rnLinkOn()) return { on: false };
  const was = s0.rnlink?.[me.id];
  const canCheck =
    !was?.manualAt || nowMs - Date.parse(was.manualAt) >= CHECK_MS;
  const stale = !was || !(nowMs - Date.parse(was.at) < CACHE_MS);
  if ((o.again && canCheck) || (stale && !((retryAt.get(me.id) ?? 0) > nowMs)))
    await check(me, !!o.again && canCheck, nowMs);
  const s = await loadState();
  const rec = s.rnlink?.[me.id];
  if (!rec) return { on: true, status: "later", canCheck: false };
  const linked = !!rec.imported;
  const badge =
    linked && rec.kept?.badge
      ? { badge: rec.kept.badge, url: rec.kept.url ?? null }
      : null;
  const out: RnLinkWire = {
    on: true,
    status: rec.found ? "found" : "none",
    linked,
    dismissed: !!rec.dismissed,
    canCheck: !rec.manualAt || nowMs - Date.parse(rec.manualAt) >= CHECK_MS,
    badge,
    kept: linked
      ? {
          rate: rec.kept?.rate ?? null,
          availability: rec.kept?.availability ?? null,
        }
      : null,
  };
  if (rec.found && rec.data) {
    const m = await mine(me, s);
    const r = planReview(rec.data, m.seats, m.have, nowMonth(nowMs));
    out.review = hasNew(r) ? r : null;
  }
  return out;
}

/** Not now: the set-up card stays down. Settings still offers it. */
export async function rnDismiss(token: string | null): Promise<boolean> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me || !rnLinkOn() || !s.rnlink?.[me.id]) return !!me;
  await T.mutate((d) => {
    const r = d.rnlink?.[me.id];
    if (r) r.dismissed = new Date().toISOString();
  });
  return true;
}

export interface ImportPicks {
  seats: string[];
  facts: RowKey[];
}
export interface ImportResult {
  ok: boolean;
  added: number;
  facts: number;
  /** Seats Merlin couldn't add (a firm, a name it refuses), said in plain words. */
  notes: string[];
}

/**
 * Add to Merlin: only the rows the member left on, read again from what Merlin keeps (never from the page). Each seat by
 * the same Add as every seat a member adds; a seat they already have (same company, overlapping months) is never added.
 */
export async function rnImport(
  token: string | null,
  picks: ImportPicks,
  origin?: string,
  nowMs = Date.now(),
): Promise<ImportResult | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const rec = s.rnlink?.[me.id];
  if (!rnLinkOn() || !rec?.found || !rec.data)
    return { ok: false, added: 0, facts: 0, notes: [] };
  const m = await mine(me, s);
  const r = planReview(rec.data, m.seats, m.have, nowMonth(nowMs));
  const wantSeats = new Set(
    Array.isArray(picks.seats) ? picks.seats.map(String) : [],
  );
  const wantFacts = new Set(
    (Array.isArray(picks.facts) ? picks.facts : []).map(String),
  );
  const notes: string[] = [];
  let added = 0;
  for (const row of r.seats) {
    if (row.dupe || !wantSeats.has(row.key)) continue;
    if (!row.role && !row.fn) continue;
    // The company matcher: a company on file by its whole name is that company; any other is added to Merlin as given.
    const exact = (
      await companyMatches(token, row.company).catch(() => [])
    ).find((x) => x.exact);
    const fields: Record<string, string> = {
      operator: m.name,
      type: "Fractional",
    };
    if (row.role) fields.role = row.role;
    if (row.fn) fields.function = row.fn;
    if (row.start) fields.start = row.start;
    if (row.current)
      Object.assign(fields, { status: "Active", end: "Ongoing" });
    else if (row.end) Object.assign(fields, { status: "Ended", end: row.end });
    const a = {
      type: "add",
      company: row.company,
      ...(exact ? { companyId: exact.id } : {}),
      newEngagement: true,
      engagementFields: fields,
      operatorMemberId: "me",
    } as unknown as Action;
    try {
      await perform(token, a, origin, { asMember: true });
      added++;
    } catch (e) {
      notes.push(
        `${row.company}: ${e instanceof Error ? e.message : "not added"}`,
      );
    }
  }
  let facts = 0;
  const on = (k: RowKey) =>
    wantFacts.has(k) && r.facts.some((f) => f.key === k);
  if (on("headline")) {
    const line = r.facts.find((f) => f.key === "headline")!.value;
    try {
      await perform(
        token,
        { type: "settings", headline: line } as unknown as Action,
        origin,
        { asMember: true },
      );
      facts++;
    } catch (e) {
      notes.push(
        e instanceof Error ? e.message : "Your one line wasn't added.",
      );
    }
  }
  const at = new Date(nowMs).toISOString();
  facts += await T.mutate((d) => {
    let n = 0;
    const p = { ...(d.profiles[me.id] ?? {}) };
    if (on("fn") && r.fn && FUNCTIONS.includes(r.fn)) {
      p.function = r.fn;
      p.icpAt = at;
      n++;
    }
    if (on("industries") && r.industries.length) {
      const was = p.icp ?? {
        industries: [],
        employees: [],
        revenue: [],
        countries: [],
      };
      const next = cleanIcp({
        ...was,
        industries: [...new Set([...(was.industries ?? []), ...r.industries])],
      });
      if (next) {
        p.icp = next;
        p.icpAt = at;
        n++;
      }
    }
    d.profiles[me.id] = p;
    const rr = (d.rnlink ??= {})[me.id] ?? rec;
    const kept = { ...(rr.kept ?? {}) };
    if (on("rate")) ((kept.rate = rateWords(rec.data!.rate) ?? undefined), n++);
    if (on("availability"))
      ((kept.availability =
        availabilityWords(rec.data!.availability) ?? undefined),
        n++);
    if (on("badge") && rec.data!.reputation)
      (Object.assign(kept, {
        badge: rec.data!.reputation.badge,
        score: rec.data!.reputation.score,
        url: rec.data!.profileUrl,
      }),
        n++);
    rr.kept = kept;
    rr.imported = {
      at,
      seats: (rr.imported?.seats ?? 0) + added,
      facts: (rr.imported?.facts ?? 0) + n + facts,
    };
    delete rr.dismissed;
    d.rnlink![me.id] = rr;
    return n;
  });
  const { forgetView } = await import("../mcp/view");
  forgetView(me.id);
  return { ok: true, added, facts, notes };
}

/** my_account (the connector): linked or not, and the badge, for the caller alone. Undefined while the link is off. */
export function rnAccountOf(
  s: State,
  memberId: string,
): { linked: boolean; badge?: string } | undefined {
  if (!rnLinkOn()) return undefined;
  const r = s.rnlink?.[memberId];
  return {
    linked: !!r?.imported,
    ...(r?.imported && r.kept?.badge ? { badge: r.kept.badge } : {}),
  };
}

/** The admin portal's tile: counts only (members looked up, found, who added their profile, seats added). */
export function rnLinkCounts(
  s: Pick<State, "rnlink">,
  counted: { has(id: string): boolean },
): { checked: number; found: number; imported: number; seats: number } {
  const out = { checked: 0, found: 0, imported: 0, seats: 0 };
  for (const [id, r] of Object.entries(s.rnlink ?? {})) {
    if (!counted.has(id)) continue;
    out.checked++;
    if (r.found) out.found++;
    if (r.imported) {
      out.imported++;
      out.seats += r.imported.seats;
    }
  }
  return out;
}

/** Tests: forget the in-memory retry marks. */
export const resetRetries = () => retryAt.clear();
