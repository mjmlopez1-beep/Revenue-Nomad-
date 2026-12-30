/**
 * Merlin's scheduled emails, the server's half (lib/cadence/core.ts has when and in what order, mail.ts the words, send.ts
 * the one way they go out). One look, from lib/grow.ts growTick, for all four:
 *
 *   crystal   Home's own picks (lib/dayList.ts homeDay, lib/movesView.ts), the same companies in the same order as Home says
 *             at that moment. On Free the first is today's free company, named; the next two of the same ranking are
 *             described, with what opens them.
 *   weekly    the open roles in the member's function first seen since last Sunday, then the map's own counts, and the
 *             member's saved lists with something new. Nothing new: no email.
 *   podpicks  the pod Home suggests (lib/peers.ts homeNetwork): two fractionals they know, in functions the others don't
 *             cover, only for someone who has never been in a pod. Pods on Merlin are private and joined by invite, so no
 *             email offers one of those.
 *   toinvite  lib/inviteMonthly.ts
 *
 * Names. The member's own saved Google contacts may be named to them once they said yes (owner, Dec 22, 2026), as in
 * lib/inviteMonthly.ts; until then nothing from their Google account is in any of these (own.ts).
 * Someone known only from a calendar or an email header is not: the way in then says "Someone you know". A locked company
 * has no name. No address, no rate.
 *
 * The changeover. Someone the old daily or weekly run wrote to since the day began gets no second one, and the weekly email
 * waits 5 days from the last. What goes is noted where the old runs look too, so turning the switch off doubles nothing.
 *
 * A start still warming up is never "nothing for this member": each member's Crystal Ball passes are warmed first, whatever
 * can't be read throws, and a member whose email couldn't be made is left as they were and tried on the next look. Only an
 * email made from everything, with nothing to say, is "nothing".
 *
 * Logs carry counts only.
 */
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { ActionError, digestList, isAdmin, isAside, stateUnder, loadSeed, loadState, memberByToken, normName, tableInternals as T, viewPatch, zoneOf, type Member, type Seed, type State } from "../table";
import { localDay } from "../localDay";
import { gateOf, mapCountsNow } from "../grow";
import { CAP_DAYS, growOf, mapWeekWords, type CapKind } from "../growCore";
import { homeDay } from "../dayList";
import { crystalPage, movesFor } from "../movesView";
import { buildMove, moveFacts } from "../moves";
import { factOf, signalWords } from "../company/record";
import { forWhom, throughWords } from "../oppKind";
import { companyRecords } from "../company/records";
import type { DayWay } from "../dayTypes";
import { radarPrefs, type RadarRow } from "../radar/types";
import { postedToday, radarUnsubscribeUrl, radarView, warmCrystal } from "../radar";
import { freeSlackOn } from "../radar/freeSlack";
import { homeNetwork } from "../peers";
import { worldReady } from "../paths/world";
import { podsOn } from "../pods/core";
import { emailEnabled, sendEmail } from "../email";
import { emailLinker } from "../emailIn";
import { logAlert, pushInbox } from "../inbox";
import { publicBase } from "../links";
import { covered } from "../policy/agree";
import type { MemberNetwork } from "../google/types";
import { mailFor, monthlyFor, planFor, sendOne } from "../inviteMonthly";
import { mayNameGoogle, ownRead, provenAddress } from "./own";
import { monthsOf } from "../inviteMonthlyCore";
import { functionOf } from "../tableFields";
import { titleWithout } from "../scan/clean";
import { DEFAULT_TZ, SCHED_KEEP, SCHED_KINDS, aheadOf, cadenceOn, fits, localOf, momentOf, rankOf, schedOf, slotAt, tzOk, type Every, type SchedKind } from "./core";
import { MAIL_ROWS, crystalMail, podPickMail, weeklyMail, type Mail, type PickRow, type RoleRow } from "./mail";
import { sendOnce } from "./send";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const PICKS = MAIL_ROWS;
const CAP_OF: Record<SchedKind, CapKind> = { crystal: "radar", weekly: "digest", podpicks: "podpicks", toinvite: "toinvite" };

/* ---------- the member's time zone ---------- */

