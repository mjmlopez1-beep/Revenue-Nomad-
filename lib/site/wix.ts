/**
 * Wix (dev.wix.com, read through search on Dec 29, 2026; never tried on a real website). An app there puts one piece of code on a
 * website: the code is written once in the app's own settings (`wixCode`), with two blanks that Merlin fills for each member, their
 * Proof page's address and their line's key. Wix gives an app no way to add a menu item, so the code adds the link when a page opens
 * (./menuScript.ts), and it is on the website at the member's own press (`live`).
 *
 * Wix is asked for nothing but CALLS. A log never holds a key, a website or what Wix answered.
 *
 * Owner setup, once: a Wix app "Merlin" with one embedded script, whose code is `wixCode(<RN_PUBLIC_URL>)`
 * (npx tsx scripts/wix-code.mts prints it), the permission to manage embedded scripts and to read the website's address, then
 * WIX_APP_ID, WIX_APP_SECRET and, while the app is not in Wix's market, WIX_SHARE_ID.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { bodyOf, parseOwn } from "../ownKeys";
import { siteLine } from "../visitors/script";
import { menuScript } from "./menuScript";
import { SiteProblem, type MenuPart, type SiteBuilder } from "./types";

const API = "https://www.wixapis.com";
const YES = "https://www.wix.com/app-installer";
export const CALLS = {
  key: ["POST", `${API}/oauth2/token`],
  site: ["GET", `${API}/apps/v1/instance`],
  code: ["POST", `${API}/apps/v1/scripts`],
} as const;
type Row = Record<string, unknown>;
const row = (x: unknown): Row => (x && typeof x === "object" && !Array.isArray(x) ? (x as Row) : {});
const text = (x: unknown) => (typeof x === "string" ? x : "");
const env = (k: string) => (process.env[k] ?? "").trim();
/** A made-up Wix on this machine, for the suites. Any other address is ignored. */
const fake = () => ((u) => (/^http:\/\/127\.0\.0\.1:\d+$/.test(u) ? u : ""))(env("RN_WIX_FAKE"));
const at = (u: string) => (fake() ? u.replace(/^https:\/\/www\.wix(apis)?\.com/, fake()) : u);
/** No line for this website: visits aren't counted. */
const NO_KEY = "none";

/** What the owner pastes into the Wix app, once. The blanks are Wix's own way to write them. */
export const wixCode = (origin: string): string =>
  `<script>${menuScript({ url: "{{page}}", origin })}</script>\n<script>if("{{key}}"!=="${NO_KEY}"){${siteLine(origin, "{{key}}").replace(/^<script>|<\/script>$/g, "")}}</script>`;

async function call(what: keyof typeof CALLS, key: string | null, body?: Row): Promise<Row> {
  const [method, url] = CALLS[what];
  let status = 0;
  try {
    const r = await fetch(at(url), {
      method,
      headers: { accept: "application/json", ...(key ? { authorization: key } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000),
    });
    status = r.status;
    if (r.ok) return row(await bodyOf(r).catch(() => null));
  } catch {
    // Said below, without what it was about.
  }
  console.error(`website: Wix could not ${what} (${status || "no answer"})`);
  if (status === 401 || (what === "key" && status >= 400 && status < 500 && status !== 429)) throw new SiteProblem("key", status);
  if (status === 403) throw new SiteProblem("role", status);
  if (status === 429) throw new SiteProblem("busy", status);
  throw new SiteProblem(!status || status >= 500 ? "down" : "refused", status);
}
/** What is kept is which installation it is. A key for it lasts a few hours, so each piece of work asks for its own and keeps none. */
const open = async (instance: string) => {
  const key = text((await call("key", null, { grant_type: "client_credentials", client_id: env("WIX_APP_ID"), client_secret: env("WIX_APP_SECRET"), instance_id: instance })).access_token);
  if (!key) throw new SiteProblem("down");
  return key;
};
const ID = /^[0-9a-f-]{20,64}$/i;
/** Wix signs which installation it is with the app's secret: "<signature>.<payload>". Without it anyone could name another member's. */
export function signedFor(signed: string, secret: string): string | null {
  const [sig, load, more] = signed.split(".");
  if (!sig || !load || more !== undefined || signed.length > 6000 || !secret) return null;
  const want = createHmac("sha256", secret).update(load).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const id = text(row(parseOwn(Buffer.from(load, "base64url").toString("utf8"))).instanceId);
    return ID.test(id) ? id : null;
  } catch {
    return null;
  }
}
const BY_SCRIPT: MenuPart = { seen: "script", code: (_url, origin) => wixCode(origin) };

export const wix: SiteBuilder = {
  key: "wix",
  name: "Wix",
  live: true,
  menu: BY_SCRIPT,
  /** Off by itself until it was tried on a real website (RN_SITE_WIX=1). */
  ready: () => /^(1|on|true)$/i.test(env("RN_SITE_WIX")) && !!env("WIX_APP_ID") && !!env("WIX_APP_SECRET"),
  spot: (html) => /static\.wixstatic\.com|content="Wix\.com/i.test(html),
  async ask({ state, back }) {
    const to = new URL(back);
    to.searchParams.set("state", state);
    const share = env("WIX_SHARE_ID");
    return { url: `${at(YES)}?${new URLSearchParams({ appId: env("WIX_APP_ID"), ...(share ? { shareUrlId: share } : {}), postInstallationUrl: to.href }).toString()}` };
  },
  async keys(q) {
    const id = signedFor(q.get("signedInstance") ?? "", env("WIX_APP_SECRET"));
    return id && id === q.get("instanceId") ? id : null;
  },
  async sites(instance) {
    const j = await call("site", await open(instance));
    const s = row(j.site);
    let u: URL;
    try {
      u = new URL(text(s.url));
    } catch {
      return [];
    }
    if (u.protocol !== "https:") return [];
    // On a free website the address goes on after the host.
    const url = `${u.origin}${u.pathname.replace(/\/$/, "")}`;
    return [{ id: text(s.siteId) || instance, name: text(s.siteDisplayName).slice(0, 80) || u.hostname, url, hosts: [u.hostname] }];
  },
  async put(instance, _site, { url, line }): Promise<Record<string, string>> {
    const key = /"data-site","([\w-]+)"/.exec(line ?? "")?.[1] ?? NO_KEY;
    await call("code", await open(instance), { properties: { parameters: { page: url, key }, disabled: false } });
    return { code: "1" };
  },
  /** Nothing to publish: the code is on the website once it is put there. */
  publish: async () => undefined,
  async takeOut(instance) {
    await call("code", await open(instance), { properties: { parameters: { page: "", key: NO_KEY }, disabled: true } });
  },
  /** Only the member can remove an app there. Merlin's code is off and nothing of it is kept here. */
  end: async () => false,
};
