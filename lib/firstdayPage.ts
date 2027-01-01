/**
 * The first day's two pages (lib/firstday.ts, RN_FIRSTDAY): GET /api/table?firstday=step, set-up's "Unlock company", and
 * ?firstday=home, the first Home. Every word is read from what this member may see: a locked company goes out described and
 * never named, someone in California or who asked to be left out is on no record, and a rate shows only with enough people behind it.
 *
 * The companies are the ones today's Home would lead with (lib/movesView.ts). Someone on file who decides comes first, since
 * the first one is worked out in full. They are kept on the member's profile, so the step and the first Home show the same ones.
 */
import { knownOf } from "./knownThere";
import { slackAppConfigured } from "./notify/slackApp";
import { movesFor } from "./movesView";
import { pipelineViewFor } from "./pipelineActions";
import { factOf } from "./company/record";
import { bestBuyer, buildMove, linkedInPeopleSearch, moveFacts } from "./moves";
import { companyStory, roleWords } from "./outreachStory";
import { draftNote, type NoteFacts } from "./moveNote";
import { calledDecider } from "./decidesTitle";
import { crystalFits, icpIsBlank } from "./idealClient";
import { companyFacts, isHireRaw } from "./radar/signals";
import { runSliced } from "./radar/steps";
import { companyRecords } from "./company/records";
import { homeNote } from "./homeNote";
import { wayInOf } from "./paths/ways";
import { personDraftsOf } from "./personDrafts";
import { STEP_EVERY, type Steps } from "./stepping";
import { benchmarksFor, firstdayFor, home4For, loadSeed, loadState, memberByToken, tableInternals as T, viewPatch, voiceOf, zoneOf, type Seed, type State } from "./table";
import { FACT_ASKS, FIRST_FACTS, FIRST_PICKS, STEP_PICKS, stepOpen, type Firstday } from "./firstday";
import { COMPANY_PRICE, fieldDef } from "./tableFields";
import { fillsFor, standsOf, type Stand } from "./todayLadder";
import { dayAt, localDay, realZone } from "./localDay";
import { shortDay } from "./pipeline";
import { isLeaderHire } from "@/app/post/model";
import { sizeWords } from "@/app/onboard/chipWords";
import type { Cell, CompanyRec, Icp, Me, PersonRec } from "./tableTypes";
import type { RadarRow } from "./radar/types";
import type { FirstdayAsk, FirstdayCo, FirstdayHome, FirstdayLead, FirstdayPick, FirstdayStep, FirstdayWho } from "./firstdayTypes";

/** How many companies are looked at to find the five. */
const LOOK = 12;
const v = (c: Cell | undefined): string | null => (c?.s === "value" && c.v ? c.v : null);
const fnOf = (me: Pick<Me, "function">): string | null => (me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null);

interface Ctx {
  token: string;
  id: string;
  seed: Seed;
  s: State;
  nowMs: number;
  tz: string;
}
async function ctxOf(token: string | null, zone: string | null, nowMs: number): Promise<{ x: Ctx; f: Firstday } | null> {
  if (!token) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  const f = m && s.profiles[m.id]?.firstday;
  if (!m || !f || !firstdayFor(seed, s, m)) return null;
  return { x: { token, id: m.id, seed, s, nowMs, tz: realZone(zone) ?? zoneOf(s, m.id) }, f };
}

