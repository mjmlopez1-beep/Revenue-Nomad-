/**
 * The card Revenue Nomad shows a Merlin member (RN_CARD, off by default; lib/card/types.ts has the shape): one member's
 * companies of the day, asked for by the address Revenue Nomad verified. One address at a time, no list and no bulk.
 *
 * Who. The member's proven sign-in address, or the Google account they have connected now. Two accounts on one Google
 * address match nobody. A closed account, one that never came, and an address nobody proved are not members. Nor is a member who
 * keeps out of other members' view, by the rule Merlin has for that (lib/paths/links.ts hiddenMember): they said no to the
 * Fractionals directory, or hide their name on their seats. One who has not chosen yet is found.
 *
 * Which companies. Home's own picks (lib/movesView.ts movesFor), in Home's order, as the morning email reads them
 * (lib/cadence/run.ts makeCrystal): made with the member's Google account set aside, always, since the card goes to someone
 * else than the member. Free: today's free move is named, and the next ones of the same ranking are described. The first
 * company is always one the member's plan names; when there is none the card has no companies.
 *
 * What it changes. Nothing is opened, spent, unlocked or counted. On Free, working out the day's picks settles which company
 * is today's free move (pinFreeMove) exactly as Home and the morning email do, so the company named here is the one Home
 * opens free. When Home settled it first, on what their Google says, another company may lead here: it is not named, so
 * that day's card can have no companies. Nothing about the asking is kept: not that it came, for whom, or what was answered.
 */
import { ownRead, provenAddress } from "../cadence/own";
import type { MemberNetwork } from "../google/types";
import { networkOn } from "../google/types";
import { iconFor } from "./logos";
import { movesFor } from "../movesView";
import { hiddenMember } from "../paths/links";
import { companyInternalOf } from "../paths/ways";
import { gapWords, leaderOfRec } from "../read/leaderStatus";
import { radarOpenPath, radarPath } from "../radar/types";
import { pickCode } from "./pick";
import { committedVersion, loadSeed, loadState, tableInternals as T, type Member, type Seed, type State } from "../table";
import type { CompanyRec } from "../tableTypes";
import { JOIN_PATH } from "./samples";
import { COMPANIES, TEXT, refreshAfter, type Card, type CardCompany, type MemberCard } from "./types";
import { about, clean, cutWords, describe, detailOf, factsOf, says, signalOf, type Free } from "./words";

const lower = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

/** The member this verified address belongs to, or null. Every member is gone through whatever is found, so both answers take as long. */
export function memberOf(seed: Seed, s: State, address: string): Member | null {
  const want = lower(address);
  if (!want) return null;
  const idx = T.memberIndex(seed, s);
  const nets = networkOn() ? ((s as { network?: Record<string, MemberNetwork> }).network ?? {}) : {};
  const came = (id: string) => idx.joinedAt.has(id) || !!s.seen[id] || !!s.profiles[id] || !!s.ips?.[id]?.length;
  let own: Member | null = null;
  const google: Member[] = [];
  for (const m of idx.byId.values()) {
    if (s.closures?.[m.id] || !came(m.id)) continue;
    if (lower(m.email) === want && provenAddress(seed, s, m.id)) own ??= m;
    const g = nets[m.id]?.google;
    if (g && lower(g.email) === want && g.status !== "reconnect" && !g.goneAt) google.push(m);
  }
  // Asked of the one matched, last: a hidden account still counts as the second on a shared Google address.
  const hit = own ?? (google.length === 1 ? google[0] : null);
  return hit && !hiddenMember(s, hit.id) ? hit : null;
}

const cell = (c: CompanyRec, k: string): string | null => {
  const x = c.cells[k];
  return x?.s === "value" && x.v ? x.v : null;
};
/** The About line this member may read, or null. An open company's table row leaves the text out (`lazy`): then it is the one on file. */
const aboutOf = (c: CompanyRec, onFile: string | null | undefined): string | null => {
  const x = c.cells.about;
  return c.hidden || x?.s !== "value" ? null : x.v || (x.lazy ? onFile ?? null : null);
};
const freeOf = (c: CompanyRec): Free => ({ industry: cell(c, "industry"), employees: cell(c, "employees"), revenue: cell(c, "revenue"), region: c.region ?? null, country: c.country ?? null });

