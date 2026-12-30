/**
 * "Your first 3 companies" (RN_SETUP3, app/onboard/Setup3.tsx): GET /api/table?firstPicks=1. The companies Home would lead with,
 * best first, and the next ones behind them, so "Show me others" has a true company to show. The same
 * ranking and the same words as Home (lib/movesView.ts movesFor, lib/dayList.ts picksOf). Nothing pads the list.
 *
 * `can` says what each one takes. The trial's opens cost nothing. On Free the first one is unlocked for credits (owner, Dec 30,
 * 2026), and it is never the company that opens free today: that one stays Home's, and is here only when there is no other.
 */
import { picksOf, waysAt } from "./dayList";
import { movesFor } from "./movesView";
import { pipelineViewFor } from "./pipelineActions";
import { companyRecords } from "./company/records";
import { loadSeed, loadState, memberByToken, noteSetupMail, tableInternals as T, viewPatch, zoneOf } from "./table";
import { bestBuyer, wayIn } from "./moves";
import { ownAsked } from "./ownContacts";
import { setupEmailed, setupOpened } from "./setup3";
import { COMPANY_PRICE } from "./tableFields";
import type { PipelineView } from "./pipeline";
import type { Cell, CompanyRec, PersonRec } from "./tableTypes";
import { CONTACT_PRICE } from "./priceWords";
import { localDay, realZone } from "./localDay";
import { countryOf, regionOf, shown } from "@/app/post/model";
import { sizeWords } from "@/app/onboard/chipWords";
import type { FirstEmail, FirstOpened, FirstPick, FirstPicks } from "./firstPickTypes";

/** How many companies the page can go through: three at a time. */
export const FIRST_POOL_MAX = 12;

export async function firstPicks(token: string | null, zone: string | null = null, nowMs = Date.now()): Promise<FirstPicks | null> {
  if (!token) return null;
  const pipe = await pipelineViewFor(token, nowMs);
  if (!pipe) return null;
  const mv = await movesFor(token, { nowMs, tz: zone, pool: FIRST_POOL_MAX });
  // The shorter set-up only: off, there is nothing here to ask for.
  if (!mv?.me.setup3) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) return null;
  const tz = realZone(zone) ?? zoneOf(s, m.id);
  const free = mv.me.crystal === "one" ? mv.me.freeMove ?? null : null;
  const onFree = mv.me.crystal !== "all";
  const had = onFree ? setupOpened(s.ledger, m.id, s.profiles[m.id]?.setup3) : null;
  const pool = (mv.pool ?? []).map((x) => ({ wire: x.wire, added: false }));
  const all = picksOf({ ...mv, picks: pool }, pipe, localDay(nowMs, tz), { ...waysAt(seed, s, m, nowMs), all: true });
  /** On Free, one that takes an ordinary unlock. */
  const costs = (p: (typeof all)[number]) => onFree && p.co.locked && p.co.id !== free;
  const paid = all.filter(costs);
  const picks = paid.length ? [...paid, ...all.filter((p) => !costs(p) && p.co.id !== free)] : all;
  const open = picks.filter((p) => !p.co.locked).map((p) => p.co.id);
  const recs = open.length ? await companyRecords(token, open, { tz, nowMs, pipe, rows: new Map(pool.map((x) => [x.wire.id, x.wire.row] as const)) }) : new Map();
  const co = new Map(mv.recs.map((c) => [c.id, c] as const));
  /** "SaaS · 51 to 200 people · Colorado" */
  const about = (id: string, c: CompanyRec | undefined = co.get(id)) => {
    const emp = c && shown(c.cells.employees);
    return c ? [shown(c.cells.industry), emp && `${sizeWords(emp)} people`, regionOf(c) ?? countryOf(c)].filter(Boolean).join(" · ") : "";
  };
  const net = !!mv.me.started?.network;
  const sub = (p: (typeof picks)[number]): string => {
    const way = recs.get(p.co.id)?.wayIn;
    if (way && (way.kind === "know" || way.kind === "intro" || way.kind === "held")) return way.head;
    if (p.warm) return "You have a warm path there.";
    if (p.conn) return "You have a connection there.";
    // Said only when Merlin has their contacts to look in.
    if (net && !p.co.locked) return "You know nobody there yet.";
    return about(p.co.id) || p.signal;
  };
  const opened = had ? await openedNow(token, T.pubId(had.companyId), { spent: had.spent, left: mv.me.credits, tz, nowMs, pipe, about }) : null;
  const email = onFree ? null : await emailNow(token, m.id, s.profiles[m.id]?.setup3);
  return {
    picks: picks.map((p): FirstPick => ({ id: p.co.id, name: p.co.name, head: p.head, sub: sub(p), can: costs(p) ? "unlock" : p.can })),
    ...(mv.me.proOpens ? { opens: mv.me.proOpens } : {}),
    ...(onFree ? { unlock: { price: mv.me.freeCompany ? 0 : COMPANY_PRICE, credits: mv.me.credits, day: new Date(nowMs).toISOString().slice(0, 10) } } : {}),
    ...(opened ? { opened } : {}),
    ...(email ? { email } : {}),
  };
}

