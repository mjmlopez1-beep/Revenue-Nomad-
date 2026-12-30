/**
 * Case studies in the menu of a member's own website (RN_SITE_CONNECT; owner, Dec 29, 2026): one yes at their builder, one press to
 * publish, and a real look at the public website before Merlin says it is there. Every builder is one file (./webflow.ts); this file
 * knows none of them.
 *
 *   start -> yes page -> finish -> (pick a website) -> put -> publish, or later -> look -> on the website
 *
 * A builder is asked nothing inside a change of the state. Whatever comes back is kept only while the same connection stands.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { fetchHomepage, registrable } from "../about/fetch";
import { EvidenceProblem } from "../evidence/types";
import { caseParts } from "../evidence/store";
import { seal, unseal } from "../google/crypto";
import { publicBase } from "../links";
import { parseOwn } from "../ownKeys";
import { aroundOf, ownHostOf } from "../proof/store";
import { bookIn } from "../proof/core";
import { loadSeed, loadState, tableInternals as T, type State } from "../table";
import { visitorSitesOn } from "../visitors/env";
import { siteLine } from "../visitors/script";
import { siteConnectOn, siteLet } from "./flag";
import { handOf } from "./hand";
import { OUTCOMES, type Outcome } from "./menuScript";
import { linkIn } from "./read";
import { BY_HAND, CONNECTS, SiteProblem, type ByHandWhy, type BuilderKey, type ChangedLine, type MoreLine, type SiteBuilder, type SiteConn, type SiteRef } from "./types";
import { lovable } from "./lovable";
import { webflow } from "./webflow";
import { wix } from "./wix";
import { wordpress } from "./wordpress";

const BUILDERS: Record<BuilderKey, SiteBuilder> = { webflow, wordpress, lovable, wix };
/** The link is part of the page itself there, so Merlin sees it without opening the website. */
const inPage = (x: SiteBuilder) => !!x.live && !x.menu;
export const COOKIE = "rn_site";
export const COOKIE_PATH = "/api/integrations";
export const STATE_MS = 10 * 60_000;
const LOOK_MS = 30 * 60_000;
/** A draft that isn't written by then never will be. */
const DRAFT_MS = 20 * 60_000;
const iso = (ms: number) => new Date(ms).toISOString();
const hash = (x: string) => createHash("sha256").update(`rn-site:${x}`).digest("hex");
const same = (a: string, b: string) => ((x, y) => x.length === y.length && timingSafeEqual(x, y))(Buffer.from(a), Buffer.from(b));
const builderOf = (k: unknown): SiteBuilder | null => ((x) => (x ? BUILDERS[x] : null))(CONNECTS.find((c) => c === k));
/** Merlin can connect it today. */
export const canConnect = (k: string | null | undefined): boolean => !!builderOf(k)?.ready();
const root = (origin: string) => (publicBase() ?? origin).replace(/\/$/, "");
const backAt = (b: SiteBuilder, origin: string) => `${root(origin)}/api/integrations/${b.key}/callback`;

