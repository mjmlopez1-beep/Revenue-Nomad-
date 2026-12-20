import { hiringOrder } from "./hiringOrder";
import { randomUUID } from "node:crypto";
import { indexedHiring, readCompanies, stageCompanies } from "./hiringRead";
import { isHome } from "@/app/post/place";
import { firstPage, hiringView, packFirst, type FirstAnswer } from "./firstPage";
import { hiringIdentity, readPreparedHiring } from "./table";
import type { View } from "./tableTypes";
import { inSlot, viewLoad } from "./viewQueue";

type Identity = NonNullable<Awaited<ReturnType<typeof hiringIdentity>>>;
type Entry = {
  handle?: string;
  stamp: string;
  at: number;
  dates: string[];
  ids: Set<string>;
  first: Extract<FirstAnswer, { view: View }>["first"];
};
const screens = new Map<string, Entry>();
let refreshing = false;
function eligible(place: string) {
  if (["INDEX", "SCREEN", "START", "PREPARED"].some(k => process.env["RN_HIRING_" + k] === "off")) return false;
  const p = new URLSearchParams(place);
  return p.get("v") === "hiring" && p.get("t") === "seats" && (!p.has("f") || p.get("f") === "-")
    && [...p.keys()].every(k => ["v", "t", "f", "af"].includes(k));
}

// Keep ranking metadata only. Never cache a packed view, grants or session token.
async function remember(token: string, key: string, who: Identity, result: FirstAnswer | null, at: number, dates?: string[], previous?: Entry) {
  if (!dates || !result || !("view" in result) || !result.first.rolePage || result.page) return;
  const { view, first } = result;
  if (!view.me?.ui2 || !view.me.ui3 || view.me.admin || view.companies.length > 50) return;
  const current = await hiringIdentity(token);
  if (!current || current.id !== who.id || current.stamp !== who.stamp
    || (previous && screens.get(key) !== previous)) return;
  screens.delete(key);
  // Only this exact member, ranking, query and generation can reach this
  // random handle. A replacement never reuses the previous handle.
  const handle = indexedHiring() ? randomUUID() : undefined;
  if (handle) void stageCompanies(handle,view.companies,at+15000);
  screens.set(key, { handle, dates, first, stamp: who.stamp, ids: new Set(view.companies.map(c => c.id)), at });
  if (screens.size > 48) screens.delete(screens.keys().next().value!);
}

// Called after request limits, authentication and all due grants.
export async function readFirstScreen(
  token: string, q: URLSearchParams, asMember: boolean, retain: (view: View, hiring: boolean) => void,
) {
  const place = q.get("place") ?? "";
  const hiring = q.get("roles") === "1";
  const home = isHome(place);
  const asked = performance.now();
  let started = asked, stateReady = asked, assembled = asked, prepared = false, indexed = false;
  const opts = { hiring, visibleOnly: process.env.RN_HIRING_START !== "off", asMember,
    off: q.get("off"), since: q.get("since"), from: Number(q.get("from") ?? 0) };
  const read = async (): Promise<FirstAnswer | null> => {
    if (hiring && process.env.RN_HIRING_PAGED === "1") void hiringOrder.load();
    const who = !home && hiring && !asMember && !q.has("from") && eligible(place) ? await hiringIdentity(token) : null;
    const key = who ? JSON.stringify([who.id, place, opts.off]) : "";
    const at = Date.now();
    const entry = who && screens.get(key);
    if (who && entry && entry.stamp === who.stamp && at >= entry.at && at - entry.at < 15000) {
      stateReady = performance.now();
      const rows = entry.handle && indexedHiring() ? await readCompanies(entry.handle) : null;
      const cached = rows && rows.length === entry.ids.size && rows.every(c => entry.ids.has(c.id)) ? rows : null;
      // Recheck both membership and permissions after the worker round trip.
      // Credits, plan and account state are always assembled from live data.
      const view = await readPreparedHiring(token, who.id, who.stamp, cached ? new Set<string>() : entry.ids);
      if (view && Date.now() - entry.at < 15000) {
        indexed = !!cached;
        assembled = performance.now();
        prepared = true;
        if (at - entry.at >= 8000 && !refreshing) {
          refreshing = true;
          setImmediate(() => {
            // Refresh is optional. Never join a queue ahead of a member.
            if (process.env.RN_HIRING_PAGED === "1" && viewLoad()) {
              refreshing = false;
              return;
            }
            void inSlot(async () => {
              if (screens.get(key) !== entry) return;
              const then = Date.now();
              let dates: string[] | undefined;
              const next = await firstPage(token, place, { ...opts, followDates: d => { dates = d; } });
              await remember(token, key, who, next, then, dates, entry);
            }, undefined, "snapshot").catch(() => { /* Hard expiry still applies. */ })
              .finally(() => { refreshing = false; });
          });
        }
        // Never publish these 50 records as the full follow-up snapshot.
        // The browser advances last visit on pagehide. Only this count depends on it.
        const since = opts.since?.slice(0, 40);
        const first = { ...entry.first };
        if (since) first.follows = entry.dates.filter(d => d > since).length;
        else delete first.follows;
        const packed = packFirst(view, entry.ids);
        if (cached) packed.companies = cached;
        return { view: packed, first };
      }
    }
    let dates: string[] | undefined;
    const answer = await firstPage(token, place, {
      ...opts, followDates: who ? d => { dates = d; } : undefined, stateReady: () => { stateReady = performance.now(); },
      built: v => {
        if (!hiring || process.env.RN_HIRING_PAGED !== "1") retain(hiring ? hiringView(v) : v, hiring);
        assembled = performance.now();
      },
    });
    if (who) await remember(token, key, who, answer, at, dates);
    return answer;
  };
  const answer = home ? await read() : await inSlot(read, () => { started = performance.now(); }, "screen");
  return { answer, prepared, indexed, home, asked, started, stateReady, assembled };
}
