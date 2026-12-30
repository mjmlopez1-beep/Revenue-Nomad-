/**
 * WordPress, for Case studies in the member's menu (RN_SITE_CONNECT). No plugin and no app of ours: WordPress's own yes page
 * (wp-admin/authorize-application.php) hands Merlin a password of its own, which the member can end there too. With it Merlin adds one
 * link to the menu in the header: a menu item on a classic theme, one block in the navigation on a block theme. A menu there is public
 * the moment it is saved, so the link goes in at the member's own press (`live`) and never before.
 *
 * The website is the member's to name, so every request goes through lib/about/fetch.ts askJsonAt: https, a public address, no
 * redirect. What is asked is in CALLS and nothing else.
 */
import { parseOwn } from "../ownKeys";
import { askJsonAt, startUrl, testAllowance } from "../about/fetch";
import { LINK_WORDS } from "./menuScript";
import { SiteProblem, type SiteBuilder, type SiteRef } from "./types";

export const CALLS = {
  index: ["GET", "/"],
  me: ["GET", "/wp/v2/users/me?context=edit"],
  self: ["GET", "/wp/v2/users/me/application-passwords/introspect"],
  end: ["DELETE", "/wp/v2/users/me/application-passwords/:i"],
  theme: ["GET", "/wp/v2/themes?status=active"],
  places: ["GET", "/wp/v2/menu-locations"],
  items: ["GET", "/wp/v2/menu-items?per_page=100&menus=:i"],
  add: ["POST", "/wp/v2/menu-items"],
  item: ["GET", "/wp/v2/menu-items/:i?context=edit"],
  drop: ["DELETE", "/wp/v2/menu-items/:i?force=true"],
  parts: ["GET", "/wp/v2/template-parts?context=edit"],
  navs: ["GET", "/wp/v2/navigation?per_page=100&status=publish&context=edit"],
  nav: ["GET", "/wp/v2/navigation/:i?context=edit"],
  save: ["POST", "/wp/v2/navigation/:i"],
} as const;
type Row = Record<string, unknown>;
/** What Merlin keeps, sealed: where the website answers, and the password made for Merlin. */
interface Keys { api: string; home: string; name: string; u: string; p: string }
/** WordPress shows this name beside the password. The id is Merlin's own, the same on every website. */
const APP = { name: "Merlin", id: "5b0f7f0e-6f0b-4b6e-9d53-2f4c8f3b7a11" };

const row = (x: unknown): Row => (x && typeof x === "object" && !Array.isArray(x) ? (x as Row) : {});
const rows = (x: unknown): Row[] => (Array.isArray(x) ? x.map(row) : []);
const text = (x: unknown) => (typeof x === "string" ? x : "");
const raw = (x: unknown) => text(row(x).raw) || text(row(x).rendered);
const host = (u: string) => new URL(u).hostname.toLowerCase().replace(/^www\./, "");

async function call(what: keyof typeof CALLS, k: Keys, id = "", body?: Row): Promise<unknown> {
  const [method, path] = CALLS[what];
  if (id && !/^[\w-]{1,64}$/.test(id)) throw new SiteProblem("refused");
  const r = await askJsonAt(`${k.api.replace(/\/$/, "")}${k.api.includes("?rest_route=") ? path.replace("?", "&") : path}`.replace(":i", id), {
    method, body, auth: `Basic ${Buffer.from(`${k.u}:${k.p}`).toString("base64")}`,
  });
  if (r.status >= 200 && r.status < 300 && r.json !== undefined) return r.json;
  console.error(`website: WordPress could not ${what} (${r.status || "no answer"})`);
  if (r.status === 401) throw new SiteProblem("key", 401);
  if (r.status === 403) throw new SiteProblem("role", 403);
  if (r.status === 404 || r.status === 410) throw new SiteProblem("refused", 404);
  throw new SiteProblem(!r.status || r.status >= 500 || r.status === 429 ? "down" : "refused", r.status);
}
const gone = (e: unknown) => {
  if (e instanceof SiteProblem && e.status === 404) return null;
  throw e;
};
const open = (keys: string): Keys => {
  const k = row(parseOwn(keys));
  return { api: text(k.api), home: text(k.home), name: text(k.name), u: text(k.u), p: text(k.p) };
};

