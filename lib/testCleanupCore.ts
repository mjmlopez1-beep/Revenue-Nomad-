/**
 * The one-time removal of the test records the owner's audit found in production (DATA-5, 2026-12-10):
 * what goes, and how each target is checked. This file only reads: it names the targets and works out
 * the plan on a state in hand. lib/testCleanup.ts does the removing (a backup first), and
 * lib/table.ts loadState starts it on the first load after a deploy.
 * Pure, relative imports only, so lib/table.ts can use it without a cycle.
 *
 * Every target is checked when the cleanup runs, on the state as it is then:
 *  - a company goes only when its stored name passes isTestRecordName (lib/scan/clean.ts);
 *  - a member goes only when they are flagged `test` (lib/testMembers.ts), or show to other members
 *    under one of `memberNames` and pass looksLikeTestAccount (lib/peersCore.ts); never an admin,
 *    never one with a paid plan still renewing;
 *  - an Evidence Bank case goes only while it is still a Draft, as its member sees it (lib/evidence/quality.ts shownStatus:
 *    a case saved as ready with no real words in it shows as a Draft too);
 *  - a contract goes only when one of the people it was sent to is named exactly as `signerNames` say.
 * A target that is missing or fails its check is skipped and counted. Nothing else is ever in a plan.
 */
import { isTestRecordName } from "./scan/clean";
import { looksLikeTestAccount } from "./peersCore";
import { shortName } from "./fractionalsCore";
import { shownStatus } from "./evidence/quality";
import type { Member, Seed, State } from "./table";

export interface CleanupTargets {
  /**
   * Companies by public id (lib/table.ts pubId: an HMAC of the stored id, so the server finds the stored id by
   * working out each company's public id). `name` is used only when no company has that public id: then the one
   * company stored under exactly that name stands for it. Either way the name must pass isTestRecordName.
   */
  companies: { pub: string; name?: string }[];
  /** A member who shows to others under one of these, in full ("Test T") or as first name and last initial ("Test T."). */
  memberNames: string[];
  /** Evidence Bank cases by id (the id is the stored one). */
  cases: string[];
  /** The exact name of someone a contract was sent to. */
  signerNames: string[];
}

/** What the read-only lookup of production found (2026-12-10). Public ids are opaque, and the names are the test records' own. */
export const PRODUCTION_TARGETS: CleanupTargets = {
  companies: [
    { pub: "c_XxBZsdWQtmNw", name: "Northwind Test Company" },
    { pub: "c_neRdZjztTZ-h", name: "Harborline Test Company" },
  ],
  memberNames: ["Test T"],
  cases: ["ev_JI-h2QEoHJk8"],
  signerNames: ["Tes Twsatst"],
};

let targets: CleanupTargets = PRODUCTION_TARGETS;
export const cleanupTargets = () => targets;
/** For the checks (scripts/test-cleanup.mts): made-up ids in place of production's. Null puts production's back. */
export function setCleanupTargets(t: CleanupTargets | null): void {
  targets = t ?? PRODUCTION_TARGETS;
}

/** RN_TEST_CLEANUP=off: the cleanup never runs and nothing is marked (for a restore from the backup it wrote). */
export const cleanupOff = () => /^(off|0|false|no)$/i.test(process.env.RN_TEST_CLEANUP ?? "");

export interface CleanupCounts {
  companies: number;
  members: number;
  conversations: number;
  cases: number;
  contracts: number;
  skipped: number;
  /** Mentions of a removed record left where the cleanup does not guess (a field inside a member's own settings). Absent: none. */
  left?: number;
}
export const noCounts = (): CleanupCounts => ({ companies: 0, members: 0, conversations: 0, cases: 0, contracts: 0, skipped: 0 });

/** State.flags.testCleanup: the cleanup ran, when, and what it removed (counts only). It never runs again. */
export interface CleanupMark {
  at: string;
  counts: CleanupCounts;
  /** The backup written before anything changed (a file name in <data>/backups), when something was removed. */
  backup?: string;
}
/** State.flags.testCleanupPart: a run that began and has not finished (the server stopped part way): what it removed so far. */
export interface CleanupPart {
  startedAt: string;
  counts: CleanupCounts;
  backup?: string;
  /** Seed companies already dealt with (a seed company stays on the seed, so the plan goes on finding it): never counted twice. */
  seedDone?: string[];
}

export interface CleanupPlan {
  /** Stored ids of the companies to remove. `inSeed`: on the private seed, which can't change at run time (see lib/testCleanup.ts). */
  companies: { id: string; inSeed: boolean; byName: boolean }[];
  /** Member ids. */
  members: string[];
  cases: { memberId: string; id: string }[];
  /** Contracts (lib/documents) and proposals sent for signature (lib/proposals), by stored id. */
  documents: string[];
  proposals: string[];
  /** Targets that are missing or failed their check. */
  skipped: number;
}

export const planEmpty = (p: CleanupPlan) => !p.companies.length && !p.members.length && !p.cases.length && !p.documents.length && !p.proposals.length;

export interface PlanDeps {
  pubId: (id: string) => string;
  isAdmin: (m: Member) => boolean;
}

const oneLine = (x: unknown) => String(x ?? "").replace(/\s+/g, " ").trim();
/** "Test T." and "Test T" are one name here: the short form ends in a full stop. */
const noStop = (x: string) => x.replace(/\.$/, "");