/** The time zone scheduled emails go by, kept when it changed (State.zones, everyone's, is what their days go by). Nothing while the switch is off, or for a member Privacy 1.8 doesn't cover: 1.7 doesn't promise the hour, so theirs come on Eastern time. */
export async function keepTz(token: string | null, tz: string | null): Promise<void> {
  if (!cadenceOn() || !tzOk(tz)) return;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me || !covered(s, me.id) || s.grow?.tz?.[me.id] === tz) return;
  await T.mutate((d) => void ((growOf(d).tz ??= {})[me.id] = tz));
}
const tzOf = (s: State, id: string) => (tzOk(s.grow?.tz?.[id]) ? s.grow!.tz![id] : DEFAULT_TZ);

/* ---------- what a member gets ---------- */

const everyOf = (s: State, id: string): Every | null => ((e) => (e === "off" ? null : e))(radarPrefs(s.profiles[id], true).email);
/** They have been in a pod, now or before: the pod email is over for good. */
export const podded = (s: State, id: string): boolean => (s.pods?.list ?? []).some((p) => p.members.some((m) => m.id === id) || (p.log ?? []).some((e) => e.who === id && (e.kind === "joined" || e.kind === "left" || e.kind === "removed")));
/** The emails that are on for this member. */
function onFor(s: State, id: string): Set<SchedKind> {
  const p = s.profiles[id] ?? {};
  const out = new Set<SchedKind>();
  if (everyOf(s, id)) out.add("crystal");
  if (!p.digestOff && process.env.RN_DIGEST !== "0") out.add("weekly");
  if (podsOn() && !p.peerEmailOff && !p.podPicksOff && !podded(s, id)) out.add("podpicks");
  if (monthlyFor(s, id) && !p.peerEmailOff && !p.inviteMonthlyOff) out.add("toinvite");
  return out;
}
/** Logged alerts that are Merlin's own emails, not one a member set up. */
const OWN_ALERTS = new Set(["radar", "digest", "toinvite", "podpicks", "grow", "follows", "known", "looking", "message", "peer", "seat"]);
/** An alert the member set up wrote to them in the last 14 days, and not yet in these 7: a place is kept for it. */
function alertDue(s: State, id: string, nowMs: number): boolean {
  const own = (s.alertLog?.[id] ?? []).filter((x) => x.channel === "email" && !OWN_ALERTS.has(x.alert) && !x.alert.startsWith("proposal") && nowMs - Date.parse(x.at) < 2 * CAP_DAYS * DAY);
  return own.length > 0 && !own.some((x) => nowMs - Date.parse(x.at) < CAP_DAYS * DAY);
}

