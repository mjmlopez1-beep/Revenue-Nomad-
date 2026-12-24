/**
 * The scheduler's part (lib/jobs.ts): the list of profiles, what is past its time, yesterday's counts in the log, and the Slack
 * alert the moment a company looks. An alert goes only to a member's own connected Slack, once a company a day, and only for a
 * company they can see. It never names a person: who a member knows stays in Merlin.
 */
import { loadSeed, loadState, tableInternals, type Member } from "../table";
import { dayOf, deservesAlert } from "./core";
import { visitorsOn } from "./env";
import { visitorFacts } from "./read";
import { flushVisitors, profileSlug, realAccount, sayVisitorDay, sweepVisitors, syncProfiles, visitorsPool } from "./store";
import { lookedWords, nthDay } from "./words";

/** Alerts one member gets in a day, over all companies. */
export const LOOK_ALERTS_DAILY = 10;
let busy = false;

/** Never throws. With RN_VISITORS off only the clean-up runs, and only when something was ever kept. */
export async function visitorsTick(nowMs = Date.now()): Promise<number> {
  if (busy) return 0;
  busy = true;
  try {
    await sweepVisitors(nowMs);
    if (!visitorsOn()) return 0;
    await syncProfiles();
    await sayVisitorDay(nowMs);
    return await tellSlack(nowMs);
  } catch {
    console.error("visitors: the alerts wait for the next look");
    return 0;
  } finally {
    busy = false;
  }
}

/** The members with a visit today. */
async function lookedAt(today: string): Promise<Member[]> {
  const rows = (await (await visitorsPool()).query<{ member: string; slug: string }>("SELECT DISTINCT s.member, d.slug FROM visitor_days d JOIN visitor_sites s ON s.key = d.key WHERE d.day = $1::date", [today])).rows;
  if (!rows.length) return [];
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const slugs = new Set(rows.map((r) => r.slug).filter(Boolean));
  const ids = new Set(rows.filter((r) => !r.slug).map((r) => r.member));
  for (const id of Object.keys(s.rnlink ?? {})) if (slugs.has(profileSlug(s, id) ?? "")) ids.add(id);
  const byId = tableInternals.memberIndex(seed, s).byId;
  return [...ids].filter((id) => realAccount(seed, s, id)).map((id) => byId.get(id)!);
}

async function tellSlack(nowMs: number): Promise<number> {
  await flushVisitors();
  const today = dayOf(nowMs);
  const members = await lookedAt(today);
  if (!members.length) return 0;
  const n = await import("../notify/index");
  const p = await visitorsPool();
  let sent = 0;
  for (const m of members) {
    const s = await loadState();
    const base = n.baseOf(s);
    if (!base || tableInternals.freeNow(s, m.id, nowMs) || !n.connectedFor(s, m.id)) continue;
    const told = new Map((await p.query<{ company: string; day: string }>("SELECT company, day::text AS day FROM visitor_told WHERE member = $1", [m.id])).rows.map((r) => [r.company, r.day]));
    let left = LOOK_ALERTS_DAILY - [...told.values()].filter((d) => d === today).length;
    for (const r of (await visitorFacts(m, nowMs))?.mine ?? []) {
      const site = r.company.website;
      if (left <= 0 || r.company.locked || !site || !deservesAlert(r, today, told.get(site) ?? null)) continue;
      const name = r.company.name ?? site;
      const id = r.company.companyId ? tableInternals.pubId(r.company.companyId) : null;
      const at = `${base}/?p=radar&look=${encodeURIComponent(id ?? "1")}`;
      const head = lookedWords(name, { ...r, days: r.days.slice(0, 1) });
      // Told is written before the post, in one statement: two looks at once never send it twice.
      const mine = await p.query("INSERT INTO visitor_told AS t (member, company, day) VALUES ($1, $2, $3::date) ON CONFLICT (member, company) DO UPDATE SET day = excluded.day WHERE t.day < excluded.day", [m.id, site, today]);
      if (!mine.rowCount) continue;
      left--;
      // One that did not go through is not tried again: twice would be worse.
      const ok = await n.postToKind(
        m.id, "slack",
        {
          kind: "watch", count: 1, headline: head, lines: [nthDay(r)], url: at, button: "See the visits", footer: "Merlin tells you once a day for each company.",
          entries: [{ title: name, text: nthDay(r), ...(id ? { image: { url: `${base}/api/logo/${encodeURIComponent(id)}?mail=1`, alt: name }, button: { text: "Write a note", url: `${at}&write=1` } } : {}) }],
        },
        [{ alert: "looking", count: 1 }],
      );
      if (ok) sent++;
    }
  }
  return sent;
}
