/**
 * The Revenue Nomad link, server side (lib/rnlink/model.ts has the rules, lib/rnlink/client.ts the API).
 *
 * Merlin looks up one address only: the signed-in member's own sign-in email. The address of a Google account they connect
 * is never sent to Revenue Nomad (or anywhere else). Never another person, never a list, never from the connector.
 * Each member's answer is kept 7 days in State.rnlink (not found too); Check again asks once more, at most once a day.
 * A lookup Revenue Nomad didn't answer (an error, a limit) is kept nowhere and asked again after RETRY_MS.
 *
 * Nothing from Revenue Nomad is saved on the member's record until they tap Add to Merlin on the review, and then only
 * the rows they left on: each engagement becomes their own seat by the same Add as every seat they add (perform "add",
 * the company added to Merlin when it isn't on file), the function and industries go on their profile, the one line on
 * their card (perform "settings"), and their rate and badge are kept for them alone.
 *
 * One system with Revenue Nomad (RN_RN_ONE, rnOneOn): set-up's Use my profile (rnUse) adds the same rows in one tap, then,
 * once set-up is saved, each engagement's results become the member's own drafts in Evidence Bank (rnResults). Their badge
 * shows on their card only after that tap, or their own switch in Settings (rnCardBadge).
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
import { lookupEmail, rnLinkOn, rnOneOn } from "./client";
import { badgeOf } from "./badge";
import {
  coFold,
  monthsOverlap,
  helloLine,
  planReview,
  rateWords,
  type MySeat,
  type Review,
  type RnLinkRec,
  type RnLinkWire,
  type RnOne,
  type UseResult,
  type RowKey,
} from "./model";

export { rnLinkOn, rnOneOn } from "./client";

const DAY = 86_400_000;
export const CACHE_MS = 7 * DAY;
export const CHECK_MS = DAY;
export const RETRY_MS = 10 * 60_000;
const retryAt = new Map<string, number>();
const flights = new Map<string, Promise<void>>();

/** The one address Merlin looks up: the member's sign-in email. Never one learned from a connection (Google). */
export function signInEmail(me: Pick<Member, "email">): string | null {
  const t = typeof me.email === "string" ? me.email.trim().toLowerCase() : "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t : null;
}