const tokenOf = (s: State, m: Member) => s.tokens?.[m.id] ?? m.token;
const dateWords = (nowMs: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(new Date(nowMs));

type WithSources = { network?: Record<string, MemberNetwork>; paths?: Record<string, { linkedin?: { rows: { f: string; l: string }[] }; csv?: { rows: { n: string }[] } }> };
/** The member's Google people by name: `saved` contacts, and the rest (a calendar guest, an email header, an unsaved contact). Names a file of theirs has are neither. */
function googleNames(s: State, id: string): { saved: Set<string>; rest: Set<string> } {
  const net = (s as WithSources).network?.[id];
  const own = (s as WithSources).paths?.[id];
  const files = new Set([...(own?.linkedin?.rows ?? []).map((r) => normName(`${r.f} ${r.l}`)), ...(own?.csv?.rows ?? []).map((r) => normName(r.n))]);
  const saved = new Set<string>();
  const rest = new Set<string>();
  for (const k of ["con", "cal", "gm"] as const)
    for (const p of [...Object.values(net?.[k]?.companies ?? {}).flatMap((c) => c.people ?? []), ...(net?.[k]?.loose ?? [])]) {
      const n = p.name ? normName(p.name) : "";
      if (n && !files.has(n)) (k === "con" && p.saved ? saved : rest).add(n);
    }
  for (const n of saved) rest.delete(n);
  return { saved, rest };
}

/* ---------- each email, made ---------- */

interface Made {
  mail: Mail;
  stopUrl: string;
  /** Crystal Ball: its picks, as a one-way mark. */
  sig?: string;
  /** Their own Google was read for it: asked about again before it goes. */
  google?: boolean;
  /** Crystal Ball: the companies it leads with, in order (public ids). For the checks. */
  picks?: string[];
}
const hash = (v: string) => createHash("sha256").update(v).digest("hex").slice(0, 16);

export async function makeCrystal(seed: Seed, s: State, m: Member, base: string, tz: string, every: Every, nowMs: number): Promise<Made | null> {
  const token = tokenOf(s, m);
  const day = await homeDay(token, tz, nowMs);
  if (!day) throw new Error("Home's day couldn't be read");
  // Nobody to target: only when Crystal Ball itself can be read whole now (a read that fails here throws; Home's own is lenient).
  if (day.ready && !day.picks.length) await radarView(token, null, new Date(nowMs).toISOString(), "auto");
  if (!day.ready || !day.picks.length) return null;
  const mv = await movesFor(token, { nowMs });
  if (!mv) throw new Error("today's picks couldn't be read");
  const link = emailLinker(seed, s, m.id, base, nowMs);
  const free = mv.me.crystal === "one" || mv.me.crystal === "used";
  const page = await crystalPage(token, null, "auto", nowMs);
  const rows = new Map<string, RadarRow>([...(page?.rows ?? []), ...mv.picks.map((x) => x.wire.row)].map((r) => [r.id, r] as const));
  const shown = new Set(day.picks.map((p) => p.co.id));
  // Free: Home shows the day's one; the next ones of the same ranking are described.
  // The one Slack described today is left out: the next in line takes its place.
  const posted = free ? await postedToday(m.id, new Date(nowMs).toISOString(), s) : new Set<string>();
  const next = free ? mv.best.filter((id) => !shown.has(id) && !posted.has(id)).slice(0, Math.max(0, PICKS - day.picks.length)) : [];
  const ids = [...shown, ...next];
  const recs = new Map(((await viewPatch(token, ids, { max: ids.length }))?.companies ?? []).map((c) => [c.id, c] as const));
  const utc = new Date(nowMs).toISOString().slice(0, 10);
  const fact = (id: string, name: string | null) => {
    const row = rows.get(id) ?? { id, kinds: [], lines: [] };
    const rec = recs.get(id) ?? null;
    const open = rec ? buildMove(rec, row, undefined, mv.me).open : null;
    return { head: factOf(name, rec, row, open, mv.me.function ?? null), signal: signalWords(row, open, utc), facts: rec ? moveFacts(rec) : "" };
  };
  const ways = await companyRecords(token, day.picks.filter((p) => !p.co.locked).map((p) => p.co.id), { tz, nowMs, rows });
  const names = googleNames(s, m.id);
  const may = mayNameGoogle(seed, s, m.id);
  /** The way in, as the company's page says it (lib/company/record.ts), without a name this email may not carry. */
  const wayLine = (w: DayWay | null | undefined): string | null => {
    if (!w || w.kind === "locked" || w.kind === "find") return null;
    const who = w.nodes.map((n) => normName(n.label));
    const saved = who.some((n) => names.saved.has(n));
    if (who.some((n) => names.rest.has(n)) || (saved && !may)) return w.kind === "know" ? "You know someone who decides there." : "Someone you know can introduce you.";
    return w.head;
  };
  // Made without their Google, and Home showed them another free move today already: that one stays theirs, this one is locked.
  const pin = isAside(s) ? stateUnder(s).moves?.[m.id]?.free : undefined;
  const canOpen = (p: (typeof day.picks)[number]) => p.can === "open-free" && !(pin?.day === utc && pin.id !== p.co.id);
  const g = T.graph(seed, s);
  const nameOf = (pub: string) => [...g.companies.values()].find((c) => T.pubId(c.id) === pub)?.name ?? null;
  const picks: PickRow[] = day.picks.map((p) => {
    // Free's one company of the day opens for nothing, so its email names it (owner, Dec 22, 2026).
    const name = p.co.name ?? (canOpen(p) ? nameOf(p.co.id) : null);
    const f = fact(p.co.id, name);
    return {
      head: p.co.name || !name ? p.head : f.head,
      line: wayLine(ways.get(p.co.id)?.wayIn) ?? (p.facts || (p.co.locked ? f.facts : "") || p.signal),
      button: canOpen(p) ? "Open it free" : name ? "See the company" : "Unlock this company",
      url: link(`/?c=${encodeURIComponent(p.co.id)}`),
      named: !!name,
    };
  });
  for (const id of next) {
    const f = fact(id, null);
    picks.push({ head: f.head, line: f.facts || f.signal, button: "Unlock this company", url: link(`/?c=${encodeURIComponent(id)}`), named: false });
  }
  const stopUrl = radarUnsubscribeUrl(base, m.id);
  const lead = [...shown, ...next];
  return { mail: crystalMail({ date: dateWords(nowMs, tz), every, picks, stopUrl }), stopUrl, sig: hash(lead.join()), picks: lead };
}

export type Lists = Map<string, { name: string; n: number }[]>;
/** The members' saved lists with something new this week, as the weekly email always counted them (lib/table.ts digestList). */
async function listsNow(base: string, nowMs: number, only?: string): Promise<Lists> {
  const all = await digestList(new Date(nowMs).toISOString(), base, only);
  return new Map(all.map(({ memberId, data }) => [memberId, [...(data.alerts ?? []), ...(data.hires ?? []).map((h) => ({ name: h.name, n: h.n }))].filter((x) => x.name && x.n > 0).slice(0, 5)] as const));
}

export async function makeWeekly(seed: Seed, s: State, m: Member, base: string, tz: string, nowMs: number, lists: Lists): Promise<Made | null> {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const link = emailLinker(seed, s, m.id, base, nowMs);
  const prof = s.profiles[m.id] ?? {};
  const fn = prof.function ?? functionOf(prof.title || (m as { title?: string }).title);
  const mine = fn && fn !== "Other" ? fn : null;
  // Since the last weekly email when it went under a week ago (the changeover), else the 7 days up to now.
  const since = Math.max(nowMs - 7 * DAY, Date.parse(s.digest.members[m.id] ?? "") || 0);
  const fresh = [...g.engagements.values()]
    .flatMap((e) => {
      const t = tracks.get(e.id);
      const at = Date.parse(t?.firstSeen ?? "");
      return t && t.source !== "seed" && !t.backlog && !t.closedAt && at > since && at <= nowMs && !T.isUnseen(t) && T.demandRole(g, e, s, tracks) && (!mine || T.fnOf(e, s) === mine) ? [{ e, t, at }] : [];
    })
    .sort((a, b) => b.at - a.at || a.e.id.localeCompare(b.e.id));
  const day = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" }).format(new Date(iso));
  const hidden = (co: string) => T.identityHidden(g, s, idx, tracks, m, co);
  const rolesPath = `/?${new URLSearchParams(mine ? { v: "hiring", t: "seats", f: `fn:${mine}` } : { v: "hiring", t: "seats", af: "1", f: "-" })}`;
  const roles: RoleRow[] = fresh.slice(0, MAIL_ROWS).map(({ e, t }) => {
    const c = g.companies.get(e.companyId);
    const locked = hidden(e.companyId);
    const f = T.fnOf(e, s);
    const fallback = f && f !== "Other" ? `Fractional ${f} role` : "Fractional role";
    const raw = T.live(e, s, "role");
    const said = raw ? titleWithout(raw, c?.name ?? "", T.live(c, s, "website") ?? null, fallback).trim() : fallback;
    const title = !said || said.length > 90 || /https?:|www\.|@|\$/i.test(said) ? fallback : said;
    const hours = Number(T.live(e, s, "hours"));
    const size = T.live(c, s, "employees");
    const about = [T.live(c, s, "industry"), size ? `${size} people` : null].filter(Boolean).join(", ");
    const posted = t.postedAt && nowMs - Date.parse(t.postedAt) < 7 * DAY && Date.parse(t.postedAt) <= nowMs ? `Posted ${day(t.postedAt)}` : `Found ${day(t.firstSeen)}`;
    const whom = forWhom(T.oppOf(g, e, s, tracks).kind);
    const at = whom ? throughWords(locked ? null : c?.name, whom).replace(/^t/, "T") : locked ? about || "This company" : (c?.name ?? "This company");
    return {
      title: Number.isFinite(hours) && hours > 0 ? `${title}, ${hours} hours a week` : title,
      line: `${at} · ${posted}`,
      url: link(`${rolesPath}&c=${encodeURIComponent(T.pubId(e.companyId))}`),
      open: !locked,
    };
  });
  let map: Parameters<typeof weeklyMail>[0]["map"] = null;
  await worldReady(seed, s, nowMs);
  const { counts: c, partial } = mapCountsNow(seed, s, m, nowMs);
  if (!partial && mapWeekWords(c)) map = { paths: c.paths, fractionals: c.fractionals, newPaths: Math.min(c.newWeek, c.paths), newFr: Math.min(c.newFr, c.fractionals) };
  // The map isn't finished and there is no role to write about: not "nothing new" yet.
  if (partial && !fresh.length && !lists.get(m.id)?.length) throw new Error("the map isn't finished");
  const stopUrl = `${base}/api/table/unsubscribe?m=${encodeURIComponent(T.pubId(m.id))}&s=${schedSig(m.id, "weekly")}&r=weekly`;
  const mail = weeklyMail({ date: dateWords(nowMs, tz), fn: mine, n: fresh.length, roles, map, lists: lists.get(m.id) ?? [], rolesUrl: link(rolesPath), mapUrl: link("/?p=network&map=1"), stopUrl });
  return mail ? { mail, stopUrl } : null;
}

export async function makePod(seed: Seed, s: State, m: Member, base: string, tz: string, nowMs: number): Promise<Made | null> {
  if (!podsOn() || podded(s, m.id)) return null;
  const pod = (await homeNetwork(tokenOf(s, m), { cos: [], tz, nowMs }))?.pod;
  if (!pod) return null;
  const link = emailLinker(seed, s, m.id, base, nowMs);
  const stopUrl = `${base}/api/table/unsubscribe?m=${encodeURIComponent(T.pubId(m.id))}&s=${schedSig(m.id, "podpicks")}&r=podpicks`;
  return { mail: podPickMail({ who: pod.who, line: pod.line, url: link("/"), stopUrl }), stopUrl };
}

/* ---------- the look ---------- */

/** Nothing to say at the last look, for this member and slot: asked again an hour on. */
const empty = new Map<string, number>();
let running = false;
const breathe = () => new Promise<void>((r) => setImmediate(r));

/** Every scheduled email due now, in each member's own time zone. Nothing unless RN_EMAIL_CADENCE=1. Returns how many went. */
export async function scheduledEmails(base: string, nowMs = Date.now()): Promise<number> {
  if (!cadenceOn() || !base || !emailEnabled() || running) return 0;
  running = true;
  let sent = 0;
  try {
    const [seed, s0] = await Promise.all([loadSeed(), loadState()]);
    const idx = T.memberIndex(seed, s0);
    let lists: Lists | null = null;
    for (const m of idx.all) {
      if (!T.signedIn(s0, idx, m.id)) continue;
      const tz = tzOf(s0, m.id);
      const every = everyOf(s0, m.id) ?? "weekly";
      for (const kind of SCHED_KINDS) {
        const slot = slotAt(kind, nowMs, tz, every);
        if (!slot) continue;
        const memo = `${m.id}|${kind}|${slot}`;
        const at = empty.get(memo);
        if (at !== undefined && nowMs >= at && nowMs - at < HOUR) continue;
        try {
          if (kind === "weekly") lists ??= await listsNow(base, nowMs);
          const how = await one(m.id, kind, slot, tz, base, nowMs, lists ?? new Map());
          if (how === "sent") sent++;
          if (how === "nothing") empty.set(memo, nowMs);
          if (empty.size > 20_000) empty.clear();
        } catch (e) {
          console.error(`scheduled email (${kind}) failed for one member`, e instanceof Error ? e.name : "error");
        }
        await breathe();
      }
    }
    if (sent) console.log(`scheduled emails: ${sent} sent`);
    return sent;
  } finally {
    running = false;
  }
}

/** Not marked yet, or refused by the mailer an hour ago or more. */
const freeOf = (d: Pick<State, "grow">, id: string, kind: SchedKind, slot: string, nowMs: number) => {
  const x = schedOf(d.grow, id).find((y) => y.k === kind && y.slot === slot);
  return !x || (x.s === "again" && nowMs - Date.parse(x.at) >= HOUR);
};
/** The old daily or weekly run already wrote to them for this one (the changeover). */
export function hadOld(s: State, id: string, kind: SchedKind, nowMs: number, tz: string): boolean {
  const last = Date.parse((kind === "crystal" ? s.radar?.members?.[id]?.lastMailAt : kind === "weekly" ? s.digest.members[id] : undefined) ?? "");
  if (!Number.isFinite(last) || last > nowMs) return false;
  return kind === "crystal" ? last >= Math.min(momentOf(localOf(nowMs, tz).date, 0, tz), nowMs - 12 * HOUR) : nowMs - last < 5 * DAY;
}
/** May this member get this one now: on, not had, its place under the cap in the order. Reads only. */
function mayGo(seed: Seed, s: State, id: string, kind: SchedKind, slot: string, tz: string, nowMs: number): "yes" | "had" | "off" | "cap" {
  const on = onFor(s, id);
  if (!on.has(kind)) return "off";
  if (kind === "toinvite" ? monthsOf(s.grow, id).some((x) => x.m === slot && x.s !== "again") : !freeOf(s, id, kind, slot, nowMs)) return "had";
  if (hadOld(s, id, kind, nowMs, tz)) return "had";
  const stop = gateOf(seed, s, id, CAP_OF[kind], nowMs);
  if (stop) return stop === "cap" ? "cap" : "off";
  const sent = (s.grow?.cap[id] ?? []).map((t) => Date.parse(t));
  const every = everyOf(s, id) ?? "weekly";
  return fits({ sent, nowMs, rank: rankOf(kind, localOf(nowMs, tz).dow), ahead: aheadOf(nowMs, tz, on, every), alert: alertDue(s, id, nowMs) }) ? "yes" : "cap";
}

/** Made with the member's own Google only once they said yes, else from Merlin without it (own.ts). */
async function make(seed: Seed, s: State, m: Member, kind: SchedKind, tz: string, base: string, nowMs: number, lists: Lists): Promise<Made | null> {
  const o = await ownRead(seed, s, m, nowMs);
  // Which companies a saved list counts can rest on who they know, so its numbers are read again too.
  const made = await o.in(async () => makeFrom(seed, o.s, m, kind, tz, base, nowMs, kind === "weekly" && o.s !== s && lists.has(m.id) ? await listsNow(base, nowMs, m.id) : lists));
  return made && o.google ? { ...made, google: true } : made;
}
async function makeFrom(seed: Seed, s: State, m: Member, kind: SchedKind, tz: string, base: string, nowMs: number, lists: Lists): Promise<Made | null> {
  await warmCrystal(seed, s, m, nowMs);
  if (kind === "crystal") return makeCrystal(seed, s, m, base, tz, everyOf(s, m.id) ?? "weekly", nowMs);
  if (kind === "weekly") return makeWeekly(seed, s, m, base, tz, nowMs, lists);
  if (kind === "podpicks") return makePod(seed, s, m, base, tz, nowMs);
  const plan = await planFor(seed, s, m, nowMs);
  return plan.list.length ? mailFor(seed, s, m, plan, base, nowMs, false) : null;
}

async function one(id: string, kind: SchedKind, slot: string, tz: string, base: string, nowMs: number, lists: Lists): Promise<"sent" | "not" | "nothing"> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = T.memberIndex(seed, s).byId.get(id);
  if (!m || mayGo(seed, s, id, kind, slot, tz, nowMs) !== "yes") return "not";
  if (kind === "toinvite") return (await sendOne(id, slot, base, nowMs)) ? "sent" : "nothing";
  const made = await make(seed, s, m, kind, tz, base, nowMs, lists);
  if (!made) return "nothing";
  // The very picks the last Crystal Ball email showed: nothing new to say on an extra morning. A Monday always goes.
  if (kind === "crystal" && localOf(nowMs, tz).dow !== 1 && schedOf(s.grow, id).filter((x) => x.k === "crystal" && x.s === "sent").pop()?.sig === made.sig) return "nothing";
  const ok = await sendOnce({
    id,
    kind: CAP_OF[kind],
    what: `sched-${kind}`,
    slot,
    mail: made.mail,
    stopUrl: made.stopUrl,
    nowMs,
    free: (d) => freeOf(d, id, kind, slot, nowMs) && !hadOld(d, id, kind, nowMs, tz),
    mark: (d, at) => {
      const all = (growOf(d).sched ??= {});
      all[id] = [...(all[id] ?? []).filter((x) => !(x.k === kind && x.slot === slot)), { k: kind, slot, at, s: "going" as const, ...(made.sig ? { sig: made.sig } : {}) }].slice(-SCHED_KEEP);
    },
    settle: (d, at, how) => {
      const all = d.grow?.sched?.[id];
      const x = all?.find((y) => y.k === kind && y.slot === slot && y.at === at);
      if (!all || !x) return;
      if (how === "gone") return void all.splice(all.indexOf(x), 1);
      x.s = how;
      if (how === "sent") noted(d, id, kind, at, made.mail.subject, nowMs, made.picks);
    },
    ...(made.google ? { still: (sd: Seed, d: State) => mayNameGoogle(sd, d, id) } : {}),
  });
  return ok ? "sent" : "not";
}