export interface SiteView {
  /** The builders Merlin can connect today. */
  can: { key: BuilderKey; name: string }[];
  /** Null: not connected. */
  at: null | {
    builder: { key: BuilderKey; name: string };
    /** "pick": several websites. "add": nothing is there yet. "publish": it waits for a publish. "look": published, not seen yet. "on": seen. "hand": Merlin's link didn't fit. "draft": the builder writes the change, or it waits for their yes. */
    step: "pick" | "add" | "draft" | "publish" | "look" | "on" | "hand";
    sites?: { id: string; name: string; url: string }[];
    url?: string;
    /** Why it is theirs to do by hand. "plan": their plan there takes no code from Merlin. */
    why?: Outcome | ByHandWhy;
    /** A link saved there is public at once: nothing to publish. */
    live?: true;
    /** Merlin's script adds the link when a page opens: the website itself says whether it is there. */
    opens?: true;
    /** The builder writes the change itself, for some of the member's credits there. */
    asks?: true;
    /** `lines`: written, and theirs to accept. */
    draft?: { way: "in" | "out"; lines?: ChangedLine[] };
    /** What the builder changed beside what it was asked for: all refused. Said in the answer that found it, and never kept. */
    more?: MoreLine[];
    /** The next publish takes the link off and ends the connection. */
    out?: true;
    /** Merlin's line for it, theirs to paste, until it is found there. */
    line?: string;
    /** Who visits is counted too. */
    track: boolean;
    /** They publish it themselves. */
    later?: true;
    /** The link leads to an address that is not theirs any more. */
    old?: true;
    /** The builder ended the connection. "up": the link was published and is still there. "in": it is still in their website there. */
    ended?: "up" | "in";
  };
  /** Where the menu link leads. */
  link: string;
  /** Their website's address, as far as Merlin knows it. */
  site: string;
  /** Disconnected, and the link is still on the website: this builder had ended the connection first. Said in that answer alone. */
  left?: string;
  /** Who visits that website can be shown too. */
  visits: boolean;
  /** A website Merlin can't connect (./built.ts). Null: not said yet. */
  built: null | {
    /** A builder of ./hand.ts HAND, or null: a name they typed, or none. */
    key: string | null;
    name: string | null;
    /** Merlin can connect it now. */
    can: boolean;
    alert: "yes" | "no" | null;
    /** Merlin's line for that website. Null: visits aren't counted. */
    line: string | null;
    saw: { link: "yes" | "no" | "blind" | "said"; line: boolean | null } | null;
  };
}
/** Seen in the menu by the public website itself. */
const seen = (c: SiteConn) => c.saw?.r === "added" || c.saw?.r === "there";
function viewOf(s: State, memberId: string, origin: string): SiteView {
  const b = bookIn(s, memberId);
  const c = b?.site;
  const link = b?.home?.on && b.slug ? aroundOf(b.slug, root(origin), ownHostOf(b)).home : "";
  const x = c && builderOf(c.builder);
  const u = b?.built;
  return {
    can: CONNECTS.filter((k) => BUILDERS[k].ready()).map((k) => ({ key: k, name: BUILDERS[k].name })),
    link,
    site: u?.site || b?.company?.site || "",
    visits: visitorSitesOn(),
    built: !u ? null : {
      key: handOf(u.b)?.key ?? null,
      name: handOf(u.b)?.name ?? u.b,
      can: canConnect(u.b),
      alert: u.alert ?? null,
      line: u.track && visitorSitesOn() ? siteLine(root(origin), u.track) : null,
      saw: u.saw ? { link: u.saw.link, line: u.saw.line } : null,
    },
    at: !c || !x ? null : {
      builder: { key: x.key, name: x.name },
      step: !c.site ? "pick" : c.draft ? "draft" : c.out ? "publish" : c.saw && seen(c) ? "on" : c.saw || c.no ? "hand" : !c.put ? "add" : c.upAt ? "look" : "publish",
      ...(!c.site && c.pick ? { sites: c.pick.map(({ id, name, url }) => ({ id, name, url })) } : {}),
      ...(c.site ? { url: c.site.url } : {}),
      ...(seen(c) ? {} : c.no ? { why: c.no } : c.saw ? { why: c.saw.r } : {}),
      ...(c.later && !c.upAt ? { later: true as const } : {}),
      ...(x.live ? { live: true as const } : {}),
      ...(x.menu?.seen === "script" ? { opens: true as const } : {}),
      ...(x.draft ? { asks: true as const } : {}),
      ...(c.draft ? { draft: { way: c.draft.way, ...(c.draft.lines ? { lines: c.draft.lines } : {}) } } : {}),
      ...(c.out ? { out: true as const } : {}),
      ...(c.line && !c.line.saw && visitorSitesOn() ? { line: siteLine(root(origin), c.line.key) } : {}),
      track: !!(c.put?.track || c.line?.saw),
      ...(c.put && link && c.put.url !== link ? { old: true as const } : {}),
      ...(c.ended ? { ended: c.upAt || c.saw ? ("up" as const) : ("in" as const) } : {}),
    },
  };
}
async function mine(token: string | null) {
  if (!siteConnectOn()) throw new EvidenceProblem("Not found.", 404);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = caseParts.meOf(seed, s, token);
  return { s, me, b: bookIn(s, me.id) };
}
export async function siteView(token: string | null, origin: string): Promise<SiteView> {
  const { s, me } = await mine(token);
  return viewOf(s, me.id, origin);
}