/** The company set-up's unlock opened, with who decides there and the member's way in, each only when Merlin has it. */
async function openedNow(token: string, id: string, x: { spent: number; left: number; tz: string; nowMs: number; pipe: PipelineView; about: (id: string, c?: CompanyRec) => string }): Promise<FirstOpened | null> {
  const [recs, patch] = await Promise.all([companyRecords(token, [id], { tz: x.tz, nowMs: x.nowMs, pipe: x.pipe }), viewPatch(token, [id], { max: 1 })]);
  const c = patch?.companies?.find((y) => y.id === id);
  if (!patch || !c || c.hidden || !c.name) return null;
  const r = recs.get(id);
  const w = wayIn(c, { id, kinds: [], lines: [] }, undefined, patch.me, true);
  const decides = w.kind === "buyer" && w.name ? { name: w.name, title: w.title || null } : null;
  const way = r && (r.wayIn.kind === "know" || r.wayIn.kind === "intro" || r.wayIn.kind === "held") ? r.wayIn.head : null;
  return {
    id,
    name: c.name,
    head: r?.reason?.line ?? c.name,
    sub: x.about(id, c),
    ...(decides ? { decides } : {}),
    ...(way ? { way } : {}),
    spent: x.spent,
    left: x.left,
    added: x.pipe.entries.some((e) => e.company === id),
  };
}

const cellV = (c: Cell | undefined): string | null => (c?.s === "value" && c.v ? c.v : null);

/**
 * After "Add all 3", where companies open free (the trial, Pro): one person who can hire at a company the member just added, whose
 * email the ordinary unlock opens. Only an email on file and still to pay for: never a likely one, one they already see, or one in
 * their own contacts (those are free). Someone in California or who asked to be left out is on no record. Once it is open, the email.
 */
async function emailNow(token: string, memberId: string, since: string | undefined): Promise<FirstEmail | null> {
  if (!since) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const ids = (s.pipeline?.[memberId]?.entries ?? []).filter((e) => e.createdAt >= since).slice(0, 3).map((e) => T.pubId(e.companyId));
  if (!ids.length) return null;
  const had = setupEmailed(s.ledger, memberId, since);
  const g = T.graph(seed, s);
  const at = had ? g.contacts.get(had.contactId)?.companyId : undefined;
  const patch = await viewPatch(token, at ? [T.pubId(at)] : ids, { max: 3 });
  if (!patch) return null;
  const left = patch.me.credits;
  const cos = patch.companies ?? [];
  if (had) {
    for (const c of cos)
      for (const p of [...c.people, ...c.engagements.flatMap((e) => e.people)])
        if (p.id === T.pubId(had.contactId) && c.name && cellV(p.cells.email))
          return { co: { id: c.id, name: c.name }, id: p.id, name: cellV(p.cells.name) ?? "", title: cellV(p.cells.title), price: had.spent, left, open: cellV(p.cells.email)! };
    return null;
  }
  const inner = new Map([...g.contacts.values()].map((n) => [T.pubId(n.id), n.id] as const));
  const sold = (p: PersonRec) => p.cells.email?.s === "locked" && !p.cells.email.likely && p.cells.email.from !== "pattern" && !!cellV(p.cells.name) && inner.has(p.id);
  const all = cos.flatMap((c) => [...c.people, ...c.engagements.flatMap((e) => e.people)]).filter(sold);
  const own = all.length ? await ownAsked(memberId, all.map((p) => ({ ref: `${inner.get(p.id)}.email`, field: "email" as const }))) : new Set<string>();
  const ok = (p: PersonRec) => sold(p) && !own.has(`${inner.get(p.id)}.email`);
  for (const id of ids) {
    const c = cos.find((x) => x.id === id);
    if (!c || c.hidden || !c.name) continue;
    const b = bestBuyer({ ...c, people: c.people.filter(ok), engagements: c.engagements.map((e) => ({ ...e, people: e.people.filter(ok) })) }, patch.me.function);
    if (!b) continue;
    // Kept before it is shown: the price they saw is the price it has on Home.
    await noteSetupMail(memberId, inner.get(b.p.id)!).catch(() => {});
    return { co: { id: c.id, name: c.name }, id: b.p.id, name: cellV(b.p.cells.name)!, title: cellV(b.p.cells.title), price: CONTACT_PRICE, left };
  }
  return null;
}