/** What went, where the rest of Merlin looks: the old runs' own marks, the bell and Settings' "last sent". */
function noted(d: State, id: string, kind: SchedKind, at: string, subject: string, nowMs: number, picks?: string[]) {
  if (kind === "crystal") {
    const r = (d.radar ??= { lastRunAt: null, lastRunDay: null, members: {}, stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 } });
    Object.assign((r.members[id] ??= { sent: {} }), { lastMailAt: at, lastMailDay: localDay(Date.parse(at), zoneOf(d, id)), ...(freeSlackOn() && picks ? { mailed: { at, c: picks } } : {}) });
    r.stats.emails++;
    pushInbox(d, id, [{ id: `radar:mail:${at.slice(0, 10)}`, at, kind: "radar", line: subject, sub: "Crystal Ball", href: "/?p=radar", alert: "radar" }]);
  }
  if (kind === "weekly") {
    d.digest.members[id] = at;
    d.digest.sent++;
    d.digest.lastSentAt = at;
    pushInbox(d, id, [{ id: `digest:${at.slice(0, 10)}`, at, kind: "roles", line: subject, sub: "The weekly email", href: "/?v=hiring", alert: "digest" }]);
  }
  const alert = kind === "crystal" ? "radar" : kind === "weekly" ? "digest" : kind;
  logAlert(d, id, [{ at, alert, kind: alert, channel: "email", count: 1 }], nowMs);
}

