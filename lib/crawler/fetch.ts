import { ownKeys, parseOwn } from "../ownKeys";
import { throughScan } from "../scan/through";
const UA = "RevenueNomadBot/0.1 (+https://github.com/mjmlopez1-beep/revenue-nomad; job aggregator)";

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: { "User-Agent": UA, Accept: "application/json, text/xml, */*", ...init.headers },
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    // Refused inside a scan that may read it through Firecrawl (lib/scan/through.ts); everywhere else this is null.
    const other = await throughScan(url, res.status);
    if (other?.status === 200) return parseOwn(other.text) as T;
    throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
  }
  return (ownKeys(await res.json())) as T;
}

export async function fetchText(url: string): Promise<string> {
  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    const other = await throughScan(url, res.status);
    if (other?.status === 200) return other.text;
    throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
  }
  return await res.text();
}