/** The five, kept from the first time they are asked for. Internal ids, and the news row of each one that has one. */
async function picksOf(x: Ctx, f: Firstday): Promise<{ ids: string[]; rows: Map<string, RadarRow> }> {
  const mv = await movesFor(x.token, { nowMs: x.nowMs, tz: x.tz, pool: LOOK });
  const rows = new Map((mv?.rows ?? []).map((r) => [r.id, r] as const));
  const g = T.graph(x.seed, x.s);
  if (f.picks?.length) return { ids: f.picks.filter((id) => g.companies.has(id)), rows };
  if (!mv) return { ids: [], rows };
  const fn = fnOf(mv.me);
  const free = mv.me.crystal === "one" ? mv.me.freeMove ?? null : null;
  const recs = new Map(mv.recs.map((c) => [c.id, c] as const));
  const news = (mv.pool ?? []).map((p) => p.wire.id).filter((id) => id !== free);
  // Then the companies that fill today's Home (lib/todayLadder.ts): enough to find one where someone decides.
  const { fills } = await fillsFor(x.token, { me: mv.me, tz: x.tz, today: localDay(x.nowMs, x.tz), nowMs: x.nowMs, shown: news, added: new Set(), most: LOOK });
  for (const f of fills) recs.set(f.id, f.rec);
  // Today's free company is theirs to open free, so it is never the one they pay for: last, when there is no other.
  const line = [...news, ...fills.map((f) => f.id).filter((id) => id !== free)];
  const all = [...line, ...(free && line.length < FIRST_PICKS ? [free] : [])].flatMap((id) => ((n) => (n ? [n] : []))(T.companyOf(g, id)));
  const names = new Map(all.map((id) => [id, recs.get(T.pubId(id))] as const));
  const decided = new Set<string>();
  for (const p of g.contacts.values()) {
    const co = p.companyId ?? g.engagements.get(p.engagementId ?? "")?.companyId;
    const c = co ? names.get(co) : undefined;
    if (!co || !c || decided.has(co) || !T.live(p, x.s, "name")) continue;
    if (calledDecider(T.live(p, x.s, "title"), fn, g.companies.get(co)?.name ?? null, v(c.cells.employees))) decided.add(co);
  }
  const lead = all.find((id) => decided.has(id) && T.pubId(id) !== free) ?? all[0];
  const ids = [...(lead ? [lead] : []), ...all.filter((id) => id !== lead)].slice(0, FIRST_PICKS);
  return { ids, rows };
}
/** Kept, and in the trial opened as the member's own tap would open them: part of the day's free opens, no credits. */
async function keep(x: Ctx, ids: string[], open: boolean): Promise<void> {
  const f = x.s.profiles[x.id]?.firstday;
  const todo = open ? T.firstdayToOpen(x.s, x.id, ids, x.nowMs) : [];
  if ((f?.picks?.length || !ids.length) && !todo.length) return;
  await T.mutate((d) => {
    const p = d.profiles[x.id]?.firstday;
    if (!p) return;
    if (!p.picks?.length) p.picks = ids;
    if (open) for (const id of T.firstdayToOpen(d, x.id, ids, x.nowMs)) T.firstdayOpen(d, x.id, id, x.nowMs);
  });
}

/**
 * The new Home (RN_HOME4): the first note is the one its button opens, and the one Home shows tomorrow (lib/homeNote.ts): the same
 * person, the same words. Null where that has no note to read: the first day's own stays.
 */
async function sameNote(x: Ctx, me: Me, c: CompanyRec, name: string | null): Promise<{ who: FirstdayWho; note: { subject: string; body: string } } | null> {
  const m = memberByToken(x.seed, x.token, x.s);
  const co = T.companyOf(T.graph(x.seed, x.s), c.id);
  if (!m || !co || c.hidden || !home4For(x.seed, x.s, m)) return null;
  if (name) await keepTo(x, c.id, name);
  const way = (await companyRecords(x.token, [c.id], { tz: x.tz, nowMs: x.nowMs })).get(c.id)?.wayIn ?? null;
  const s = await loadState();
  const n = await homeNote({ entry: "", rec: c, way, me, token: x.token, nowMs: x.nowMs, kept: personDraftsOf(s.personDrafts, x.id), routes: () => wayInOf(x.seed, s, m, co, x.nowMs).routes }).catch((e) => (console.error("first note", e), null));
  if (!n) return null;
  if (n.to !== name) await keepTo(x, c.id, n.to);
  return { who: namedOf(c, n.to) ?? { name: n.to, title: n.role }, note: { subject: n.subject, body: n.body } };
}
/** The new Home names the same person there until the note is sent or put away. */
async function keepTo(x: Ctx, pub: string, name: string): Promise<void> {
  const co = T.companyOf(T.graph(x.seed, x.s), pub);
  const had = x.s.profiles[x.id]?.firstday?.to;
  const m = memberByToken(x.seed, x.token, x.s);
  if (!co || !home4For(x.seed, x.s, m) || (had?.co === co && had.name === name)) return;
  await T.mutate((d) => ((f) => void (f && !f.used && (f.to = { co, name })))(d.profiles[x.id]?.firstday));
}