/* ---------- "Stop this email" ---------- */

const schedSig = (id: string, kind: "weekly" | "podpicks") => createHmac("sha256", T.ID_KEY).update(`unsubscribe-${kind}:${id}`).digest("base64url").slice(0, 22);
async function stopWho(m: unknown, sig: unknown, kind: "weekly" | "podpicks"): Promise<string | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const member = T.memberIndex(seed, s).all.find((x) => T.pubId(x.id) === String(m ?? ""));
  if (!member) return null;
  const want = Buffer.from(schedSig(member.id, kind));
  const got = Buffer.from(String(sig ?? ""));
  return want.length === got.length && timingSafeEqual(want, got) ? member.id : null;
}
/** The link in the email is a real one. Changes nothing (a mail scanner opens every link). */
export const schedStopValid = async (m: unknown, sig: unknown, kind: "weekly" | "podpicks") => !!(await stopWho(m, sig, kind));
/** One tap: that email is off for the member, and nothing else. */
export async function schedStop(m: unknown, sig: unknown, kind: "weekly" | "podpicks"): Promise<boolean> {
  const id = await stopWho(m, sig, kind);
  if (!id) return false;
  await T.mutate((d) => void (d.profiles[id] = { ...(d.profiles[id] ?? {}), ...(kind === "weekly" ? { digestOff: true } : { podPicksOff: true }) }));
  return true;
}