/** The seed is made up (the checks' seeds: every member at example.com), so example.com is no sign of a test account. */
const madeUp = (seed: Seed) => seed.members.length > 0 && seed.members.every((m) => /@example\.com$/i.test(m.email ?? ""));

/** A member shows to others under one of `names`: their own name or display name in full, or its first name and last initial. */
export function showsAs(names: string[], m: { name: string }, displayName?: string | null): boolean {
  const want = new Set(names.map((n) => noStop(oneLine(n))).filter(Boolean));
  if (!want.size) return false;
  for (const raw of [m.name, displayName]) {
    const n = oneLine(raw);
    if (!n) continue;
    if (want.has(noStop(n)) || want.has(noStop(shortName(n)))) return true;
  }
  return false;
}

/** A Draft as the Evidence Bank shows it. */
export const isDraft = (c: Parameters<typeof shownStatus>[0]) => shownStatus(c) === "draft";

/** What the cleanup would remove from this state, each target checked now. Reads only. */
export function planCleanup(seed: Seed, s: State, t: CleanupTargets, deps: PlanDeps): CleanupPlan {
  const plan: CleanupPlan = { companies: [], members: [], cases: [], documents: [], proposals: [], skipped: 0 };

  // Companies. The state's own name for a company wins over the seed's (a member-added record has only that one).
  if (t.companies.length) {
    const stored = new Map<string, { name: string; inSeed: boolean }>();
    for (const c of seed.companies) stored.set(c.id, { name: c.fields.name ?? "", inSeed: true });
    for (const c of s.companies) stored.set(c.id, { name: c.name, inSeed: stored.get(c.id)?.inSeed ?? false });
    const wanted = new Set(t.companies.map((c) => c.pub));
    const byPub = new Map<string, string>();
    for (const id of stored.keys()) {
      const p = deps.pubId(id);
      if (wanted.has(p)) byPub.set(p, id);
    }
    const taken = new Set<string>();
    for (const c of t.companies) {
      let id = byPub.get(c.pub);
      let byName = false;
      if (!id && c.name) {
        // No company has that public id here: the one company stored under exactly that name stands for it.
        const same = [...stored].filter(([, x]) => x.name === c.name).map(([k]) => k);
        if (same.length === 1) (id = same[0]), (byName = true);
      }
      const rec = id ? stored.get(id) : undefined;
      if (!id || !rec || taken.has(id) || !isTestRecordName(rec.name)) {
        plan.skipped++;
        continue;
      }
      taken.add(id);
      plan.companies.push({ id, inSeed: rec.inSeed, byName });
    }
  }

  // Members: every one flagged `test`, and every one who shows as a name on the list and reads as a test account.
  const fake = madeUp(seed);
  const seen = new Set<string>();
  for (const m of [...seed.members, ...s.members]) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    // An account already deleted (a seed member's row stays on the seed) is not there to remove.
    if (s.closures?.[m.id]?.purgedAt) continue;
    const flagged = !!(m as { test?: unknown }).test;
    const named = showsAs(t.memberNames, m, s.profiles[m.id]?.displayName) && looksLikeTestAccount({ name: m.name, email: m.email }, fake);
    if (!flagged && !named) continue;
    const plan0 = s.billing?.members[m.id] as { subscriptionId?: string; cancelAt?: string; lookPlus?: { subscriptionId?: string; cancelAt?: string } } | undefined;
    // Never an admin. Never an account that pays: a plan still renewing is somebody's, whatever its name says.
    if (deps.isAdmin(m) || (plan0?.subscriptionId && !plan0.cancelAt) || (plan0?.lookPlus?.subscriptionId && !plan0.lookPlus.cancelAt)) {
      plan.skipped++;
      continue;
    }
    plan.members.push(m.id);
  }
  // A name on the list that nobody shows as is a target that is missing.
  for (const n of t.memberNames) {
    const any = [...seed.members, ...s.members].some((m) => showsAs([n], m, s.profiles[m.id]?.displayName));
    if (!any) plan.skipped++;
  }

  // Evidence Bank cases: only while still a Draft.
  for (const id of t.cases) {
    let hit: { memberId: string; id: string } | null = null;
    for (const [memberId, list] of Object.entries(s.evidence ?? {})) {
      const c = list.find((x) => x.id === id);
      if (!c) continue;
      if (isDraft(c)) hit = { memberId, id };
    }
    if (hit) plan.cases.push(hit);
    else plan.skipped++;
  }

  // Contracts: a document sent to someone of that exact name, or a proposal sent to them for signature.
  for (const raw of t.signerNames) {
    const name = oneLine(raw);
    if (!name) continue;
    let n = 0;
    for (const d of s.documents ?? []) {
      if (d.signers.some((x) => !x.sender && oneLine(x.name) === name)) (plan.documents.push(d.id), n++);
    }
    for (const p of s.proposals ?? []) {
      if (p.sends.some((x) => oneLine(x.signer?.name) === name)) (plan.proposals.push(p.id), n++);
    }
    if (!n) plan.skipped++;
  }
  return plan;
}

/** The log's one line: counts only, never a name. */
export function cleanupLine(c: CleanupCounts, backup?: string): string {
  return (
    `Test records cleanup (one time): removed ${c.companies} companies, ${c.members} members, ${c.conversations} conversations, ${c.cases} cases, ${c.contracts} contracts; ` +
    `skipped ${c.skipped} (missing, or failed its check).${backup ? ` The state before it is kept as backups/${backup}.` : ""}`
  );
}