/** Something of Merlin's is on that website, or on its way there. */
const holds = (c: SiteConn | undefined): boolean => !!c && !!(c.put || c.draft || c.lines?.length || c.out);
const oneFirst = (c: SiteConn) => new EvidenceProblem(`Disconnect ${c.site ? new URL(c.site.url).hostname : "your website"} first.`, 409);
/** Sealed keys end at the builder they are from, and nowhere else. */
async function endAt(builder: string, sealed: readonly string[]): Promise<void> {
  const x = builderOf(builder);
  for (const k of sealed) {
    const key = unseal(k);
    if (x && key) await x.end(key);
  }
}
/** What went wrong at a builder, in the member's words. */
function said(e: unknown, name: string): EvidenceProblem {
  const why = e instanceof SiteProblem ? e.why : "down";
  const [m, status] = ({
    plan: [`Your ${name} plan doesn’t allow this.`, 402],
    key: [`${name} ended the connection. Connect it again.`, 401],
    busy: [`${name} allows one publish a minute. Try again in a minute.`, 429],
    refused: [`${name} didn’t allow this.`, 409],
    down: [`${name} didn’t answer. Try again in a minute.`, 503],
    none: ["Merlin couldn’t find your menu.", 409],
    same: ["Your menu has a Case studies link already.", 409],
    role: [`Your ${name} account can’t change the menu.`, 409],
    more: [`${name} changed more than Merlin asked for.`, 409],
    credits: [`You’re out of ${name} credits.`, 402],
  } as const)[why];
  return Object.assign(new EvidenceProblem(m, status === 401 ? 409 : status), { why });
}
const renewing = new Map<string, Promise<string>>();
/** The key to use now. One that ends soon is changed for a new one first, once for however many ask, and kept before it is used. Unsealed; `sealed` is as it is kept. */
async function keyNow(memberId: string, c: SiteConn, x: SiteBuilder): Promise<{ key: string; sealed: string }> {
  const key = unseal(c.keys);
  if (!key) throw new SiteProblem("key");
  if (!x.fresh) return { key, sealed: c.keys };
  const go = async () => {
    const n = await x.fresh!(key);
    if (!n) return c.keys;
    const sealed = seal(n);
    return T.mutate((d) => {
      const y = bookIn(d, memberId)?.site;
      if (y?.keys === c.keys) y.keys = sealed;
      return y?.keys === sealed ? sealed : c.keys;
    });
  };
  const p = renewing.get(c.keys) ?? renewing.set(c.keys, go().finally(() => renewing.delete(c.keys))).get(c.keys)!;
  const sealed = await p;
  return { key: unseal(sealed)!, sealed };
}
/** Asks a builder outside the state, then keeps what came of it while the connection is still the same one. */
async function withSite(token: string | null, origin: string, work: (c: SiteConn & { site: SiteRef }, x: SiteBuilder, key: string, link: string, memberId: string) => Promise<(c: SiteConn) => void>): Promise<SiteView> {
  const { s, me, b } = await mine(token);
  const c = b?.site;
  const x = c && builderOf(c.builder);
  if (!c || !x || !c.site) throw new EvidenceProblem("Connect your website first.", 409);
  let sealed = c.keys;
  let keep: ((c: SiteConn) => void) | null = null;
  let more: MoreLine[] = [];
  try {
    const k = await keyNow(me.id, c, x);
    const key = k.key;
    sealed = k.sealed;
    keep = await work(c as SiteConn & { site: SiteRef }, x, key, viewOf(s, me.id, origin).link, me.id);
  } catch (e) {
    if (e instanceof EvidenceProblem) throw e;
    // The key is no good, and the member connects again. A website with something of Merlin's on it is not forgotten.
    if (e instanceof SiteProblem && e.why === "key") {
      await T.mutate((d) => {
        const y = bookIn(d, me.id);
        if (!y?.site || y.site.keys !== sealed) return;
        if (!holds(y.site)) return void delete y.site;
        y.site.ended = true;
        delete y.site.also;
      });
      await endAt(c.builder, c.also ?? []);
    }
    // Merlin's link can't go in there: said once, and it is theirs to add by hand.
    const no = BY_HAND.find((k) => e instanceof SiteProblem && e.why === k);
    if (!no) throw said(e, x.name);
    more = e instanceof SiteProblem ? e.more : [];
    keep = (d) => {
      // A draft to take the link out changes nothing of the link that is there.
      if (d.draft?.way !== "out") d.no = no;
      delete d.draft;
    };
  }
  return T.mutate((d) => {
    const y = bookIn(d, me.id);
    if (y?.site?.keys === sealed) keep!(y.site);
    const view = viewOf(d, me.id, origin);
    // A long one is cut at 40, and says how many more there are.
    if (view.at && more.length) view.at.more = [...more.slice(0, 40).map((l) => ({ ...l, line: l.line.slice(0, 300) })), ...(more.length > 40 ? [{ file: "", line: `${more.length - 40} more`, add: null }] : [])];
    return view;
  });
}

