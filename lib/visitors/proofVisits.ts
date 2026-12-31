/**
 * Visits to a member's own public pages, their Proof page and their case studies (RN_LOOK_HOME; the pages are lib/proof): which were read
 * and for how long. The page's route checks where a report comes from, leaves out programs and browsers that ask not to be tracked, and
 * calls noteProof. The rest is here.
 *
 *  - A visit lives in memory while it lasts. What a company read is stored by day, with seconds, never a time of day (visitor_reads); of a
 *    reader Merlin can't name a company for, only the number of the day's visits stays. No address is stored.
 *  - The member's own visits are left out (store.ts isOwn), and an address is looked up under the same rules and limits as everywhere else.
 *  - SLACK: one post when the visitor has left, or five minutes after they came. One company is told of again after 30 quiet minutes, and a
 *    member gets PROOF_POSTS_DAILY a day, counted apart from the other places' ten. None for a company nothing can be said of, for the
 *    member's own client, or for one they marked Not a fit. A post never says who read: a company, and what was open on the screen.
 *  - Someone who opened a link the member made for them is named, by the name the member typed (postLinks): that link is theirs.
 */
import { randomUUID } from "node:crypto";
import { dayAt } from "../localDay";
import { titleOf } from "../proof/store";
import { shortDay } from "../pipeline";
import { fixedPref } from "../inbox";
import type { Alert } from "../notify/format";
import { evSlackOn } from "../evbank/flag";
import { evbankFor, loadSeed, loadState, tableInternals, zoneOf, type Member, type State } from "../table";
import { dayOf } from "./core";
import { lookHomeOn } from "./env";
import { bookOf, firstWord, type Lead } from "./lead";
import { visitorPlan } from "./plan";
import { reachAt } from "./reach";
import { visitorFacts, type VisitorFacts } from "./read";
import { flushVisitors, noteProofOpen, noteProofRead, sees, visitorsPool } from "./store";
import { FITS_WORDS, howLong, kindWords, seeNames, sizePlace } from "./words";

export interface ProofEvent {
  /** The page's own id for this visit, kept nowhere in the reader's browser. */
  visit: string;
  kind: "proof" | "case";
  caseId?: string;
  what: "opened" | "seconds" | "pressed" | "pdf" | "left";
  /** Seconds on the screen since the last report. */
  n?: number;
}
/** Posts one member gets in a day about these pages. A lead is never one of them. */
export const PROOF_POSTS_DAILY = 30;
export const LEFT_MS = 60_000;
export const LONGEST_MS = 5 * 60_000;
export const QUIET_MS = 30 * 60_000;
/** A visit nothing was heard of for so long is over. */
const OVER_MS = 30 * 60_000;
const SECS_MAX = 1800;
const VISITS_MAX = 20_000;
const HREF = "/?p=radar&look=";
export const OFF_WORDS = "You can turn these posts off in Notifications.";

interface Visit {
  member: string;
  came: number;
  last: number;
  left: number | null;
  /** By "proof" or the case study's id: the seconds of this visit, and what of them is stored. */
  reads: Map<string, { secs: number; kept: number; order: number }>;
  talk: boolean;
  pdf: boolean;
  /** Which case studies' PDFs, and which of them are stored. */
  pdfs: Map<string, boolean>;
  who: Promise<{ key: string; fn: string; company: string | null } | null>;
  told: boolean;
  busy: boolean;
}
const st = ((globalThis as { __rnProofVisits?: { all: Map<string, Visit>; quiet: Map<string, number>; timer: ReturnType<typeof setTimeout> | null } }).__rnProofVisits ??= {
  all: new Map(), quiet: new Map(), timer: null,
});
const keyOf = (member: string, visit: string) => `${member} ${visit}`;
const whatOf = (ev: Pick<ProofEvent, "kind" | "caseId">) => (ev.kind === "case" && ev.caseId ? ev.caseId : "proof");

