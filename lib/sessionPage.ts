/**
 * What the guided first session shows (lib/session.ts, RN_SESSION): GET /api/table?session=1, and ?session=people for the one part
 * that changes while Google is read. For the signed-in member alone, from what they may see: a locked company goes out by its
 * industry and is never named, and nobody is said to be at one. People come from the member's own sources, fractionals from seats on file.
 */
import { firstdayHome } from "./firstdayPage";
import { knownInvite } from "./grow";
import { googleConfigured, googleVerified } from "./google/config";
import { networkOn } from "./google/types";
import { syncStage } from "./google";
import { foundFor, foundReady, hasSources, knowsBy } from "./paths";
import { pathsOn } from "./paths/place";
import { slackAppConfigured } from "./notify/slackApp";
import { roleWords } from "./outreachStory";
import { loadSeed, loadState, memberByToken, sessionFor, tableInternals as T, viewPatch, type Member, type Seed, type State } from "./table";
import { REFERRAL_BONUS } from "./tableFields";
import { FILE_WAIT_MS } from "./session";
import type { Cell, CompanyRec } from "./tableTypes";
import type { WelcomePick } from "./notify/welcome";
import type { SessionCo, SessionKnown, SessionPast, SessionPeople, SessionView } from "./sessionTypes";

/** Rows on the result, and companies on its map. */
const ROWS = 5;
/** Their own clients looked at for a fractional who worked there too. */
const CLIENTS = 20;
/** A first read that has not finished by then did not work. */
const READ_MS = 10 * 60_000;
const v = (c: Cell | undefined): string | null => (c?.s === "value" && c.v ? c.v : null);
const coOf = (c: CompanyRec): SessionCo => ({ id: c.id, name: c.hidden ? null : c.name, kind: v(c.cells.industry) });
const norm = (n: string) => n.toLowerCase().replace(/\s+/g, " ").trim();

interface Who {
  seed: Seed;
  s: State;
  m: Member;
}
async function whoOf(token: string | null): Promise<Who | null> {
  if (!token) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  return m && s.profiles[m.id]?.session && sessionFor(seed, s, m) ? { seed, s, m } : null;
}

export async function sessionView(token: string | null, zone: string | null = null, nowMs = Date.now()): Promise<SessionView | null> {
  if (!(await whoOf(token))) return null;
  // Its five, kept from set-up, and the first worked out in full. This also opens what the trial opens, so everything below is read after it.
  const home = await firstdayHome(token, zone, nowMs, true);
  if (!home) return null;
  const five = [...(home.lead ? [home.lead] : []), ...home.more];
  const w = (await whoOf(token))!;
  const recs = await recsOf(token, five.map((c) => c.id));
  const kind = new Map(recs.map((c) => [c.id, v(c.cells.industry)] as const));
  const [people, inv] = await Promise.all([peopleOf(w, token, recs, nowMs), knownInvite(token, nowMs, { limit: 1 }).catch(() => null)]);
  const mine = w.s.integrations?.members[w.m.id];
  const last = (w.s.grow?.invites ?? []).filter((x) => x.by === w.m.id).sort((a, b) => b.at.localeCompare(a.at))[0];
  const top = inv?.people[0];
  return {
    five: five.map((c) => ({ ...c, kind: kind.get(c.id) ?? null })),
    lead: home.lead,
    people,
    slack: { can: slackAppConfigured(), state: mine?.slack && !mine.slack.broken ? "on" : mine?.slackWaiting ? "confirm" : "ask", channel: mine?.slack?.channel ?? mine?.slackWaiting?.channel ?? null, posted: !!w.s.profiles[w.m.id]?.session?.alert },
    invite: top ? { id: top.id, name: top.name, line: top.line } : null,
    invited: last ? { first: last.name?.trim().split(/\s+/)[0] ?? null, sent: !!last.sent, joined: !!last.joined } : null,
    credits: Math.max(0, T.balance(w.s, w.m.id)),
    bonus: REFERRAL_BONUS,
  };
}

/** Their first company as Slack's first alert says it (lib/notify). Null for everyone not in the session. */
export async function sessionLead(token: string | null): Promise<WelcomePick | null> {
  if (!(await whoOf(token))) return null;
  const l = (await firstdayHome(token, null, Date.now(), true))?.lead;
  if (!l) return null;
  // The name stands above the line, so the line goes on without it.
  const why = l.name && l.head.startsWith(`${l.name} `) ? l.head.slice(l.name.length + 1).replace(/^is (?=\w+ing\b)/, "") : l.head;
  return { id: l.id, name: l.name, hidden: !l.name, facts: l.facts, signal: null, why };
}

/** The people stop alone: asked again every few seconds while Google is read. */
export async function sessionPeople(token: string | null, nowMs = Date.now()): Promise<SessionPeople | null> {
  const w = await whoOf(token);
  if (!w) return null;
  return peopleOf(w, token, await recsOf(token, (w.s.profiles[w.m.id]?.firstday?.picks ?? []).map(T.pubId)), nowMs);
}

const recsOf = async (token: string | null, ids: string[]): Promise<CompanyRec[]> => {
  if (!ids.length) return [];
  const by = new Map(((await viewPatch(token, ids, { max: ids.length }))?.companies ?? []).map((c) => [c.id, c] as const));
  return ids.map((id) => by.get(id)).filter((c): c is CompanyRec => !!c);
};