/* ---------- the yes ---------- */

export async function startSite(token: string | null, builder: unknown, site: unknown, origin: string, nowMs = Date.now()): Promise<{ url: string; cookie: string }> {
  const { me, b } = await mine(token);
  const x = builderOf(builder);
  if (!x?.ready()) throw new EvidenceProblem("Merlin can’t connect that website yet.", 503);
  if (!b?.home?.on) throw new EvidenceProblem("Publish your Proof page first.", 409);
  if (b.site && holds(b.site) && !(b.site.ended && b.site.builder === x.key)) throw oneFirst(b.site);
  const state = randomBytes(24).toString("base64url");
  const to = await x.ask({ state, back: backAt(x, origin), site: typeof site === "string" ? site.slice(0, 200) : "" }).catch((e) => {
    throw e instanceof SiteProblem && e.why === "refused" ? new EvidenceProblem("Your website didn’t let Merlin connect.", 409) : said(e, x.name);
  });
  return { url: to.url, cookie: seal(JSON.stringify({ s: state, m: me.id, t: hash(token ?? ""), b: x.key, x: nowMs + STATE_MS, k: to.keep })) };
}
const g = globalThis as typeof globalThis & { __rnSiteUsed?: Map<string, number> };
const used = (g.__rnSiteUsed ??= new Map<string, number>());
/** The state came back to the browser, the session and the member it was made for, in time, once. */
function stateOk(cookie: string | null, raw: string | null, token: string, memberId: string, builder: string, nowMs: number): { keep?: string } | null {
  let j: { s?: unknown; m?: unknown; t?: unknown; b?: unknown; x?: unknown; k?: unknown } | null = null;
  try {
    j = parseOwn(unseal(cookie) ?? "null");
  } catch {
    return null;
  }
  if (!j || !raw || raw.length > 200 || typeof j.s !== "string" || !same(j.s, raw)) return null;
  for (const [k, till] of used) if (till <= nowMs) used.delete(k);
  if (used.has(hash(raw))) return null;
  used.set(hash(raw), nowMs + STATE_MS);
  return typeof j.x === "number" && j.x > nowMs && j.m === memberId && j.t === hash(token) && j.b === builder ? { ...(typeof j.k === "string" ? { keep: j.k } : {}) } : null;
}
/** "first": another website is connected, and has Merlin's link. */
export type Back = "connected" | "denied" | "failed" | "first";
export async function finishSite(token: string | null, builder: string, q: URLSearchParams, cookie: string | null, origin: string, nowMs = Date.now()): Promise<Back> {
  const x = builderOf(builder);
  if (!siteConnectOn() || !x?.ready() || !token) return "failed";
  const { me } = await mine(token);
  const yes = stateOk(cookie, q.get("state"), token, me.id, x.key, nowMs);
  if (!yes) return "failed";
  if (q.get("error")) return "denied";
  let key: string | null = null;
  try {
    key = await x.keys(q, backAt(x, origin), yes.keep);
    if (!key) return "failed";
    const own = registrable(new URL(publicBase() ?? "https://merlin.revenuenomad.com").hostname);
    const sites = (await x.sites(key)).filter((r) => siteLet(r.hosts) && !r.hosts.some((h) => registrable(h) === own));
    return await keepYes(me.id, x, key, sites, nowMs);
  } catch (e) {
    if (key) await keepYes(me.id, x, key, [], nowMs);
    if (!(e instanceof SiteProblem)) throw e;
    return "failed";
  }
}
/**
 * The yes is kept, or it is not and its key ends. One website at a time: while Merlin has something on one, a yes for another is
 * refused. The same website again takes the new key and keeps what is known of it.
 */
