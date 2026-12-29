/**
 * A website Merlin can't connect yet (owner, Dec 29, 2026): what it is built on, the link and the line to add by hand, a look at the public
 * page for both, and one alert the day Merlin can connect it, only for those who asked. The member's alone but for a count per builder
 * (`counts`), which names nobody and names no builder fewer than 3 members have.
 */
import { fetchHomepage, fetchScriptAt } from "../about/fetch";
import { mailButton, mailH, mailShell } from "../emailArt";
import { escHtml } from "../mailTokens";
import { EvidenceProblem } from "../evidence/types";
import { caseParts } from "../evidence/store";
import { pushInbox } from "../inbox";
import { domainOf } from "../proposals/p3/brand";
import { bookIn } from "../proof/core";
import { loadSeed, loadState, tableInternals as T, type State } from "../table";
import { handOf, typedAs } from "./hand";
import { siteConnectOn } from "./flag";
import { canConnect, lineFor, siteView, type SiteView } from "./store";
import { linkIn, madeWith, menuWords, ownScripts } from "./read";
import type { SiteBuilt } from "./types";

const iso = (ms: number) => new Date(ms).toISOString();
const OPEN = "Merlin couldn’t open your website. Check the address.";
const book = async (token: string | null) => {
  if (!siteConnectOn()) throw new EvidenceProblem("Not found.", 404);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = caseParts.meOf(seed, s, token);
  return { me, b: bookIn(s, me.id) };
};
/** A change of what the member said, then the view. */
async function keep(token: string | null, origin: string, work: (x: SiteBuilt | undefined, put: (n: SiteBuilt) => void) => void): Promise<SiteView> {
  const { me } = await book(token);
  await T.mutate((d) => {
    const b = bookIn(d, me.id);
    if (!b?.home?.on) throw new EvidenceProblem("Publish your Proof page first.", 409);
    work(b.built, (n) => (b.built = n));
  });
  return siteView(token, origin);
}

/** A look at their homepage: what it was made with, and its menu's words for the picture. Nothing is kept. */
export async function spotSite(token: string | null, raw: unknown): Promise<{ site: string; b: string | null; menu: string[] }> {
  await book(token);
  const site = domainOf(raw);
  if (!site) throw new EvidenceProblem("Type a website like yourcompany.com.");
  const p = await fetchHomepage(site);
  return p.ok ? { site, b: madeWith(p.html), menu: menuWords(p.html, p.url) } : { site, b: null, menu: [] };
}
/** What they say it is built on: a builder from the list, a name they typed, or null for "I don't know". */
export async function saveBuilt(token: string | null, p: { b?: unknown; site?: unknown }, origin: string, nowMs = Date.now()): Promise<SiteView> {
  const { me } = await book(token);
  const typed = typeof p.b === "string" ? p.b.replace(/[\p{C}<>]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40).trim() : "";
  const b = typed ? (typedAs(typed)?.key ?? typed) : null;
  const site = p.site ? domainOf(p.site) : "";
  if (site === null) throw new EvidenceProblem("Type a website like yourcompany.com.");
  const line = site ? await lineFor(me.id, site, origin) : null;
  return keep(token, origin, (x, put) => {
    const same = x && x.b === b;
    put({ b, at: iso(nowMs), site, ...(line ? { track: line.key } : {}), ...(same ? { alert: x.alert, told: x.told, mailed: x.mailed } : {}), ...(same && x.site === site ? { saw: x.saw } : {}) });
  });
}
/** "Alert me", "Not now" and "Turn it off". */
export const alertBuilt = (token: string | null, on: unknown, origin: string): Promise<SiteView> =>
  keep(token, origin, (x) => {
    if (!x?.b) throw new EvidenceProblem("Pick what your website is built on first.", 409);
    x.alert = on === true ? "yes" : "no";
  });
/** "Check my website": a look at the public page for the link in its menu and for Merlin's line. */
export async function checkBuilt(token: string | null, origin: string, nowMs = Date.now()): Promise<SiteView> {
  const { b } = await book(token);
  const v = await siteView(token, origin);
  const site = b?.site?.site?.url ? new URL(b.site.site.url).hostname : b?.built?.site;
  if (!site || !v.link) throw new EvidenceProblem("Type your website’s address first.", 409);
  const p = await fetchHomepage(site);
  if (!p.ok) throw new EvidenceProblem(OPEN, 409);
  let link = linkIn(p.html, p.url, v.link, p.truncated);
  // A website that builds its menu after it opens: the one menu link the member accepted is in its public code, or it isn't.
  if (link === "blind" && v.at?.asks) for (const u of ownScripts(p.html, p.url)) if ((await fetchScriptAt(u))?.includes(v.link)) link = "yes";
  const track = b?.site?.put?.track ?? b?.built?.track;
  const { me } = await book(token);
  await T.mutate((d) => {
    const y = bookIn(d, me.id);
    // On a connected website that Merlin's own link didn't fit, the one they added counts the same.
    if (y?.site?.site) {
      if (link !== "yes") throw new EvidenceProblem("Case studies isn’t in your menu yet.", 409);
      const had = y.site.saw?.r === "there";
      y.site.saw = { r: "there", at: iso(nowMs) };
      if (y.site.line && p.html.includes(y.site.line.key)) y.site.line.saw = true;
      else if (y.site.line && had) throw new EvidenceProblem("Merlin’s line isn’t on your website yet.", 409);
    } else if (y?.built) y.built.saw = { link, line: track ? p.html.includes(track) : null, at: iso(nowMs) };
  });
  return siteView(token, origin);
}
/** Merlin can't read the menu from here, and they say the link is there. */
export const saidBuilt = (token: string | null, origin: string): Promise<SiteView> =>
  keep(token, origin, (x) => {
    if (x?.saw?.link !== "blind") throw new EvidenceProblem("Check your website first.", 409);
    x.saw.link = "said";
  });