const factsLine = (c: CompanyRec) => {
  const emp = v(c.cells.employees);
  return [v(c.cells.industry), emp && `${sizeWords(emp)} people`, c.region ?? c.country ?? null].filter(Boolean).join(" · ") || moveFacts(c);
};
const rowOf = (rows: Map<string, RadarRow>, id: string): RadarRow => rows.get(id) ?? { id, kinds: [], lines: [] };
function coOf(c: CompanyRec, row: RadarRow, me: Me, stands: Map<string, Stand>, tz: string): FirstdayCo {
  // A name the member's plan does not open stays here, in the lines too.
  const name = c.hidden ? null : c.name;
  const open = buildMove(c, row, undefined, me).open;
  const stand = stands.get(c.id);
  // The news first. A quiet company says why it was picked.
  return { id: c.id, name, head: open || row.kinds.length || !stand ? factOf(name, c, row, open, me.function ?? null) : stand.head, facts: factsLine(c), ...(open?.posted && open.since ? { when: `Posted ${shortDay(dayAt(open.since, tz))}` } : {}) };
}
const whoOf = (c: CompanyRec, fn: string | null): FirstdayWho | undefined => (c.hidden ? undefined : asWho(bestBuyer(c, fn)?.p));
/** The person of that name, while they are on file there. */
const namedOf = (c: CompanyRec, name: string): FirstdayWho | undefined => (c.hidden ? undefined : asWho([...c.people, ...c.engagements.flatMap((e) => e.people)].find((p) => v(p.cells.name) === name)));
function asWho(p: PersonRec | undefined): FirstdayWho | undefined {
  const name = p && v(p.cells.name);
  if (!p || !name) return undefined;
  const at = v(p.cells.linkedin);
  return { name, title: v(p.cells.title), ...(at && /^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(at) ? { linkedin: at } : {}) };
}

/* ---------- the step ---------- */

export async function firstdayStep(token: string | null, zone: string | null = null, nowMs = Date.now()): Promise<FirstdayStep | null> {
  const at = await ctxOf(token, zone, nowMs);
  if (!at) return null;
  const { x, f } = at;
  const skip = (credits = 0): FirstdayStep => ({ skip: true, picks: [], price: COMPANY_PRICE, credits, asks: [], earned: 0, trial: false });
  if (!stepOpen(f, nowMs)) return skip();
  const { ids, rows } = await picksOf(x, f);
  if (!f.picks?.length) await keep(x, ids, false);
  const mine = f.company && !ids.includes(f.company) ? [f.company, ...ids] : ids;
  const patch = await viewPatch(x.token, mine.map(T.pubId), { max: mine.length });
  if (!patch) return null;
  const me = patch.me;
  const recs = new Map((patch.companies ?? []).map((c) => [c.id, c] as const));
  const theirs = x.s.ledger.filter((l) => l.memberId === x.id && l.at >= f.at);
  const op = f.company ? recs.get(T.pubId(f.company)) : undefined;
  const paid = f.company ? theirs.find((l) => l.reason === "unlock" && l.ref === `${f.company}.identity`) : undefined;
  const opened = op && !op.hidden && paid ? op : undefined;
  const free = T.freeMoveOf(x.s, x.id, nowMs);
  const picks = mine.map((id) => recs.get(T.pubId(id))).filter((c): c is CompanyRec => !!c?.hidden && c.id !== free && !c.empty);
  if (!opened && (!picks.length || me.credits < COMPANY_PRICE || T.accessFor(x.s, x.id, nowMs) !== "credits" || T.freeCompaniesLeft(x.s, x.id, nowMs) > 0)) return skip(me.credits);
  const stands = await standsOf(x.token, me, patch.companies ?? [], nowMs);
  const fn = fnOf(me);
  const refs = new Set(f.earned ?? []);
  const { asks, clients } = opened ? asksFor(x, f) : { asks: [], clients: 0 };
  const role = opened && buildMove(opened, rowOf(rows, opened.id), undefined, me).open?.title;
  const who = opened && whoOf(opened, fn);
  return {
    picks: picks.slice(0, STEP_PICKS).map((c) => coOf(c, rowOf(rows, c.id), me, stands, x.tz)),
    price: COMPANY_PRICE,
    credits: me.credits,
    ...(opened ? { opened: { ...coOf(opened, rowOf(rows, opened.id), me, stands, x.tz), ...(who ? { who } : {}), ...(role ? { role: roleWords(role) ?? role } : {}), spent: -paid!.delta } } : {}),
    asks,
    earned: theirs.filter((l) => refs.has(l.ref) && (l.reason === "fill" || l.reason === "reversal")).reduce((n, l) => n + l.delta, 0),
    ...(opened && !clients && refs.size < FIRST_FACTS ? { addClient: true as const } : {}),
    ...(icpIsBlank(me.icp ?? null) ? { plain: true as const } : {}),
    trial: T.trialWaits(x.s, x.id, nowMs),
  };
}