async function keepYes(memberId: string, x: SiteBuilder, key: string, sites: SiteRef[], nowMs: number): Promise<Back> {
  const sealed = seal(key);
  /** Keys nobody uses any more, each with the builder it is from. */
  const over: [string, string[]][] = [];
  const back = await T.mutate((d): Back => {
    over.length = 0;
    const b = bookIn(d, memberId);
    const was = b?.site;
    const twin = was?.builder === x.key ? was : null;
    const again = !!twin && unseal(twin.keys) === key;
    /** One that is not the key in use: ended now, or with the one in use when that is safer. */
    const aside = (c: SiteConn | null | undefined, k: string) => void (c && x.whole ? (c.also = [...(c.also ?? []), k]) : over.push([x.key, [k]]));
    const no = (why: Back): Back => {
      if (!again) aside(twin, sealed);
      return why;
    };
    if (!b?.home?.on || !sites.length) return no("failed");
    if (was && holds(was)) {
      if (!twin || !sites.some((r) => r.id === was.site?.id)) return no("first");
      if (!again) {
        const old = was.keys;
        was.keys = sealed;
        delete was.ended;
        aside(was, old);
      }
      return "connected";
    }
    const theirs = b.company?.site;
    const one = sites.length === 1 ? sites[0] : sites.find((r) => theirs && r.hosts.some((h) => h === theirs || h === `www.${theirs}`));
    b.site = { builder: x.key, keys: sealed, at: iso(nowMs), ...(twin?.also ? { also: twin.also } : {}), ...(one ? { site: one } : { pick: sites }) };
    if (twin && !again) aside(b.site, twin.keys);
    if (was && !twin) over.push([was.builder, [was.keys, ...(was.also ?? [])]]);
    return "connected";
  });
  for (const [builder, k] of over) await endAt(builder, k);
  return back;
}
export async function pickSite(token: string | null, id: unknown, origin: string): Promise<SiteView> {
  const { me } = await mine(token);
  return T.mutate((d) => {
    const c = bookIn(d, me.id)?.site;
    const one = c?.pick?.find((r) => r.id === id);
    if (!c || !one) throw new EvidenceProblem("Pick a website from the list.");
    c.site = one;
    delete c.pick;
    return viewOf(d, me.id, origin);
  });
}

/* ---------- the link ---------- */

/** The line that says who visits, where the member's visits are counted and this website is theirs to count. Never a reason to stop. */
export async function lineFor(memberId: string, host: string, origin: string): Promise<{ key: string; line: string } | null> {
  if (!visitorSitesOn()) return null;
  try {
    const r = await (await import("../visitors/store")).addWebsite(memberId, host);
    return r.ok ? { key: r.key, line: siteLine(root(origin), r.key) } : null;
  } catch {
    return null;
  }
}
/** The menu link and the line go to the builder. Nothing is public yet. */
export const putSite = (token: string | null, origin: string): Promise<SiteView> =>
  withSite(token, origin, async (c, x, key, link, memberId) => {
    if (!link) throw new EvidenceProblem("Publish your Proof page first.", 409);
    if (c.draft) throw new EvidenceProblem("There’s already a change waiting.", 409);
    const l = await lineFor(memberId, new URL(c.site.url).hostname, origin);
    if (x.draft) {
      const d = await x.draft.start(key, c.site, { way: "in", url: link, line: l?.line ?? null });
      return (y) => {
        delete y.no;
        y.draft = { way: "in", ...d, at: iso(Date.now()), url: link, ...(l ? { track: l.key, line: l.line } : {}) };
      };
    }
    const marks = await x.put(key, c.site, { url: link, origin: root(origin), line: inPage(x) ? null : (l?.line ?? null), ...(c.put ? { was: c.put.marks } : {}) });
    // Public already, so Merlin looks at once.
    const p = inPage(x) ? await fetchHomepage(new URL(c.site.url).hostname) : null;
    return (d) => {
      d.put = { url: link, marks, ...(l && !inPage(x) ? { track: l.key } : {}) };
      delete d.saw;
      delete d.no;
      delete d.upAt;
      delete d.later;
      delete d.look;
      if (!x.live) return;
      d.upAt = iso(Date.now());
      if (!inPage(x)) return;
      if (l) d.line = { key: l.key, ...(p?.ok && p.html.includes(l.key) ? { saw: true as const } : {}) };
      if (p?.ok && linkIn(p.html, p.url, link, p.truncated) === "yes") d.saw = { r: "there", at: iso(Date.now()) };
    };
  });

/* ---------- a builder that writes the change itself ---------- */

