/**
 * Enrich with Clay: a member connects their own Clay account (Integrations only) and finds a missing
 * work email for one person at a time (email only: Clay is never asked for a phone), with their own Clay credits. What Clay finds is the
 * member's private contact data until they add it (one tap, a typed fact): kept sealed per member (State.clayFound), shown only to them, used
 * by their own drafts, workflows and invites. Until the member taps Add to Merlin it is never in the exchange, a count,
 * an export or the connector (MCP); after the tap it is a fact they added, earning CONTACT_EARN credits (owner decisions 2026-12-05 and 2026-12-23).
 * Merlin never charges a credit for it, and members can't export it.
 *
 * The connection is Clay's MCP server for platforms (Streamable HTTP, JSON-RPC), signed in with OAuth
 * 2.1 and PKCE (S256): resource https://api.clay.com/v3/mcp, issuer https://api.clay.com, scope
 * "mcp", consent at https://app.clay.com/oauth/authorize. lib/clay/oauth.ts finds the endpoints
 * (RFC 9728, RFC 8414) and Merlin's client (CLAY_CLIENT_ID / CLAY_CLIENT_SECRET, else Dynamic Client
 * Registration when Clay advertises it).
 *
 * Only a person's full name and their company's website domain ever leave Merlin, and never for a
 * person in California, outside the United States, or who opted out (lib/clay/rules.ts).
 *
 * Off unless RN_CLAY says so: no card, no Clay button, no route answers but status ({ on: false }), no call to Clay.
 *
 *   RN_CLAY=1       on for every member
 *   RN_CLAY=optin   on for admins only (RN_ADMIN_EMAILS), while it is tried out (as RN_PROPOSALS3 does)
 *
 * Every other value (unset, 0, on, true) is off. Under optin, a member who is not an admin sees
 * exactly what off shows: the status says { on: false } and every route answers off.
 * Pure: no Node imports, so the page reads the words and types too.
 */
export type ClayMode = "off" | "optin" | "on";
export function clayMode(): ClayMode {
  const v = (typeof process !== "undefined" ? process.env.RN_CLAY ?? "" : "").trim().toLowerCase();
  return v === "1" ? "on" : v === "optin" ? "optin" : "off";
}
const clayAdmin = (email: string | null | undefined): boolean => {
  const admins = (typeof process !== "undefined" ? process.env.RN_ADMIN_EMAILS ?? "" : "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return !!email && admins.includes(email.trim().toLowerCase());
};
/** Is Clay on for this member (by their email: everyone under RN_CLAY=1, an admin under optin). No email: on only for everyone. */
export const clayOn = (email?: string | null, mode: ClayMode = clayMode()): boolean => mode === "on" || (mode === "optin" && clayAdmin(email));

const TEST = () => process.env.RN_SCAN_TEST === "1";

/** A URL Clay's discovery documents name: https, or http in tests only (RN_SCAN_TEST=1, a fake Clay on 127.0.0.1). */
export const safeUrl = (x: unknown): string | null => {
  if (typeof x !== "string" || x.length > 2000) return null;
  try {
    const u = new URL(x);
    return u.protocol === "https:" || (u.protocol === "http:" && TEST()) ? u.toString() : null;
  } catch {
    return null;
  }
};

/** Clay's MCP server: RN_CLAY_MCP_URL, else https://api.clay.com/v3/mcp. Https only, plain http in tests. */
export function clayMcpUrl(): string | null {
  const raw = (process.env.RN_CLAY_MCP_URL?.trim() || "https://api.clay.com/v3/mcp").replace(/\/+$/, "");
  const u = safeUrl(raw);
  return u ? u.replace(/\/+$/, "") : null;
}
/** Clay's authorization server, as its docs name it, when the resource metadata can't be read. */
export const clayIssuer = (): string => (process.env.RN_CLAY_ISSUER?.trim() || "https://api.clay.com").replace(/\/+$/, "");
/** Clay's consent page, as its docs name it, when its metadata doesn't. */
export const CLAY_AUTHORIZE = "https://app.clay.com/oauth/authorize";
export const CLAY_SCOPE = "mcp";

/**
 * A contact field a Clay result is kept under. "phone" stays in the type only so a phone found before
 * (kept sealed in State.clayFound) still reads: Clay is never asked for a phone any more. Its MCP has
 * no standard phone data point, and a Custom "Mobile phone" point came back completed with no phone
 * and still cost the member Clay credits (owner test, Dec 2026).
 */
export type ClayField = "email" | "phone";
/** What Clay may be asked to find: a work email only. */
export const CLAY_FIELDS: ClayField[] = ["email"];
/** Clay is asked for this field (a work email). Anything else is refused before a call. */
export const clayFinds = (f: unknown): f is "email" => f === "email";
/**
 * What a find is for: a person on a company record ("p"), a fractional not on Merlin ("f"), or someone from the
 * member's own contacts with no record on Merlin ("k": their LinkedIn connections file, contacts file or Google,
 * by clayContactId of the member's own key for them, KnownPersonView.key), or the fractional who held a seat on a
 * company record ("s": the seat's public id, its holder's name as the member sees it).
 */
export type ClayKind = "p" | "f" | "k" | "s";
/** The key a result is kept under: kind and the record's public id. */
export const clayKey = (kind: ClayKind, id: string) => `${kind}:${id}`;
export const CLAY_KEY = /^[pfks]:[A-Za-z0-9_-]{1,64}$/;

/**
 * The id a find takes for someone from the member's own contacts (ClayKind "k"): their key (KnownPersonView.key, which
 * holds an email or a name) folded to letters and digits, so the key itself never travels in a URL or a log. Two FNV-1a
 * passes, the same on the page and the server. Pure.
 */
export function clayContactId(key: string): string {
  const pass = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36).padStart(7, "0");
  };
  return `c${pass(0x811c9dc5)}${pass(0x9e3779b9)}`;
}