/** The member's companies of the day, best first, or [] when none may be shown. */
async function companiesFor(seed: Seed, s: State, m: Member, base: string, nowMs: number): Promise<CardCompany[]> {
  const token = s.tokens?.[m.id] ?? m.token;
  const read = await ownRead(seed, s, m, nowMs, { never: true });
  const mv = await read.in(() => movesFor(token, { nowMs }));
  if (!mv || !mv.radar.ready) return [];
  const now = await loadState();
  const free = mv.me.crystal === "one" || mv.me.crystal === "used";
  const recs = new Map(mv.recs.map((c) => [c.id, c] as const));
  const rows = new Map([...mv.rows, ...mv.picks.map((p) => p.wire.row)].map((r) => [r.id, r] as const));
  const picks = mv.picks.map((p) => p.wire.id);
  let ids = [...picks, ...(free ? mv.best.filter((id) => !picks.includes(id)) : [])];
  // Free: today's free move as it is worked out here, without their Google. Never the one on file, which Home may have picked
  // by who their Google contacts know. It is named only while it is also the one Merlin opens free, as the morning email
  // has it (lib/cadence/run.ts makeCrystal): when Home gave the day's free move to another, this one stays locked.
  const pinned = free ? mv.wire.free ?? T.freeMoveOf(read.s, m.id, nowMs) : null;
  const opensFree = pinned !== null && mv.me.crystal === "one" && pinned === T.freeMoveOf(now, m.id, nowMs);
  if (pinned && ids.includes(pinned)) ids = [pinned, ...ids.filter((id) => id !== pinned)];

  const g = T.graph(seed, now);
  const inside = new Map(ids.flatMap((id) => ((x) => (x ? [[id, x] as const] : []))(companyInternalOf(seed, now, id))));
  const at = new Set(inside.values());
  // Everyone on file at these companies: none of them may stand in a text.
  const people = new Map<string, string[]>([...at].map((id) => [id, []]));
  for (const p of g.contacts.values()) if (at.has(p.companyId)) people.get(p.companyId)!.push(T.valueOf(p, now, "name")?.value ?? "");
  for (const e of g.engagements.values()) if (at.has(e.companyId)) people.get(e.companyId)!.push(T.valueOf(e, now, "operator")?.value ?? "");

  const day = new Date(nowMs).toISOString().slice(0, 10);
  const fn = mv.me.function ?? null;
  const out: CardCompany[] = [];
  for (const id of ids) {
    if (out.length >= COMPANIES) break;
    const rec = recs.get(id);
    const row = rows.get(id);
    const real = inside.get(id);
    if (!rec || !row || !real) continue;
    const who = people.get(real) ?? [];
    const signal = signalOf({ row, hiring: row.kinds.includes("role"), fn, gapUnchecked: /not checked/i.test(gapWords(leaderOfRec(rec, fn), fn).title), people: who });
    if (!signal) continue;
    const f = freeOf(rec);
    const node = g.companies.get(real);
    const full = node?.name ?? "";
    if (!out.length) {
      const may = rec.hidden ? row.name ?? (id === pinned && opensFree ? full : null) : rec.name;
      const name = may ? cutWords(may, TEXT.name) : "";
      const said = name ? cutWords(signal, TEXT.signal) : "";
      // The first company is shown by name: one the plan keeps described can't lead, and none above it is shown.
      if (!name || !said) continue;
      out.push({ view: "open", url: `${base}${radarOpenPath(day, id)}`, logo: null, name, description: about(aboutOf(rec, node && T.valueOf(node, now, "about")?.value), who), facts: factsOf(f), signal: said, connection: null });
      continue;
    }
    const told = describe(f);
    const detail = detailOf(f.employees, signal);
    // Its link carries a code only this member's sign-in opens: its id would give its logo away.
    const code = pickCode(m.id, id, nowMs);
    if (code && !says(`${told} ${detail}`, [full], true) && clean(told, who)) out.push({ view: "described", url: `${base}/?sig=${day}&pick=${code}`, logo: null, description: told, detail });
  }
  // The named company's logo, when Merlin has one: a link here always shows a picture. A described one never has it.
  const named = out[0];
  if (named?.view === "open") {
    const id = new URL(named.url).searchParams.get("c")!;
    const background = await iconFor(id);
    if (background) named.logo = { url: `${base}/api/logo/${id}`, background };
  }
  return out;
}

/** A member's card for the state it was worked out on: any save (a company set aside, a plan, a closed account) is a new state, and it is worked out again. */
const KEEP_MS = 60_000;
const kept = new Map<string, { at: number; v: Promise<MemberCard> }>();

export async function cardFor(address: string, base: string, nowMs = Date.now()): Promise<Card> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberOf(seed, s, address);
  if (!m) return { version: 1, member: false, join_url: `${base}${JOIN_PATH}` };
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const k = `${committedVersion(s)}|${m.id}|${base}`;
  const hit = kept.get(k);
  if (hit && Math.abs(nowMs - hit.at) < KEEP_MS && new Date(hit.at).toISOString().slice(0, 10) === day) return { ...(await hit.v), refresh_after: refreshAfter(nowMs) };
  for (const [x, v] of kept) if (Math.abs(nowMs - v.at) >= KEEP_MS) kept.delete(x);
  const v = companiesFor(seed, s, m, base, nowMs).then((companies): MemberCard => ({ version: 1, member: true, day, refresh_after: refreshAfter(nowMs), today_url: `${base}${radarPath(day)}`, companies }));
  kept.set(k, { at: nowMs, v });
  v.catch(() => kept.delete(k));
  return v;
}