/** One report of a page. Never throws, and answers at once. */
export function noteProof(member: string, ev: ProofEvent, rawAddress: string, zone: string, nowMs = Date.now()): void {
  if (!lookHomeOn() || !/^[\w-]{8,64}$/.test(ev.visit)) return;
  const k = keyOf(member, ev.visit);
  let v = st.all.get(k);
  if (!v) {
    if (ev.what !== "opened" || st.all.size >= VISITS_MAX) return;
    v = { member, came: nowMs, last: nowMs, left: null, reads: new Map(), talk: false, pdf: false, pdfs: new Map(), told: false, busy: false, who: noteProofOpen(member, rawAddress, zone, nowMs).catch(() => null) };
    st.all.set(k, v);
  }
  const what = whatOf(ev);
  const read = v.reads.get(what) ?? v.reads.set(what, { secs: 0, kept: 0, order: v.reads.size }).get(what)!;
  if (ev.what === "seconds" && Number.isFinite(ev.n)) {
    // Never more than the time that passed: a page can say anything.
    const spent = [...v.reads.values()].reduce((n, r) => n + r.secs, 0);
    read.secs = Math.min(SECS_MAX, read.secs + Math.max(0, Math.min(ev.n!, (nowMs - v.came) / 1000 + 2 - spent)));
  }
  if (ev.what === "pressed") v.talk = true;
  if (ev.what === "pdf") {
    v.pdf = true;
    if (ev.caseId && !v.pdfs.has(ev.caseId)) v.pdfs.set(ev.caseId, false);
  }
  v.last = nowMs;
  v.left = ev.what === "left" ? nowMs : null;
  wake();
}
/** What was read in this visit, the longest first, for the lead it sent. Empty when nothing was recorded. */
export function readsOf(visit: string, member: string, titleOf: (caseId: string) => string): Lead["reads"] {
  const v = st.all.get(keyOf(member, visit));
  return v ? listed(v).map(([what, secs]) => ({ kind: what === "proof" ? ("proof" as const) : ("case" as const), title: what === "proof" ? "Proof page" : titleOf(what), secs })) : [];
}
/** Case studies by the longest read, then the Proof page. */
const listed = (v: Pick<Visit, "reads">): [string, number][] =>
  [...v.reads].sort(([a, x], [b, y]) => Number(a === "proof") - Number(b === "proof") || y.secs - x.secs || x.order - y.order).map(([w, r]) => [w, Math.round(r.secs)]);

function wake(): void {
  if (st.timer) return;
  st.timer = setTimeout(() => ((st.timer = null), void proofTurn().finally(() => st.all.size && wake())), 15_000);
  st.timer.unref?.();
}
/** Each visit's turn: what it read is stored, one that is due is told, one that is over goes. The scheduler looks in too. */
export async function proofTurn(nowMs = Date.now()): Promise<number> {
  let sent = 0;
  for (const [k, v] of [...st.all]) {
    if (v.busy) continue;
    v.busy = true;
    try {
      const due = (v.left !== null && nowMs - v.left >= LEFT_MS) || nowMs - v.came >= LONGEST_MS;
      const over = nowMs - v.last >= OVER_MS;
      if (!due && !over) continue;
      const who = await v.who;
      if (who?.company && lookHomeOn()) {
        const more = [...v.reads].flatMap(([what, r]) => (r.secs - r.kept >= 1 || !v.told ? [{ what, secs: r.secs - r.kept, r }] : []));
        const pdfs = [...v.pdfs].flatMap(([id, kept]) => (kept ? [] : [{ what: `pdf:${id}`, secs: 0 }]));
        if (more.length || pdfs.length) {
          await noteProofRead(v.member, { ...who, company: who.company }, [...more, ...pdfs], v.talk, nowMs);
          for (const id of v.pdfs.keys()) v.pdfs.set(id, true);
          for (const x of more) x.r.kept = x.r.secs;
        }
        if (!v.told) {
          v.told = true;
          if (await postVisit(v, who.company, nowMs)) sent++;
        }
      }
      v.told = true;
      if (over) st.all.delete(k);
    } catch {
      v.told = true;
      console.error("visitors: a visit to a Proof page was not told");
      if (nowMs - v.last >= OVER_MS) st.all.delete(k);
    } finally {
      v.busy = false;
    }
  }
  return sent;
}
/** A closed account's visits go with it. */
export function forgetProof(member: string): void {
  for (const [k, v] of st.all) if (v.member === member) st.all.delete(k);
}