async function peopleOf({ seed, s, m }: Who, token: string | null, five: CompanyRec[], nowMs: number): Promise<SessionPeople> {
  const net = s.network?.[m.id];
  const files = (s as State & { paths?: Record<string, { linkedin?: unknown; csv?: unknown }> }).paths?.[m.id];
  const g = net?.google;
  const stage = syncStage(m.id);
  const google: SessionPeople["google"] = !networkOn() || (!g && !googleConfigured())
    ? "off"
    : !g
      ? "ask"
      : g.status === "reconnect"
        ? "again"
        : stage || (!g.syncedAt && nowMs - Date.parse(g.connectedAt) < READ_MS)
          ? "reading"
          : g.syncedAt
            ? "on"
            : "again";
  const at = s.profiles[m.id]?.linkedinRequestedAt;
  const known = google === "reading" ? { five: true, n: 0, rows: [] } : await knownAt({ seed, s, m }, five, nowMs);
  return {
    google,
    googleFirst: googleVerified(),
    stage,
    file: !!files?.linkedin || !!files?.csv,
    files: pathsOn(),
    asked: at && !files?.linkedin ? (nowMs - Date.parse(at) >= FILE_WAIT_MS ? "due" : "wait") : null,
    known,
    past: known.n ? null : await pastAt({ seed, s, m }, token, five),
  };
}

/** Who the member knows, a company once with the warmest person there: at the first companies, else anywhere they may see. */
async function knownAt({ seed, s, m }: Who, five: CompanyRec[], nowMs: number): Promise<SessionPeople["known"]> {
  if (!hasSources(s, m.id)) return { five: true, n: 0, rows: [] };
  await foundReady(seed, s, m, nowMs);
  const f = foundFor(seed, s, m, nowMs);
  const by = knowsBy(seed, s, m, nowMs);
  const own = T.memberOwnCompanyIds(seed, s, m.id);
  const g = T.graph(seed, s);
  const row = (id: string, co: SessionCo): SessionKnown | null => {
    const at = (by.get(id) ?? []).flatMap((k) => ((c) => (c ? [{ k, c }] : []))(f.contacts.get(k.key)));
    at.sort((a, b) => Number(a.k.untouched) - Number(b.k.untouched) || Number(b.k.decides) - Number(a.k.decides));
    const x = at[0];
    return x ? { co, who: x.c.name, title: x.c.title, how: x.c.why } : null;
  };
  const here = five.filter((c) => !c.hidden).flatMap((c) => ((id) => ((r) => (r ? [r] : []))(id ? row(id, coOf(c)) : null))(T.companyOf(g, c.id)));
  if (here.length) return { five: true, n: here.length, rows: here.slice(0, ROWS) };
  const rest = [...by.keys()].filter((id) => !own.has(id) && f.me.visible(id) && g.companies.has(id));
  // The ones they are in touch with first.
  const warm = (id: string) => ((by.get(id) ?? []).some((k) => !k.untouched) ? 0 : 1);
  rest.sort((a, b) => warm(a) - warm(b));
  const rows = rest.slice(0, ROWS).flatMap((id) => ((r) => (r ? [r] : []))(row(id, { id: T.pubId(id), name: g.companies.get(id)!.name, kind: null })));
  return { five: !rest.length, n: rest.length, rows };
}

/** Fractionals who held a seat at the first companies, else at the member's own clients, as this member may see their names. Newest first. */
async function pastAt({ seed, s, m }: Who, token: string | null, five: CompanyRec[]): Promise<SessionPeople["past"]> {
  const of = (recs: CompanyRec[]): SessionPast[] => {
    const all = recs
      .filter((c) => !c.hidden)
      .flatMap((c) =>
        c.engagements.flatMap((e) => {
          const who = v(e.cells.operator);
          if (!who || e.yours || norm(who) === norm(m.name) || v(e.cells.status) === "Open role") return [];
          const end = v(e.cells.end);
          const year = (end && end !== "Ongoing" ? end : v(e.cells.start))?.slice(0, 4);
          const seat = roleWords(v(e.cells.role)) ?? (v(e.cells.function) ? `Fractional ${v(e.cells.function)}` : "Fractional");
          return [{ co: coOf(c), who, seat: [seat, year && /^\d{4}$/.test(year) ? year : null].filter(Boolean).join(", "), y: year ?? "" }];
        }),
      )
      .sort((a, b) => b.y.localeCompare(a.y));
    const seen = new Set<string>();
    return all.filter((x) => !seen.has(norm(x.who)) && seen.add(norm(x.who))).map(({ y: _y, ...x }) => x); // eslint-disable-line @typescript-eslint/no-unused-vars
  };
  const at = of(five);
  if (at.length) return { at: "five", n: at.length, rows: spread(at) };
  const own = [...T.memberOwnCompanyIds(seed, s, m.id)].slice(0, CLIENTS).map(T.pubId);
  const theirs = of(await recsOf(token, own));
  return theirs.length ? { at: "clients", n: theirs.length, rows: spread(theirs) } : null;
}
/** One a company first, so the map shows as many companies as it can. */
function spread(rows: SessionPast[]): SessionPast[] {
  const first = rows.filter((x, i) => rows.findIndex((y) => y.co.id === x.co.id) === i);
  return [...first, ...rows.filter((x) => !first.includes(x))].slice(0, ROWS);
}
