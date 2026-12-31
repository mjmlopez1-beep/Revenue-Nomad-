/**
 * Lovable, for Case studies in the member's menu (RN_SITE_CONNECT). A Lovable website is code that Lovable writes: Merlin asks it for two
 * lines, in a draft of its own. The member sees the lines before anything is accepted, and Merlin refuses the draft itself when there is
 * anything beside them. Asking costs the member some of their Lovable credits, so each one is their own press.
 *
 * What was read (docs.lovable.dev, Dec 29, 2026): the login, the tools and what each is for. What was not: how the tools' answers look.
 * They are read here by the names such answers have, and anything that isn't recognised stops with nothing changed. Off by itself until
 * it was tried on a real project (RN_SITE_LOVABLE=1).
 *
 * Owner setup, once: an OAuth client at Lovable (Workspace settings, Build, Developer) with the redirect address
 * `${RN_PUBLIC_URL}/api/integrations/lovable/callback` and SCOPES, then LOVABLE_CLIENT_ID and LOVABLE_CLIENT_SECRET.
 */
import { createHash, randomBytes } from "node:crypto";
import { ClayMcp } from "../clay/mcp";
import { ClayError } from "../clay/oauth";
import { bodyOf, parseOwn } from "../ownKeys";
import { LINK_WORDS } from "./menuScript";
import { SiteProblem, type ChangedLine, type MoreLine, type SiteBuilder, type SiteRef } from "./types";

export const SCOPES = ["offline", "projects:read", "projects:write", "lovable:mcp"] as const;
const ISSUER = "https://lovable.dev/oauth";
const MCP = "https://mcp.lovable.dev";
/** Every tool Merlin uses there. scripts/test-site-ui.mts fails on any other. */
export const TOOLS = ["list_projects", "create_draft", "send_message", "get_message", "get_diff", "accept_draft", "reject_draft", "deploy_project"] as const;

type Row = Record<string, unknown>;
interface Keys { a: string; r: string | null; till: number; site: string }
const row = (x: unknown): Row => (x && typeof x === "object" && !Array.isArray(x) ? (x as Row) : {});
const text = (x: unknown) => (typeof x === "string" ? x : typeof x === "number" ? String(x) : "");
const app = () => ({ id: (process.env.LOVABLE_CLIENT_ID ?? "").trim(), secret: (process.env.LOVABLE_CLIENT_SECRET ?? "").trim() });
/** A made-up Lovable on this machine, for the suites. Any other address is ignored. */
const fake = () => ((u) => (/^http:\/\/127\.0\.0\.1:\d+$/.test(u) ? u : ""))(process.env.RN_LOVABLE_FAKE ?? "");
const at = (u: string) => (fake() ? u.replace(/^https:\/\/(mcp\.)?lovable\.dev/, fake()) : u);
const open = (keys: string): Keys => {
  const k = row(parseOwn(keys));
  return { a: text(k.a), r: text(k.r) || null, till: Number(k.till) || 0, site: text(k.site) };
};

/* ---------- the login ---------- */

/** Lovable says where its login is. Only an address of its own is used. */
async function door(): Promise<{ yes: string; swap: string; end: string }> {
  const j = row(await fetch(at(`${ISSUER}/.well-known/openid-configuration`), { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? bodyOf(r) : null)).catch(() => null));
  const own = (x: unknown) => ((u) => (u.startsWith(`${ISSUER}/`) || (fake() && u.startsWith(`${fake()}/`)) ? u : ""))(text(x));
  const d = { yes: own(j.authorization_endpoint), swap: own(j.token_endpoint), end: own(j.revocation_endpoint) };
  if (!d.yes || !d.swap) throw new SiteProblem("down");
  return d;
}
async function swap(body: Record<string, string>, site: string, had: string | null): Promise<string> {
  const { id, secret } = app();
  const r = await fetch((await door()).swap, {
    method: "POST", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000),
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ ...body, client_id: id, client_secret: secret }).toString(),
  }).catch(() => null);
  const j = r?.ok ? row(await bodyOf(r).catch(() => null)) : {};
  const a = text(j.access_token);
  if (a && a.length < 8000) return JSON.stringify({ a, r: text(j.refresh_token) || had, till: Date.now() + (Number(j.expires_in) || 3600) * 1000, site } satisfies Keys);
  console.error(`website: Lovable could not log in (${r?.status || "no answer"})`);
  throw new SiteProblem(r && r.status >= 400 && r.status < 500 ? "key" : "down", r?.status ?? 0);
}