/** What Merlin doesn't hold yet about the member's own clients, newest client first: what is left of the three. */
function asksFor(x: Ctx, f: Firstday): { asks: FirstdayAsk[]; clients: number } {
  const g = T.graph(x.seed, x.s);
  const me = memberByToken(x.seed, x.token, x.s)!;
  const seats = [...g.engagements.values()].filter((e) => T.ownsSeat(x.seed, x.s, me, e) && T.live(e, x.s, "status") !== "Open role");
  const start = (id: string) => ((e) => (e ? (T.live(e, x.s, "end") && T.live(e, x.s, "end") !== "Ongoing" ? "0" : "1") + (T.live(e, x.s, "start") ?? "") : ""))(g.engagements.get(id));
  seats.sort((a, b) => start(b.id).localeCompare(start(a.id)));
  const left = Math.max(0, FIRST_FACTS - (f.earned?.length ?? 0));
  const asks: FirstdayAsk[] = [];
  const seen = new Set<string>();
  let clients = 0;
  for (const e of seats) {
    const co = g.companies.get(e.companyId);
    // A client picked by its description stays locked for them until someone checks the seat: nothing is asked by name.
    if (!co || seen.has(co.id) || T.lockedTo(x.seed, x.s, me, co.id)) continue;
    seen.add(co.id);
    clients++;
    for (const q of FACT_ASKS) {
      if (asks.length >= left) break;
      const node = q.entity === "company" ? co : e;
      const options = fieldDef(q.entity, q.field)?.options;
      if (!options || T.valueOf(node, x.s, q.field) || f.earned?.includes(`${node.id}.${q.field}`)) continue;
      asks.push({ ...q, id: T.pubId(node.id), options: [...options], co: { id: T.pubId(co.id), name: co.name } });
    }
    if (asks.length >= left) break;
  }
  return { asks, clients };
}

/* ---------- the first Home ---------- */

