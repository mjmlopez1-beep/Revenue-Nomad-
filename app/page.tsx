import type { Metadata } from "next";
import { cookies } from "next/headers";
import Root from "./Root";
import ServerLanding from "./landing/skin/ServerLanding";
import { ACTS_FIRST, rootLook, rootStart, type SearchParams } from "@/lib/rootStart";
import { closeHiddenOn, soonList } from "@/lib/soon";

// Static script, with no interpolated URL or credentials. Start the same
// no-store request as fetchFirst during HTML parsing. The app only consumes
// it once, for the identical address, preset set and previous visit.
const hiringStart = `(() => {
  if (window.__merlinHiring || location.pathname !== "/") return;
  const search = location.search;
  const addr = new URLSearchParams(search);
  if (addr.get("v") !== "hiring" || addr.has("k") || addr.has("c")) return;
  const q = new URLSearchParams({ first: "1", place: search, roles: "1" });
  if (addr.get("as") === "member") q.set("as", "member");
  try {
    const off = new Set();
    for (let k = 0; k < localStorage.length; k++) {
      const key = localStorage.key(k);
      if (key && key.startsWith("tp_preset_off_")) for (const x of (localStorage.getItem(key) || "").split(",")) if (x) off.add(x);
    }
    if (off.size) q.set("off", [...off].join(","));
    const since = localStorage.getItem("tp_last_visit");
    if (since) q.set("since", since);
  } catch {}
  const url = "/api/table?" + q;
  performance.mark("merlin:early");
  const response = fetch(url, { cache: "no-store" }).catch(() => null);
  window.__merlinHiring = { url, response };
})();`;

/** The canonical address (lib/site.ts gives the host). */
export const metadata: Metadata = { alternates: { canonical: "/" } };

/**
 * Merlin is the product at the root: landing page, onboarding and the app. The server draws the
 * landing page itself for a visitor (lib/rootStart.ts) and the app's frame for a member.
 */
export default async function Home({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const jar = await cookies();
  const sp = await searchParams;
  const start = rootStart(sp, (n) => jar.get(n)?.value);
  // The query, for a member's frame: it waits in the shape of the page the address names (app/post/boneOf.ts).
  const where = start === "member" ? `?${new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString()}` : "";
  const early = start === "member" && sp.v === "hiring" && sp.c === undefined && !sp.p
    && !ACTS_FIRST.some(k => sp[k] !== undefined) && process.env.RN_HIRING_START !== "off";
  return <>{early && <script dangerouslySetInnerHTML={{ __html: hiringStart }} />}<Root start={start} look={start === "member" ? rootLook() : null} where={where} landing={start === "landing" ? <ServerLanding plans={{ closeHidden: closeHiddenOn(), soon: soonList() }} /> : undefined} /></>;
}