/* ---------- the admin's tests and the dry run ---------- */

export const NOT_ADMIN_SCHED = "Only an admin can do that.";
async function adminOf(token: string | null) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me || !isAdmin(me)) throw new ActionError(NOT_ADMIN_SCHED);
  return { seed, s, me };
}
const NOTHING: Record<SchedKind, string> = {
  crystal: "Crystal Ball has no company for you to target now, so there is no email to send you.",
  weekly: "No role in your function opened this week and nothing is new on your map, so there is no email to send you.",
  podpicks: "Nobody you know would make a pod with you now (or you have been in one), so there is no email to send you.",
  toinvite: "No fractional in your own contacts can be invited now, so there is no email to send you.",
};
/** "Send me this", for any of the four: the admin's own, from their own data, to their own proven address only. It marks and counts nothing, and works while the switch is off. */
export async function sendSchedTest(token: string | null, kind: SchedKind, origin?: string, nowMs = Date.now()): Promise<{ message: string }> {
  const { seed, s, me } = await adminOf(token);
  if (!SCHED_KINDS.includes(kind)) throw new ActionError("That didn't go through. Refresh the page and try again.");
  if (!emailEnabled()) throw new ActionError("Merlin can't send email right now. Email isn't set up on this server.");
  if (!provenAddress(seed, s, me.id)) throw new ActionError("Your address isn't proven yet. Sign in once with the link Merlin emails you, then try again.");
  const base = (publicBase() || origin || "").replace(/\/+$/, "");
  if (!base) throw new ActionError("Set RN_PUBLIC_URL first, so the email's button has somewhere to go.");
  const made = await make(seed, s, me, kind, tzOf(s, me.id), base, nowMs, kind === "weekly" ? await listsNow(base, nowMs) : new Map());
  if (!made) throw new ActionError(NOTHING[kind]);
  if (!(await sendEmail(me.email, made.mail.subject, made.mail.text, made.mail.html, { unsubscribeUrl: made.stopUrl }))) throw new ActionError("That didn't go out. Try again in a minute.");
  return { message: "Sent to your own email." };
}