/** `session`: the guided session's screens read it too, and go on once the first card was used. */
export async function firstdayHome(token: string | null, zone: string | null = null, nowMs = Date.now(), session = false): Promise<FirstdayHome | null> {
  const at = await ctxOf(token, zone, nowMs);
  if (!at || !at.f.done || (at.f.used && !session)) return null;
  const { x, f } = at;
  const { ids: five, rows } = await picksOf(x, f);
  // The one they opened leads.
  const ids = f.company && T.graph(x.seed, x.s).companies.has(f.company) ? [f.company, ...five.filter((id) => id !== f.company)].slice(0, FIRST_PICKS) : five;
  await keep(x, five, true);
  const [patch, pipe, voice] = await Promise.all([viewPatch(x.token, ids.map(T.pubId), { max: ids.length }), pipelineViewFor(x.token, nowMs), voiceOf(x.id)]);
  // No company at all: today's Home, which says how to find some.
  if (!patch?.companies?.length) return null;
  const me = patch.me;
  const stands = await standsOf(x.token, me, patch.companies, nowMs);
  const gift = me.crystal === "one" ? me.freeMove ?? null : null;
  const fn = fnOf(me);
  const recs = new Map((patch.companies ?? []).map((c) => [c.id, c] as const));
  const cos = ids.map((id) => recs.get(T.pubId(id))).filter((c): c is CompanyRec => !!c);
  // Free, with none opened: today's free company or one that is open leads, never a locked one worked out for nobody.
  // The new Home: the company whose note they have, for as long as it waits.
  const lead = cos.find((c) => !c.hidden && c.id === (f.to && T.pubId(f.to.co))) ?? cos.find((c) => !c.hidden) ?? cos[0] ?? null;
  const deals = new Map((pipe?.entries ?? []).map((e) => [e.company, e] as const));
  // Nobody on file there: someone the member knows, once Google or their file is in.
  const mem = memberByToken(x.seed, x.token, x.s)!;
  const know = cos.some((c) => !c.hidden && !whoOf(c, fn)) ? await knownOf(x.seed, x.s, mem, nowMs) : null;
  const knownAt = (c: CompanyRec): FirstdayWho | undefined => {
    const id = !c.hidden && know ? T.companyOf(T.graph(x.seed, x.s), c.id) : null;
    const k = id ? know!.at(id) : null;
    return k ? { name: k.who, title: k.title, known: k.how } : undefined;
  };
  const card = (c: CompanyRec): FirstdayPick => {
    const who = (f.to && c.id === T.pubId(f.to.co) ? namedOf(c, f.to.name) : undefined) ?? whoOf(c, fn) ?? knownAt(c);
    const deal = deals.get(c.id);
    return { ...coOf(c, rowOf(rows, c.id), me, stands, x.tz), ...(who ? { who } : {}), ...(c.hidden || who ? {} : { find: linkedInPeopleSearch(c.name, fn) }), ...(c.hidden && c.id === gift ? { free: true as const } : {}), ...(deal ? { deal: deal.id, ...(deal.stage !== "reach" || deal.intro?.askedAt ? { sent: true as const } : {}) } : {}) };
  };
  const base = lead ? card(lead) : null;
  const same = lead && base && !base.sent ? await sameNote(x, me, lead, base.who?.name ?? null) : null;
  const [counts, made] = await Promise.all([countsFor(x, me.icp ?? null, fn), lead && base ? leadOf(x, lead, rowOf(rows, lead.id), base, me, fn, voice) : null]);
  const out = made && same ? { ...made, who: made.who?.name === same.who.name ? made.who : same.who, note: same.note } : made;
  const slack = x.s.integrations?.members?.[x.id]?.slack;
  return {
    lead: out,
    more: cos.filter((c) => c !== lead).map(card),
    counts,
    fn,
    price: COMPANY_PRICE,
    credits: me.credits,
    slack: slack ? "on" : slackAppConfigured() ? "ask" : "off",
  };
}

