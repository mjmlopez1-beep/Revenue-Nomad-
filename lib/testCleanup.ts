/**
 * The one-time removal of the test records the owner's audit found in production (DATA-5): the doing.
 * What goes and how each target is checked is lib/testCleanupCore.ts. lib/table.ts loadState starts this
 * on the first load after a deploy, when the plan holds anything; it never runs once State.flags.testCleanup
 * is set (RN_TEST_CLEANUP=off keeps it from running at all).
 *
 * In order, and every change through the table's own save (mutate), so the state served afterwards is a
 * new one and everything worked out from the old one is worked out again:
 *  1. the plan, on the state as it is. Nothing to remove: the mark is set and that is all.
 *  2. a backup of the whole state, <data>/backups/before-test-cleanup-<time>.json.gz (lib/backup.ts
 *     snapshotBefore: written, then read back and compared). If it fails nothing is changed and nothing
 *     is marked, so the next start tries again.
 *  3. one save: the companies with everything that hangs on them (seats, people, facts, unlocks with
 *     their credits back, follows, deals and intros, notes, proposals and contracts about them, every
 *     conversation about them, leads and teams there), the Evidence Bank draft, the contract.
 *  4. each member, as Delete does for a test member (lib/testMembers.ts): what they added comes off the
 *     table (adminRemoveMember), then the account-deletion path (purgeMember), then their files.
 *  5. one save: the mark, with the date and the counts.
 * Steps 3 and 4 keep their counts in State.flags.testCleanupPart, so a run the server stopped part way
 * carries on at the next start and the mark still holds the whole count.
 * One line goes to the log, with counts only. No name is ever logged.
 */
import { moveCompany } from "./proof/core";
import { loadSeed, loadState, memberByToken, perform, isAdmin, tableInternals as T, DATA_DIR, type Seed, type State } from "./table";
import { snapshotBefore, forgetFiles } from "./backup";
import { stringifySliced } from "./stateCopy";
import { afterPurge } from "./account";
import { forgetGranolaIn } from "./granola";
import { forgetClayIn } from "./clay";
import { forgetSiteIn } from "./site/store";
import { forgetFathomIn } from "./calls/fathom";
import { forgetCompany as forgetCompanyNotes } from "./companyNotes";
import { forgetCompanyEvidence } from "./evidence/types";
import { forgetCompanyPulse } from "./pulse/types";
import { forgetCompanyWins } from "./wins/types";
import { cleanupLine, cleanupOff, cleanupTargets, isDraft, noCounts, planCleanup, planEmpty, type CleanupMark, type CleanupPart, type CleanupPlan } from "./testCleanupCore";

const deps = { pubId: T.pubId, isAdmin };
const planOf = (seed: Seed, s: State): CleanupPlan => planCleanup(seed, s, cleanupTargets(), deps);
const partOf = (s: State): CleanupPart => (s.flags.testCleanupPart ??= { startedAt: new Date().toISOString(), counts: noCounts() });

/* ---------- companies ---------- */

/** Parts of the state that are history (credits) or a record of an earlier merge: never swept. */
const KEPT_AS_IS = new Set(["ledger", "held", "companyMerges", "flags", "members", "companies", "engagements", "contacts", "values", "unlocks", "verifications"]);
/** Lists and records of rows about one company, seat or person: a row that names a removed one goes with it. */
const ROWS = new Set([
  "shares", "lockedViews", "pendingSeats", "roleClaims", "seatClaims", "found", "scan", "reportLog", "fixLog", "seatInvites", "leaderDepartures", "leaderArrivals",
  "inbox", "alertLog", "alertWatch", "close", "radar", "peers", "pipeline", "actnow", "names", "forgets", "seatPrivate",
]);

/**
 * Whatever else in the state names a removed record goes: a key that is its id or is made from it
 * ("<id>.field"), an id in a list of ids, and (in ROWS) a row with a field that names it. Returns how many
 * mentions are left elsewhere (a field inside a member's own settings, say), which are never guessed at.
 */