export interface SchedDry {
  /** The next 28 days with an email on them: members who would get each, and members the 3-in-7-days cap would stop. */
  days: { day: string; crystal: number; weekly: number; podpicks: number; toinvite: number; capped: number }[];
  /** Members in all who would get each at least once, and who would meet the cap at least once. */
  members: Record<SchedKind | "capped", number>;
  looked: number;
  /** Members with an email that couldn't be made just now, left out of that email's count. */
  unread: number;
}
/**
 * The next 4 weeks as counts, from what is true today: each member's switches, time zone and emails already sent, and
 * whether each email would have something to say if it went now. Nothing is sent, marked or named.
 */
export async function schedDry(token: string | null, nowMs = Date.now()): Promise<SchedDry> {
  const { seed, s } = await adminOf(token);
  const idx = T.memberIndex(seed, s);
  const base = publicBase() || "https://merlin.example.com";
  const lists = await listsNow(base, nowMs);
  const days = new Map<string, SchedDry["days"][number]>();
  const members: SchedDry["members"] = { crystal: 0, weekly: 0, podpicks: 0, toinvite: 0, capped: 0 };
  let looked = 0;
  let unread = 0;
  for (const m of idx.all) {
    if (!T.signedIn(s, idx, m.id)) continue;
    const on = onFor(s, m.id);
    for (const k of [...on]) if (((g) => g && g !== "cap")(gateOf(seed, s, m.id, CAP_OF[k], nowMs))) on.delete(k);
    if (!on.size) continue;
    looked++;
    const tz = tzOf(s, m.id);
    const every = everyOf(s, m.id) ?? "weekly";
    const says = new Set<SchedKind>();
    let missed = false;
    for (const k of on) {
      const made = await make(seed, s, m, k, tz, base, nowMs, lists).catch(() => ((missed = true), null));
      if (made) says.add(k);
    }
    if (missed) unread++;
    const sent = (s.grow?.cap[m.id] ?? []).map((t) => Date.parse(t));
    const alert = alertDue(s, m.id, nowMs);
    const done = new Set<string>([...schedOf(s.grow, m.id).map((x) => `${x.k}|${x.slot}`), ...monthsOf(s.grow, m.id).map((x) => `toinvite|${x.m}`)]);
    const got = new Set<SchedKind | "capped">();
    for (const a of aheadOf(nowMs, tz, on, every, 28)) {
      if (!says.has(a.kind) || done.has(`${a.kind}|${a.slot}`) || a.at - nowMs > 28 * DAY) continue;
      const day = localOf(a.at, tz).date;
      const row = days.get(day) ?? days.set(day, { day, crystal: 0, weekly: 0, podpicks: 0, toinvite: 0, capped: 0 }).get(day)!;
      if (fits({ sent, nowMs: a.at, rank: a.rank, ahead: aheadOf(a.at, tz, on, every), alert })) {
        sent.push(a.at);
        done.add(`${a.kind}|${a.slot}`);
        got.add(a.kind);
        row[a.kind]++;
      } else {
        got.add("capped");
        row.capped++;
      }
    }
    for (const k of got) members[k]++;
    await breathe();
  }
  return { days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)), members, looked, unread };
}