/**
 * State.clay[memberId]: the member's Clay connection. Tokens sealed (lib/google/crypto.ts seal),
 * opened only on the server right before a call to Clay, never logged, never in an answer or an export.
 */
export interface ClayLink {
  access: string;
  refresh?: string;
  expiresAt?: string;
  /** The client id the tokens were issued to. */
  client: string;
  connectedAt: string;
  okAt?: string;
  /** Clay refused the tokens (revoked, expired past refresh): "Reconnect Clay on Integrations". */
  badAt?: string;
  /** The Clay workspace's name, masked when it is kept ("H••••• RevOps"): never the whole name. */
  account?: string;
}

/** State.clayApp: Merlin's client at Clay when it was registered dynamically (RFC 7591). The secret sealed. */
export interface ClayApp {
  issuer: string;
  redirectUri: string;
  clientId: string;
  secret?: string;
  auth: "client_secret_basic" | "client_secret_post" | "none";
  registeredAt: string;
  secretExpiresAt?: string;
}

/** One person's results for one member (State.clayFound[memberId][key]): the values sealed, when, and what Clay had nothing for. */
export interface ClayFoundRec {
  email?: string;
  phone?: string;
  at: string;
  none?: Partial<Record<ClayField, string>>;
}

/** What the page gets: never a token. */
export interface ClayStatus {
  on: boolean;
  connected: boolean;
  /** Connect Clay can be offered (Clay's sign-in was found and Merlin has a client there). */
  ready?: boolean;
  /** The masked Clay workspace, when Clay named it. */
  account?: string;
  connectedAt?: string;
  /** Clay stopped accepting Merlin's access: reconnect. */
  broken?: boolean;
}

/** The member's own results, opened for them alone (GET status). */
export type ClayMine = Record<string, { email?: string; phone?: string; at: string; none?: Partial<Record<ClayField, string>> }>;

/** How a find ended. */
export type ClayOutcome =
  | "found"
  | "finding"
  | "none"
  | "several"
  | "no_credits"
  | "not_connected"
  | "reconnect"
  | "never"
  | "no_tool"
  | "busy"
  | "slow"
  | "error";

export interface ClayFindAnswer {
  state: ClayOutcome;
  field: ClayField;
  key: string;
  /** found: the value, for this member only. */
  value?: string;
  /** The member's words for what happened. */
  message: string;
  /** Why it was refused before anything went to Clay ("no_site", "email_only", "company_locked"...), when the server said. */
  code?: string;
}