const wantOf = (c: SiteConn): Parameters<NonNullable<SiteBuilder["draft"]>["look"]>[3] => (c.draft!.way === "out" ? { way: "out", lines: c.lines ?? [] } : { way: "in", url: c.draft!.url, line: c.draft!.line ?? null });
/** Whether the draft is written. One that holds anything beside what was asked is refused there, and never shown as something to accept. */
export const draftSite = (token: string | null, origin: string, nowMs = Date.now()): Promise<SiteView> =>
  withSite(token, origin, async (c, x, key) => {
    const w = c.draft;
    if (!w || w.lines || !x.draft) return () => undefined;
    try {
      const lines = await x.draft.look(key, c.site, w, wantOf(c));
      if (lines) return (d) => void (d.draft?.id === w.id && (d.draft.lines = lines));
      if (nowMs - Date.parse(w.at) < DRAFT_MS) return () => undefined;
      throw new SiteProblem("refused");
    } catch (e) {
      if (!(e instanceof SiteProblem) || (e.why !== "more" && e.why !== "refused")) throw e;
      await x.draft.reject(key, c.site, w).catch(() => undefined);
      if (e.why === "more") throw e;
      // It was never written. The view says so by having no draft any more.
      return (d) => void (d.draft?.id === w.id && delete d.draft);
    }
  });
/** Their yes or no to the lines they read. Read again first: what is accepted is what they saw. */
export const acceptSite = (token: string | null, yes: unknown, origin: string): Promise<SiteView> =>
  withSite(token, origin, async (c, x, key) => {
    const w = c.draft;
    if (!w || !x.draft || (yes === true && !w.lines)) throw new EvidenceProblem("That change isn’t ready yet.", 409);
    if (yes !== true) {
      await x.draft.reject(key, c.site, w);
      return (d) => void delete d.draft;
    }
    let more: MoreLine[] = [];
    const now = await x.draft.look(key, c.site, w, wantOf(c)).catch((e) => {
      if (e instanceof SiteProblem && e.why === "more") return void (more = e.more);
      throw e;
    });
    if (JSON.stringify(now) !== JSON.stringify(w.lines)) {
      await x.draft.reject(key, c.site, w).catch(() => undefined);
      throw new SiteProblem("more", 0, more);
    }
    await x.draft.accept(key, c.site, w);
    return (d) => {
      delete d.draft;
      delete d.upAt;
      delete d.later;
      delete d.saw;
      if (w.way === "out") {
        delete d.put;
        delete d.lines;
        d.out = true;
        return;
      }
      d.put = { url: w.url, marks: {}, ...(w.track ? { track: w.track } : {}) };
      d.lines = w.lines;
    };
  });
/** "Ask Lovable to take it out": a draft again, for their credits, so only ever their own press. */
export const outSite = (token: string | null, origin: string): Promise<SiteView> =>
  withSite(token, origin, async (c, x, key) => {
    if (!x.draft || !c.put || !c.lines?.length || c.draft) throw new EvidenceProblem("There’s nothing to remove.", 409);
    const d = await x.draft.start(key, c.site, { way: "out", lines: c.lines });
    return (y) => void (y.draft = { way: "out", ...d, at: iso(Date.now()), url: y.put?.url ?? "" });
  });

/** The member pressed "Publish my website". Nothing else calls a builder's publish but `offSite`, which is a press too. */
export const publishSite = (token: string | null, origin: string, nowMs = Date.now()): Promise<SiteView> =>
  withSite(token, origin, async (c, x, key) => {
    if ((!c.put && !c.out) || c.draft) throw new EvidenceProblem("Connect your website first.", 409);
    await x.publish(key, c.site);
    // The link is off the website, so Merlin has nothing more to do there.
    if (c.out) {
      await x.end(key);
      await endAt(x.key, c.also ?? []);
    }
    return (d) => {
      d.upAt = iso(nowMs);
      delete d.later;
      delete d.saw;
    };
  }).then((v) => (v.at?.out ? endOut(token, origin) : v));
const endOut = async (token: string | null, origin: string): Promise<SiteView> => {
  const { me } = await mine(token);
  return T.mutate((d) => {
    const y = bookIn(d, me.id);
    if (y?.site?.out && y.site.upAt) delete y.site;
    return viewOf(d, me.id, origin);
  });
};
export const laterSite = (token: string | null, origin: string): Promise<SiteView> => withSite(token, origin, async () => (d) => void (d.upAt || (d.later = true)));

/* ---------- the look ---------- */