/* ---------- the two kinds of menu ---------- */

/** One link, as WordPress writes it. Taken out again by these same words, so nothing beside it is touched. */
export const blockOf = (url: string): string => `<!-- wp:navigation-link {"label":"${LINK_WORDS}","url":${JSON.stringify(url).replace(/--|</g, (x) => (x === "<" ? "\\u003c" : "\\u002d\\u002d"))},"kind":"custom","isTopLevelLink":true} /-->`;
/** Every link in a navigation: the block as it is written there, its words and where it leads. The editor writes a block its own way when it is saved. */
const linksIn = (raw: string) =>
  [...raw.matchAll(/<!-- wp:navigation-link (\{.*?\}) (?:\/-->|-->(?:(?!<!-- wp:)[\s\S])*?<!-- \/wp:navigation-link -->)/g)].map((m) => {
    try {
      const j = row(parseOwn(m[1]));
      return { block: m[0], label: text(j.label), url: text(j.url) };
    } catch {
      return { block: m[0], label: "", url: "" };
    }
  });
/** Without Merlin's own link to this address. */
const without = (raw: string, url: string) => linksIn(raw).filter((x) => url && x.url === url && x.label === LINK_WORDS).reduce((t, x) => t.split(`\n${x.block}`).join("").split(x.block).join(""), raw);
/** A menu's place that is not the header. */
const NOT_TOP = /foot|social|side|bottom|legal|mobile|handheld|expanded/i;
const TOP = /primary|main|header|top|menu-1|navigation/i;
/** The header's menu, or null when that can't be told. */
export function mainMenu(places: Row): string | null {
  const used = Object.entries(places).map(([k, v]) => ({ name: `${k} ${text(row(v).description)}`, menu: Number(row(v).menu) || 0 })).filter((x) => x.menu && !NOT_TOP.test(x.name));
  const named = used.filter((x) => TOP.test(x.name));
  const ids = new Set((named.length ? named : used).map((x) => x.menu));
  return ids.size === 1 ? String([...ids][0]) : null;
}
/** The navigation the header shows, or null. A header without one named shows the only one there is. */
export function headerNav(parts: Row[], navs: Row[]): string | null {
  const heads = parts.filter((p) => p.area === "header").map((p) => raw(p.content));
  const refs = new Set(heads.flatMap((h) => [...h.matchAll(/<!-- wp:navigation \{[^>]*?"ref":(\d+)/g)].map((m) => m[1])));
  if (refs.size === 1) return [...refs][0];
  if (refs.size || navs.length !== 1 || !heads.some((h) => /<!-- wp:navigation (\{(?![^>]*"ref")[^>]*\} )?\/-->/.test(h))) return null;
  return String(navs[0].id);
}
const theirs = (x: { label: string; url: string }[], url: string) => {
  const same = x.find((i) => i.label.trim().toLowerCase() === LINK_WORDS.toLowerCase());
  if (same && same.url !== url) throw new SiteProblem("same");
};

export const wordpress: SiteBuilder = {
  key: "wordpress",
  name: "WordPress",
  live: true,
  /** Off by itself until it was tried on a real website (RN_SITE_WORDPRESS=1). */
  ready: () => /^(1|on|true)$/i.test((process.env.RN_SITE_WORDPRESS ?? "").trim()),
  spot: (html) => /\/wp-content\/|\/wp-includes\//.test(html),
  /** The website says where its own yes page is. One that has none, or is not on https, can't be connected. */
  async ask({ state, back, site }) {
    const start = startUrl(site, testAllowance());
    const r = start && (await askJsonAt(`${start.origin}/wp-json/`));
    const j = row(r?.json);
    const yes = text(row(row(row(j.authentication)["application-passwords"]).endpoints).authorization);
    if (!start || !yes) throw new SiteProblem("refused", r?.status ?? 0);
    const u = new URL(yes);
    // Only the website they named: nothing it says sends them, or the password, to another one.
    if (host(yes) !== host(start.href) || u.protocol !== start.protocol) throw new SiteProblem("refused");
    const to = new URL(back);
    to.searchParams.set("state", state);
    const no = new URL(to);
    no.searchParams.set("error", "denied");
    for (const [k, v] of [["app_name", APP.name], ["app_id", APP.id], ["success_url", to.href], ["reject_url", no.href]]) u.searchParams.set(k, v);
    return { url: u.href, keep: JSON.stringify({ api: `${u.origin}/wp-json`, home: u.origin, name: text(j.name).replace(/<[^>]*>/g, "").slice(0, 80) }) };
  },
  async keys(q, _back, keep) {
    const [u, p] = [q.get("user_login") ?? "", q.get("password") ?? ""];
    if (!keep || !u || u.length > 200 || !/^[A-Za-z0-9 ]{16,60}$/.test(p)) return null;
    return JSON.stringify({ ...row(parseOwn(keep)), u, p });
  },
  async sites(keys) {
    const k = open(keys);
    const h = new URL(k.home).hostname;
    await call("me", k);
    return [{ id: h, name: k.name || h, url: k.home, hosts: [h] }] satisfies SiteRef[];
  },
  /** Public at once. The link that is there already is left as it is. */
  async put(keys, _site, { url, was }): Promise<Record<string, string>> {
    const k = open(keys);
    if (row(row(await call("me", k)).capabilities).edit_theme_options !== true) throw new SiteProblem("role");
    if (rows(await call("theme", k))[0]?.is_block_theme === true) {
      const id = headerNav(rows(await call("parts", k)), rows(await call("navs", k)));
      if (!id) throw new SiteProblem("none");
      const now = raw(row(await call("nav", k, id)).content);
      const block = blockOf(url);
      if (linksIn(now).some((x) => x.url === url)) return { nav: id, block };
      const rest = without(now, was?.block && was.nav === id ? (linksIn(was.block)[0]?.url ?? "") : "");
      theirs(linksIn(rest), url);
      await call("save", k, id, { content: `${rest.trimEnd()}\n${block}` });
      return { nav: id, block };
    }
    const id = mainMenu(row(await call("places", k)));
    if (!id) throw new SiteProblem("none");
    const now = rows(await call("items", k, id)).map((x) => ({ id: String(x.id), label: raw(x.title), url: text(x.url), at: Number(x.menu_order) || 0, top: !Number(x.parent) }));
    const there = now.find((x) => x.top && x.url === url);
    if (there) return { item: there.id };
    theirs(now.filter((x) => x.top && x.id !== was?.item), url);
    const made = row(await call("add", k, "", { title: LINK_WORDS, url, status: "publish", type: "custom", parent: 0, menus: Number(id), menu_order: Math.max(0, ...now.map((x) => x.at)) + 1 }));
    if (!made.id) throw new SiteProblem("down");
    // The new one is there, so the one to the old address goes.
    if (was?.item && now.some((x) => x.id === was.item && x.label === LINK_WORDS)) await call("drop", k, was.item).catch(gone);
    return { item: String(made.id) };
  },
  publish: async () => undefined,
  /** Merlin's own link, if it is still the one Merlin added. */
  async takeOut(keys, _site, put) {
    const k = open(keys);
    const { nav, block, item } = put.marks;
    if (nav && block) {
      const x = await call("nav", k, nav).catch(gone);
      const now = raw(row(x).content);
      const rest = without(now, put.url);
      if (rest !== now) await call("save", k, nav, { content: rest });
    }
    if (item) {
      const x = row(await call("item", k, item).catch(gone));
      if (text(x.url) === put.url) await call("drop", k, item).catch(gone);
    }
  },
  /** The password made for Merlin is deleted there. */
  async end(keys) {
    try {
      const k = open(keys);
      const id = text(row(await call("self", k)).uuid);
      return !!id && row(await call("end", k, id)).deleted === true;
    } catch {
      return false;
    }
  },
};