/** One of the day's posts, and whether it is the first. Null: none left. */
async function takePost(member: string, nowMs: number): Promise<{ first: boolean } | null> {
  const day = dayOf(nowMs);
  const p = await visitorsPool();
  // Kept where the other posts are counted, so a restart gives nobody thirty more: "proof:<n>" stands for no company.
  const n = (await p.query<{ n: number }>("SELECT count(*)::int AS n FROM visitor_told WHERE member = $1 AND day = $2::date AND company LIKE 'proof:%'", [member, day])).rows[0].n;
  if (n >= PROOF_POSTS_DAILY) return null;
  await p.query("INSERT INTO visitor_told (member, company, day) VALUES ($1, $2, $3::date) ON CONFLICT (member, company) DO UPDATE SET day = excluded.day", [member, `proof:${randomUUID()}`, day]);
  const other = (await p.query<{ n: number }>("SELECT count(*)::int AS n FROM visitor_told WHERE member = $1 AND day = $2::date AND company NOT LIKE 'proof:%' AND company NOT LIKE 'link:%'", [member, day])).rows[0].n;
  return { first: n + other === 0 };
}
/** The case study as the member's own page heads it (lib/proof/store.ts). A client they hide is never named. */
export const studyTitle = (s: State, member: string, caseId: string): string => titleOf(s, member, caseId) || "Case study";
/** "Larkfield Energy case study"; a client who is hidden reads "case study about a software company". */
const study = (title: string) => (title === "Case study" ? "case study" : /^an? /i.test(title) ? `case study about ${title[0].toLowerCase()}${title.slice(1)}` : `${title} case study`);
/** The company's own way in, as its page names it: "Write to Dana" only when that note can be written, else the company. */
async function wayTo(me: Member, id: string, name: string, base: string, nowMs: number): Promise<{ button: string; url: string }> {
  const at = `${base}${HREF}${encodeURIComponent(id)}`;
  const button = await reachAt(me, id, nowMs).catch(() => null);
  return button ? { button, url: `${at}&write=1` } : { button: `See ${name}`.slice(0, 60), url: `${base}/?p=pipeline&c=${encodeURIComponent(id)}` };
}

async function meOf(member: string): Promise<{ me: Member; s: State; n: typeof import("../notify/index"); base: string } | null> {
  const [seed, s, n] = await Promise.all([loadSeed(), loadState(), import("../notify/index")]);
  const pref = fixedPref(s, member, "looking");
  const me = tableInternals.memberIndex(seed, s).byId.get(member);
  const base = n.baseOf(s);
  return me && base && pref.on && pref.slack && sees(seed, s, member) && n.connectedFor(s, member) ? { me, s, n, base } : null;
}
/** What the post says, or null: nothing may be said of this company. */
async function postVisit(v: Visit, site: string, nowMs: number): Promise<boolean> {
  const x = await meOf(v.member);
  if (!x) return false;
  const { me, s, n, base } = x;
  const quiet = `${me.id} ${site}`;
  if (nowMs - (st.quiet.get(quiet) ?? -Infinity) < QUIET_MS) {
    // Still reading: the thirty minutes begin when they stop.
    st.quiet.set(quiet, nowMs);
    return false;
  }
  await flushVisitors();
  const f = await visitorFacts(me, nowMs, false, true);
  const row = f?.mine.find((r) => f.tell!.get(r.ref)?.site === site);
  if (!f || !row || row.client) return false;
  const a = visitAlert(v, row, f, await notFor(s, me.id), s, me.id, base, nowMs);
  if (!a) return false;
  const took = await takePost(me.id, nowMs);
  if (!took) return false;
  if (st.quiet.size >= VISITS_MAX) st.quiet.clear();
  st.quiet.set(quiet, nowMs);
  const id = !a.unnamed && row.company.companyId ? tableInternals.pubId(row.company.companyId) : null;
  const way = id ? await wayTo(me, id, row.company.name ?? site, base, nowMs) : null;
  const alert: Alert = {
    ...a.alert, ...(took.first ? { footer: OFF_WORDS } : {}),
    ...(way && id ? { url: way.url, button: way.button, second: { text: "See the visit", url: `${base}${HREF}${encodeURIComponent(id)}` } } : {}),
  };
  return (await n.postToKind(me.id, "slack", alert, [{ alert: "looking", count: 1 }])) === true;
}
const notFor = async (s: State, member: string): Promise<ReadonlySet<string>> => new Set(s.profiles[member]?.ui3Hidden ?? []);
/** Pure but for the plan: the words of one visit. */
export function visitAlert(v: Pick<Visit, "reads" | "talk" | "pdf">, row: VisitorFacts["mine"][number], f: Pick<VisitorFacts, "tell">, not: ReadonlySet<string>, s: State, member: string, base: string, nowMs: number): { alert: Alert; unnamed: boolean } | null {
  const T = tableInternals;
  const { site, about } = f.tell!.get(row.ref)!;
  const plan = visitorPlan(s, member, nowMs);
  const unnamed = plan === "free" || T.freeNow(s, member, nowMs) || (!!plan && row.company.locked);
  if (!unnamed && row.company.locked) return null;
  if (!unnamed && row.company.companyId && not.has(T.pubId(row.company.companyId))) return null;
  // Nothing at all may be said of it: no post, rather than "A company".
  if (unnamed && !about.kind) return null;
  const name = row.company.name ?? site;
  const reads = listed(v);
  const top = reads[0][0] === "proof" ? "read your Proof page" : `read your ${study(studyTitle(s, member, reads[0][0]))}`;
  const lines = [
    unnamed ? sizePlace(about) : null,
    row.company.fits ? FITS_WORDS : null,
    ...reads.slice(0, 5).map(([what, secs]) => `${what === "proof" ? "Proof page" : studyTitle(s, member, what)}${secs >= 1 ? ` · ${howLong(secs)}` : ""}`),
    v.pdf ? "Downloaded the PDF" : null,
    v.talk ? "Opened the Talk form" : null,
  ].filter((l): l is string => !!l);
  const id = !unnamed && row.company.companyId ? T.pubId(row.company.companyId) : null;
  const see = { text: "See the visit", url: `${base}${HREF}1` };
  return {
    unnamed,
    alert: {
      kind: "watch", count: 1, headline: `${unnamed ? kindWords(about) : name} ${top}.`, lines,
      ...(unnamed && plan === "free" ? { url: `${base}/?plans=1&from=looking`, button: seeNames(2).replace(/^See their names/, "See names"), second: see } : { url: see.url, button: see.text }),
      card: { lines, ...(id ? { image: { url: `${base}/api/logo/${encodeURIComponent(id)}?mail=1`, alt: name } } : {}) },
    },
  };
}

