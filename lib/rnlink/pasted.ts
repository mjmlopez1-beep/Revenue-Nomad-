/**
 * Set-up's "Use your Revenue Nomad profile" (RN_PROFILE_LINK, off): the public profile page behind the link a member pasted, opened
 * once, so their past clients, roles and dates are on the review for them to check. None of those is saved here: "Looks right" does
 * that. The link itself is kept once the page is theirs (Profile.rnTold).
 *
 *   whose      the page has to name its owner, hold what the link ends in, and name the member. Else nothing of it is given back.
 *              A name that only fits ("Chris Lee", "Christina Lee") is asked about first (`ask`, "Is this you?"): the page's name and
 *              function go back, and nothing is listed or kept before their yes.
 *              A test member the owner made (Admin, Test members) may use any link. A company that is not on file is only shown to a
 *              test member, whoever made them (`only`, T.namesForReal): a test never adds one to the list every member sees.
 *   how often  PAGES_A_DAY pages a member a day. The same link again within KEPT_MS is answered from memory, not opened again.
 *   log        one word (./readPage.ts). Never the link, a name or a company.
 *   for whom   ./pasteGate.ts: not before the Privacy Policy says it to them.
 */
import { createHash } from "node:crypto";
import { limited } from "../rateLimit";
import { companyMatches, isOwnersTest, loadSeed, loadState, memberByToken, namesForReal, tableInternals } from "../table";
import { fnOfCategory, rnOperatorLink } from "./model";
import { rnPasteFor } from "./pasteGate";
import { readProfilePage, type PageRead } from "./readPage";
import { blockOf, clientsOnPage, nameClear, nameFits, type PageClient } from "./stints";

export const PAGES_A_DAY = 5;
export const KEPT_MS = 10 * 60_000;
const DAY_MS = 86_400_000;
const PAGES_HELD = 200;

/** What set-up says about the link: `read` with its clients, or why there are none (app/onboard/profileLink.ts has the words). */
export type PastedRead = { read: "clients"; clients: (PageClient & { companyId?: string; only?: true })[]; hidden: number } | { read: "none"; hidden: number } | { read: "ask"; name: string; does: string | null } | { read: "other" | "closed" | "limit" | "off" };

/** Pages held for KEPT_MS, by who asked and the link, both scrambled. */
const held = new Map<string, { at: number; page: Promise<PageRead> }>();
const keyOf = (memberId: string, url: string) => createHash("sha256").update(`rn-page:${memberId}:${url}`).digest("base64url").slice(0, 24);
export const forgetPages = () => held.clear();

/** The link to their own profile, so nothing asks for it again (Profile.rnTold). The newest one they pasted. */
async function keepLink(memberId: string, url: string, nowMs: number): Promise<void> {
  if ((await loadState()).profiles[memberId]?.rnTold?.url === url) return;
  await tableInternals.mutate((d) => {
    (d.profiles[memberId] ??= {}).rnTold = { url, at: new Date(nowMs).toISOString() };
  });
}

export async function readPasted(token: string | null, link: unknown, yes = false, nowMs = Date.now()): Promise<PastedRead | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const ownersTest = isOwnersTest(seed, s, me);
  if (!rnPasteFor({ agreed: s.grow?.agreed?.[me.id], ownersTest })) return { read: "off" };
  const at = rnOperatorLink(link);
  if (!at) return { read: "closed" };
  for (const [k, v] of held) if (nowMs - v.at >= KEPT_MS) held.delete(k);
  const key = keyOf(me.id, at.url);
  let hit = held.get(key);
  if (!hit) {
    if (limited(`rnpage:${me.id}`, PAGES_A_DAY, DAY_MS)) return { read: "limit" };
    hit = { at: nowMs, page: readProfilePage(at.url, { shown: true }) };
    if (held.size >= PAGES_HELD) held.delete(held.keys().next().value!);
    held.set(key, hit);
  }
  const page = await hit.page.catch((): PageRead => ({ outcome: "later" }));
  // The page didn't open: another try soon may.
  if (page.outcome === "later") held.delete(key);
  if (page.outcome !== "read") return { read: "closed" };
  const b = blockOf(page.blocks, at.end);
  if (!b) return { read: "closed" };
  const name = s.profiles[me.id]?.displayName || me.name;
  const theirs = [name, me.name];
  if (!ownersTest && !theirs.some((n) => nameFits(b.owner!.name, n))) return { read: "other" };
  if (!ownersTest && !yes && !theirs.some((n) => nameClear(b.owner!.name, n))) return { read: "ask", name: b.owner!.name, does: fnOfCategory(b.owner!.category)?.fn ?? null };
  await keepLink(me.id, at.url, nowMs);
  const clients = clientsOnPage(b, new Date(nowMs).toISOString().slice(0, 7));
  if (!clients.length) return { read: "none", hidden: b.hidden };
  const adds = namesForReal(seed.members, s, me.id);
  const out: (PageClient & { companyId?: string; only?: true })[] = [];
  const ids = new Map<string, string | undefined>();
  for (const c of clients) {
    // As RnSheet adds one (./index.ts rnImport): a company on file by its whole name is that company, any other goes in as given.
    if (!ids.has(c.company)) ids.set(c.company, (await companyMatches(token, c.company).catch(() => [])).find((x) => x.exact)?.id);
    const companyId = ids.get(c.company);
    out.push({ ...c, ...(companyId ? { companyId } : !adds ? { only: true as const } : {}) });
  }
  return { read: "clients", clients: out, hidden: b.hidden };
}
