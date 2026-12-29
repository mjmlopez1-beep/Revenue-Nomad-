/**
 * The scheduler's part (lib/jobs.ts): the list of profiles, what is past its time, the day's list of what looked at others (pool.ts),
 * yesterday's counts in the log, and "A company looked at you", a switch in Notifications like the others (lib/inbox.ts "looking"): Slack and the bell on the day, one line in Monday's email.
 *
 * Slack names the company to a member on Pro who can see it, once a company a day. On Free, and past the month's names, it says what the
 * list says of a company with no name: its kind, size and state (about.ts), where it looked and the day, with a button to the page. The bell and the email's line wait in the state file, so they say
 * that a company looked, or how many, and never which. Nothing names a person, and a member's own client is never news.
 */
import { FIXED_NAMES, emptyWatch, fixedPref, logAlert, pushInbox, type QueuedLine } from "../inbox";
import { sweepLimits } from "../rateLimit";
import { loadSeed, loadState, tableInternals, type Member } from "../table";
import { POOL_DAYS, dayOf, deservesAlert } from "./core";
import { lookHomeOn, visitorsOn, visitorsSeen } from "./env";
import { postLinks, proofTurn } from "./proofVisits";
import { makePool } from "./pool";
import { lookingCount, visitorFacts, type VisitorFacts } from "./read";
import { flushVisitors, forgetOld, noteActed, sees, sayVisitorDay, sweepVisitors, syncProfiles, visitorsPool } from "./store";
import { visitorPlan } from "./plan";
import { FITS_WORDS, countWords, lookedWords, unnamedLine, unnamedWords, visitLine } from "./words";

/** Slack posts one member gets in a day, over all companies. */
export const LOOK_ALERTS_DAILY = 10;
/** Monday, UTC: the line is made before the week's email goes at 13:00 (lib/notify/events.ts). */
const WEEKLY_FROM = 10;
const WEEKLY_TILL = 13;
const HOUR = 3_600_000;
const HREF = "/?p=radar&look=";
const OFF_WORDS = "You can turn these posts off in Notifications.";
let busy = false;
let actedAt = 0;
let weeklyDone = "";

/** Never throws. With RN_VISITORS off only the clean-up runs, and only when something was ever kept. */
export async function visitorsTick(nowMs = Date.now()): Promise<number> {
  if (busy) return 0;
  busy = true;
  try {
    await sweepVisitors(nowMs);
    if (!visitorsOn()) return 0;
    sweepLimits(nowMs);
    forgetOld(nowMs);
    await syncProfiles(nowMs);
    await makePool(nowMs);
    await sayVisitorDay(nowMs);
    if (Math.abs(nowMs - actedAt) >= HOUR) {
      actedAt = nowMs;
      await noteActed(nowMs);
    }
    if (!visitorsSeen(await loadState())) return 0;
    await tellWeek(nowMs);
    await proofTurn(nowMs);
    await postLinks(nowMs);
    return await tellToday(nowMs);
  } catch {
    console.error("visitors: the alerts wait for the next look");
    return 0;
  } finally {
    busy = false;
  }
}

/** The members a company looked at on this day or since. */
async function lookedAt(from: string): Promise<Member[]> {
  const ids = (await (await visitorsPool()).query<{ id: string }>(
    "SELECT DISTINCT coalesce(p.member, s.member) AS id FROM visitor_days d JOIN visitor_sites s ON s.key = d.key LEFT JOIN visitor_pages p ON p.key = d.key AND p.slug = d.slug WHERE d.day >= $1::date", [from],
  )).rows.map((r) => r.id);
  if (!ids.length) return [];
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const byId = tableInternals.memberIndex(seed, s).byId;
  return ids.filter((id) => sees(seed, s, id)).map((id) => byId.get(id)!);
}

async function tellToday(nowMs: number): Promise<number> {
  await flushVisitors();
  const today = dayOf(nowMs);
  let sent = 0;
  for (const m of await lookedAt(today)) {
    const pref = fixedPref(await loadState(), m.id, "looking");
    if (!pref.on || !(pref.bell || pref.slack)) continue;
    const facts = await visitorFacts(m, nowMs, false, pref.slack);
    const rows = (facts?.mine ?? []).filter((r) => r.latest === today && !r.client);
    if (!rows.length) continue;
    if (pref.bell) await ring(m.id, today, nowMs);
    if (pref.slack) sent += await post(m, rows, facts!.tell!, today, nowMs);
  }
  return sent;
}

/** The bell: one line a day, whichever company and however many. */
async function ring(member: string, today: string, nowMs: number): Promise<void> {
  const id = `looking:${today}`;
  if ((await loadState()).inbox?.[member]?.some((x) => x.id === id)) return;
  const at = new Date(nowMs).toISOString();
  await tableInternals.mutate((d) => {
    if (pushInbox(d, member, [{ id, at, kind: "looking", line: FIXED_NAMES.looking, href: `${HREF}1`, alert: "looking" }])) logAlert(d, member, [{ at, alert: "looking", kind: "watch", channel: "bell", count: 1 }], nowMs);
  });
}