/** Why a person is never sent to Clay. */
export type NeverWhy = "california" | "abroad" | "opted_out";

/** The words members read. */
export const CLAY_WORDS = {
  off: "Clay isn't switched on for Merlin yet.",
  // One label for finding an email, on every page (button audit #16): "Find Dana's email", Clay's mark beside it.
  tip: "Find their email",
  tipLong: "Find their work email with your Clay (uses your Clay credits)",
  tipConnect: "Connect Clay on Integrations first",
  finding: "Finding in your Clay…",
  findingSub: "Uses your Clay credits, and Merlin charges nothing.",
  found: "Found with your Clay",
  private: "Private to you until you add it",
  foundToast: "Found with your Clay, private to you until you add it.",
  connect: "Connect Clay to find this.",
  emailOnly: "Clay finds work emails only. Merlin never asks Clay for a phone number.",
  phoneNone: "Phone not on file",
  goIntegrations: "Go to Integrations",
  several: "Clay found more than one person by that name there, so it didn't guess. Nothing more was looked up.",
  stillFinding: "Still finding in your Clay. Merlin fills it in when Clay answers.",
  noSite: "Clay needs the company's website to look them up, and Merlin doesn't have it yet. Add it, then try again.",
  none: { email: "Clay found no email for this person.", phone: "Clay found no phone number for this person." } as Record<ClayField, string>,
  noCredits: "Your Clay account is out of credits, so Clay couldn't look this up. Add credits in Clay, then try again. Merlin charged nothing.",
  reconnect: "Clay stopped letting Merlin look things up. Reconnect Clay on Integrations.",
  noTool: "Your Clay account doesn't offer contact lookups to Merlin right now, so nothing was looked up. Merlin charged nothing.",
  error: "Clay didn't answer this time. Try again in a minute. Merlin charged nothing.",
  busy: "Clay is busy right now. Try again in a minute.",
  slow: "That's a lot of Clay lookups in a minute. Wait a moment, then try again.",
  daily: "That's the most Clay lookups Merlin runs for you in a day. More tomorrow.",
  never: {
    california: "Merlin never sends people in California to Clay, so this wasn't looked up.",
    abroad: "Merlin only looks up people in the United States with Clay, so this wasn't sent.",
    opted_out: "This person asked not to be on Merlin, so they are never sent to Clay.",
  } as Record<NeverWhy, string>,
  nameFirst: "Open their name first. Clay looks people up by name.",
  noPerson: "Merlin couldn't find that person. Refresh the page and try again.",
  noCompany: "Merlin doesn't know where this person works yet, so Clay can't look them up.",
  companyLocked: "Open this company first. Clay looks people up at a company you can see, and nothing is spent until you say yes.",
  uses: "Uses your Clay credits",
  sends: "Only their full name and their company's website go to Clay. Never people in California, outside the US, or who opted out.",
  keeps: "What your Clay finds is private to you until you add it: your drafts, workflows and invites. Add it to Merlin with one tap and earn the credit.",
  tapOnly: "Runs only when you tap Find their email beside a person's missing email, or in a workflow you made live. One person at a time.",
  connected: "Clay is connected, so you can tap Find their email beside any missing email.",
  denied: "Nothing was connected, because you said no at Clay. Connect whenever you like.",
  failed: "Merlin couldn't connect Clay, so nothing was saved. Try again in a moment.",
  unavailable: "Connecting Clay isn't available right now. Try again later.",
} as const;

/** Clay lookups a member may run: a minute, and a UTC day. One person per request. */
export const CLAY_PER_MINUTE = 5;
export const CLAY_PER_DAY = 100;

/** A Clay workspace's name, masked to keep: its first letter, dots, and its last word when there is more than one. */
export function maskAccount(raw: unknown): string | undefined {
  const s = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!s) return undefined;
  const at = s.indexOf("@");
  if (at > 0) return `${s[0]}•••••${s.slice(at)}`.slice(0, 80);
  const words = s.split(" ");
  return words.length > 1 ? `${s[0]}••••• ${words[words.length - 1]}`.slice(0, 60) : `${s[0]}•••••`;
}