const monthDay = (iso: string) => (iso.length >= 10 && iso.slice(8, 10) !== "01" ? shortDay(iso.slice(0, 10)) : new Date(`${iso.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }));
async function leadOf(x: Ctx, c: CompanyRec, row: RadarRow, base: FirstdayPick, me: Me, fn: string | null, voice: Awaited<ReturnType<typeof voiceOf>>): Promise<FirstdayLead> {
  if (c.hidden) return base;
  const role = buildMove(c, row, undefined, me).open;
  const story = companyStory(c, row.kinds.length ? row : null, fn, x.nowMs, { proof: me.proof ?? null });
  const facts: NoteFacts = {
    kind: !base.who && role ? "roleCold" : "buyer",
    company: c.name,
    to: base.who ? { name: base.who.name, email: null, from: null } : null,
    since: null,
    saw: null,
    me: { first: me.name.split(/\s+/)[0], name: me.name, as: fn ? `a fractional ${fn} leader` : "a fractional leader", fn, clients: null },
    seat: null,
    role: role?.title ?? null,
    link: null,
    story: { company: story, proof: me.proof ?? null, tie: null },
  };
  const n = draftNote(facts, voice);
  const free = T.freeNow(x.s, x.id, x.nowMs);
  // One figure for the function, from everyone but them: the middle of it, with the middle half where enough people are behind that.
  const m = fn && !free ? (await benchmarksFor(x.id)).rows.find((r) => r.function === fn && r.revenue === "All")?.monthly : undefined;
  const sig = (row.sigs ?? []).find((g) => g.at && g.line);
  const when = sig?.at && Date.parse(sig.at) <= x.nowMs + 86_400_000 ? monthDay(sig.at) : null;
  const why = await whyOf(x, c, !!role && !!fn, me, fn);
  return {
    ...base,
    ...(free && fn ? { payPro: true as const } : m?.median ? { pay: { median: m.median, ...(m.p25 && m.p75 && m.p75 > m.p25 ? { p25: m.p25, p75: m.p75 } : {}) } } : {}),
    ...(sig && when && !role ? { changed: { what: sig.line.split(" · ")[0].replace(/\.$/, ""), when } } : {}),
    ...(why ? { why } : {}),
    // Someone they know gets their own words: the drafted note is for a decision maker they have never met.
    ...(!n.gate && n.body && !base.who?.known ? { note: { subject: n.subject, body: n.body } } : {}),
  };
}

/** The member's own client most like it, by what the two share on file. With none alike: the parts of their ideal client it meets. */
async function whyOf(x: Ctx, c: CompanyRec, needs: boolean, me: Me, fn: string | null): Promise<FirstdayLead["why"] | null> {
  const mine = (me.clients ?? []).map((k) => k.id).filter((id) => id !== c.id).slice(0, 20);
  const recs = mine.length ? ((await viewPatch(x.token, mine, { max: mine.length }))?.companies ?? []) : [];
  const ind = v(c.cells.industry);
  const emp = v(c.cells.employees);
  const same = (o: CompanyRec) => [ind && v(o.cells.industry) === ind ? ind : null, emp && v(o.cells.employees) === emp ? `${sizeWords(emp)} people` : null].filter((t): t is string => !!t);
  const best = recs.filter((o) => !o.hidden).map((o) => ({ o, t: same(o) })).sort((a, b) => b.t.length - a.t.length)[0];
  const also = needs ? [`Hiring for ${fn}`] : [];
  if (best?.t.length) return { client: best.o.name, clientId: best.o.id, ticks: [...best.t, ...also] };
  const icp: Icp | null = me.icp ?? null;
  const ticks = [ind && icp?.industries?.includes(ind) ? ind : null, emp && icp?.employees?.includes(emp) ? `${sizeWords(emp)} people` : null, c.country && icp?.countries?.includes(c.country) ? c.country : null].filter((t): t is string => !!t);
  if (ticks.length || also.length) return { client: null, ...(ticks.length ? { fits: true as const } : {}), ticks: [...ticks, ...also] };
  const hired = [...new Set(c.engagements.filter((e) => isLeaderHire(e) && !e.yours).flatMap((e) => ((f) => (f && f !== "Other" ? [f] : []))(v(e.cells.function))))].slice(0, 3);
  return hired.length ? { client: null, ticks: hired } : null;
}

/* ---------- the three counts ---------- */

const kept = new Map<string, { at: number; key: string; v: FirstdayHome["counts"] }>();
const COUNT_MS = 10 * 60_000;
function* countSteps(seed: Seed, s: State, icp: Icp, fn: string | null): Steps<FirstdayHome["counts"]> {
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const fits = new Set<string>();
  let n = 0;
  for (const c of g.companies.values()) {
    if ((++n & STEP_EVERY) === 0) yield;
    if (T.isFirmNode(c, s)) continue;
    const f = companyFacts(g, s, c.id);
    if (f && crystalFits(icp, f.fit ?? {})) fits.add(c.id);
  }
  let roles = 0;
  const people = new Set<string>();
  for (const e of g.engagements.values()) {
    if ((++n & STEP_EVERY) === 0) yield;
    if (!fits.has(e.companyId)) continue;
    if (T.hiringRole(g, e, s, tracks)) roles += !fn || T.fnOf(e, s) === fn ? 1 : 0;
    else if (isHireRaw(e, s, tracks)) ((w) => w && people.add(w.toLowerCase().replace(/\s+/g, " ").trim()))(T.live(e, s, "operator"));
  }
  return { ...(fits.size ? { fit: fits.size } : {}), ...(roles ? { roles } : {}), ...(people.size ? { people: people.size } : {}) };
}
/** Counted for this member's ideal client alone. With none on file there is nothing to count: never how much Merlin holds. */
async function countsFor(x: Ctx, icp: Icp | null, fn: string | null): Promise<FirstdayHome["counts"]> {
  if (!icp || icpIsBlank(icp)) return {};
  const key = JSON.stringify([icp, fn]);
  const had = kept.get(x.id);
  if (had && had.key === key && x.nowMs - had.at < COUNT_MS) return had.v;
  const out = await runSliced(countSteps(x.seed, x.s, icp, fn), "firstday.counts");
  if (kept.size > 200) kept.clear();
  kept.set(x.id, { at: x.nowMs, key, v: out });
  return out;
}
