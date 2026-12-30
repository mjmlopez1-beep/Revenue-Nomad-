/**
 * Webflow (developers.webflow.com, read Dec 29, 2026). A normal app can't edit a menu there: nothing in Webflow's Data API makes a link,
 * so Merlin's script adds it when a page opens (./menuScript.ts). BY_SCRIPT is that part alone: a Merlin panel inside Webflow can take
 * its place.
 *
 * Webflow is asked for nothing but CALLS. scripts/test-site.mts fails on any other address, and on a publish without the member's press.
 * A log never holds a key, a website or what Webflow answered: only which call failed and its status.
 *
 * Owner setup, once: a Webflow app "Merlin" of the type Data Client with the redirect address
 * `${RN_PUBLIC_URL}/api/integrations/webflow/callback` and SCOPES, then WEBFLOW_CLIENT_ID and WEBFLOW_CLIENT_SECRET.
 */
import { bodyOf } from "../ownKeys";
import { menuScript } from "./menuScript";
import { SiteProblem, type MenuPart, type SiteBuilder, type SiteRef } from "./types";

export const SCOPES = ["sites:read", "sites:write", "custom_code:read", "custom_code:write"] as const;
export const CALLBACK_PATH = "/api/integrations/webflow/callback";
const YES = "https://webflow.com/oauth/authorize";
const API = "https://api.webflow.com";
/** Every address Merlin asks Webflow. ":s" is the website's id. */
export const CALLS = {
  swap: ["POST", `${API}/oauth/access_token`],
  end: ["POST", "https://webflow.com/oauth/revoke_authorization"],
  sites: ["GET", `${API}/v2/sites`],
  scripts: ["GET", `${API}/v2/sites/:s/registered_scripts`],
  code: ["GET", `${API}/v2/sites/:s/custom_code`],
  register: ["POST", `${API}/v2/sites/:s/registered_scripts/inline`],
  apply: ["PUT", `${API}/v2/sites/:s/custom_code`],
  publish: ["POST", `${API}/v2/sites/:s/publish`],
  clear: ["DELETE", `${API}/v2/sites/:s/custom_code`],
} as const;
/** Our two scripts' names there: letters and digits only. */
export const NAMES = { menu: "MerlinCaseStudies", line: "MerlinVisits" } as const;

const app = () => ({ id: (process.env.WEBFLOW_CLIENT_ID ?? "").trim(), secret: (process.env.WEBFLOW_CLIENT_SECRET ?? "").trim() });
/** A made-up Webflow on this machine, for the suites. Any other address is ignored. */
const fake = () => ((u) => (/^http:\/\/127\.0\.0\.1:\d+$/.test(u) ? u : ""))(process.env.RN_WEBFLOW_FAKE ?? "");
const at = (u: string) => (fake() ? u.replace(/^https:\/\/(api\.)?webflow\.com/, fake()) : u);