function sweep(seed: Seed, s: State, ids: Set<string>): number {
  if (!ids.size) return 0;
  // A member's own record (keyed by their id) is never a row about a company: only what is inside it is looked at.
  const memberIds = new Set([...seed.members, ...s.members].map((m) => m.id));
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?<![A-Za-z0-9_-])(?:${[...ids].sort((a, b) => b.length - a.length).map(esc).join("|")})(?![A-Za-z0-9_-])`);
  const names = (x: unknown): x is string => typeof x === "string" && re.test(x);
  const pointsAt = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x) && Object.values(x as Record<string, unknown>).some(names);
  let left = 0;
  const walk = (x: unknown, rows: boolean): unknown => {
    if (Array.isArray(x)) {
      const out = x.filter((v) => !names(v) && !(rows && pointsAt(v)));
      for (let i = 0; i < out.length; i++) out[i] = walk(out[i], rows);
      return out;
    }
    if (x && typeof x === "object") {
      const o = x as Record<string, unknown>;
      for (const k of Object.keys(o)) {
        if (names(k) || (rows && !memberIds.has(k) && pointsAt(o[k]))) {
          delete o[k];
          continue;
        }
        if (names(o[k])) left++;
        else o[k] = walk(o[k], rows);
      }
      return o;
    }
    return x;
  };
  const top = s as unknown as Record<string, unknown>;
  for (const k of Object.keys(top)) if (!KEPT_AS_IS.has(k)) top[k] = walk(top[k], ROWS.has(k));
  return left;
}

interface Removed {
  conversations: number;
  documentIds: string[];
  sendIds: string[];
  left: number;
}

/** A proposal or contract goes with what it left behind: its notifications and activity, and the cases' "Used in" (as deleteProposal and deleteDocument do). */
function dropItem(s: State, memberId: string, itemId: string): void {
  for (const c of s.evidence?.[memberId] ?? []) if (c.usedIn?.includes(itemId)) c.usedIn = c.usedIn.filter((x) => x !== itemId);
  const c = s.close;
  if (!c) return;
  if (c.inbox?.[memberId]) c.inbox[memberId] = c.inbox[memberId].filter((x) => x.item !== itemId);
  if (c.items?.[itemId]) delete c.items[itemId];
}
const sendFiles = (p: { sends: { id: string; seal?: unknown; member?: unknown }[] }) => p.sends.filter((x) => x.seal || x.member).map((x) => x.id);

/**
 * Take these companies off the state with everything that hangs on them. Changes `s` in place (a draft
 * inside mutate). A company on the seed stays on the seed (it can't change at run time): with nothing
 * about it left here and no member's seat there, the table leaves it out (lib/table.ts graph, the
 * placeholder rule), as it does a firm the seed still holds.
 */
function removeCompanies(seed: Seed, s: State, drop: Set<string>, now: string): Removed {
  const out: Removed = { conversations: 0, documentIds: [], sendIds: [], left: 0 };
  if (!drop.size) return out;
  const engIds = new Set<string>();
  for (const e of [...seed.engagements, ...s.engagements]) if (drop.has(e.companyId)) engIds.add(e.id);
  const personIds = new Set<string>();
  for (const p of [...(seed.contacts ?? []), ...s.contacts]) if ((p.companyId && drop.has(p.companyId)) || (p.engagementId && engIds.has(p.engagementId))) personIds.add(p.id);
  const ids = new Set<string>([...drop, ...engIds, ...personIds]);
  const owner = (k: string) => k.slice(0, k.lastIndexOf("."));

  // Every paid unlock there comes back (the facts, and "Unlock company"), as when a firm is removed (lib/firmRemoval.ts).
  for (const l of [...s.ledger]) {
    if (l.reason !== "unlock" || l.delta >= 0 || !ids.has(owner(l.ref))) continue;
    if (s.ledger.some((x) => x.reason === "refund" && x.memberId === l.memberId && x.ref === l.ref && x.at >= l.at)) continue;
    s.ledger.push({ memberId: l.memberId, delta: -l.delta, reason: "refund", ref: l.ref, at: now, why: "removed" });
  }
  // Facts, unlocks, confirmations and open fixes, keyed "<id>.<field>".
  for (const bag of [s.values, s.unlocks, s.verifications, s.confirms ?? {}, s.fixes ?? {}] as Record<string, unknown>[]) for (const k of Object.keys(bag)) if (ids.has(owner(k))) delete bag[k];
  for (const [m, list] of Object.entries(s.follows)) if (list.some((id) => drop.has(id))) s.follows[m] = list.filter((id) => !drop.has(id));
  s.companies = s.companies.filter((c) => !drop.has(c.id));
  s.engagements = s.engagements.filter((e) => !engIds.has(e.id));
  s.contacts = s.contacts.filter((p) => !personIds.has(p.id));
  for (const [k, r] of Object.entries(s.scan.roles)) if (engIds.has(r.engagementId) || drop.has(r.companyId)) delete s.scan.roles[k];
  for (const [m, list] of Object.entries(s.notMine)) if (list.some((id) => engIds.has(id))) s.notMine[m] = list.filter((id) => !engIds.has(id));
  // A private rate still counts in the medians, tied to no seat.
  for (const b of s.benchRates) if (b.engagementId && engIds.has(b.engagementId)) b.engagementId = null;

  // Every conversation about one of them goes whole, with its reports.
  const gone = new Set<string>();
  for (const c of s.conversations ?? []) if (drop.has(c.about.companyId) || engIds.has(c.about.engagementId)) gone.add(c.id);
  // Leads passed and teams there, and a team's shared thread.
  if (s.peers) {
    for (const t of s.peers.teams) if (drop.has(t.companyId) || gone.has(t.conversationId)) gone.add(t.conversationId);
    s.peers.teams = s.peers.teams.filter((t) => !drop.has(t.companyId) && !gone.has(t.conversationId));
    s.peers.passes = s.peers.passes.filter((q) => !drop.has(q.companyId) && !(q.roleId && engIds.has(q.roleId)));
  }
  if (s.conversations) {
    const before = s.conversations.length;
    s.conversations = s.conversations.filter((c) => !gone.has(c.id));
    out.conversations = before - s.conversations.length;
  }
  if (s.messageReports) s.messageReports = s.messageReports.filter((r) => !gone.has(r.conversationId));

  // Deals there, and the intros that opened them.
  const deals = new Set<string>();
  for (const log of Object.values(s.pipeline ?? {})) {
    for (const e of log.entries) if (drop.has(e.companyId)) deals.add(e.id);
    log.entries = log.entries.filter((e) => !deals.has(e.id));
    log.intros = log.intros.filter((i) => !(i.companyId && drop.has(i.companyId)) && !(i.entryId && deals.has(i.entryId)) && !(i.conversationId && gone.has(i.conversationId)));
    if (log.opened) log.opened = log.opened.filter((o) => !drop.has(o.companyId));
  }
  // Notes on them; a case study there keeps its words and loses the link (lib/evidence/types.ts).
  for (const id of drop) {
    forgetCompanyNotes(s.companyNotes, id);
    forgetCompanyEvidence(s.evidence, id);
    moveCompany(s, id, null);
    forgetCompanyWins(s.wins, id);
    forgetCompanyPulse(s.pulse, id);
  }
  // Proposals and contracts about them, with their files (removed by the caller).
  for (const p of s.proposals ?? []) {
    if (!p.companyId || !drop.has(p.companyId)) continue;
    out.sendIds.push(...sendFiles(p));
    dropItem(s, p.memberId, p.id);
  }
  if (s.proposals) s.proposals = s.proposals.filter((p) => !(p.companyId && drop.has(p.companyId)));
  for (const d of s.documents ?? []) {
    if (!d.companyId || !drop.has(d.companyId)) continue;
    out.documentIds.push(d.id);
    dropItem(s, d.memberId, d.id);
  }
  if (s.documents) s.documents = s.documents.filter((d) => !(d.companyId && drop.has(d.companyId)));

  // Everything else that names them: by their own ids, their public ids, and the deals and threads that went.
  const named = new Set<string>([...ids, ...[...ids].map((id) => T.pubId(id)), ...deals, ...gone]);
  out.left = sweep(seed, s, named);
  return out;
}

/* ---------- the run ---------- */

/** An admin's own token, to do what an admin does in Pilot metrics (Remove everything this member added). */
function adminToken(seed: Seed, s: State): string | null {
  for (const m of [...seed.members, ...s.members]) {
    if (!isAdmin(m) || s.closures?.[m.id]) continue;
    const token = s.tokens?.[m.id] ?? m.token;
    if (token && memberByToken(seed, token, s)?.id === m.id) return token;
  }
  return null;
}

async function removeFilesOf(documentIds: string[], sendIds: string[]): Promise<void> {
  if (!documentIds.length && !sendIds.length) return;
  const [{ removeFiles }, { removeSealedPdf }] = await Promise.all([import("./documents/files"), import("./proposals/files")]);
  await Promise.all(documentIds.map((id) => removeFiles(id).catch(() => undefined)));
  await Promise.all(sendIds.map((id) => removeSealedPdf(id)));
  // Their copies in the backup bucket too (only these files, never a state backup).
  await forgetFiles(DATA_DIR, [...documentIds.map((id) => `documents/${id}`), ...sendIds.map((id) => `proposals/${id}`)]).catch(() => undefined);
}

async function run(): Promise<CleanupMark | null> {
  if (cleanupOff()) return null;
  const [seed, s0] = await Promise.all([loadSeed(), loadState()]);
  if (s0.flags.testCleanup) return s0.flags.testCleanup;
  const plan0 = planOf(seed, s0);
  const resumed = !!s0.flags.testCleanupPart;
  let backup = s0.flags.testCleanupPart?.backup;

  if (!planEmpty(plan0)) {
    // The whole state as it is, on the disk and read back, before anything changes.
    try {
      backup = await snapshotBefore(DATA_DIR, "test-cleanup", await stringifySliced(s0));
    } catch (e) {
      console.error(`Test records cleanup did not run: the backup before it could not be written (${(e as NodeJS.ErrnoException)?.code ?? "error"}). Nothing was changed. It tries again at the next start.`);
      return null;
    }

    // The companies, the draft and the contract, in one save. Each is checked again on the state being changed.
    const files = await T.mutate((s, seedNow) => {
      const plan = planOf(seedNow, s);
      const part = partOf(s);
      part.backup = backup;
      if (!resumed) part.counts.skipped = plan.skipped;
      const now = new Date().toISOString();
      // A seed company a run already dealt with is not counted again (it stays on the seed, so the plan still finds it).
      const todo = plan.companies.filter((c) => !part.seedDone?.includes(c.id));
      const r = removeCompanies(seedNow, s, new Set(plan.companies.map((c) => c.id)), now);
      part.counts.companies += todo.length;
      const onSeed = todo.filter((c) => c.inSeed).map((c) => c.id);
      if (onSeed.length) part.seedDone = [...(part.seedDone ?? []), ...onSeed];
      part.counts.conversations += r.conversations;
      for (const c of plan.cases) {
        const list = s.evidence?.[c.memberId] ?? [];
        const k = list.findIndex((x) => x.id === c.id && isDraft(x));
        if (k < 0) continue;
        list.splice(k, 1);
        if (!list.length) delete s.evidence![c.memberId];
        part.counts.cases++;
      }
      for (const id of plan.documents) {
        const d = (s.documents ?? []).find((x) => x.id === id);
        if (!d) continue;
        s.documents = s.documents!.filter((x) => x !== d);
        dropItem(s, d.memberId, d.id);
        r.documentIds.push(d.id);
        part.counts.contracts++;
      }
      for (const id of plan.proposals) {
        const p = (s.proposals ?? []).find((x) => x.id === id);
        if (!p) continue;
        s.proposals = s.proposals!.filter((x) => x !== p);
        dropItem(s, p.memberId, p.id);
        r.sendIds.push(...sendFiles(p));
        part.counts.contracts++;
      }
      if (r.left) part.counts.left = (part.counts.left ?? 0) + r.left;
      return { documentIds: r.documentIds, sendIds: r.sendIds };
    });
    await removeFilesOf(files.documentIds, files.sendIds);

    // The members, one at a time, as Delete does for a test member (lib/testMembers.ts deleteTestMember).
    for (const id of plan0.members) {
      const [seedNow, s] = await Promise.all([loadSeed(), loadState()]);
      if (!planOf(seedNow, s).members.includes(id)) continue;
      const token = adminToken(seedNow, s);
      if (!token) {
        // Nobody here may take a member's facts off the table, so the account stays, whole.
        await T.mutate((d) => void partOf(d).counts.skipped++);
        continue;
      }
      // An account its member already closed is on no list, so there is nothing an admin can take off by hand: the deletion below still runs.
      if (!s.closures?.[id]) await perform(token, { type: "adminRemoveMember", memberId: T.pubId(id) }, "");
      const done = await T.mutate((d, seedD) => {
        // Checked once more on the state being changed: still a test account, still no admin.
        if (!planOf(seedD, d).members.includes(id)) return null;
        const before = d.conversations?.length ?? 0;
        forgetGranolaIn(d, id);
        forgetClayIn(d, id);
        // Their website's connection (lib/site): Merlin's code taken out there and its access ended.
        forgetSiteIn(d, id);
        forgetFathomIn(d, id);
        const nowIso = new Date().toISOString();
        const out = T.purgeMember(d, seedD, id, nowIso);
        // A joined account's record is gone, so no closure is kept. A seed member's row stays on the seed: a closure that says deleted keeps it signed out and off every list.
        if (seedD.members.some((m) => m.id === id)) (d.closures ??= {})[id] = { at: nowIso, purgeAt: nowIso, by: "admin", purgedAt: nowIso };
        else if (d.closures) delete d.closures[id];
        T.memberIndexReset();
        const part = partOf(d);
        part.counts.members++;
        part.counts.conversations += before - (d.conversations?.length ?? 0);
        return out;
      });
      if (done) await afterPurge([done]);
    }
  }

  // The mark: it ran, when, and the counts. It never runs again.
  const mark = await T.mutate((s) => {
    const part = s.flags.testCleanupPart;
    const counts = part?.counts ?? { ...noCounts(), skipped: plan0.skipped };
    const m: CleanupMark = { at: new Date().toISOString(), counts, ...(part?.backup ? { backup: part.backup } : {}) };
    s.flags.testCleanup = m;
    delete s.flags.testCleanupPart;
    return m;
  });
  const left = mark.counts.left;
  console.log(`${cleanupLine(mark.counts, mark.backup)}${left ? ` ${left} mentions of them are left in members' own settings.` : ""}`);
  return mark;
}

let running: Promise<CleanupMark | null> | null = null;
/** Run the cleanup if it has not run (one run at a time: a second call waits for the first). Never throws. */
export function runTestCleanup(): Promise<CleanupMark | null> {
  running ??= run()
    .catch((e) => {
      // The error's kind only: a message could carry a name.
      console.error(`Test records cleanup stopped part way (${e instanceof Error ? e.name : "error"}). It carries on at the next start.`);
      return null;
    })
    .finally(() => {
      running = null;
    });
  return running;
}
