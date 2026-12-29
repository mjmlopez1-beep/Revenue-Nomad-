/**
 * Cloudflare in front of members' own addresses (docs/proof-domains.md): Merlin adds an address there once its member's own record says
 * it is theirs, and takes it away when they do. Three calls, one zone, with a token that can do nothing else (RN_PROOF_CF_TOKEN,
 * RN_PROOF_CF_ZONE). A log never holds the token, an address or what Cloudflare answered: only which call failed and its status.
 */
import { bodyOf } from "../ownKeys";

export interface Front {
  /** There, new or as it was. Null: Cloudflare didn't answer, or refused. Nothing changes then. */
  add(name: string, id?: string): Promise<string | null>;
  /** Gone, or was never there. False: try again later. */
  drop(x: { name: string; id?: string }): Promise<boolean>;
}
const key = () => ({ token: (process.env.RN_PROOF_CF_TOKEN ?? "").trim(), zone: (process.env.RN_PROOF_CF_ZONE ?? "").trim() });
export const frontReady = (): boolean => ((k) => k.token.length >= 20 && /^[0-9a-f]{32}$/i.test(k.zone))(key());

// A certificate by the address itself: Cloudflare proves it as soon as the member's CNAME leads there, with nothing more to add.
const SSL = { method: "http", type: "dv", settings: { min_tls_version: "1.2" } };
interface Row { id?: string; hostname?: string; status?: string; ssl?: { status?: string } }

export function cloudflare(ask: typeof fetch = fetch): Front {
  const call = async (what: string, method: string, path: string, body?: unknown): Promise<{ status: number; result: unknown } | null> => {
    const k = key();
    if (!frontReady()) return null;
    let status = 0;
    try {
      const r = await ask(`https://api.cloudflare.com/client/v4/zones/${k.zone}/custom_hostnames${path}`, {
        method, headers: { authorization: `Bearer ${k.token}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10_000), redirect: "error",
      });
      status = r.status;
      if (r.ok || status === 404) return { status, result: ((await bodyOf(r).catch(() => ({}))) as { result?: unknown }).result };
    } catch {
      // Said below, without what it was about.
    }
    console.error(`proof addresses: Cloudflare could not ${what} (${status || "no answer"})`);
    return null;
  };
  const find = async (name: string): Promise<Row | null | undefined> => {
    const r = await call("look one up", "GET", `?hostname=${encodeURIComponent(name)}`);
    if (!r || r.status === 404) return undefined;
    return (Array.isArray(r.result) ? (r.result as Row[]) : []).find((x) => x.hostname === name && x.id) ?? null;
  };
  return {
    async add(name, id) {
      let row: Row | null | undefined;
      if (id) {
        const r = await call("check one", "GET", `/${encodeURIComponent(id)}`);
        if (!r) return null;
        row = r.status === 404 || (r.result as Row | undefined)?.hostname !== name ? null : (r.result as Row);
      }
      row ??= await find(name);
      if (row === undefined) return null;
      if (row?.id) {
        // It gave up on the certificate, or the address led elsewhere for a while: once more.
        if (/timed_out|moved|expired|inactive/.test(`${row.status} ${row.ssl?.status}`)) await call("check one again", "PATCH", `/${encodeURIComponent(row.id)}`, { ssl: SSL });
        return row.id;
      }
      const r = await call("add one", "POST", "", { hostname: name, ssl: SSL });
      return (r?.status !== 404 && (r?.result as Row | undefined)?.id) || null;
    },
    async drop({ name, id }) {
      const at = id ?? ((r) => (r === undefined ? undefined : (r?.id ?? null)))(await find(name));
      if (!at) return at === null;
      return !!(await call("remove one", "DELETE", `/${encodeURIComponent(at)}`));
    },
  };
}