/* ---------- the tools ---------- */

async function use(name: (typeof TOOLS)[number], keys: string, args: Row): Promise<{ j: Row; text: string; all: unknown }> {
  const k = open(keys);
  const c = new ClayMcp(at(MCP), () => k.a, async () => Promise.reject(new ClayError("bad_key", 401)));
  let code = "";
  try {
    const r = await c.tool(name, args);
    if (!r.isError) return { j: row(r.data), text: r.text, all: r.data };
    code = /credit/i.test(r.text) ? "no_credits" : "refused";
  } catch (e) {
    code = e instanceof ClayError ? e.code : "server";
  }
  console.error(`website: Lovable could not ${name} (${code})`);
  throw new SiteProblem(({ bad_key: "key", no_credits: "credits", refused: "refused", forbidden: "refused", invalid: "refused", bad_answer: "refused" } as Record<string, "key" | "credits" | "refused">)[code] ?? "down");
}
/** The id an answer gives, by the names it could have. */
const idIn = (j: Row, what: "draft" | "message"): string => {
  const x = text(j[`${what}_id`]) || text(row(j[what]).id) || text(j.id);
  if (!/^[\w:.-]{1,120}$/.test(x)) throw new SiteProblem("refused");
  return x;
};
/** The public addresses in what Lovable says of a project: never its editor or a preview. */
export function publicOf(p: Row): string[] {
  const out: string[] = [];
  const walk = (x: unknown, deep: number) => {
    if (typeof x === "string" && x.length < 300) {
      try {
        const u = new URL(x);
        const h = u.hostname.toLowerCase();
        if (u.protocol === "https:" && u.pathname === "/" && h !== "lovable.dev" && !h.endsWith(".lovable.dev") && !/preview|lovableproject\.com$/.test(h)) out.push(h);
      } catch {
        // No address.
      }
    } else if (x && typeof x === "object" && deep < 3) for (const y of Object.values(x)) walk(y, deep + 1);
  };
  walk(p, 0);
  // Their own domain before Lovable's.
  return [...new Set(out)].sort((a, b) => Number(a.endsWith(".lovable.app")) - Number(b.endsWith(".lovable.app")));
}

/* ---------- the change ---------- */

export const askFor = (url: string, line: string | null): string =>
  [
    `Make exactly ${line ? "these two changes" : "this change"} and nothing else.`,
    `${line ? "1. " : ""}In the main menu in the header, add one link after the last link and before any button. Write it on one new line. Its words: ${LINK_WORDS}. It opens ${url}. Use the same class as the link before it.`,
    ...(line ? [`2. In index.html, add this one new line just before </head>, exactly as it is:\n${line}`] : []),
    "Do not change, move, reformat or delete any other line. Do not add a file, a page, a package or a style.",
  ].join("\n\n");
export const askOut = (lines: readonly ChangedLine[]): string =>
  [`Delete exactly ${lines.length === 1 ? "this line" : `these ${lines.length} lines`} and nothing else.`, ...lines.map((l) => `In ${l.file}:\n${l.line}`), "Do not change, move, reformat or delete any other line."].join("\n\n");