/** An address to open on their website: the code after the # makes the script say what it did, for 30 minutes. */
export async function lookSite(token: string | null, origin: string, nowMs = Date.now()): Promise<{ open: string }> {
  const { me } = await mine(token);
  const code = randomBytes(24).toString("base64url");
  return T.mutate((d) => {
    const c = bookIn(d, me.id)?.site;
    if (!c?.site || !c.put) throw new EvidenceProblem("Connect your website first.", 409);
    c.look = { h: hash(code), at: iso(nowMs) };
    return { open: `${c.site.url}/#merlin=${code}` };
  });
}
/** The website's own page says what the script did. Anyone may call this: only the code, made for one member and used once, says whose it is. */
export async function seenSite(raw: { c?: unknown; r?: unknown; v?: unknown } | null, nowMs = Date.now()): Promise<boolean> {
  const r = OUTCOMES.find((o) => o === raw?.r);
  if (!siteConnectOn() || !r || typeof raw?.c !== "string" || !/^[\w-]{20,64}$/.test(raw.c)) return false;
  const h = hash(raw.c);
  const live = (c: SiteConn | undefined) => !!c?.look && c.look.h === h && nowMs - Date.parse(c.look.at) < LOOK_MS;
  if (!Object.values((await loadState()).proof?.by ?? {}).some((b) => live(b.site))) return false;
  return T.mutate((d) => {
    const c = Object.values(d.proof?.by ?? {}).find((b) => live(b.site))?.site;
    if (!c) return false;
    delete c.look;
    // In the page but nowhere to be seen: the menu had no place for it.
    c.saw = { r: r === "added" && raw.v !== true ? "none" : r, at: iso(nowMs) };
    return true;
  });
}

/* ---------- the way out ---------- */

/** Merlin's link or script is on the public website. One that can't be read counts as there: better one publish too many than a link left behind. */
async function isUp(site: SiteRef, put: { url: string }): Promise<boolean> {
  const p = await fetchHomepage(new URL(site.url).hostname);
  return !p.ok || p.truncated || p.html.includes(put.url) || /merlin(casestudies|visits)/i.test(p.html);
}
/** "Take it off": what Merlin added goes, the website is published without it, and Merlin's access ends. */
export async function offSite(token: string | null, origin: string): Promise<SiteView> {
  const { me, b } = await mine(token);
  const c = b?.site;
  const x = c && builderOf(c.builder);
  const k = c && x && (await keyNow(me.id, c, x).catch((e) => {
    if (e instanceof SiteProblem && e.why === "key") return null;
    throw said(e, x.name);
  }));
  const key = k?.key;
  // What Merlin put there is public and can only be taken out with a key.
  const up = !!c && ((!!c.put && !x?.draft && !!(c.upAt || c.saw || c.later)) || (!!c.ended && holds(c)));
  let stays = up && !key;
  if (c && x && key) {
    try {
      // A change they never accepted goes. One they did stays until they ask for it to go: that costs them there.
      if (c.site && c.draft) await x.draft?.reject(key, c.site, c.draft);
      if (c.site && c.put && !x.draft) {
        await x.takeOut(key, c.site, c.put);
        // Public only once it was published, by Merlin or by them.
        if (c.upAt || c.saw || c.later || (await isUp(c.site, c.put))) await x.publish(key, c.site);
      }
    } catch (e) {
      // Without a key there is nothing more Merlin can do there. Anything else is tried again, connected as it was.
      if (!(e instanceof SiteProblem) || e.why !== "key") throw said(e, x.name);
      stays = up;
    }
    await x.end(key);
  }
  if (c) await endAt(c.builder, c.also ?? []);
  return T.mutate((d) => {
    const y = bookIn(d, me.id);
    if (y && c && (y.site?.keys === c.keys || y.site?.keys === k?.sealed)) delete y.site;
    return { ...viewOf(d, me.id, origin), ...(x && stays ? { left: x.name } : {}) };
  });
}
/** Account closed, inside the caller's mutate: the keys go now. Merlin's code is taken out and its access ends after. No publish: nobody pressed one. */
export function forgetSiteIn(s: State, memberId: string): void {
  const b = bookIn(s, memberId);
  const c = b?.site;
  if (!b || !c) return;
  delete b.site;
  const x = builderOf(c.builder);
  const key = unseal(c.keys);
  if (!x || !key) return;
  setTimeout(() => void (async () => {
    if (c.site && c.draft) await x.draft?.reject(key, c.site, c.draft).catch(() => undefined);
    if (c.site && c.put) await x.takeOut(key, c.site, c.put).catch(() => undefined);
    await x.end(key);
    await endAt(c.builder, c.also ?? []);
  })(), 0);
}
