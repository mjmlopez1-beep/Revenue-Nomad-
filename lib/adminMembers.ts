/**
 * The Members list, for admins (Pilot metrics, app/post/AdminMembers.tsx, app/api/admin/members): who signed up,
 * who is active, who went quiet, who churned. One row per member, test accounts left out (metricsState, testAccountsOf), the same
 * as the Members card's counts.
 *
 * Status, first that fits:
 *   closed    the account is closed (State.closures). The state keeps only when and by whom, so the row shows the close date only.
 *   churned   paid before (PlanRecord.paidSince, or a paid plan that ended, BillingState.ended) and not on a paid plan now.
 *             A pause (book full) is not churn.
 *   new       joined in the last 7 days.
 *   active    seen in the last 7 days (State.seen), the Members card's "Active in the last 7 days".
 *   quiet     seen 7 to 30 days ago: with active, the card's "Active in the last 30 days".
 *   inactive  not seen for 30 days or more, or never.
 * Ages use the card's rule (adminStats seenWithin): now minus the time, strictly under the window.
 *
 * Read only. Nothing is logged.
 */
import { pausedAt, planOf, type PlanRecord } from "./plan";
import { ActionError, isAdmin, loadSeed, loadState, memberByToken, metricsState, testAccountIds, tableInternals as T, type Member, type State } from "./table";

const DAY = 86_400_000;
export const NEW_DAYS = 7;
export const ACTIVE_DAYS = 7;
export const QUIET_DAYS = 30;
export const NOT_ADMIN_MEMBERS = "Only admins can see the members list.";

export type MemberStatus = "new" | "active" | "quiet" | "inactive" | "churned" | "closed";
export type MemberPlan = "Free" | "Trial" | "Pro" | "Ultra" | "Paused";
export type JoinedVia = "First member list" | "Beta link" | "Invite" | "Sent with Merlin" | "Signed up";
export const STATUSES: MemberStatus[] = ["new", "active", "quiet", "inactive", "churned", "closed"];

export interface MemberRow {
  /** The member's public id: a key for the list. */
  id: string;
  status: MemberStatus;
  /** Null on a closed account: its row shows the close date only. */
  name: string | null;
  email: string | null;
  /** When they joined (ISO), or null for the first member list (and a closed account). */
  joined: string | null;
  via: JoinedVia | null;
  plan: MemberPlan | null;
  onboarded: boolean | null;
  /** Their last visit (ISO), or null when never seen (and on a closed account). */
  lastActive: string | null;
  /** A closed account: when it closed. */
  closedAt: string | null;
}

export interface MembersList {
  rows: MemberRow[];
  counts: Record<MemberStatus | "all", number>;
}

/** Free, Trial, Pro or Ultra (the Close tier), or Paused (book full). */
export function planLabel(rec: PlanRecord | undefined, nowMs: number): MemberPlan {
  if (pausedAt(rec, nowMs)) return "Paused";
  const p = planOf(rec, nowMs);
  if (p === "trial") return "Trial";
  if (p === "pro") return rec?.tier === "close" ? "Ultra" : "Pro";
  return "Free";
}

/** The status of an open account, by the rules above. */
export function statusOf(o: { joined: string | null; lastActive: string | null; paidBefore: boolean; paidNow: boolean; paused: boolean }, nowMs: number): Exclude<MemberStatus, "closed"> {
  const age = (iso: string | null) => (iso ? nowMs - Date.parse(iso) : Infinity);
  if (o.paidBefore && !o.paidNow && !o.paused) return "churned";
  if (age(o.joined) < NEW_DAYS * DAY) return "new";
  const seen = age(o.lastActive);
  if (seen < ACTIVE_DAYS * DAY) return "active";
  if (seen < QUIET_DAYS * DAY) return "quiet";
  return "inactive";
}

type Joined = State["members"][number];
function viaOf(rec: Joined | undefined): JoinedVia {
  if (!rec) return "First member list";
  if (rec.beta) return "Beta link";
  if (rec.referredBy) return "Invite";
  if (rec.sentFrom) return "Sent with Merlin";
  return "Signed up";
}

/** Every member and closed account in the state as the metrics read it (no test members). Newest joined first. */
export function membersListOf(seedMembers: Member[], state: State, nowMs = Date.now()): MembersList {
  // Every test account (lib/table.ts testAccountsOf) is left out: the admin portal lists them under Test accounts.
  const s = metricsState(state, seedMembers);
  const tests = testAccountIds(seedMembers, state);
  const closures = s.closures ?? {};
  const ended = new Set((s.billing?.ended ?? []).map((x) => x.memberId));
  const joinedBy = new Map(s.members.map((m) => [m.id, m]));
  const rows: MemberRow[] = [];
  const done = new Set<string>();
  for (const m of [...seedMembers, ...s.members]) {
    if (done.has(m.id) || tests.has(m.id) || closures[m.id]) continue;
    done.add(m.id);
    const rec = joinedBy.get(m.id);
    const bill = s.billing?.members[m.id];
    const plan = planLabel(bill, nowMs);
    const lastActive = s.seen[m.id] ?? null;
    const joined = rec?.at ?? null;
    rows.push({
      id: T.pubId(m.id),
      status: statusOf({ joined, lastActive, paidBefore: !!bill?.paidSince || ended.has(m.id), paidNow: plan === "Pro" || plan === "Ultra", paused: plan === "Paused" }, nowMs),
      name: m.name,
      email: m.email ?? null,
      joined,
      via: viaOf(rec),
      plan,
      onboarded: !!s.profiles[m.id]?.onboarded,
      lastActive,
      closedAt: null,
    });
  }
  for (const [id, c] of Object.entries(closures)) {
    if (tests.has(id)) continue;
    rows.push({ id: T.pubId(id), status: "closed", name: null, email: null, joined: null, via: null, plan: null, onboarded: null, lastActive: null, closedAt: c.at });
  }
  // Newest joined first; the first member list after, by name; closed accounts last, newest closed first.
  const rank = (r: MemberRow) => (r.status === "closed" ? 2 : r.joined ? 0 : 1);
  rows.sort((a, b) => rank(a) - rank(b) || (b.joined ?? "").localeCompare(a.joined ?? "") || (b.closedAt ?? "").localeCompare(a.closedAt ?? "") || (a.name ?? "").localeCompare(b.name ?? ""));
  const counts = { all: rows.length, new: 0, active: 0, quiet: 0, inactive: 0, churned: 0, closed: 0 };
  for (const r of rows) counts[r.status]++;
  return { rows, counts };
}

/** The list, for an admin only. */
export async function membersList(token: string | null, nowMs = Date.now()): Promise<MembersList> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  if (!isAdmin(memberByToken(seed, token, s))) throw new ActionError(NOT_ADMIN_MEMBERS);
  return membersListOf(seed.members, s, nowMs);
}