/** One link in a menu, written as a tag or as an entry of a list. Only plain words and classes: nothing in it can run. */
function isLink(line: string, url: string): boolean {
  const q = url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const words = '"[^"{}<>`\\\\]{0,300}"';
  const tag = new RegExp(`^(?:<li(?: class(?:Name)?=${words})?>)?<a((?: (?:class|className|href|target|rel|key)=${words})+)>\\s*${LINK_WORDS}\\s*</a>(?:</li>)?$`).exec(line);
  if (tag) return (tag[1].match(/ href="/g) ?? []).length === 1 && new RegExp(` href="${q}"`).test(tag[1]);
  const part = `(?:label|name|title|text|href|to|url|path|link): (?:"[^"\\\\]{0,300}"|'[^'\\\\]{0,300}')`;
  if (!new RegExp(`^\\{ ?${part}(?:, ${part}|, (?:external|isExternal): true)*,? ?\\},?$`).test(line)) return false;
  const said = [...line.matchAll(/["']([^"']*)["']/g)].map((m) => m[1]);
  return said.length === 2 && said.includes(url) && said.includes(LINK_WORDS);
}
/**
 * The lines of a draft, or a refusal: one menu link and Merlin's own line, each once, nothing taken away and nothing else added. On the
 * way out: those same lines gone, and nothing else.
 */
export function linesOf(diff: string, want: { way: "in"; url: string; line: string | null } | { way: "out"; lines: readonly ChangedLine[] }): ChangedLine[] {
  const got: MoreLine[] = [];
  let odd = false;
  const strange = (file: string, line: string) => void ((odd = true), got.push({ file, line: line.trim().slice(0, 300) || "A part Merlin can’t read", add: null }));
  let file = "";
  let from = "";
  // Lines still to come in this part, by its own count: a header can't hide among them, nor a line among the headers.
  let less = 0;
  let plus = 0;
  for (const raw of diff.replace(/\r/g, "").split("\n")) {
    if (less > 0 || plus > 0) {
      const c = raw[0] ?? " ";
      if (c === "\\") continue;
      if (c !== " " && c !== "+" && c !== "-") {
        strange(file, raw);
        [less, plus] = [0, 0];
        continue;
      }
      if (c !== "+") less--;
      if (c !== "-") plus--;
      if (c !== " ") got.push({ file, line: raw.slice(1).trim(), add: c === "+" });
      if (less < 0 || plus < 0) {
        strange(file, "");
        [less, plus] = [0, 0];
      }
      continue;
    }
    const part = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(raw);
    const head = /^(---|\+\+\+) (?:[ab]\/)?([^\t]+)/.exec(raw);
    if (part) {
      if (!file) strange("", raw);
      [less, plus] = [Number(part[1] ?? 1), Number(part[2] ?? 1)];
    } else if (head?.[1] === "---") [from, file] = [head[2], ""];
    else if (head) {
      file = head[2] === "/dev/null" ? from : head[2];
      // A file made, removed or renamed is more than a line.
      if (head[2] !== from) strange(file, from === "/dev/null" ? "A new file" : head[2] === "/dev/null" ? "This deletes the whole file" : `Renamed from ${from}`);
    } else if (/^(new file|deleted file|rename |copy |old mode|new mode|Binary|GIT binary)/.test(raw)) strange(file, raw);
  }
  if (less || plus) strange(file, "");
  const real = got.filter((x) => x.line);
  // All that was not asked for goes with the refusal, so the member sees it.
  const more = (fine: readonly MoreLine[]) => new SiteProblem("more", 0, real.filter((x) => !fine.includes(x)));
  if (want.way === "out") {
    const rest = want.lines.map((l) => `${l.file}\n${l.line}`);
    const fine = real.filter((x) => {
      const i = x.add === false ? rest.indexOf(`${x.file}\n${x.line}`) : -1;
      return i >= 0 && !!rest.splice(i, 1);
    });
    if (odd || rest.length || fine.length !== real.length) throw more(fine);
    return [...want.lines];
  }
  const link = real.filter((x) => x.add && isLink(x.line, want.url)).slice(0, 1);
  const line = real.filter((x) => x.add && want.line && x.line === want.line && /(^|\/)index\.html$/.test(x.file)).slice(0, 1);
  const fine = [...link, ...line];
  if (odd || !link.length || line.length !== (want.line ? 1 : 0) || real.length !== fine.length) throw more(fine);
  return fine.map(({ file, line }) => ({ file, line }));
}

export const lovable: SiteBuilder = {
  key: "lovable",
  name: "Lovable",
  whole: true,
  ready: () => !!app().id && !!app().secret && /^(1|on|true)$/i.test((process.env.RN_SITE_LOVABLE ?? "").trim()),
  spot: (html) => /lovable\.app|lovableproject\.com|gptengineer/i.test(html),
  async ask({ state, back, site }) {
    const v = randomBytes(48).toString("base64url");
    const q = new URLSearchParams({ response_type: "code", client_id: app().id, redirect_uri: back, scope: SCOPES.join(" "), state, code_challenge: createHash("sha256").update(v).digest("base64url"), code_challenge_method: "S256" });
    return { url: `${(await door()).yes}?${q.toString().replace(/\+/g, "%20")}`, keep: JSON.stringify({ v, site }) };
  },
  async keys(q, back, keep) {
    const code = q.get("code");
    const k = row(parseOwn(keep ?? "null"));
    if (!code || code.length > 4000 || !text(k.v)) return null;
    return swap({ grant_type: "authorization_code", code, redirect_uri: back, code_verifier: text(k.v) }, text(k.site), null);
  },
  /** Their key there lasts an hour or so: a new one before it ends. */
  async fresh(keys) {
    const k = open(keys);
    if (k.till - Date.now() > 120_000) return null;
    if (!k.r) throw new SiteProblem("key");
    return swap({ grant_type: "refresh_token", refresh_token: k.r }, k.site, k.r);
  },
  async sites(keys) {
    const { j, all } = await use("list_projects", keys, {});
    const list = [all, j.projects, j.items, j.results].find(Array.isArray) ?? [];
    const theirs = open(keys).site;
    return list.map(row).flatMap((p): SiteRef[] => {
      const id = text(p.id) || text(p.project_id);
      if (!/^[\w-]{1,80}$/.test(id)) return [];
      const hosts = publicOf(p);
      const main = hosts[0] ?? theirs;
      if (!main) return [];
      return [{ id, name: (text(p.display_name) || text(p.name) || text(p.title)).slice(0, 80) || main, url: `https://${main}`, hosts }];
    }).slice(0, 50);
  },
  put: async () => ({}),
  draft: {
    async start(keys, site, o) {
      const d = idIn((await use("create_draft", keys, { project_id: site.id, label: "Merlin" })).j, "draft");
      try {
        const message = o.way === "in" ? askFor(o.url, o.line) : askOut(o.lines);
        return { id: d, msg: idIn((await use("send_message", keys, { project_id: site.id, draft_id: d, message, wait: false })).j, "message") };
      } catch (e) {
        await use("reject_draft", keys, { project_id: site.id, draft_id: d }).catch(() => undefined);
        throw e;
      }
    },
    async look(keys, site, d, want) {
      const m = await use("get_message", keys, { project_id: site.id, message_id: d.msg });
      const is = text(m.j.status) || text(row(m.j.message).status) || text(m.j.state);
      if (/fail|error|cancel|reject/i.test(is)) throw new SiteProblem("refused");
      if (!/^(completed?|done|success|succeeded|finished)$/i.test(is)) return null;
      const f = await use("get_diff", keys, { project_id: site.id, message_id: d.msg });
      return linesOf([f.j.diff, f.j.patch, f.j.unified_diff, f.text].map(text).find((x) => x.includes("\n@@")) ?? "", want);
    },
    accept: async (keys, site, d) => void (await use("accept_draft", keys, { project_id: site.id, draft_id: d.id })),
    reject: async (keys, site, d) => void (await use("reject_draft", keys, { project_id: site.id, draft_id: d.id })),
  },
  publish: async (keys, site) => void (await use("deploy_project", keys, { project_id: site.id })),
  /** Nothing: a change there is a draft the member looks at first (`draft`). */
  takeOut: async () => undefined,
  async end(keys) {
    try {
      const k = open(keys);
      const { end } = await door();
      if (!end) return false;
      const { id, secret } = app();
      return (await fetch(end, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: k.r ?? k.a, client_id: id, client_secret: secret }).toString(), signal: AbortSignal.timeout(8000) })).ok;
    } catch {
      return false;
    }
  },
};