/* ---------- the one alert ---------- */

export const readyWords = (name: string) => `Merlin can connect ${name} now.`;
const HREF = "/?p=evidence&site=open";
export function readyMail(name: string, base: string, settingsUrl: string): { subject: string; text: string; html: string } {
  const head = readyWords(name);
  const under = "You asked Merlin to tell you.";
  const href = `${base}${HREF}`;
  return {
    subject: head,
    text: [head, under, `Connect ${name}: ${href}`, `Notifications: ${settingsUrl}`].join("\n\n"),
    html: mailShell({ title: head, preheader: under, link: base, body: [mailH(escHtml(head)), mailButton(href, `Connect ${name}`)].join("\n"), footer: [under, `<a href="${escHtml(settingsUrl)}">Notifications</a>`] }),
  };
}
const waits = (s: State, id: string): string | null => {
  const b = s.proof?.by[id];
  const x = b?.built;
  return x?.b && x.alert === "yes" && !x.mailed && !s.closures?.[id] && b?.site?.builder !== x.b && canConnect(x.b) ? x.b : null;
};
/** Every hour (lib/grow.ts): a builder that can be connected now is told to those who asked, once in the bell and once by email, under the weekly cap. */
export async function tellReady(base: string, nowMs = Date.now()): Promise<number> {
  if (!siteConnectOn()) return 0;
  const s = await loadState();
  let n = 0;
  for (const id of Object.keys(s.proof?.by ?? {})) {
    const key = waits(s, id);
    if (!key) continue;
    const name = handOf(key)!.name;
    const at = iso(nowMs);
    const still = await T.mutate((d) => {
      const x = waits(d, id) === key ? bookIn(d, id)?.built : null;
      if (!x) return false;
      if (!x.told) pushInbox(d, id, [{ id: `site-ready:${key}`, at, kind: "case", line: readyWords(name), href: HREF }]);
      x.told ??= at;
      return true;
    });
    if (!still) continue;
    const [{ sendCapped }, { emailLinker, NOTIFICATIONS_PATH }] = await Promise.all([import("../grow"), import("../emailIn")]);
    const settings = emailLinker(await loadSeed(), await loadState(), id, base, nowMs)(NOTIFICATIONS_PATH);
    const r = await sendCapped(id, "alert", readyMail(name, base, settings), { onceKey: `site-ready:${id}:${key}` }, nowMs, (_, d) => waits(d, id) === key);
    // Over the cap or not sent: asked again in an hour. Anything else is an answer.
    if (r === "cap" || r === "failed" || r === "off") continue;
    await T.mutate((d) => void ((x) => x && (x.mailed = at))(bookIn(d, id)?.built));
    if (r === "sent") n++;
  }
  return n;
}

/* ---------- which builder is wanted most ---------- */

export const FEW = 3;
export interface Wanted {
  members: number;
  rows: { key: string | null; name: string; n: number; alert: number }[];
  /** Builders named by fewer than 3 members: how many members, and no names. */
  others: number;
}
/** Admins: the builders Merlin can't connect, most wanted first. Counts only. */
export async function counts(): Promise<Wanted> {
  const s = await loadState();
  const by = new Map<string, { key: string | null; name: string; n: number; alert: number }>();
  let members = 0;
  for (const [id, b] of Object.entries(s.proof?.by ?? {})) {
    const x = b.built;
    if (!x?.b || s.closures?.[id] || canConnect(x.b)) continue;
    members++;
    const h = handOf(x.b);
    const k = x.b.toLowerCase();
    const r = by.get(k) ?? by.set(k, { key: h?.key ?? null, name: h?.name ?? x.b, n: 0, alert: 0 }).get(k)!;
    r.n++;
    if (x.alert === "yes") r.alert++;
  }
  const all = [...by.values()].sort((a, b) => b.n - a.n || b.alert - a.alert || a.name.localeCompare(b.name));
  return { members, rows: all.filter((r) => r.n >= FEW), others: all.filter((r) => r.n < FEW).reduce((n, r) => n + r.n, 0) };
}