async function call(what: keyof typeof CALLS, key: string | null, site: string, body?: unknown): Promise<Record<string, unknown>> {
  const [method, path] = CALLS[what];
  if (site && !/^[0-9a-f]{24}$/i.test(site)) throw new SiteProblem("refused");
  let status = 0;
  let j: Record<string, unknown> = {};
  try {
    const r = await fetch(at(path.replace(":s", site)), {
      method,
      headers: { accept: "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000),
    });
    status = r.status;
    j = ((await bodyOf(r).catch(() => null)) as Record<string, unknown> | null) ?? {};
    if (r.ok) return j;
    if (status === 404 && (what === "code" || what === "clear")) throw new SiteProblem("refused", status);
  } catch (e) {
    if (e instanceof SiteProblem) throw e;
    // Said below, without what it was about.
  }
  console.error(`website: Webflow could not ${what} (${status || "no answer"})`);
  const said = `${j.code ?? ""} ${j.message ?? ""}`.toLowerCase();
  if (status === 401) throw new SiteProblem("key", status);
  if (status === 429) throw new SiteProblem("busy", status);
  if (!status || status >= 500) throw new SiteProblem("down", status);
  // How Webflow says a plan has no custom code is not in its docs: these are the words such an answer could have.
  throw new SiteProblem(status === 402 || (!/scope/.test(said) && /\b(plan|upgrade|hosting|paid)\b/.test(said)) ? "plan" : "refused", status);
}

const BY_SCRIPT: MenuPart = { seen: "script", code: (url, origin) => menuScript({ url, origin }) };

/** Nothing of Merlin's is there. */
const none = (e: unknown): Record<string, unknown> => {
  if (e instanceof SiteProblem && e.status === 404) return {};
  throw e;
};
type Applied = { id: string; version: string; location: string; attributes?: unknown };
const bare = (x: Applied) => ({ id: x.id, version: x.version, location: x.location, ...(x.attributes ? { attributes: x.attributes } : {}) });
const list = <T,>(j: Record<string, unknown>, k: string) => (Array.isArray(j[k]) ? (j[k] as T[]) : []);
const text = (x: unknown) => (typeof x === "string" ? x : "");
/** The version after the highest one: a version there never changes once it is registered. */
const nextVersion = (all: readonly string[]) => ((m) => `1.0.${m + 1}`)(Math.max(-1, ...all.map((v) => Number(/^1\.0\.(\d+)$/.exec(v)?.[1] ?? -1))));
/** Their own domains the website is public on. */
const shown = (x: Record<string, unknown>) => list<Record<string, unknown>>(x, "customDomains").filter((d) => text(d.lastPublished));
const inTag = (line: string) => line.replace(/^<script>|<\/script>$/g, "");

export const webflow: SiteBuilder = {
  key: "webflow",
  name: "Webflow",
  menu: BY_SCRIPT,
  // Its docs don't say whether ending one key ends the others (read Dec 30, 2026).
  whole: true,
  ready: () => !!app().id && !!app().secret,
  spot: (html) => /\sdata-wf-(site|page|domain)=|<meta[^>]+content="Webflow"/i.test(html),
  ask: async ({ state, back }) => ({ url: `${at(YES)}?${new URLSearchParams({ response_type: "code", client_id: app().id, redirect_uri: back, state, scope: SCOPES.join(" ") }).toString().replace(/\+/g, "%20")}` }),
  async keys(q, back) {
    const code = q.get("code");
    if (!code || code.length > 2000) return null;
    const j = await call("swap", null, "", { client_id: app().id, client_secret: app().secret, code, grant_type: "authorization_code", redirect_uri: back });
    const key = text(j.access_token);
    return key && key.length < 4000 ? key : null;
  },
  async sites(key) {
    const j = await call("sites", key, "");
    return list<Record<string, unknown>>(j, "sites").flatMap((x): SiteRef[] => {
      const short = text(x.shortName).toLowerCase();
      if (!/^[0-9a-f]{24}$/i.test(text(x.id)) || !/^[a-z0-9-]{1,80}$/.test(short)) return [];
      const own = shown(x).map((d) => text(d.url).toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter((h) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h));
      const main = own.find((h) => h.startsWith("www.")) ?? own[0] ?? `${short}.webflow.io`;
      return [{ id: text(x.id), name: text(x.displayName).slice(0, 80) || main, url: `https://${main}`, hosts: [...own, `${short}.webflow.io`] }];
    }).slice(0, 50);
  },
  async put(key, site, { url, origin, line }) {
    const have = list<{ displayName?: string; version?: string }>(await call("scripts", key, site.id), "registeredScripts");
    const on = list<Applied>(await call("code", key, site.id).catch(none), "scripts");
    const marks: Record<string, string> = {};
    const mine: Applied[] = [];
    for (const [k, code] of [["menu", BY_SCRIPT.code(url, origin)], ["line", line ? inTag(line) : null]] as const) {
      if (!code) continue;
      const version = nextVersion(have.filter((x) => x.displayName === NAMES[k]).map((x) => text(x.version)));
      const r = await call("register", key, site.id, { sourceCode: code, version, displayName: NAMES[k], canCopy: false });
      const id = text(r.id);
      if (!id) throw new SiteProblem("down");
      mine.push({ id, version: text(r.version) || version, location: "footer" });
      marks[k] = id;
    }
    // This replaces the list of Merlin's own scripts there, so an older one goes and nothing else does.
    const ids = new Set([...mine.map((x) => x.id), ...Object.values(NAMES).map((n) => n.toLowerCase())]);
    await call("apply", key, site.id, { scripts: [...on.filter((x) => !ids.has(x.id)).map(bare), ...mine] });
    return marks;
  },
  async publish(key, site) {
    // Where it is public now, so a publish opens no address that was not. Without a domain of their own it is Webflow's own.
    const now = list<Record<string, unknown>>(await call("sites", key, ""), "sites").find((x) => x.id === site.id);
    if (!now) throw new SiteProblem("key");
    const ids = shown(now).map((d) => text(d.id)).filter(Boolean);
    await call("publish", key, site.id, ids.length ? { customDomains: ids, publishToWebflowSubdomain: false } : { publishToWebflowSubdomain: true });
  },
  // Merlin's own two go. Anything else on the list stays, so the list is emptied only when nothing else is on it.
  async takeOut(key, site) {
    const mine = Object.values(NAMES).map((n) => n.toLowerCase());
    const rest = list<Applied>(await call("code", key, site.id).catch(none), "scripts").filter((x) => !mine.includes(x.id));
    await (rest.length ? call("apply", key, site.id, { scripts: rest.map(bare) }) : call("clear", key, site.id).catch(none));
  },
  end: (key) => call("end", null, "", { client_id: app().id, client_secret: app().secret, access_token: key }).then((j) => j.did_revoke === true, () => false),
};