/* ---------- a link the member made for one person ---------- */
/** People who opened a private link today and have left: once a link a day, by the name the member typed. The scheduler's (tick.ts). */
export async function postLinks(nowMs = Date.now()): Promise<number> {
  if (!lookHomeOn()) return 0;
  const today = dayOf(nowMs);
  let sent = 0;
  for (const [member, links] of Object.entries((await loadState()).caseShare ?? {})) {
    // The first reader alone is the one the link was made for. Who a second one is, nobody knows.
    const fresh = links.filter((l) => {
      if (l.many) return false;
      const o = l.opens.filter((y) => y.r === 0).at(-1);
      const r = l.readers[0];
      return l.on && !!o && !!r && dayOf(Date.parse(o.at)) === today && nowMs - Date.parse(o.at) < 2 * 3_600_000 && (nowMs - Date.parse(r.beat || r.last) >= LEFT_MS || nowMs - Date.parse(o.at) >= LONGEST_MS);
    });
    if (!fresh.length) continue;
    const x = await meOf(member);
    // Evidence Bank's own lines tell them (RN_EVBANK, lib/evbank/slack.ts).
    if (!x || (evSlackOn() && evbankFor(await loadSeed(), x.s, x.me))) continue;
    for (const l of fresh) {
      const p = await visitorsPool();
      const mine = await p.query("INSERT INTO visitor_told AS t (member, company, day) VALUES ($1, $2, $3::date) ON CONFLICT (member, company) DO UPDATE SET day = excluded.day WHERE t.day < excluded.day", [member, `link:${l.id}`, today]);
      if (!mine.rowCount) continue;
      const took = await takePost(member, nowMs);
      if (!took) break;
      const title = studyTitle(x.s, member, l.caseId);
      const own = l.opens.length === 1 && l.readers.length === 1 && l.secs >= 1;
      const lines = [`${title}${own ? ` · ${howLong(l.secs)}` : ""}`, `From the link you sent on ${shortDay(dayAt(l.createdAt, zoneOf(x.s, member)))}`];
      const see = { text: "See the visit", url: `${x.base}${HREF}1` };
      const a: Alert = { kind: "watch", count: 1, headline: `${l.to.name} opened your ${study(title)}.`, lines, card: { lines }, ...(took.first ? { footer: OFF_WORDS } : {}), url: see.url, button: l.to.email ? `Write to ${firstWord(l.to.name)}` : see.text, ...(l.to.email ? { second: see } : {}) };
      if ((await x.n.postToKind(member, "slack", a, [{ alert: "looking", count: 1 }])) === true) sent++;
    }
  }
  return sent;
}