/** Ask Revenue Nomad about the member's sign-in email and keep the answer. An error or a limit keeps nothing. */
async function check(
  me: Member,
  manual: boolean,
  nowMs: number,
): Promise<void> {
  const prev = flights.get(me.id);
  if (prev) return prev;
  const run = (async () => {
    let found: RnLinkRec["data"] | null = null;
    const email = signInEmail(me);
    if (email) {
      const r = await lookupEmail(email, undefined, undefined, rnOneOn(await loadState(), nowMs));
      if (r.outcome === "found") found = r.data;
      else if (r.outcome !== "none") {
        retryAt.set(me.id, nowMs + RETRY_MS);
        return;
      }
    }
    retryAt.delete(me.id);
    const at = new Date(nowMs).toISOString();
    await T.mutate((d) => {
      const was = d.rnlink?.[me.id];
      // A link the member made before the sign-in email was the only one asked about: "none" for that email leaves it as it is.
      if (!found && was?.mine) {
        was.at = at;
        if (rnOneOn(d, nowMs)) was.v = 2;
        else delete was.v;
        if (manual) was.manualAt = at;
        return;
      }
      const rec: RnLinkRec = { ...(was ?? {}), at, found: !!found };
      if (found) rec.data = found;
      else delete rec.data;
      // A badge that shows to others is never an old one: linked, it follows what Revenue Nomad says now.
      if (rnOneOn(d, nowMs) && found && rec.imported && rec.kept?.badge) {
        rec.kept.badge = found.reputation?.badge ?? undefined;
        rec.kept.score = found.reputation?.score ?? undefined;
      }
      if (rnOneOn(d, nowMs)) rec.v = 2;
      else delete rec.v;
      delete rec.mine;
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
  const seats: (MySeat & { id: string })[] = mySeats(mv.infos, vme).map(({ i, e }) => ({
    id: e.id,
    company: i.c.name,
    start: shown(e.cells.start),
    end: shown(e.cells.end) === "Ongoing" ? null : shown(e.cells.end),
  }));
  // A seat they claimed (the claim email, a public seat) is that client, its months rough: never a second one beside it, while an
  // admin still checks it (not theirs yet) or after.
  const claims = [...(s.names?.claims ?? []).filter((c) => c.status !== "declined"), ...(s.seatClaims ?? [])].filter((c) => c.memberId === me.id);
  if (claims.length) {
    const g = T.graph(await loadSeed(), s);
    for (const id of new Set(claims.map((c) => c.engagementId))) {
      const co = g.companies.get(g.engagements.get(id)?.companyId ?? "");
      if (co) seats.push({ id: "", company: co.name, start: null, end: null, claimed: true });
    }
  }
  const p = s.profiles[me.id] ?? {};
  const kept = s.rnlink?.[me.id]?.kept;
  return {
    seats,
    name: vme.name,
    // Seats Merlin found under their own name, not answered yet ("Are these yours?"): one of these is claimed, never added again.
    found: vme.foundSeats ?? [],
    have: {
      fn: p.function ?? null,
      industries: p.icp?.industries ?? [],
      headline: p.headline ?? null,
      rate: kept?.rate ?? null,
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
  // A lookup from before the one-tap set-up holds no results or ideal client, and its "none" is not sure: asked once more.
  const old = rnOneOn(s0, nowMs) && was?.v !== 2;
  const stale = !was || old || !(nowMs - Date.parse(was.at) < CACHE_MS);
  if ((o.again && canCheck) || (stale && !((retryAt.get(me.id) ?? 0) > nowMs)))
    await check(me, !!o.again && canCheck, nowMs);
  const s = await loadState();
  const rec = s.rnlink?.[me.id];
  const one = rnOneOn(s, nowMs);
  const who = one ? { who: me.id } : {};
  if (!rec?.at || (one && rec.v !== 2 && !rec.found)) return { on: true, status: "later", canCheck: false, ...who };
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
      ? { rate: rec.kept?.rate ?? null }
      : null,
    ...who,
  };
  if (rec.found && rec.data) {
    const m = await mine(me, s);
    const r = planReview(rec.data, m.seats, m.have, nowMonth(nowMs));
    out.review = hasNew(r) ? r : null;
    if (one) {
      const x: RnOne = {
        clients: new Set(r.seats.filter((e) => e.on || e.dupe).map((e) => coFold(e.company))).size,
        rate: rateWords(rec.data.rate),
        badge: badgeOf(rec.data.reputation?.badge, rec.data.reputation?.score),
        icp: rec.data.icp ?? { industries: [], employees: [], revenue: [], motion: [] },
      };
      out.one = helloLine(x) ? x : null;
      const b = linked ? badgeOf(rec.kept?.badge, rec.kept?.score) : null;
      if (b) Object.assign(out, { seal: b, cardBadge: rec.cardBadge === true });
    }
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
  /** The public ids of the seats added, so the page knows when its table holds them. */
  ids: string[];
  /** How many companies those seats are at. */
  clients: number;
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
  // One at a time for a member: two taps (two tabs) never add the same seat twice.
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const before = adding.get(me.id) ?? Promise.resolve();
  const run = before.then(() => importNow(token, picks, origin, nowMs));
  const held = run.then(() => {}, () => {});
  adding.set(me.id, held);
  try {
    return await run;
  } finally {
    if (adding.get(me.id) === held) adding.delete(me.id);
  }
}
const adding = new Map<string, Promise<void>>();
async function importNow(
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
    return { ok: false, added: 0, facts: 0, notes: [], ids: [], clients: 0 };
  const m = await mine(me, s);
  const r = planReview(rec.data, m.seats, m.have, nowMonth(nowMs));
  const wantSeats = new Set(
    Array.isArray(picks.seats) ? picks.seats.map(String) : [],
  );
  const wantFacts = new Set(
    (Array.isArray(picks.facts) ? picks.facts : []).map(String),
  );
  const notes: string[] = [];
  const ids: string[] = [];
  const cos = new Set<string>();
  let added = 0;
  const graph = rnOneOn(s, nowMs) && m.found.length ? T.graph(seed, s) : null;
  const foundAt = (companyId: string, row: { start: string | null; end: string | null }) => {
    if (!graph) return undefined;
    const at = new Map([...graph.engagements.values()].filter((e) => T.pubId(e.companyId) === companyId).map((e) => [T.pubId(e.id), e]));
    return m.found.find((f) => at.has(f.id) && !ids.includes(f.id) && monthsOverlap({ start: f.start, end: f.end }, row, nowMonth(nowMs)));
  };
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
    // The seat Merlin already found there under their own name is theirs: claimed, so one seat is never two.
    const theirs = exact ? foundAt(exact.id, row) : undefined;
    const a = {
      type: "add",
      company: row.company,
      ...(exact ? { companyId: exact.id } : {}),
      newEngagement: true,
      engagementFields: fields,
      operatorMemberId: "me",
    } as unknown as Action;
    try {
      const done = theirs
        ? await perform(token, { type: "foundSeats", answer: "mine", only: [theirs.id] }, origin, { asMember: true })
        : await perform(token, a, origin, { asMember: true });
      const id = theirs?.id ?? done.id;
      if (id) ids.push(id);
      cos.add(coFold(row.company));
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
  return { ok: true, added, facts, notes, ids, clients: cos.size };
}

/* ---------- one system with Revenue Nomad (RN_RN_ONE) ---------- */

/**
 * Use my profile: every row the review would tick, in one tap. A seat they have is never added again, a hidden company is
 * skipped, and a function or a line they wrote stays (planReview leaves those off). The ideal client goes back to the page,
 * which saves it with the rest of set-up; what they set themselves wins there too.
 */
export async function rnUse(token: string | null, origin?: string, nowMs = Date.now()): Promise<UseResult | null> {
  const [seed, s0] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s0);
  if (!me) return null;
  const rec = s0.rnlink?.[me.id];
  const no: UseResult = { ok: false, ids: [], notes: [], clients: 0, rate: null, badge: null, icp: { industries: [], employees: [], revenue: [], motion: [] }, fn: null, line: false };
  if (!rnOneOn(s0, nowMs) || !rec?.found || !rec.data) return no;
  const m = await mine(me, s0);
  const r = planReview(rec.data, m.seats, m.have, nowMonth(nowMs));
  const done = await rnImport(
    token,
    { seats: r.seats.filter((x) => x.on).map((x) => x.key), facts: r.facts.filter((f) => f.on && f.key !== "industries").map((f) => f.key) },
    origin,
    nowMs,
  );
  if (!done?.ok) return no;
  return T.mutate((d) => {
    const rr = d.rnlink?.[me.id];
    if (!rr) return no;
    rr.one = { at: rr.one?.at ?? new Date(nowMs).toISOString(), clients: (rr.one?.clients ?? 0) + done.clients, results: rr.one?.results ?? 0 };
    const b = badgeOf(rr.kept?.badge, rr.kept?.score);
    // Said before the tap and on the summary ("Your Elite badge, 85", "Shows on your card"). A member who turned it off keeps it off.
    if (b && rr.cardBadge === undefined) rr.cardBadge = true;
    return {
      ok: true,
      ids: done.ids,
      notes: done.notes,
      clients: rr.one.clients,
      rate: rr.kept?.rate ?? null,
      badge: rr.cardBadge ? b : null,
      icp: rec.data!.icp ?? no.icp,
      fn: d.profiles[me.id]?.function ?? null,
      line: r.facts.some((f) => f.on && f.key === "headline" && f.value === d.profiles[me.id]?.headline),
    };
  });
}

/**
 * After set-up is saved (the trial is on, and Evidence Bank with it): each engagement's results as a draft case on the
 * member's own seat there, by the path "Write a case" on a seat takes (lib/evidence/store.ts draftFromSeat). The client is
 * hidden, nothing is used in a note or shown on a card until the member finishes the case. A case they have is never changed.
 * Answers how many results are in their Evidence Bank from this. Nothing while Evidence Bank is closed or soon for them.
 */
export async function rnResults(token: string | null, origin?: string, nowMs = Date.now()): Promise<number> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  const rec = me ? s.rnlink?.[me.id] : undefined;
  if (!me || !rnOneOn(s, nowMs) || !rec?.one || !rec.data) return 0;
  const { soonFor } = await import("../soon");
  const E = await import("../evidence/store");
  if (soonFor("evidence", me.email) || !E.evidenceOpen(s, me.id, nowMs)) return rec.one.results;
  const { seats } = await mine(me, s);
  const used = new Set((await E.listCases(me.id)).map((c) => c.seatId).filter(Boolean));
  let n = 0;
  for (const e of rec.data.engagements) {
    if (!e.results?.length || !e.company) continue;
    const seat = seats.find((x) => !x.claimed && !used.has(x.id) && coFold(x.company) === coFold(e.company!) && monthsOverlap(x, e, nowMonth(nowMs)));
    if (!seat) continue;
    used.add(seat.id);
    try {
      const c = await E.draftFromSeat(token, seat.id, { origin }, nowMs);
      await E.saveCase(token, { id: c.id, answers: { numbers: e.results.join("\n") } }, { origin }, nowMs);
      n += e.results.length;
    } catch {
      // Full, or a seat still waiting to be confirmed: that one is left out and not counted.
      continue;
    }
  }
  if (!n) return rec.one.results;
  return T.mutate((d) => {
    const rr = d.rnlink?.[me.id];
    if (!rr?.one) return n;
    return (rr.one.results += n);
  });
}

/** Settings: the member's badge on their card, on or off. Only a badge they linked. */
export async function rnCardBadge(token: string | null, on: boolean): Promise<boolean> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me || !rnOneOn(s)) return false;
  return T.mutate((d) => {
    const rr = d.rnlink?.[me.id];
    if (!rr?.imported || (on && !badgeOf(rr.kept?.badge, rr.kept?.score))) return false;
    rr.cardBadge = on;
    return true;
  });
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
    if (!counted.has(id) || !r.at) continue;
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
