/**
 * Close an account, for admins (Pilot metrics, app/post/AdminCloseAccount.tsx, app/api/admin/close-account):
 *  - find the member by email or name (search, admins only): name, email, plan, join date and seats, so the admin
 *    knows it's the right person;
 *  - the confirm step (preview): what closing does, and how many companies only this member added (lib/orphanCompanies.ts);
 *  - close (lib/account.ts closeAccount, as an admin): signed out now, data removed after CLOSURE_DAYS, restorable
 *    until then; the companies only this member added go too when the admin ticks the box;
 *  - the accounts closed in the last CLOSURE_DAYS, each with Restore (lib/account.ts adminRestore).
 * Never the admin's own account, never another admin's: lib/account.ts refuses both. Logs carry counts only.
 */
import { adminCloseRefusal, closeAccount, closedAccounts, type ClosedRow } from "./account";
import { readOf } from "./cow";
import { orphanCompanies } from "./orphanCompanies";
import { planOf, type PlanName } from "./plan";
import { ActionError, CLOSURE_DAYS, isAdmin, loadSeed, loadState, memberByToken, tableInternals as T, type Member, type Seed, type State } from "./table";

const DAY = 86_400_000;
/** Results a search shows. */
export const SEARCH_MAX = 8;
export const NOT_ADMIN = "Only admins can close accounts.";

export interface CloseCandidate {
  memberId: string;
  name: string;
  email: string;
  plan: PlanName;
  /** When they joined (ISO), or null for a member on the first member list. */
  joined: string | null;
  /** Seats under their name. */
  seats: number;
  test: boolean;
  /** Why this account can't be closed here (the admin's own, another admin), or null. */
  refused: string | null;
}

function adminOf(seed: Seed, s: State, token: string | null): Member {
  const me = memberByToken(seed, token, s);
  if (!me || !isAdmin(me)) throw new ActionError(NOT_ADMIN);
  return me;
}

/** Every open account, test members included (closed ones are on no list). */
const everyone = (seed: Seed, s: State) => [...T.memberIndex(seed, s).byId.values()];

function rowOf(seed: Seed, s: State, me: Member, m: Member, nowMs: number): CloseCandidate {
  const rec = s.members.find((x) => x.id === m.id);
  return {
    memberId: T.pubId(m.id),
    name: m.name,
    email: m.email,
    plan: planOf(s.billing?.members[m.id], nowMs),
    joined: rec?.at ?? null,
    seats: T.memberSeatIds(T.graph(seed, s), s, m.id).length,
    test: !!rec?.test,
    refused: adminCloseRefusal(me, m),
  };
}

const norm = (x: string) => x.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Members whose name or email has what the admin typed (2 characters or more). Best matches first. */
export async function searchMembers(token: string | null, q: unknown, nowMs = Date.now()): Promise<CloseCandidate[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = adminOf(seed, s, token);
  const want = norm(String(q ?? "")).slice(0, 120);
  if (want.length < 2) return [];
  const scored: { m: Member; score: number }[] = [];
  for (const m of everyone(seed, s)) {
    const name = norm(m.name);
    const email = norm(m.email ?? "");
    const score = email === want ? 0 : name.startsWith(want) || email.startsWith(want) ? 1 : name.split(" ").some((w) => w.startsWith(want)) ? 2 : name.includes(want) || email.includes(want) ? 3 : -1;
    if (score >= 0) scored.push({ m, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.m.name.localeCompare(b.m.name))
    .slice(0, SEARCH_MAX)
    .map(({ m }) => rowOf(seed, s, me, m, nowMs));
}

/** The confirm step: the member, and how many companies only they added. Refused for the admin's own account and another admin's. */
export async function closePreview(token: string | null, memberId: unknown, nowMs = Date.now()): Promise<{ member: CloseCandidate; companies: number; purgeAt: string }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = adminOf(seed, s, token);
  const target = everyone(seed, s).find((m) => T.pubId(m.id) === String(memberId ?? ""));
  const refused = adminCloseRefusal(me, target);
  if (refused) throw new ActionError(refused);
  return {
    member: rowOf(seed, s, me, target!, nowMs),
    companies: orphanCompanies(readOf(s), seed, target!.id).length,
    purgeAt: new Date(nowMs + CLOSURE_DAYS * DAY).toISOString(),
  };
}

/** Close it now, as an admin. `removeCompanies`: the companies only this member added go too. */
export async function adminCloseAccount(
  token: string | null,
  o: { memberId: unknown; removeCompanies?: unknown; origin?: string; nowMs?: number },
): Promise<{ message: string; purgeAt: string; removed: number }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  adminOf(seed, s, token);
  const memberId = String(o.memberId ?? "");
  if (!memberId) throw new ActionError("Pick the member to close first.");
  const r = await closeAccount(token, { memberId, removeCompanies: o.removeCompanies === true, origin: o.origin, nowMs: o.nowMs });
  const companies = r.removed ? ` ${r.removed} ${r.removed === 1 ? "company" : "companies"} only they added came off Merlin.` : "";
  return { message: `${r.message}${companies}`, purgeAt: r.purgeAt, removed: r.removed };
}

/** The accounts closed in the last CLOSURE_DAYS whose data is still there: each can be restored. Newest first. */
export async function recentClosures(token: string | null, nowMs = Date.now()): Promise<ClosedRow[]> {
  const rows = await closedAccounts(token).catch((e) => {
    if (e instanceof ActionError) throw new ActionError(NOT_ADMIN);
    throw e;
  });
  return rows.filter((r) => !r.purged && Date.parse(r.purgeAt) > nowMs && Date.parse(r.at) >= nowMs - CLOSURE_DAYS * DAY);
}