/** The member's own Slack: the company, what it did today, and the note as the green button. Without a name: what kind of company, and the page. */
async function post(m: Member, rows: VisitorFacts["mine"], tell: NonNullable<VisitorFacts["tell"]>, today: string, nowMs: number): Promise<number> {
  const [s, p, n] = await Promise.all([loadState(), visitorsPool(), import("../notify/index")]);
  const base = n.baseOf(s);
  if (!base || !n.connectedFor(s, m.id)) return 0;
  const told = new Map((await p.query<{ company: string; day: string }>("SELECT company, day::text AS day FROM visitor_told WHERE member = $1", [m.id])).rows.map((r) => [r.company, r.day]));
  let left = LOOK_ALERTS_DAILY - [...told].filter(([c, d]) => d === today && !/^(proof|link):/.test(c)).length;
  let sent = 0;
  // With RN_LOOK_HOME a post is short lines, and only the day's first says where to turn them off.
  const home = lookHomeOn();
  let first = ![...told].some(([c, d]) => d === today && !c.startsWith("link:"));
  for (const r of rows) {
    // The Proof page has posts of its own (proofVisits.ts).
    if (home && r.days[0].pages.every((x) => x === "proof" || x === "case")) continue;
    const { site, about } = tell.get(r.ref)!;
    // The plan as it is at this post, not as the list was made: one that ended a moment ago names nobody.
    const now = await loadState();
    const plan = visitorPlan(now, m.id, nowMs);
    const unnamed = plan === "free" || tableInternals.freeNow(now, m.id, nowMs) || (!!plan && r.company.locked);
    // While plans aren't live, one still locked in the table is no post, as before.
    if (left <= 0 || (!unnamed && (r.company.locked || !r.company.website)) || !deservesAlert(r, today, told.get(site) ?? null)) continue;
    // Told is written before the post, in one statement: two looks at once never send it twice.
    const mine = await p.query("INSERT INTO visitor_told AS t (member, company, day) VALUES ($1, $2, $3::date) ON CONFLICT (member, company) DO UPDATE SET day = excluded.day WHERE t.day < excluded.day", [m.id, site, today]);
    if (!mine.rowCount) continue;
    left--;
    if (unnamed) {
      const line = [r.company.fits ? FITS_WORDS : null, unnamedLine(about, r, today)].filter(Boolean).join(" · ");
      const quiet = { kind: "watch" as const, count: 1, headline: unnamedWords(about, r), lines: [line], footer: OFF_WORDS, url: `${base}${HREF}1`, button: "See who looked", entries: [{ title: line }], ...(home ? { footer: first ? OFF_WORDS : "", card: { lines: [r.company.fits ? FITS_WORDS : "", unnamedLine(about, r, today)].filter(Boolean) } } : {}) };
      first = false;
      if (await n.postToKind(m.id, "slack", quiet, [{ alert: "looking", count: 1 }])) sent++;
      continue;
    }
    const name = r.company.name ?? site;
    const id = r.company.companyId ? tableInternals.pubId(r.company.companyId) : null;
    const at = `${base}${HREF}${encodeURIComponent(id ?? "1")}`;
    const said = `${r.company.fits ? `${FITS_WORDS} · ` : ""}${visitLine(r)}`;
    // One that did not go through is not tried again: twice would be worse.
    const ok = await n.postToKind(
      m.id, "slack",
      {
        kind: "watch", count: 1, headline: lookedWords(name, r), lines: [said], footer: OFF_WORDS,
        ...(id ? { url: `${at}&write=1`, button: "Write a note", second: { text: "See the visits", url: at } } : { url: at, button: "See the visits" }),
        entries: [{ title: said.replace(/\.$/, ""), ...(id ? { image: { url: `${base}/api/logo/${encodeURIComponent(id)}?mail=1`, alt: name } } : {}) }],
        ...(home ? { footer: first ? OFF_WORDS : "", card: { lines: [r.company.fits ? FITS_WORDS : "", visitLine(r)].filter(Boolean), ...(id ? { image: { url: `${base}/api/logo/${encodeURIComponent(id)}?mail=1`, alt: name } } : {}) } } : {}),
      },
      [{ alert: "looking", count: 1 }],
    );
    first = false;
    if (ok) sent++;
  }
  return sent;
}

/** Mondays: how many looked in the last 7 days, as one line of the week's email. Worked out that morning, so one that did not go never goes later with an old number. */
async function tellWeek(nowMs: number): Promise<void> {
  const at = new Date(nowMs).toISOString();
  const day = at.slice(0, 10);
  const hour = Number(at.slice(11, 13));
  if (weeklyDone === day || new Date(nowMs).getUTCDay() !== 1 || hour < WEEKLY_FROM || hour >= WEEKLY_TILL) return;
  await flushVisitors();
  const lines = new Map<string, QueuedLine>();
  for (const m of await lookedAt(dayOf(nowMs, POOL_DAYS - 1))) {
    const pref = fixedPref(await loadState(), m.id, "looking");
    const count = pref.on && pref.email ? await lookingCount(m, nowMs) : 0;
    if (count) lines.set(m.id, { id: `looking:week:${day}`, at, kind: "looking", line: countWords(count).replace(/\.$/, ""), href: `${HREF}1`, alert: "looking", name: FIXED_NAMES.looking, email: true });
  }
  const old = (x: QueuedLine) => x.alert === "looking";
  if (lines.size || Object.values((await loadState()).alertWatch?.members ?? {}).some((x) => x.weekly?.some(old)))
    await tableInternals.mutate((d) => {
      d.alertWatch ??= emptyWatch();
      for (const x of Object.values(d.alertWatch.members)) if (x.weekly?.some(old)) x.weekly = x.weekly.filter((l) => !old(l));
      for (const [id, line] of lines) ((d.alertWatch.members[id] ??= { keys: [] }).weekly ??= []).push(line);
    });
  weeklyDone = day;
}
